import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { ErreurConflit } from "@/lib/db/erreurs";
import { creerMatiere, listerMatieres } from "@/lib/db/matieres";
import { validerCreationMatiere } from "@/lib/validation";

export async function GET() {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  try {
    const matieres = await listerMatieres(auth.supabase);
    return NextResponse.json({ matieres });
  } catch {
    return NextResponse.json(
      { erreur: "Impossible de charger les matières." },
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

  const validation = validerCreationMatiere(corps);
  if (!validation.ok) {
    return NextResponse.json({ erreur: validation.erreur }, { status: 400 });
  }

  try {
    const matiere = await creerMatiere(auth.supabase, validation.data);
    return NextResponse.json({ matiere }, { status: 201 });
  } catch (erreur) {
    if (erreur instanceof ErreurConflit) {
      return NextResponse.json({ erreur: erreur.message }, { status: 409 });
    }
    return NextResponse.json(
      { erreur: "Impossible de créer la matière." },
      { status: 500 },
    );
  }
}
