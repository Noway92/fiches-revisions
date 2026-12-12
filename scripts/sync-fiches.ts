import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  calculerHashCanonique,
  correspondForceSlug,
  deciderActionPush,
  estFichierFicheSynchronisable,
  parserFichierFiche,
  parseSyncArgs,
  type FicheLocaleParsee,
} from "../lib/sync-core";
import {
  COULEUR_MATIERE_DEFAUT,
  ICONE_MATIERE_DEFAUT,
  type FicheDetail,
  type Matiere,
} from "../lib/types";
import { validerChampsFiche } from "../lib/validation";
import {
  chargerFichesUtilisateur,
  chargerMatieresUtilisateur,
  creerContexteSupabaseSync,
} from "./sync-client";

function afficherAide(): void {
  console.log(`Usage : npx tsx scripts/sync-fiches.ts [options]

Pousse les fiches Markdown locales (fiches/<matiere-slug>/<fiche-slug>.md) vers Supabase
avec protection anti-écrasement 3-voies.

Options :
  --dry-run            Simule la synchronisation sans écrire dans Supabase
  --force <slug>       Force l'écrasement d'une fiche en conflit (<fiche-slug> ou <matiere-slug>/<fiche-slug>, répétable)
  --dir <dossier>      Dossier source des fiches (défaut : fiches)
  -h, --help           Affiche cette aide

Exemples PowerShell :
  npx tsx scripts/sync-fiches.ts --dry-run
  npx tsx scripts/sync-fiches.ts
  npx tsx scripts/sync-fiches.ts --force maths/theoreme-de-bayes
`);
}

