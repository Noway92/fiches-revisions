import { createHash } from "node:crypto";
import matter from "gray-matter";
import { slugifier } from "./slug";
import type { IconeMatiere } from "./types";
import { estCouleurHexValide, estIconeMatiereValide } from "./validation";

export interface PayloadCanoniqueFiche {
  titre: string;
  resume: string;
  tags: string[];
  contenu_md: string;
}

export interface FicheLocaleParsee extends PayloadCanoniqueFiche {
  relativePath: string;
  matiereSlug: string;
  ficheSlug: string;
  matiere: string;
  favori: boolean;
  couleur?: string;
  icone?: IconeMatiere;
}

export interface FicheAFormater {
  titre: string;
  matiere: string;
  resume?: string;
  tags?: string[];
  favori?: boolean;
  couleur?: string;
  icone?: IconeMatiere;
  contenu_md: string;
}

export type ActionPush =
  | "create"
  | "in-sync"
  | "repair-hash"
  | "push"
  | "mobile-newer"
  | "conflict";

export interface ContexteDecisionPush {
  localHash: string;
  remoteCurrentHash: string | null;
  sourceHash: string | null;
  existeDistant: boolean;
}

export type ActionPull =
  | "pull-new"
  | "in-sync"
  | "repair-hash"
  | "pull-update"
  | "local-ahead"
  | "conflict";

export interface ContexteDecisionPull {
  localHash: string | null;
  remoteCurrentHash: string;
  sourceHash: string | null;
  existeLocal: boolean;
}

export interface OptionsCliSync {
  dryRun: boolean;
  forceSlugs: string[];
  dir: string;
  help: boolean;
}

