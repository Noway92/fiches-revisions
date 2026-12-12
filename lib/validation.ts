import { slugifier } from "./slug";
import {
  COULEUR_MATIERE_DEFAUT,
  ICONE_MATIERE_DEFAUT,
  ICONES_MATIERE,
  type FicheCreationInput,
  type FicheModificationInput,
  type IconeMatiere,
  type MatiereCreationInput,
  type MatiereModificationInput,
} from "./types";

const REGEX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REGEX_HEX = /^#[0-9a-f]{6}$/i;

const LONGUEUR_MAX_NOM_MATIERE = 80;
const LONGUEUR_MAX_TITRE_FICHE = 160;
const LONGUEUR_MAX_RESUME_FICHE = 400;
const LONGUEUR_MAX_CONTENU_MD = 500_000;
const MAX_TAGS = 12;
const LONGUEUR_MAX_TAG = 32;
const ORDRE_MIN = -10_000;
const ORDRE_MAX = 10_000;

export type ResultatValidation<T> =
  | { ok: true; data: T }
  | { ok: false; erreur: string };

function estObjetSimple(valeur: unknown): valeur is Record<string, unknown> {
  return typeof valeur === "object" && valeur !== null && !Array.isArray(valeur);
}

export function estUuidValide(valeur: unknown): valeur is string {
  return typeof valeur === "string" && REGEX_UUID.test(valeur);
}

export function estCouleurHexValide(valeur: unknown): valeur is string {
  return typeof valeur === "string" && REGEX_HEX.test(valeur.trim());
}

export function estIconeMatiereValide(valeur: unknown): valeur is IconeMatiere {
  return typeof valeur === "string" && (ICONES_MATIERE as readonly string[]).includes(valeur);
}

export function normaliserTags(brut: unknown): ResultatValidation<string[]> {
  if (!Array.isArray(brut)) {
    return { ok: false, erreur: "Les tags doivent être une liste de textes." };
  }

  const vus = new Set<string>();
  const resultat: string[] = [];

  for (const item of brut) {
    if (typeof item !== "string") {
      return { ok: false, erreur: "Chaque tag doit être une chaîne de caractères." };
    }
    const nettoye = item.trim().toLowerCase().replace(/\s+/g, " ");
    if (!nettoye) continue;
    if (nettoye.length > LONGUEUR_MAX_TAG) {
      return {
        ok: false,
        erreur: `Un tag ne peut pas dépasser ${LONGUEUR_MAX_TAG} caractères.`,
      };
    }
    if (!vus.has(nettoye)) {
      vus.add(nettoye);
      resultat.push(nettoye);
    }
    if (resultat.length > MAX_TAGS) {
      return {
        ok: false,
        erreur: `Maximum ${MAX_TAGS} tags par fiche.`,
      };
    }
  }

  return { ok: true, data: resultat };
}

function validerNomMatiere(valeur: unknown): ResultatValidation<string> {
  if (typeof valeur !== "string") {
    return { ok: false, erreur: "Le nom de la matière est requis." };
  }
  const nom = valeur.trim();
  if (nom.length < 1 || nom.length > LONGUEUR_MAX_NOM_MATIERE) {
    return {
      ok: false,
      erreur: `Le nom de la matière doit contenir entre 1 et ${LONGUEUR_MAX_NOM_MATIERE} caractères.`,
    };
  }
  return { ok: true, data: nom };
}

function validerOrdre(valeur: unknown): ResultatValidation<number> {
  if (
    typeof valeur !== "number" ||
    !Number.isInteger(valeur) ||
    valeur < ORDRE_MIN ||
    valeur > ORDRE_MAX
  ) {
    return {
      ok: false,
      erreur: "L'ordre doit être un entier valide.",
    };
  }
  return { ok: true, data: valeur };
}

