import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { FICHE_DETAIL_COLUMNS, listerFiches } from "@/lib/db/fiches";
import { listerMatieres } from "@/lib/db/matieres";
import {
  calculerVersionSnapshot,
  extraireTexteRecherche,
  type FicheHorsLigne,
  type SnapshotHorsLigne,
} from "@/lib/hors-ligne";
import { renderMarkdownSegments } from "@/lib/markdown";
import type { FicheDetail } from "@/lib/types";

const HEADERS_PRIVES = {
  "Cache-Control": "private, no-store",
};

export async function GET(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const versionClient = request.nextUrl.searchParams.get("version")?.trim() || "";

  try {
    const [matieres, fichesMeta] = await Promise.all([
      listerMatieres(auth.supabase),
      listerFiches(auth.supabase),
    ]);

    const version = calculerVersionSnapshot(matieres, fichesMeta);
    if (versionClient && versionClient === version) {
      return NextResponse.json(
        { aJour: true, version },
        { status: 200, headers: HEADERS_PRIVES },
      );
    }

    const { data, error } = await auth.supabase
      .from("rev_fiches")
      .select(FICHE_DETAIL_COLUMNS)
      .order("favori", { ascending: false })
      .order("mis_a_jour_le", { ascending: false });

    if (error) throw error;
    const fichesCompletes = (data ?? []) as FicheDetail[];

    // Rendu Markdown + KaTeX côté serveur uniquement pour garder 0 Ko de parseur dans le bundle mobile.
    const fichesHorsLigne: FicheHorsLigne[] = await Promise.all(
      fichesCompletes.map(async (fiche) => {
        const { segments, headings } = await renderMarkdownSegments(fiche.contenu_md);
        return {
          id: fiche.id,
          user_id: fiche.user_id,
          matiere_id: fiche.matiere_id,
          titre: fiche.titre,
          slug: fiche.slug,
          resume: fiche.resume,
          tags: fiche.tags,
          favori: fiche.favori,
          cree_le: fiche.cree_le,
          mis_a_jour_le: fiche.mis_a_jour_le,
          segments,
          headings,
          texteRecherche: extraireTexteRecherche(fiche.contenu_md),
        };
      }),
    );

    const versionFinale = calculerVersionSnapshot(matieres, fichesCompletes);
    const snapshot: SnapshotHorsLigne = {
      schemaVersion: 1,
      version: versionFinale,
      synchroniseLe: new Date().toISOString(),
      matieres,
      fiches: fichesHorsLigne,
    };

    return NextResponse.json(
      { aJour: false, version: versionFinale, snapshot },
      { status: 200, headers: HEADERS_PRIVES },
    );
  } catch (err) {
    console.error("[GET /api/hors-ligne]", err);
    return NextResponse.json(
      { erreur: "Impossible de préparer le cache hors-ligne." },
      { status: 500, headers: HEADERS_PRIVES },
    );
  }
}
