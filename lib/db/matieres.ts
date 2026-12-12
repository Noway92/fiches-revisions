import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Matiere,
  MatiereCreationInput,
  MatiereModificationInput,
} from "../types";
import { codeErreurPostgres, ErreurConflit } from "./erreurs";

const MATIERE_COLUMNS = "id, user_id, nom, slug, couleur, icone, ordre, cree_le";
const MAX_TENTATIVES_SLUG = 6;

function slugAvecSuffixe(base: string, tentative: number): string {
  if (tentative === 0) return base;
  const suffixe = `-${tentative + 1}`;
  return `${base.slice(0, 80 - suffixe.length).replace(/-+$/g, "")}${suffixe}`;
}

export async function listerMatieres(db: SupabaseClient): Promise<Matiere[]> {
  const { data, error } = await db
    .from("rev_matieres")
    .select(MATIERE_COLUMNS)
    .order("ordre", { ascending: true })
    .order("nom", { ascending: true });

  if (error) throw error;
  return (data ?? []) as Matiere[];
}

export async function creerMatiere(
  db: SupabaseClient,
  input: MatiereCreationInput,
): Promise<Matiere> {
  for (let tentative = 0; tentative < MAX_TENTATIVES_SLUG; tentative += 1) {
    const slug = slugAvecSuffixe(input.slug, tentative);
    const { data, error } = await db
      .from("rev_matieres")
      .insert({
        nom: input.nom,
        slug,
        couleur: input.couleur,
        icone: input.icone,
        ordre: input.ordre,
      })
      .select(MATIERE_COLUMNS)
      .single();

    if (!error) return data as Matiere;
    if (codeErreurPostgres(error) === "23505") continue;
    throw error;
  }

  throw new ErreurConflit("Une matière avec un nom similaire existe déjà.");
}

export async function modifierMatiere(
  db: SupabaseClient,
  id: string,
  input: MatiereModificationInput,
): Promise<Matiere | null> {
  const basePatch: MatiereModificationInput = {};
  if (input.nom !== undefined) basePatch.nom = input.nom;
  if (input.couleur !== undefined) basePatch.couleur = input.couleur;
  if (input.icone !== undefined) basePatch.icone = input.icone;
  if (input.ordre !== undefined) basePatch.ordre = input.ordre;

  const tentatives = input.slug !== undefined ? MAX_TENTATIVES_SLUG : 1;

  for (let tentative = 0; tentative < tentatives; tentative += 1) {
    const patch: MatiereModificationInput = { ...basePatch };
    if (input.slug !== undefined) {
      patch.slug = slugAvecSuffixe(input.slug, tentative);
    }

    const { data, error } = await db
      .from("rev_matieres")
      .update(patch)
      .eq("id", id)
      .select(MATIERE_COLUMNS)
      .maybeSingle();

    if (!error) return (data as Matiere | null) ?? null;
    if (codeErreurPostgres(error) === "23505" && input.slug !== undefined) continue;
    if (codeErreurPostgres(error) === "23505") {
      throw new ErreurConflit("Une matière avec ce nom existe déjà.");
    }
    throw error;
  }

  throw new ErreurConflit("Une matière avec ce nom existe déjà.");
}

export async function supprimerMatiere(db: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await db
    .from("rev_matieres")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (codeErreurPostgres(error) === "23503") {
      throw new ErreurConflit(
        "Impossible de supprimer cette matière : elle contient encore des fiches.",
      );
    }
    throw error;
  }

  return data !== null;
}