export function validerCreationMatiere(brut: unknown): ResultatValidation<MatiereCreationInput> {
  if (!estObjetSimple(brut)) {
    return { ok: false, erreur: "Corps de requête invalide." };
  }

  const nomRes = validerNomMatiere(brut.nom);
  if (!nomRes.ok) return nomRes;

  let couleur = COULEUR_MATIERE_DEFAUT;
  if (brut.couleur !== undefined) {
    if (!estCouleurHexValide(brut.couleur)) {
      return { ok: false, erreur: "Couleur hexadécimale invalide (#rrggbb attendu)." };
    }
    couleur = brut.couleur.trim().toLowerCase();
  }

  let icone: IconeMatiere = ICONE_MATIERE_DEFAUT;
  if (brut.icone !== undefined) {
    if (!estIconeMatiereValide(brut.icone)) {
      return { ok: false, erreur: "Icône de matière invalide." };
    }
    icone = brut.icone;
  }

  let ordre = 0;
  if (brut.ordre !== undefined) {
    const ordreRes = validerOrdre(brut.ordre);
    if (!ordreRes.ok) return ordreRes;
    ordre = ordreRes.data;
  }

  return {
    ok: true,
    data: {
      nom: nomRes.data,
      slug: slugifier(nomRes.data, "matiere"),
      couleur,
      icone,
      ordre,
    },
  };
}

export function validerModificationMatiere(
  brut: unknown,
): ResultatValidation<MatiereModificationInput> {
  if (!estObjetSimple(brut)) {
    return { ok: false, erreur: "Corps de requête invalide." };
  }

  const patch: MatiereModificationInput = {};

  if (brut.nom !== undefined) {
    const nomRes = validerNomMatiere(brut.nom);
    if (!nomRes.ok) return nomRes;
    patch.nom = nomRes.data;
    patch.slug = slugifier(nomRes.data, "matiere");
  }

  if (brut.couleur !== undefined) {
    if (!estCouleurHexValide(brut.couleur)) {
      return { ok: false, erreur: "Couleur hexadécimale invalide (#rrggbb attendu)." };
    }
    patch.couleur = brut.couleur.trim().toLowerCase();
  }

  if (brut.icone !== undefined) {
    if (!estIconeMatiereValide(brut.icone)) {
      return { ok: false, erreur: "Icône de matière invalide." };
    }
    patch.icone = brut.icone;
  }

  if (brut.ordre !== undefined) {
    const ordreRes = validerOrdre(brut.ordre);
    if (!ordreRes.ok) return ordreRes;
    patch.ordre = ordreRes.data;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, erreur: "Aucun champ modifiable fourni." };
  }

  return { ok: true, data: patch };
}

function validerTitreFiche(valeur: unknown): ResultatValidation<string> {
  if (typeof valeur !== "string") {
    return { ok: false, erreur: "Le titre de la fiche est requis." };
  }
  const titre = valeur.trim();
  if (titre.length < 1 || titre.length > LONGUEUR_MAX_TITRE_FICHE) {
    return {
      ok: false,
      erreur: `Le titre doit contenir entre 1 et ${LONGUEUR_MAX_TITRE_FICHE} caractères.`,
    };
  }
  return { ok: true, data: titre };
}

function validerResumeFiche(valeur: unknown): ResultatValidation<string> {
  if (typeof valeur !== "string") {
    return { ok: false, erreur: "Le résumé doit être une chaîne de caractères." };
  }
  const resume = valeur.trim();
  if (resume.length > LONGUEUR_MAX_RESUME_FICHE) {
    return {
      ok: false,
      erreur: `Le résumé ne peut pas dépasser ${LONGUEUR_MAX_RESUME_FICHE} caractères.`,
    };
  }
  return { ok: true, data: resume };
}

function validerContenuMd(valeur: unknown): ResultatValidation<string> {
  if (typeof valeur !== "string") {
    return { ok: false, erreur: "Le contenu Markdown doit être une chaîne de caractères." };
  }
  if (valeur.length > LONGUEUR_MAX_CONTENU_MD) {
    return { ok: false, erreur: "Le contenu de la fiche est trop volumineux." };
  }
  return { ok: true, data: valeur };
}

