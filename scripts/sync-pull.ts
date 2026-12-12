import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  calculerHashCanonique,
  correspondForceSlug,
  deciderActionPull,
  estSlugSyncValide,
  formaterFichierFiche,
  parserFichierFiche,
  parseSyncArgs,
} from "../lib/sync-core";
import type { FicheDetail, Matiere } from "../lib/types";
import {
  chargerFichesUtilisateur,
  chargerMatieresUtilisateur,
  creerContexteSupabaseSync,
} from "./sync-client";

function afficherAide(): void {
  console.log(`Usage : npx tsx scripts/sync-pull.ts [options]

Télécharge les fiches créées ou modifiées sur l'application vers le dossier local fiches/
et avance source_hash par compare-and-swap optimiste sur mis_a_jour_le.

Options :
  --dry-run            Simule le téléchargement sans modifier de fichier ni Supabase
  --force <slug>       Écrase un fichier local en conflit (<fiche-slug> ou <matiere-slug>/<fiche-slug>, répétable)
  --dir <dossier>      Dossier cible des fiches (défaut : fiches)
  -h, --help           Affiche cette aide

Exemples PowerShell :
  npx tsx scripts/sync-pull.ts --dry-run
  npx tsx scripts/sync-pull.ts
  npx tsx scripts/sync-pull.ts --force maths/theoreme-de-bayes
`);
}

async function avancerSourceHashOptimiste(
  supabase: SupabaseClient,
  userId: string,
  fiche: FicheDetail,
  nouveauHash: string,
  cle: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("rev_fiches")
    .update({ source_hash: nouveauHash })
    .eq("id", fiche.id)
    .eq("user_id", userId)
    .eq("mis_a_jour_le", fiche.mis_a_jour_le)
    .select("id");

  if (error) {
    throw new Error(`Impossible d'avancer source_hash pour "${cle}" : ${error.message}`);
  }

  if (!data || data.length === 0) {
    console.warn(
      `⚠ Modification concurrente détectée sur "${cle}" pendant le pull (mis_a_jour_le a changé) : source_hash n'a pas été avancé. Relancez "npx tsx scripts/sync-pull.ts".`,
    );
    return false;
  }

  return true;
}

function estCheminDansDossier(dossierRacine: string, cheminCible: string): boolean {
  const racine = path.resolve(dossierRacine);
  const cible = path.resolve(cheminCible);
  const relatif = path.relative(racine, cible);
  return relatif.length > 0 && !relatif.startsWith("..") && !path.isAbsolute(relatif);
}

