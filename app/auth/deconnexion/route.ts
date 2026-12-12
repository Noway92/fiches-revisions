import { NextResponse, type NextRequest } from "next/server";
import { supabase } from "@/lib/supabase";

export async function POST(requete: NextRequest) {
  try {
    const db = await supabase();
    await db.auth.signOut();
  } catch {
    // Redirige proprement même si la configuration locale est absente.
  }
  return NextResponse.redirect(new URL("/connexion", requete.url), 303);
}
