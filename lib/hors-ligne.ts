import type { MarkdownSegment, TocHeading } from "./markdown";
import type { FicheListItem, Matiere } from "./types";

export interface FicheHorsLigne extends FicheListItem {
  segments: MarkdownSegment[];
  headings: TocHeading[];
  texteRecherche: string;
}

export interface SnapshotHorsLigne {
  schemaVersion: 1;
  version: string;
  synchroniseLe: string;
  matieres: Matiere[];
  fiches: FicheHorsLigne[];
}

export interface FiltresHorsLigne {
  matiereId?: string | null;
  favoriSeulement?: boolean;
  tag?: string | null;
  q?: string;
}

const REGEX_FICHE_PATH =
  /^\/fiches\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;

const MAX_TEXTE_RECHERCHE = 12_000;

export function normaliserPourRecherche(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function extraireTexteRecherche(markdown: string): string {
  const sansFences = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/::schema\[[^\]]+\]/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~$|]/g, " ");

  return normaliserPourRecherche(sansFences).slice(0, MAX_TEXTE_RECHERCHE);
}

// Signature déterministe légère calculée uniquement depuis les métadonnées (évite de relire/rendre contenu_md si rien n'a changé).
export function calculerVersionSnapshot(
  matieres: ReadonlyArray<Pick<Matiere, "id" | "nom" | "couleur" | "icone" | "ordre">>,
  fiches: ReadonlyArray<
    Pick<
      FicheListItem,
      "id" | "matiere_id" | "titre" | "resume" | "tags" | "favori" | "mis_a_jour_le"
    >
  >,
): string {
  const mTries = [...matieres]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((m) => `${m.id}|${m.nom}|${m.couleur}|${m.icone}|${m.ordre}`);
  const fTries = [...fiches]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(
      (f) =>
        `${f.id}|${f.matiere_id}|${f.titre}|${f.resume}|${f.tags.join(",")}|${f.favori ? "1" : "0"}|${f.mis_a_jour_le}`,
    );

  const source = `v1\nM:${mTries.join(";")}\nF:${fTries.join(";")}`;
  // FNV-1a 64-bit (BigInt) isomorphe navigateur/Node pour éviter d'importer node:crypto côté client.
  let hash = BigInt("0xcbf29ce484222325");
  const prime = BigInt("0x100000001b3");
  const mask = BigInt("0xffffffffffffffff");
  for (let i = 0; i < source.length; i += 1) {
    hash ^= BigInt(source.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return `v1-${matieres.length}-${fiches.length}-${hash.toString(16).padStart(16, "0")}`;
}

export function extraireFicheIdDepuisPathname(pathname: string): string | null {
  const match = REGEX_FICHE_PATH.exec(pathname);
  return match ? match[1] : null;
}

export function filtrerFichesHorsLigne(
  fiches: ReadonlyArray<FicheHorsLigne>,
  filtres: FiltresHorsLigne,
): FicheHorsLigne[] {
  const qNorm = filtres.q ? normaliserPourRecherche(filtres.q) : "";
  const termes = qNorm ? qNorm.split(" ").filter(Boolean) : [];
  const tagCible = filtres.tag?.trim().toLowerCase() || "";

  return fiches.filter((fiche) => {
    if (filtres.matiereId && fiche.matiere_id !== filtres.matiereId) {
      return false;
    }
    if (filtres.favoriSeulement && !fiche.favori) {
      return false;
    }
    if (tagCible && !fiche.tags.some((t) => t.toLowerCase() === tagCible)) {
      return false;
    }
    if (termes.length > 0) {
      const meule = `${normaliserPourRecherche(fiche.titre)} ${normaliserPourRecherche(fiche.resume)} ${normaliserPourRecherche(fiche.tags.join(" "))} ${fiche.texteRecherche}`;
      return termes.every((terme) => meule.includes(terme));
    }
    return true;
  });
}
