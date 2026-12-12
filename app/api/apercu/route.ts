import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { renderMarkdownSegments } from "@/lib/markdown";

const LONGUEUR_MAX_APERCU = 100_000;

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  let corps: unknown;
  try {
    corps = await request.json();
  } catch {
    return NextResponse.json({ erreur: "JSON invalide." }, { status: 400 });
  }

  if (
    typeof corps !== "object" ||
    corps === null ||
    Array.isArray(corps) ||
    typeof (corps as Record<string, unknown>).markdown !== "string"
  ) {
    return NextResponse.json(
      { erreur: "Le champ markdown doit être une chaîne de caractères." },
      { status: 400 },
    );
  }

  const markdown = (corps as { markdown: string }).markdown;
  if (markdown.length > LONGUEUR_MAX_APERCU) {
    return NextResponse.json(
      {
        erreur: `Le contenu dépasse la limite de ${LONGUEUR_MAX_APERCU.toLocaleString("fr-FR")} caractères pour l'aperçu.`,
      },
      { status: 400 },
    );
  }

  try {
    const resultat = await renderMarkdownSegments(markdown);
    return NextResponse.json(resultat);
  } catch {
    return NextResponse.json(
      { erreur: "Impossible de générer l'aperçu Markdown." },
      { status: 500 },
    );
  }
}