async function main(): Promise<void> {
  const options = parseSyncArgs(process.argv.slice(2));
  if (options.help) {
    afficherAide();
    return;
  }

  const dossierRacine = path.resolve(process.cwd(), options.dir);
  const { supabase, userId, userEmail } = await creerContexteSupabaseSync();

  const matieres = await chargerMatieresUtilisateur(supabase, userId);
  const fichesDistantes = await chargerFichesUtilisateur(supabase, userId);

  console.log(
    `Synchronisation Supabase → PC (${options.dryRun ? "DRY-RUN" : "ÉCRITURE"}) pour ${userEmail} — ${fichesDistantes.length} fiche(s) distante(s).`,
  );

  const matieresParId = new Map<string, Matiere>();
  for (const matiere of matieres) {
    matieresParId.set(matiere.id, matiere);
  }

  const fichesTriees = [...fichesDistantes].sort((a, b) => {
    const matA = matieresParId.get(a.matiere_id)?.slug ?? "";
    const matB = matieresParId.get(b.matiere_id)?.slug ?? "";
    return `${matA}/${a.slug}`.localeCompare(`${matB}/${b.slug}`);
  });

  const compteurs = {
    nouvelles: 0,
    misesAJour: 0,
    forcees: 0,
    hashesRepares: 0,
    aJour: 0,
    localesEnAvance: 0,
    conflits: 0,
    erreurs: 0,
  };

  for (const fiche of fichesTriees) {
    const matiere = matieresParId.get(fiche.matiere_id);
    if (!matiere) {
      console.warn(`⚠ Matière introuvable pour la fiche "${fiche.titre}" (${fiche.id}), ignorée.`);
      continue;
    }

    if (!estSlugSyncValide(matiere.slug) || !estSlugSyncValide(fiche.slug)) {
      compteurs.erreurs += 1;
      console.error(
        `✗ Slug distant invalide pour la fiche "${fiche.titre}" (${fiche.id}) : "${matiere.slug}/${fiche.slug}". Fichier ignoré par sécurité.`,
      );
      continue;
    }

    const cle = `${matiere.slug}/${fiche.slug}`;
    const cheminRelatif = `${matiere.slug}/${fiche.slug}.md`;
    const cheminLocal = path.resolve(dossierRacine, matiere.slug, `${fiche.slug}.md`);
    const cheminRemote = path.resolve(dossierRacine, matiere.slug, `${fiche.slug}.remote.md`);

    if (
      !estCheminDansDossier(dossierRacine, cheminLocal) ||
      !estCheminDansDossier(dossierRacine, cheminRemote)
    ) {
      compteurs.erreurs += 1;
      console.error(
        `✗ Chemin cible hors du dossier "${options.dir}" pour la fiche "${fiche.titre}" (${fiche.id}) : "${cle}". Fichier ignoré par sécurité.`,
      );
      continue;
    }

    const remoteCurrentHash = calculerHashCanonique(fiche);
    const existeLocal = existsSync(cheminLocal);
    let localHash: string | null = null;

    if (existeLocal) {
      const contenuLocalBrut = readFileSync(cheminLocal, "utf8");
      const localeParsee = parserFichierFiche(contenuLocalBrut, cheminRelatif);
      localHash = calculerHashCanonique(localeParsee);
    }

    const action = deciderActionPull({
      localHash,
      remoteCurrentHash,
      sourceHash: fiche.source_hash,
      existeLocal,
    });

    const force = correspondForceSlug(options.forceSlugs, matiere.slug, fiche.slug);

    if (action === "in-sync") {
      compteurs.aJour += 1;
      continue;
    }

    if (action === "repair-hash") {
      if (options.dryRun) {
        console.log(`[dry-run] ~ Réparer source_hash ${cle}`);
        compteurs.hashesRepares += 1;
      } else {
        const ok = await avancerSourceHashOptimiste(
          supabase,
          userId,
          fiche,
          remoteCurrentHash,
          cle,
        );
        if (ok) {
          console.log(`~ source_hash synchronisé : ${cle}`);
          compteurs.hashesRepares += 1;
        }
      }
      continue;
    }

    if (action === "local-ahead" && !force) {
      const prefixe = options.dryRun ? "[dry-run] " : "";
      console.log(
        `${prefixe}→ En avance localement (à pousser via sync:fiches) : ${options.dir}/${cheminRelatif}`,
      );
      compteurs.localesEnAvance += 1;
      continue;
    }

    const contenuFormate = formaterFichierFiche({
      titre: fiche.titre,
      matiere: matiere.nom,
      resume: fiche.resume,
      tags: fiche.tags,
      favori: fiche.favori,
      couleur: matiere.couleur,
      icone: matiere.icone,
      contenu_md: fiche.contenu_md,
    });

    if (
      action === "pull-new" ||
      action === "pull-update" ||
      ((action === "conflict" || action === "local-ahead") && force)
    ) {
      const etiquette =
        action === "pull-new"
          ? "Nouvelle fiche"
          : action === "pull-update"
            ? "Mise à jour locale"
            : "Écrasement local forcé";

      if (options.dryRun) {
        console.log(`[dry-run] ↓ ${etiquette} → ${options.dir}/${cheminRelatif}`);
      } else {
        mkdirSync(path.dirname(cheminLocal), { recursive: true });
        writeFileSync(cheminLocal, contenuFormate, "utf8");
        await avancerSourceHashOptimiste(supabase, userId, fiche, remoteCurrentHash, cle);
        console.log(`↓ ${etiquette} : ${options.dir}/${cheminRelatif}`);
      }

      if (action === "pull-new") compteurs.nouvelles += 1;
      else if (action === "pull-update") compteurs.misesAJour += 1;
      else compteurs.forcees += 1;
      continue;
    }

    // Conflit non forcé : ne jamais toucher au fichier local, écrire `<slug>.remote.md` à côté.
    compteurs.conflits += 1;
    const cheminRemoteRelatif = `${options.dir}/${matiere.slug}/${fiche.slug}.remote.md`;

    if (options.dryRun) {
      console.error(
        `[dry-run] ! Conflit sur ${options.dir}/${cheminRelatif} : écrirait ${cheminRemoteRelatif} sans modifier le fichier local.`,
      );
    } else {
      mkdirSync(path.dirname(cheminRemote), { recursive: true });
      writeFileSync(cheminRemote, contenuFormate, "utf8");
      console.error(
        [
          `✗ Conflit sur ${options.dir}/${cheminRelatif} : le fichier local a été modifié et n'a PAS été écrasé.`,
          `  → Version distante enregistrée dans : ${cheminRemoteRelatif}`,
          `  → Comparez les deux fichiers, fusionnez dans ${options.dir}/${cheminRelatif}, supprimez le fichier .remote.md,`,
          `    puis poussez avec : npx tsx scripts/sync-fiches.ts --force ${cle}`,
          `  → Ou remplacez le fichier local par la version distante : npx tsx scripts/sync-pull.ts --force ${cle}`,
        ].join("\n"),
      );
    }
  }

  console.log(
    `\nRésumé : ${compteurs.nouvelles} nouvelle(s), ${compteurs.misesAJour} mise(s) à jour, ${compteurs.forcees} forcée(s), ${compteurs.hashesRepares} hash(es) réparé(s), ${compteurs.aJour} à jour, ${compteurs.localesEnAvance} en avance localement, ${compteurs.conflits} conflit(s)${compteurs.erreurs > 0 ? `, ${compteurs.erreurs} erreur(s)` : ""}.`,
  );

  if (compteurs.conflits > 0 || compteurs.erreurs > 0) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Erreur sync:pull : ${message}`);
  process.exitCode = 1;
});
