import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { listerFiches, obtenirFiche } from "@/lib/db/fiches";
import {
  ACTIONS_IA,
  appelerIa,
  ErreurIa,
  LONGUEUR_MAX_QUESTION_IA,
  MAX_TOURS_HISTORIQUE_IA,
  type ActionIa,
  type MessageHistoriqueIa,
} from "@/lib/ia";
import { renderMarkdownSegments } from "@/lib/markdown";
import { estUuidValide, type ResultatValidation } from "@/lib/validation";

export const maxDuration = 30;

const MAX_MESSAGES_HISTORIQUE = MAX_TOURS_HISTORIQUE_IA * 2;
const LONGUEUR_MAX_MESSAGE_HISTORIQUE = 2_000;

interface CorpsRequeteIaValide {
  ficheId: string;
  action: ActionIa;
  question: string;
  historique: MessageHistoriqueIa[];
}

function estActionIa(valeur: unknown): valeur is ActionIa {
  return typeof valeur === "string" && (ACTIONS_IA as readonly string[]).includes(valeur);
}

function validerCorpsIa(brut: unknown): ResultatValidation<CorpsRequeteIaValide> {
  if (typeof brut !== "object" || brut === null || Array.isArray(brut)) {
    return { ok: false, erreur: "Corps de requête invalide." };
  }

  const obj = brut as Record<string, unknown>;

  if (!estUuidValide(obj.ficheId)) {
    return { ok: false, erreur: "Identifiant de fiche invalide." };
  }

  if (!estActionIa(obj.action)) {
    return { ok: false, erreur: "Action IA invalide." };
  }

  let question = "";
  if (obj.question !== undefined && obj.question !== null) {
    if (typeof obj.question !== "string") {
      return { ok: false, erreur: "La question doit être une chaîne de caractères." };
    }
    question = obj.question.trim();
    if (question.length > LONGUEUR_MAX_QUESTION_IA) {
      return {
        ok: false,
        erreur: `La question ne peut pas dépasser ${LONGUEUR_MAX_QUESTION_IA.toLocaleString("fr-FR")} caractères.`,
      };
    }
  }

  if (obj.action === "libre" && question.length === 0) {
    return { ok: false, erreur: "Veuillez saisir une question." };
  }

  const historique: MessageHistoriqueIa[] = [];
  if (obj.historique !== undefined) {
    if (!Array.isArray(obj.historique)) {
      return { ok: false, erreur: "L'historique doit être une liste de messages." };
    }

    const recents = obj.historique.slice(-MAX_MESSAGES_HISTORIQUE);
    for (const item of recents) {
      if (typeof item !== "object" || item === null || Array.isArray(item)) {
        return { ok: false, erreur: "Entrée d'historique invalide." };
      }
      const entree = item as Record<string, unknown>;
      if (
        (entree.role !== "user" && entree.role !== "assistant") ||
        typeof entree.contenu !== "string"
      ) {
        return { ok: false, erreur: "Entrée d'historique invalide." };
      }
      const contenu = entree.contenu.trim().slice(0, LONGUEUR_MAX_MESSAGE_HISTORIQUE);
      if (contenu.length > 0) {
        historique.push({ role: entree.role, contenu });
      }
    }
  }

  return {
    ok: true,
    data: {
      ficheId: obj.ficheId,
      action: obj.action,
      question,
      historique,
    },
  };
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

  const validation = validerCorpsIa(corps);
  if (!validation.ok) {
    return NextResponse.json({ erreur: validation.erreur }, { status: 400 });
  }

  const { ficheId, action, question, historique } = validation.data;

  try {
    // Chargement serveur exclusif via client Supabase RLS (jamais de contexte fourni par le client).
    const fiche = await obtenirFiche(auth.supabase, ficheId);
    if (!fiche) {
      return NextResponse.json({ erreur: "Fiche introuvable." }, { status: 404 });
    }

    const fichesMatiere = await listerFiches(auth.supabase, {
      matiereId: fiche.matiere_id,
    });
    const titresMatiere = fichesMatiere
      .filter((f) => f.id !== fiche.id)
      .map((f) => f.titre);

    const resultat = await appelerIa({
      contexte: {
        titre: fiche.titre,
        resume: fiche.resume,
        tags: fiche.tags,
        contenuMd: fiche.contenu_md,
        titresMatiere,
      },
      action,
      question,
      historique,
    });

    const rendu = await renderMarkdownSegments(resultat.markdown);

    return NextResponse.json({
      markdown: resultat.markdown,
      previewSegments: rendu.segments,
      fournisseur: resultat.fournisseur,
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
