import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { ErreurConflit, ErreurIntrouvable } from "@/lib/db/erreurs";
import { modifierFiche, obtenirFiche, supprimerFiche } from "@/lib/db/fiches";
import { estUuidValide, validerModificationFiche } from "@/lib/validation";

interface ContexteRoute {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, contexte: ContexteRoute) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const { id } = await contexte.params;
  if (!estUuidValide(id)) {
    return NextResponse.json({ erreur: "Identifiant de fiche invalide." }, { status: 400 });
  }

  try {
    const fiche = await obtenirFiche(auth.supabase, id);
    if (!fiche) {
      return NextResponse.json({ erreur: "Fiche introuvable." }, { status: 404 });
    }
    return NextResponse.json({ fiche });
  } catch {
    return NextResponse.json(
      { erreur: "Impossible de charger la fiche." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request, contexte: ContexteRoute) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const { id } = await contexte.params;
  if (!estUuidValide(id)) {
    return NextResponse.json({ erreur: "Identifiant de fiche invalide." }, { status: 400 });
  }

  let corps: unknown;
  try {
    corps = await request.json();
  } catch {
    return NextResponse.json({ erreur: "JSON invalide." }, { status: 400 });
  }

  const validation = validerModificationFiche(corps);
  if (!validation.ok) {
    return NextResponse.json({ erreur: validation.erreur }, { status: 400 });
  }

  try {
    const fiche = await modifierFiche(auth.supabase, id, validation.data);
    if (!fiche) {
      return NextResponse.json({ erreur: "Fiche introuvable." }, { status: 404 });
    }
    return NextResponse.json({ fiche });
  } catch (erreur) {
    if (erreur instanceof ErreurIntrouvable) {
      return NextResponse.json({ erreur: erreur.message }, { status: 404 });
    }
    if (erreur instanceof ErreurConflit) {
      return NextResponse.json({ erreur: erreur.message }, { status: 409 });
    }
    return NextResponse.json(
      { erreur: "Impossible de modifier la fiche." },
      { status: 500 },
    );
  }
}

export async function DELETE(_request: Request, contexte: ContexteRoute) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const { id } = await contexte.params;
  if (!estUuidValide(id)) {
    return NextResponse.json({ erreur: "Identifiant de fiche invalide." }, { status: 400 });
  }

  try {
    const supprimee = await supprimerFiche(auth.supabase, id);
    if (!supprimee) {
      return NextResponse.json({ erreur: "Fiche introuvable." }, { status: 404 });
    }
    return NextResponse.json({ supprimee: true });
  } catch {
    return NextResponse.json(
      { erreur: "Impossible de supprimer la fiche." },
      { status: 500 },
    );
  }
}