export function normaliserFinsDeLigne(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

export function normaliserTagsSync(tags: readonly string[]): string[] {
  const vus = new Set<string>();
  const resultat: string[] = [];

  for (const brut of tags) {
    if (typeof brut !== "string") continue;
    const nettoye = brut.trim().toLowerCase().replace(/\s+/g, " ");
    if (!nettoye || vus.has(nettoye)) continue;
    vus.add(nettoye);
    resultat.push(nettoye);
  }

  // Tri lexicographique ASCII/UTF-16 déterministe (indépendant de la locale système).
  return resultat.sort();
}

export function calculerHashCanonique(payload: PayloadCanoniqueFiche): string {
  const canonique = {
    titre: payload.titre.trim(),
    resume: normaliserFinsDeLigne(payload.resume).trim(),
    tags: normaliserTagsSync(payload.tags),
    contenu_md: normaliserFinsDeLigne(payload.contenu_md).trimEnd(),
  };

  return createHash("sha256").update(JSON.stringify(canonique), "utf8").digest("hex");
}

function humaniserSlug(slug: string): string {
  const propre = slug.replace(/[-_]+/g, " ").trim();
  if (!propre) return "Sans titre";
  return propre.charAt(0).toUpperCase() + propre.slice(1);
}

const REGEX_SLUG_SYNC = /^[a-z0-9][a-z0-9-]*$/;

export function estSlugSyncValide(slug: string): boolean {
  return REGEX_SLUG_SYNC.test(slug);
}

export function estFichierFicheSynchronisable(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith(".md") && !lower.endsWith(".remote.md") && !fileName.startsWith(".");
}

function extraireSlugsChemin(relativePath: string): {
  cheminNormalise: string;
  matiereSlug: string;
  ficheSlug: string;
} {
  const normalise = relativePath.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
  const segments = normalise.split("/").filter(Boolean);

  let dossierMatiere: string;
  let nomFichier: string;

  if (segments.length === 2) {
    [dossierMatiere, nomFichier] = segments;
  } else if (segments.length === 3 && segments[0].toLowerCase() === "fiches") {
    [, dossierMatiere, nomFichier] = segments;
  } else {
    throw new Error(
      `Chemin de fiche invalide "${relativePath}". Format attendu : fiches/<matiere-slug>/<fiche-slug>.md`,
    );
  }

  if (!estFichierFicheSynchronisable(nomFichier)) {
    throw new Error(
      `Nom de fichier non synchronisable "${relativePath}". Un fichier .md (hors *.remote.md) est attendu.`,
    );
  }

  const baseSansExt = nomFichier.slice(0, -3);
  const matiereSlug = slugifier(dossierMatiere, "matiere");
  const ficheSlug = slugifier(baseSansExt, "fiche");

  return {
    cheminNormalise: `${matiereSlug}/${ficheSlug}.md`,
    matiereSlug,
    ficheSlug,
  };
}

function extraireTagsFrontmatter(brut: unknown): string[] {
  if (Array.isArray(brut)) {
    const chaines = brut.filter((item): item is string => typeof item === "string");
    return normaliserTagsSync(chaines);
  }
  if (typeof brut === "string" && brut.trim().length > 0) {
    return normaliserTagsSync(brut.split(","));
  }
  return [];
}

export function parserFichierFiche(rawContent: string, relativePath: string): FicheLocaleParsee {
  const { cheminNormalise, matiereSlug, ficheSlug } = extraireSlugsChemin(relativePath);
  const contenuLf = normaliserFinsDeLigne(rawContent);
  const parsed = matter(contenuLf);
  const data = (parsed.data ?? {}) as Record<string, unknown>;

  const titre =
    typeof data.titre === "string" && data.titre.trim().length > 0
      ? data.titre.trim()
      : humaniserSlug(ficheSlug);

  const matiere =
    typeof data.matiere === "string" && data.matiere.trim().length > 0
      ? data.matiere.trim()
      : humaniserSlug(matiereSlug);

  const resume =
    typeof data.resume === "string" ? normaliserFinsDeLigne(data.resume).trim() : "";

  const tags = extraireTagsFrontmatter(data.tags);
  const favori = typeof data.favori === "boolean" ? data.favori : false;

  const couleur = estCouleurHexValide(data.couleur)
    ? data.couleur.trim().toLowerCase()
    : undefined;

  const icone = estIconeMatiereValide(data.icone) ? data.icone : undefined;

  // Retire uniquement l'unique saut de ligne séparateur éventuel après la fermeture `---`
  // afin de garantir un aller-retour parfait entre parserFichierFiche et formaterFichierFiche.
  const contenu_md = normaliserFinsDeLigne(parsed.content).replace(/^\n/, "").trimEnd();

  return {
    relativePath: cheminNormalise,
    matiereSlug,
    ficheSlug,
    titre,
    matiere,
    resume,
    tags,
    favori,
    couleur,
    icone,
    contenu_md,
  };
}

export function formaterFichierFiche(fiche: FicheAFormater): string {
  const frontmatter: Record<string, unknown> = {
    titre: fiche.titre.trim(),
    matiere: fiche.matiere.trim(),
    resume: normaliserFinsDeLigne(fiche.resume ?? "").trim(),
    tags: normaliserTagsSync(fiche.tags ?? []),
  };

  if (typeof fiche.favori === "boolean") {
    frontmatter.favori = fiche.favori;
  }
  if (fiche.couleur && estCouleurHexValide(fiche.couleur)) {
    frontmatter.couleur = fiche.couleur.trim().toLowerCase();
  }
  if (fiche.icone && estIconeMatiereValide(fiche.icone)) {
    frontmatter.icone = fiche.icone;
  }

  const blocYaml = normaliserFinsDeLigne(matter.stringify("", frontmatter)).trimEnd();
  const corps = normaliserFinsDeLigne(fiche.contenu_md).trimEnd();

  if (!corps) {
    return `${blocYaml}\n`;
  }

  return `${blocYaml}\n\n${corps}\n`;
}

export function deciderActionPush(ctx: ContexteDecisionPush): ActionPush {
  if (!ctx.existeDistant || ctx.remoteCurrentHash === null) {
    return "create";
  }

  if (ctx.localHash === ctx.remoteCurrentHash) {
    return ctx.sourceHash === ctx.localHash ? "in-sync" : "repair-hash";
  }

  if (ctx.sourceHash === null) {
    return "conflict";
  }

  if (ctx.remoteCurrentHash === ctx.sourceHash && ctx.localHash !== ctx.sourceHash) {
    return "push";
  }

  if (ctx.remoteCurrentHash !== ctx.sourceHash && ctx.localHash === ctx.sourceHash) {
    return "mobile-newer";
  }

  return "conflict";
}

export function deciderActionPull(ctx: ContexteDecisionPull): ActionPull {
  if (!ctx.existeLocal || ctx.localHash === null) {
    return "pull-new";
  }

  if (ctx.localHash === ctx.remoteCurrentHash) {
    return ctx.sourceHash === ctx.remoteCurrentHash ? "in-sync" : "repair-hash";
  }

  if (ctx.sourceHash !== null && ctx.remoteCurrentHash === ctx.sourceHash) {
    return "local-ahead";
  }

  if (ctx.sourceHash !== null && ctx.localHash === ctx.sourceHash) {
    return "pull-update";
  }

  return "conflict";
}

function normaliserCibleForce(brut: string): string {
  return brut
    .trim()
    .replace(/\\/g, "/")
    .replace(/^fiches\//i, "")
    .replace(/\.md$/i, "")
    .toLowerCase();
}

export function correspondForceSlug(
  forceSlugs: readonly string[],
  matiereSlug: string,
  ficheSlug: string,
): boolean {
  const cleComplete = `${matiereSlug}/${ficheSlug}`.toLowerCase();
  const slugSeul = ficheSlug.toLowerCase();

  return forceSlugs.some((entree) => {
    const cible = normaliserCibleForce(entree);
    return cible === slugSeul || cible === cleComplete;
  });
}

export function parseSyncArgs(argv: readonly string[]): OptionsCliSync {
  let dryRun = false;
  let dir = "fiches";
  let help = false;
  const forceSlugs: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      help = true;
      continue;
    }

    if (arg === "--force") {
      const suivant = argv[i + 1];
      if (!suivant || suivant.startsWith("-")) {
        throw new Error('Option "--force" incomplète : précisez un slug (<fiche-slug> ou <matiere-slug>/<fiche-slug>).');
      }
      forceSlugs.push(...suivant.split(",").map((s) => s.trim()).filter(Boolean));
      i += 1;
      continue;
    }

    if (arg.startsWith("--force=")) {
      const valeur = arg.slice("--force=".length).trim();
      if (!valeur) {
        throw new Error('Option "--force=" vide : précisez un slug.');
      }
      forceSlugs.push(...valeur.split(",").map((s) => s.trim()).filter(Boolean));
      continue;
    }

    if (arg === "--dir") {
      const suivant = argv[i + 1];
      if (!suivant || suivant.startsWith("-")) {
        throw new Error('Option "--dir" incomplète : précisez un dossier.');
      }
      dir = suivant;
      i += 1;
      continue;
    }

    if (arg.startsWith("--dir=")) {
      const valeur = arg.slice("--dir=".length).trim();
      if (!valeur) {
        throw new Error('Option "--dir=" vide : précisez un dossier.');
      }
      dir = valeur;
      continue;
    }

    throw new Error(`Option inconnue : "${arg}". Utilisez --help pour voir les options disponibles.`);
  }

  return { dryRun, forceSlugs, dir, help };
}
