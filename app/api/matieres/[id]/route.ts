import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { ErreurConflit } from "@/lib/db/erreurs";
import { modifierMatiere, supprimerMatiere } from "@/lib/db/matieres";
import { estUuidValide, validerModificationMatiere } from "@/lib/validation";

interface ContexteRoute {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, contexte: ContexteRoute) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const { id } = await contexte.params;
  if (!estUuidValide(id)) {
    return NextResponse.json({ erreur: "Identifiant de matière invalide." }, { status: 400 });
  }

  let corps: unknown;
  try {
    corps = await request.json();
  } catch {
    return NextResponse.json({ erreur: "JSON invalide." }, { status: 400 });
  }

  const validation = validerModificationMatiere(corps);
  if (!validation.ok) {
    return NextResponse.json({ erreur: validation.erreur }, { status: 400 });
  }

  try {
    const matiere = await modifierMatiere(auth.supabase, id, validation.data);
    if (!matiere) {
      return NextResponse.json({ erreur: "Matière introuvable." }, { status: 404 });
    }
    return NextResponse.json({ matiere });
  } catch (erreur) {
    if (erreur instanceof ErreurConflit) {
      return NextResponse.json({ erreur: erreur.message }, { status: 409 });
    }
    return NextResponse.json(
      { erreur: "Impossible de modifier la matière." },
      { status: 500 },
    );
  }
}

export async function DELETE(_request: Request, contexte: ContexteRoute) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const { id } = await contexte.params;
  if (!estUuidValide(id)) {
    return NextResponse.json({ erreur: "Identifiant de matière invalide." }, { status: 400 });
  }

  try {
    const supprimee = await supprimerMatiere(auth.supabase, id);
    if (!supprimee) {
      return NextResponse.json({ erreur: "Matière introuvable." }, { status: 404 });
    }
    return NextResponse.json({ supprimee: true });
  } catch (erreur) {
    if (erreur instanceof ErreurConflit) {
      return NextResponse.json({ erreur: erreur.message }, { status: 409 });
    }
    return NextResponse.json(
      { erreur: "Impossible de supprimer la matière." },
      { status: 500 },
    );
  }
}