function listerFichesLocales(dossierRacine: string): FicheLocaleParsee[] {
  if (!existsSync(dossierRacine)) {
    throw new Error(`Dossier introuvable : "${dossierRacine}".`);
  }

  const fiches: FicheLocaleParsee[] = [];
  const clesVues = new Map<string, string>();

  const entreesRacine = readdirSync(dossierRacine, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  for (const entree of entreesRacine) {
    if (!entree.isDirectory() || entree.name.startsWith(".")) {
      continue;
    }

    const cheminMatiere = path.join(dossierRacine, entree.name);
    const fichiersMatiere = readdirSync(cheminMatiere, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );

    for (const fichier of fichiersMatiere) {
      if (!fichier.isFile() || !estFichierFicheSynchronisable(fichier.name)) {
        continue;
      }

      const cheminRelatif = `${entree.name}/${fichier.name}`;
      const contenuBrut = readFileSync(path.join(cheminMatiere, fichier.name), "utf8");
      const parsee = parserFichierFiche(contenuBrut, cheminRelatif);
      const cle = `${parsee.matiereSlug}/${parsee.ficheSlug}`;

      const existant = clesVues.get(cle);
      if (existant) {
        throw new Error(
          `Collision de slug local "${cle}" entre "${existant}" et "${cheminRelatif}".`,
        );
      }

      clesVues.set(cle, cheminRelatif);
      fiches.push(parsee);
    }
  }

  return fiches.sort((a, b) =>
    `${a.matiereSlug}/${a.ficheSlug}`.localeCompare(`${b.matiereSlug}/${b.ficheSlug}`),
  );
}

async function main(): Promise<void> {
  const options = parseSyncArgs(process.argv.slice(2));
  if (options.help) {
    afficherAide();
    return;
  }

  const dossierRacine = path.resolve(process.cwd(), options.dir);
  const fichesLocales = listerFichesLocales(dossierRacine);

  const { supabase, userId, userEmail } = await creerContexteSupabaseSync();
  console.log(
    `Synchronisation PC → Supabase (${options.dryRun ? "DRY-RUN" : "ÉCRITURE"}) pour ${userEmail} — ${fichesLocales.length} fiche(s) locale(s) détectée(s).`,
  );

  const matieres = await chargerMatieresUtilisateur(supabase, userId);
  const fichesDistantes = await chargerFichesUtilisateur(supabase, userId);

  const matieresParSlug = new Map<string, Matiere>();
  const matieresParId = new Map<string, Matiere>();
  let ordreMax = -1;

  for (const matiere of matieres) {
    matieresParSlug.set(matiere.slug, matiere);
    matieresParId.set(matiere.id, matiere);
    if (matiere.ordre > ordreMax) {
      ordreMax = matiere.ordre;
    }
  }

  const fichesParCle = new Map<string, FicheDetail>();
  for (const fiche of fichesDistantes) {
    const matiere = matieresParId.get(fiche.matiere_id);
    if (!matiere) continue;
    fichesParCle.set(`${matiere.slug}/${fiche.slug}`, fiche);
  }

  const clesLocales = new Set<string>();
  const compteurs = {
    matieresCreees: 0,
    creees: 0,
    poussees: 0,
    forcees: 0,
    hashesRepares: 0,
    aJour: 0,
    refusees: 0,
    orphelinesDistantes: 0,
  };

  for (const locale of fichesLocales) {
    const cle = `${locale.matiereSlug}/${locale.ficheSlug}`;
    clesLocales.add(cle);

    const validation = validerChampsFiche({
      titre: locale.titre,
      resume: locale.resume,
      tags: locale.tags,
      contenu_md: locale.contenu_md,
    });
    if (!validation.ok) {
      compteurs.refusees += 1;
      console.error(
        `✗ Fiche invalide ${options.dir}/${locale.relativePath} : ${validation.erreur}`,
      );
      continue;
    }

    let matiere = matieresParSlug.get(locale.matiereSlug);
    if (!matiere) {
      ordreMax += 1;
      const couleur = locale.couleur ?? COULEUR_MATIERE_DEFAUT;
      const icone = locale.icone ?? ICONE_MATIERE_DEFAUT;

      if (options.dryRun) {
        console.log(
          `[dry-run] + Créer matière "${locale.matiere}" (${locale.matiereSlug}, ${couleur}, ${icone})`,
        );
        matiere = {
          id: `dry-run-${locale.matiereSlug}`,
          user_id: userId,
          nom: locale.matiere,
          slug: locale.matiereSlug,
          couleur,
          icone,
          ordre: ordreMax,
          cree_le: new Date().toISOString(),
        };
      } else {
        const { data, error } = await supabase
          .from("rev_matieres")
          .insert({
            user_id: userId,
            nom: locale.matiere,
            slug: locale.matiereSlug,
            couleur,
            icone,
            ordre: ordreMax,
          })
          .select("id, user_id, nom, slug, couleur, icone, ordre, cree_le")
          .single();

        if (error || !data) {
          throw new Error(
            `Impossible de créer la matière "${locale.matiere}" (${locale.matiereSlug}) : ${error?.message ?? "réponse vide"}`,
          );
        }

        matiere = data as Matiere;
        console.log(`+ Matière créée : "${matiere.nom}" (${matiere.slug})`);
      }

      matieresParSlug.set(matiere.slug, matiere);
      matieresParId.set(matiere.id, matiere);
      compteurs.matieresCreees += 1;
    }

    const distante = fichesParCle.get(cle) ?? null;
    const localHash = calculerHashCanonique(locale);
    const remoteCurrentHash = distante ? calculerHashCanonique(distante) : null;

    const action = deciderActionPush({
      localHash,
      remoteCurrentHash,
      sourceHash: distante?.source_hash ?? null,
      existeDistant: distante !== null,
    });

    const force = correspondForceSlug(options.forceSlugs, locale.matiereSlug, locale.ficheSlug);

    if (action === "create") {
      if (options.dryRun) {
        console.log(`[dry-run] + Créer fiche ${cle} ("${locale.titre}")`);
      } else {
        const { error } = await supabase.from("rev_fiches").insert({
          user_id: userId,
          matiere_id: matiere.id,
          titre: locale.titre,
          slug: locale.ficheSlug,
          resume: locale.resume,
          contenu_md: locale.contenu_md,
          tags: locale.tags,
          favori: locale.favori,
          source_hash: localHash,
        });

        if (error) {
          throw new Error(`Impossible de créer la fiche "${cle}" : ${error.message}`);
        }
        console.log(`+ Fiche créée : ${cle} ("${locale.titre}")`);
      }
      compteurs.creees += 1;
      continue;
    }

    if (action === "in-sync") {
      compteurs.aJour += 1;
      continue;
    }

    if (action === "repair-hash" && distante) {
      if (options.dryRun) {
        console.log(`[dry-run] ~ Réparer source_hash ${cle}`);
      } else {
        const { error } = await supabase
          .from("rev_fiches")
          .update({ source_hash: localHash })
          .eq("id", distante.id)
          .eq("user_id", userId);

        if (error) {
          throw new Error(`Impossible de réparer source_hash pour "${cle}" : ${error.message}`);
        }
        console.log(`~ source_hash rattaché : ${cle}`);
      }
      compteurs.hashesRepares += 1;
      continue;
    }

    if (action === "push" && distante) {
      if (options.dryRun) {
        console.log(`[dry-run] ↑ Mettre à jour ${cle} ("${locale.titre}")`);
      } else {
        // Ne jamais écraser `favori` : il est possédé par l'application web/mobile après création.
        const { error } = await supabase
          .from("rev_fiches")
          .update({
            titre: locale.titre,
            resume: locale.resume,
            tags: locale.tags,
            contenu_md: locale.contenu_md,
            source_hash: localHash,
          })
          .eq("id", distante.id)
          .eq("user_id", userId);

        if (error) {
          throw new Error(`Impossible de mettre à jour la fiche "${cle}" : ${error.message}`);
        }
        console.log(`↑ Fiche mise à jour : ${cle} ("${locale.titre}")`);
      }
      compteurs.poussees += 1;
      continue;
    }

    if ((action === "mobile-newer" || action === "conflict") && distante) {
      if (force) {
        if (options.dryRun) {
          console.log(`[dry-run] ! Forcer (${action}) ${cle} ("${locale.titre}")`);
        } else {
          // Même avec --force, on préserve `favori` côté base.
          const { error } = await supabase
            .from("rev_fiches")
            .update({
              titre: locale.titre,
              resume: locale.resume,
              tags: locale.tags,
              contenu_md: locale.contenu_md,
              source_hash: localHash,
            })
            .eq("id", distante.id)
            .eq("user_id", userId);

          if (error) {
            throw new Error(`Impossible de forcer la fiche "${cle}" : ${error.message}`);
          }
          console.log(`! Fiche forcée (${action}) : ${cle} ("${locale.titre}")`);
        }
        compteurs.forcees += 1;
        continue;
      }

      compteurs.refusees += 1;
      const raison =
        action === "mobile-newer"
          ? "modifiée plus récemment sur l'application (mobile-newer)"
          : distante.source_hash === null
            ? "créée sur l'application avec un contenu différent du fichier local (conflict)"
            : "modifiée à la fois en local et sur l'application (conflict)";

      console.error(
        [
          `✗ Refus d'écraser ${options.dir}/${locale.relativePath} : ${raison}.`,
          `  → Récupérez la version distante : npx tsx scripts/sync-pull.ts`,
          `  → Ou forcez le push local :       npx tsx scripts/sync-fiches.ts --force ${cle}`,
        ].join("\n"),
      );
    }
  }

  for (const cleDistante of [...fichesParCle.keys()].sort()) {
    if (!clesLocales.has(cleDistante)) {
      compteurs.orphelinesDistantes += 1;
      console.warn(
        `⚠ Fiche distante absente en local (conservée sur Supabase, aucune suppression) : ${cleDistante} — lancez "npx tsx scripts/sync-pull.ts" pour la télécharger.`,
      );
    }
  }

  console.log(
    `\nRésumé : ${compteurs.creees} créée(s), ${compteurs.poussees} poussée(s), ${compteurs.forcees} forcée(s), ${compteurs.hashesRepares} hash(es) réparé(s), ${compteurs.aJour} à jour, ${compteurs.refusees} refusée(s), ${compteurs.orphelinesDistantes} distante(s) uniquement${compteurs.matieresCreees > 0 ? `, ${compteurs.matieresCreees} matière(s) créée(s)` : ""}.`,
  );

  if (compteurs.refusees > 0) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Erreur sync:fiches : ${message}`);
  process.exitCode = 1;
});
