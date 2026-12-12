import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { ErreurConflit, ErreurIntrouvable } from "@/lib/db/erreurs";
import { creerFiche, listerFiches } from "@/lib/db/fiches";
import { estUuidValide, validerCreationFiche } from "@/lib/validation";

const LONGUEUR_MAX_RECHERCHE = 200;

export async function GET(request: Request) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const matiereId = searchParams.get("matiereId")?.trim() || undefined;
  if (matiereId && !estUuidValide(matiereId)) {
    return NextResponse.json({ erreur: "Identifiant de matière invalide." }, { status: 400 });
  }

  const qBrut = searchParams.get("q")?.trim() || undefined;
  const q = qBrut ? qBrut.slice(0, LONGUEUR_MAX_RECHERCHE) : undefined;
  const tag = searchParams.get("tag")?.trim().toLowerCase() || undefined;
  const favoriParam = searchParams.get("favori");
  const favori = favoriParam === "1" || favoriParam === "true" ? true : undefined;

  try {
    const fiches = await listerFiches(auth.supabase, { matiereId, q, tag, favori });
    return NextResponse.json({ fiches });
  } catch {
    return NextResponse.json(
      { erreur: "Impossible de charger les fiches." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  let corps: unknown;
  try {
    corps = await request.json();
  } catch {
    return NextResponse.json({ erreur: "JSON invalide." }, { status: 400 });
  }

  const validation = validerCreationFiche(corps);
  if (!validation.ok) {
    return NextResponse.json({ erreur: validation.erreur }, { status: 400 });
  }

  try {
    const fiche = await creerFiche(auth.supabase, validation.data);
    return NextResponse.json({ fiche }, { status: 201 });
  } catch (erreur) {
    if (erreur instanceof ErreurIntrouvable) {
      return NextResponse.json({ erreur: erreur.message }, { status: 404 });
    }
    if (erreur instanceof ErreurConflit) {
      return NextResponse.json({ erreur: erreur.message }, { status: 409 });
    }
    return NextResponse.json(
      { erreur: "Impossible de créer la fiche." },
      { status: 500 },
    );
  }
}
