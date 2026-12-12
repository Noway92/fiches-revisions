import { existsSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config as loadEnv } from "dotenv";
import type { FicheDetail, Matiere } from "../lib/types";

export interface ContexteSupabaseSync {
  supabase: SupabaseClient;
  userId: string;
  userEmail: string;
}

export function chargerEnvLocal(cwd = process.cwd()): void {
  const envLocal = path.join(cwd, ".env.local");
  const envDefault = path.join(cwd, ".env");

  if (existsSync(envLocal)) {
    loadEnv({ path: envLocal, quiet: true });
  }
  if (existsSync(envDefault)) {
    loadEnv({ path: envDefault, quiet: true });
  }
}

export async function creerContexteSupabaseSync(
  cwd = process.cwd(),
): Promise<ContexteSupabaseSync> {
  chargerEnvLocal(cwd);

  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || process.env.SUPABASE_URL?.trim() || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  const userEmail = process.env.SYNC_USER_EMAIL?.trim().toLowerCase() || "";

  const manquantes: string[] = [];
  if (!url) manquantes.push("NEXT_PUBLIC_SUPABASE_URL (ou SUPABASE_URL)");
  if (!serviceRoleKey) manquantes.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!userEmail) manquantes.push("SYNC_USER_EMAIL");

  if (manquantes.length > 0) {
    throw new Error(
      `Variables d'environnement manquantes dans .env.local : ${manquantes.join(", ")}.`,
    );
  }

  const supabase = createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const userId = await resoudreUserIdParEmail(supabase, userEmail);

  return { supabase, userId, userEmail };
}

async function resoudreUserIdParEmail(
  supabase: SupabaseClient,
  emailCible: string,
): Promise<string> {
  const PER_PAGE = 200;

  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: PER_PAGE,
    });

    if (error) {
      throw new Error(`Impossible de lister les utilisateurs Supabase : ${error.message}`);
    }

    const utilisateur = data.users.find(
      (user) => user.email?.trim().toLowerCase() === emailCible,
    );

    if (utilisateur) {
      return utilisateur.id;
    }

    if (data.users.length < PER_PAGE) {
      break;
    }
  }

  throw new Error(
    `Aucun utilisateur Supabase trouvé pour SYNC_USER_EMAIL="${emailCible}". Connectez-vous d'abord une fois sur l'application avec Google.`,
  );
}

export async function chargerMatieresUtilisateur(
  supabase: SupabaseClient,
  userId: string,
): Promise<Matiere[]> {
  const { data, error } = await supabase
    .from("rev_matieres")
    .select("id, user_id, nom, slug, couleur, icone, ordre, cree_le")
    .eq("user_id", userId)
    .order("ordre", { ascending: true })
    .order("nom", { ascending: true });

  if (error) {
    throw new Error(`Erreur lecture rev_matieres : ${error.message}`);
  }

  return (data ?? []) as Matiere[];
}

export async function chargerFichesUtilisateur(
  supabase: SupabaseClient,
  userId: string,
): Promise<FicheDetail[]> {
  const { data, error } = await supabase
    .from("rev_fiches")
    .select(
      "id, user_id, matiere_id, titre, slug, resume, contenu_md, tags, favori, source_hash, cree_le, mis_a_jour_le",
    )
    .eq("user_id", userId)
    .order("slug", { ascending: true });

  if (error) {
    throw new Error(`Erreur lecture rev_fiches : ${error.message}`);
  }

  return (data ?? []) as FicheDetail[];
}
