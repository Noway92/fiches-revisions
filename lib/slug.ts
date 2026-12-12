const LONGUEUR_MAX_SLUG = 80;

// Génère un slug ASCII stable à partir d'un texte français (accents, ligatures et ponctuation).
export function slugifier(texte: string, fallback = "sans-titre"): string {
  const normalise = texte
    .replace(/[œŒ]/g, "oe")
    .replace(/[æÆ]/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, LONGUEUR_MAX_SLUG)
    .replace(/-+$/g, "");

  return normalise || fallback;
}