export function validerChampsFiche(brut: {
  titre: unknown;
  resume: unknown;
  tags: unknown;
  contenu_md: unknown;
}): ResultatValidation<{
  titre: string;
  resume: string;
  tags: string[];
  contenu_md: string;
}> {
  const titreRes = validerTitreFiche(brut.titre);
  if (!titreRes.ok) return titreRes;

  const resumeRes = validerResumeFiche(brut.resume);
  if (!resumeRes.ok) return resumeRes;

  const tagsRes = normaliserTags(brut.tags);
  if (!tagsRes.ok) return tagsRes;

  const contenuRes = validerContenuMd(brut.contenu_md);
  if (!contenuRes.ok) return contenuRes;

  return {
    ok: true,
    data: {
      titre: titreRes.data,
      resume: resumeRes.data,
      tags: tagsRes.data,
      contenu_md: contenuRes.data,
    },
  };
}

export function validerCreationFiche(brut: unknown): ResultatValidation<FicheCreationInput> {
  if (!estObjetSimple(brut)) {
    return { ok: false, erreur: "Corps de requête invalide." };
  }

  if (!estUuidValide(brut.matiere_id)) {
    return { ok: false, erreur: "Identifiant de matière invalide." };
  }

  const titreRes = validerTitreFiche(brut.titre);
  if (!titreRes.ok) return titreRes;

  let resume = "";
  if (brut.resume !== undefined) {
    const resumeRes = validerResumeFiche(brut.resume);
    if (!resumeRes.ok) return resumeRes;
    resume = resumeRes.data;
  }

  let contenu_md = "";
  if (brut.contenu_md !== undefined) {
    const contenuRes = validerContenuMd(brut.contenu_md);
    if (!contenuRes.ok) return contenuRes;
    contenu_md = contenuRes.data;
  }

  let tags: string[] = [];
  if (brut.tags !== undefined) {
    const tagsRes = normaliserTags(brut.tags);
    if (!tagsRes.ok) return tagsRes;
    tags = tagsRes.data;
  }

  let favori = false;
  if (brut.favori !== undefined) {
    if (typeof brut.favori !== "boolean") {
      return { ok: false, erreur: "Le champ favori doit être un booléen." };
    }
    favori = brut.favori;
  }

  // Liste blanche stricte : n'accepte jamais source_hash, user_id, id ou fts.
  return {
    ok: true,
    data: {
      matiere_id: brut.matiere_id,
      titre: titreRes.data,
      slug: slugifier(titreRes.data, "fiche"),
      resume,
      contenu_md,
      tags,
      favori,
    },
  };
}

// Liste blanche stricte pour PATCH : ignore source_hash, user_id, id, fts et timestamps.
export function validerModificationFiche(
  brut: unknown,
): ResultatValidation<FicheModificationInput> {
  if (!estObjetSimple(brut)) {
    return { ok: false, erreur: "Corps de requête invalide." };
  }

  const patch: FicheModificationInput = {};

  if (brut.matiere_id !== undefined) {
    if (!estUuidValide(brut.matiere_id)) {
      return { ok: false, erreur: "Identifiant de matière invalide." };
    }
    patch.matiere_id = brut.matiere_id;
  }

  if (brut.titre !== undefined) {
    const titreRes = validerTitreFiche(brut.titre);
    if (!titreRes.ok) return titreRes;
    patch.titre = titreRes.data;
  }

  if (brut.resume !== undefined) {
    const resumeRes = validerResumeFiche(brut.resume);
    if (!resumeRes.ok) return resumeRes;
    patch.resume = resumeRes.data;
  }

  if (brut.contenu_md !== undefined) {
    const contenuRes = validerContenuMd(brut.contenu_md);
    if (!contenuRes.ok) return contenuRes;
    patch.contenu_md = contenuRes.data;
  }

  if (brut.tags !== undefined) {
    const tagsRes = normaliserTags(brut.tags);
    if (!tagsRes.ok) return tagsRes;
    patch.tags = tagsRes.data;
  }

  if (brut.favori !== undefined) {
    if (typeof brut.favori !== "boolean") {
      return { ok: false, erreur: "Le champ favori doit être un booléen." };
    }
    patch.favori = brut.favori;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, erreur: "Aucun champ modifiable fourni." };
  }

  return { ok: true, data: patch };
}
