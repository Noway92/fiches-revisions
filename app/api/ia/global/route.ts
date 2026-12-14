import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { listerFiches, obtenirFiche } from "@/lib/db/fiches";
import { listerMatieres } from "@/lib/db/matieres";
import { ErreurIa } from "@/lib/ia";
import {
  choisirFichesPertinentes,
  construireIndex,
  LONGUEUR_MAX_QUESTION_GLOBAL,
  LONGUEUR_MAX_TEXTE_AJOUT,
  LONGUEUR_MIN_TEXTE_AJOUT,
  MODES_IA_GLOBAL,
  proposerPlacement,
  repondreDepuisFiches,
  type ModeIaGlobal,
} from "@/lib/ia-global";
import { renderMarkdownSegments } from "@/lib/markdown";
import type { ResultatValidation } from "@/lib/validation";

// Recherche = 2 appels IA séquentiels (sélection puis réponse), chacun borné à 25 s.
export const maxDuration = 60;

interface CorpsIaGlobal {
  mode: ModeIaGlobal;
  texte: string;
}

function validerCorps(brut: unknown): ResultatValidation<CorpsIaGlobal> {
  if (typeof brut !== "object" || brut === null || Array.isArray(brut)) {
    return { ok: false, erreur: "Corps de requête invalide." };
  }
  const obj = brut as Record<string, unknown>;

  if (!(MODES_IA_GLOBAL as readonly unknown[]).includes(obj.mode)) {
    return { ok: false, erreur: "Mode IA invalide." };
  }
  const mode = obj.mode as ModeIaGlobal;

  if (typeof obj.texte !== "string") {
    return { ok: false, erreur: "Le texte est requis." };
  }
  const texte = obj.texte.trim();

  if (mode === "chercher") {
    if (texte.length === 0) return { ok: false, erreur: "Veuillez saisir une question." };
    if (texte.length > LONGUEUR_MAX_QUESTION_GLOBAL) {
      return {
        ok: false,
        erreur: `La question ne peut pas dépasser ${LONGUEUR_MAX_QUESTION_GLOBAL.toLocaleString("fr-FR")} caractères.`,
      };
    }
  } else {
    if (texte.length < LONGUEUR_MIN_TEXTE_AJOUT) {
      return { ok: false, erreur: "Collez l'information à ajouter." };
    }
    if (texte.length > LONGUEUR_MAX_TEXTE_AJOUT) {
      return {
        ok: false,
        erreur: `Le texte ne peut pas dépasser ${LONGUEUR_MAX_TEXTE_AJOUT.toLocaleString("fr-FR")} caractères.`,
      };
    }
  }

  return { ok: true, data: { mode, texte } };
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

  const validation = validerCorps(corps);
  if (!validation.ok) {
    return NextResponse.json({ erreur: validation.erreur }, { status: 400 });
  }
  const { mode, texte } = validation.data;

  try {
    // Index construit côté serveur via le client Supabase RLS (jamais fourni par le navigateur).
    const [matieres, fiches] = await Promise.all([
      listerMatieres(auth.supabase),
      listerFiches(auth.supabase),
    ]);
    const index = construireIndex(matieres, fiches);

    if (mode === "ajouter") {
      if (matieres.length === 0) {
        return NextResponse.json(
          { erreur: "Créez d'abord une matière (bouton « Gérer ») pour pouvoir ranger une information." },
          { status: 409 },
        );
      }
      const resultat = await proposerPlacement(texte, index);
      const rendu = await renderMarkdownSegments(resultat.markdown);
      return NextResponse.json({
        mode,
        proposition: resultat.proposition,
        markdown: resultat.markdown,
        previewSegments: rendu.segments,
        fournisseur: resultat.fournisseur,
      });
    }

    const retenues = index.fichesParCode.size > 0 ? await choisirFichesPertinentes(texte, index) : [];
    const matiereParId = new Map(matieres.map((m) => [m.id, m.nom]));
    const completes = (
      await Promise.all(retenues.map((f) => obtenirFiche(auth.supabase, f.id)))
    ).filter((f) => f !== null);

    if (completes.length === 0) {
      const markdown =
        "Aucune de tes fiches ne semble traiter ce sujet. Tu peux l'ajouter avec l'onglet **Ajouter**.";
      const rendu = await renderMarkdownSegments(markdown);
      return NextResponse.json({
        mode,
        markdown,
        previewSegments: rendu.segments,
        sources: [],
      });
    }

    const reponse = await repondreDepuisFiches(
      texte,
      completes.map((f) => ({
        titre: f.titre,
        matiere: matiereParId.get(f.matiere_id) ?? "",
        contenuMd: f.contenu_md,
      })),
    );
    const rendu = await renderMarkdownSegments(reponse.markdown);

    return NextResponse.json({
      mode,
      markdown: reponse.markdown,
      previewSegments: rendu.segments,
      fournisseur: reponse.fournisseur,
      sources: completes.map((f) => ({ id: f.id, titre: f.titre })),
    });
  } catch (erreur) {
    if (erreur instanceof ErreurIa) {
      return NextResponse.json(
        { erreur: erreur.message, code: erreur.code },
        { status: erreur.status },
      );
    }
    return NextResponse.json(
      { erreur: "Impossible de générer la réponse IA." },
      { status: 500 },
    );
  }
}
