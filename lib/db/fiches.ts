import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  FicheCreationInput,
  FicheDetail,
  FicheListItem,
  FicheModificationInput,
  FiltresFiches,
} from "../types";
import { codeErreurPostgres, ErreurConflit, ErreurIntrouvable } from "./erreurs";

// Ne jamais sélectionner `contenu_md` ni `fts` dans les requêtes de liste/recherche (poids minimal sur mobile).
export const FICHE_LIST_COLUMNS =
  "id, user_id, matiere_id, titre, slug, resume, tags, favori, cree_le, mis_a_jour_le";

export const FICHE_DETAIL_COLUMNS = `${FICHE_LIST_COLUMNS}, contenu_md, source_hash`;

const MAX_TENTATIVES_SLUG = 6;

function slugAvecSuffixe(base: string, tentative: number): string {
  if (tentative === 0) return base;
  const suffixe = `-${tentative + 1}`;
  return `${base.slice(0, 80 - suffixe.length).replace(/-+$/g, "")}${suffixe}`;
}

export async function listerFiches(
  db: SupabaseClient,
  filtres: FiltresFiches = {},
): Promise<FicheListItem[]> {
  let requete = db.from("rev_fiches").select(FICHE_LIST_COLUMNS);

  if (filtres.matiereId) {
    requete = requete.eq("matiere_id", filtres.matiereId);
  }
  if (filtres.favori) {
    requete = requete.eq("favori", true);
  }
  const tag = filtres.tag?.trim().toLowerCase();
  if (tag) {
    requete = requete.contains("tags", [tag]);
  }
  const q = filtres.q?.trim();
  if (q) {
    requete = requete.textSearch("fts", q, {
      type: "websearch",
      config: "french",
    });
  }

  const { data, error } = await requete
    .order("favori", { ascending: false })
    .order("mis_a_jour_le", { ascending: false });

  if (error) throw error;
  return (data ?? []) as FicheListItem[];
}

export async function obtenirFiche(
  db: SupabaseClient,
  id: string,
): Promise<FicheDetail | null> {
  const { data, error } = await db
    .from("rev_fiches")
    .select(FICHE_DETAIL_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;
  return (data as FicheDetail | null) ?? null;
}

export async function creerFiche(
  db: SupabaseClient,
  input: FicheCreationInput,
): Promise<FicheDetail> {
  for (let tentative = 0; tentative < MAX_TENTATIVES_SLUG; tentative += 1) {
    const slug = slugAvecSuffixe(input.slug, tentative);
    const { data, error } = await db
      .from("rev_fiches")
      .insert({
        matiere_id: input.matiere_id,
        titre: input.titre,
        slug,
        resume: input.resume,
        contenu_md: input.contenu_md,
        tags: input.tags,
        favori: input.favori,
      })
      .select(FICHE_DETAIL_COLUMNS)
      .single();

    if (!error) return data as FicheDetail;

    const code = codeErreurPostgres(error);
    if (code === "23505") continue;
    if (code === "23503") {
      throw new ErreurIntrouvable("Matière introuvable.");
    }
    throw error;
  }

  throw new ErreurConflit("Une fiche avec un titre similaire existe déjà dans cette matière.");
}

// Ne modifie jamais `source_hash` : préserve la détection 3-voies pour la synchro PC.
export async function modifierFiche(
  db: SupabaseClient,
  id: string,
  input: FicheModificationInput,
): Promise<FicheDetail | null> {
  const patch: FicheModificationInput = {};
  if (input.matiere_id !== undefined) patch.matiere_id = input.matiere_id;
  if (input.titre !== undefined) patch.titre = input.titre;
  if (input.resume !== undefined) patch.resume = input.resume;
  if (input.contenu_md !== undefined) patch.contenu_md = input.contenu_md;
  if (input.tags !== undefined) patch.tags = input.tags;
  if (input.favori !== undefined) patch.favori = input.favori;

  const { data, error } = await db
    .from("rev_fiches")
    .update(patch)
    .eq("id", id)
    .select(FICHE_DETAIL_COLUMNS)
    .maybeSingle();

  if (error) {
    const code = codeErreurPostgres(error);
    if (code === "23503") {
      throw new ErreurIntrouvable("Matière introuvable.");
    }
    if (code === "23505") {
      throw new ErreurConflit("Une fiche avec le même identifiant existe déjà dans cette matière.");
    }
    throw error;
  }

  return (data as FicheDetail | null) ?? null;
}

export async function supprimerFiche(db: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await db
    .from("rev_fiches")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) throw error;
  return data !== null;
}
