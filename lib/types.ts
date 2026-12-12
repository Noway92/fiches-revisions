export const ICONES_MATIERE = [
  "book",
  "calculator",
  "atom",
  "flask",
  "landmark",
  "globe",
  "code",
  "brain",
  "scale",
  "file-text",
  "compass",
  "sparkles",
] as const;

export type IconeMatiere = (typeof ICONES_MATIERE)[number];

export interface CouleurMatiere {
  hex: string;
  nom: string;
}

export const COULEURS_MATIERE: readonly CouleurMatiere[] = [
  { hex: "#6366f1", nom: "Indigo" },
  { hex: "#0ea5e9", nom: "Bleu ciel" },
  { hex: "#10b981", nom: "Émeraude" },
  { hex: "#f59e0b", nom: "Ambre" },
  { hex: "#f43f5e", nom: "Rose" },
  { hex: "#8b5cf6", nom: "Violet" },
  { hex: "#14b8a6", nom: "Turquoise" },
  { hex: "#ec4899", nom: "Magenta" },
  { hex: "#ea580c", nom: "Orange" },
  { hex: "#64748b", nom: "Ardoise" },
] as const;

export const COULEUR_MATIERE_DEFAUT = "#6366f1";
export const ICONE_MATIERE_DEFAUT: IconeMatiere = "book";

export interface Matiere {
  id: string;
  user_id: string;
  nom: string;
  slug: string;
  couleur: string;
  icone: IconeMatiere;
  ordre: number;
  cree_le: string;
}

// Projection légère pour la bibliothèque et la recherche : n'inclut jamais `contenu_md` ni `fts`.
export interface FicheListItem {
  id: string;
  user_id: string;
  matiere_id: string;
  titre: string;
  slug: string;
  resume: string;
  tags: string[];
  favori: boolean;
  cree_le: string;
  mis_a_jour_le: string;
}

export interface FicheDetail extends FicheListItem {
  contenu_md: string;
  source_hash: string | null;
}

export interface MatiereCreationInput {
  nom: string;
  slug: string;
  couleur: string;
  icone: IconeMatiere;
  ordre: number;
}

export interface MatiereModificationInput {
  nom?: string;
  slug?: string;
  couleur?: string;
  icone?: IconeMatiere;
  ordre?: number;
}

export interface FicheCreationInput {
  matiere_id: string;
  titre: string;
  slug: string;
  resume: string;
  contenu_md: string;
  tags: string[];
  favori: boolean;
}

export interface FicheModificationInput {
  matiere_id?: string;
  titre?: string;
  resume?: string;
  contenu_md?: string;
  tags?: string[];
  favori?: boolean;
}

export interface FiltresFiches {
  matiereId?: string;
  tag?: string;
  favori?: boolean;
  q?: string;
}
