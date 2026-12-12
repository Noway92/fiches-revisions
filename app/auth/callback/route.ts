import { NextResponse, type NextRequest } from "next/server";
import { emailAutorise } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

// Retour de Google (via Supabase) : échange le code contre une session, puis vérifie la liste blanche.
export async function GET(requete: NextRequest) {
  const { origin, searchParams } = new URL(requete.url);
  const code = searchParams.get("code");
  if (!code) return NextResponse.redirect(`${origin}/connexion?erreur=echec`);

  try {
    const db = await supabase();
    const { data, error } = await db.auth.exchangeCodeForSession(code);
    if (error || !data.user) {
      return NextResponse.redirect(`${origin}/connexion?erreur=echec`);
    }
    if (!emailAutorise(data.user.email)) {
      await db.auth.signOut();
      return NextResponse.redirect(`${origin}/connexion?erreur=non-autorise`);
    }
    return NextResponse.redirect(`${origin}/`);
  } catch {
    return NextResponse.redirect(`${origin}/connexion?erreur=echec`);
  }
}
