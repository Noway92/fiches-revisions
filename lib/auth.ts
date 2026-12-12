import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { supabase } from "./supabase";

// Liste blanche : seules ces adresses peuvent accéder au site, même si Google les authentifie.
export function emailsAutorises(brut = process.env.EMAILS_AUTORISES ?? ""): string[] {
  return brut
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function emailAutorise(email: string | null | undefined, liste = emailsAutorises()): boolean {
  return !!email && liste.length > 0 && liste.includes(email.trim().toLowerCase());
}

export type RequireUserResult =
  | { ok: true; user: User; supabase: SupabaseClient }
  | { ok: false; status: 401 | 403; response: NextResponse };

// Défense-en-profondeur pour les routes /api/* : vérifie la session Supabase puis la liste blanche.
export async function requireUser(): Promise<RequireUserResult> {
  let db: SupabaseClient;
  try {
    db = await supabase();
  } catch {
    return {
      ok: false,
      status: 401,
      response: NextResponse.json({ erreur: "Non connecté." }, { status: 401 }),
    };
  }

  const { data, error } = await db.auth.getUser();
  if (error || !data.user) {
    return {
      ok: false,
      status: 401,
      response: NextResponse.json({ erreur: "Non connecté." }, { status: 401 }),
    };
  }

  if (!emailAutorise(data.user.email)) {
    return {
      ok: false,
      status: 403,
      response: NextResponse.json({ erreur: "Compte non autorisé." }, { status: 403 }),
    };
  }

  return { ok: true, user: data.user, supabase: db };
}
