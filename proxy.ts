import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { emailAutorise } from "./lib/auth";

function estRoutePublique(pathname: string): boolean {
  return pathname === "/connexion" || pathname === "/hors-ligne" || pathname.startsWith("/auth/");
}

function refuserRequete(request: NextRequest, email: string | null): NextResponse {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json(
      { erreur: email ? "Compte non autorisé." : "Non connecté." },
      { status: email ? 403 : 401 },
    );
  }
  const url = request.nextUrl.clone();
  url.pathname = "/connexion";
  url.search = email ? "?erreur=non-autorise" : "";
  return NextResponse.redirect(url);
}

// Toute page, tout schéma (/schemas/*) et toute route /api exige une session Google valide + liste blanche.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (estRoutePublique(pathname)) return NextResponse.next();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return refuserRequete(request, null);
  }

  let reponse = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(aEcrire) {
        aEcrire.forEach(({ name, value }) => request.cookies.set(name, value));
        reponse = NextResponse.next({ request });
        aEcrire.forEach(({ name, value, options }) => reponse.cookies.set(name, value, options));
      },
    },
  });

  try {
    const { data } = await supabase.auth.getClaims();
    const email = typeof data?.claims?.email === "string" ? data.claims.email : null;
    if (emailAutorise(email)) return reponse;
    return refuserRequete(request, email);
  } catch {
    return refuserRequete(request, null);
  }
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|apple-icon(?:/|$|\\.)|icones/|icon(?:/|$|\\.)|sw\\.js).*)",
  ],
};
