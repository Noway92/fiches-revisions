import "server-only";

export const ACTIONS_IA = [
  "libre",
  "simplifier",
  "mermaid",
  "questions",
  "approfondir",
] as const;

export type ActionIa = (typeof ACTIONS_IA)[number];
export type FournisseurIa = "groq" | "gemini" | "openrouter";

export interface MessageHistoriqueIa {
  role: "user" | "assistant";
  contenu: string;
}

export interface ContexteFicheIa {
  titre: string;
  resume?: string;
  tags?: string[];
  contenuMd: string;
  titresMatiere?: string[];
}

export interface RequeteIa {
  contexte: ContexteFicheIa;
  action: ActionIa;
  question?: string;
  historique?: MessageHistoriqueIa[];
}

export interface ResultatIa {
  markdown: string;
  fournisseur: FournisseurIa;
  /** Vrai quand le fournisseur a coupé la réponse (limite de tokens atteinte). */
  tronque?: boolean;
}

export type CodeErreurIa =
  | "NON_CONFIGURE"
  | "RATE_LIMIT"
  | "FOURNISSEUR_INDISPONIBLE"
  | "REPONSE_INVALIDE";

export class ErreurIa extends Error {
  readonly code: CodeErreurIa;
  readonly status: number;

  constructor(message: string, code: CodeErreurIa, status: number) {
    super(message);
    this.name = "ErreurIa";
    this.code = code;
    this.status = status;
  }
}

export const LONGUEUR_MAX_CONTEXTE_IA = 25_000;
export const LONGUEUR_MAX_QUESTION_IA = 2_000;
export const MAX_TOURS_HISTORIQUE_IA = 5;
export const MAX_TOKENS_IA = 1500;
const TIMEOUT_TOTAL_IA_MS = 25_000;
const TIMEOUT_FOURNISSEUR_INTERMEDIAIRE_MS = 12_000;
const DELAI_MIN_RESTANT_MS = 1_000;

interface ConfigFournisseur {
  id: FournisseurIa;
  endpoint: string;
  apiKey: string;
  model: string;
}

export interface MessageOpenAi {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ReponseChatCompletions {
  choices?: Array<{
    finish_reason?: string | null;
    message?: {
      content?: string | null;
    };
  }>;
}

// Règles de formatage partagées avec l'assistant global (lib/ia-global.ts).
export const REGLES_FORMAT_IA = `- Structure clairement avec des titres \`##\` / \`###\`, des listes courtes et des tableaux GFM si pertinent.
- Utilise LaTeX pour les mathématiques : \`$...$\` en ligne et \`$$...$$\` en bloc.
- Utilise les encadrés pédagogiques adaptés quand c'est utile :
  - \`> [!definition] Titre\`
  - \`> [!formule] Titre\`
  - \`> [!attention] Titre\`
  - \`> [!exemple] Titre\`
  - Chaque ligne d'un encadré commence par \`>\`.
- Pour des questions d'entraînement / auto-évaluation, utilise des blocs dépliables HTML :
  \`<details>\n<summary>Question</summary>\n\nRéponse concise et exacte.\n</details>\`
- Lorsqu'un schéma est demandé, produis un bloc \`\`\`mermaid\`\`\` valide (syntaxe simple, mets des guillemets autour des libellés contenant des parenthèses, deux-points ou caractères spéciaux, pas de balises HTML dans les nœuds).
- N'inclus jamais de balises \`<script>\`, \`<style>\`, \`<iframe>\` ni de directives \`::schema[...]\`.`;

const PROMPT_SYSTEME_IA = `Tu es un tuteur pédagogique concis et rigoureux qui aide un étudiant à comprendre et enrichir sa fiche de révision en français.

Règles de formatage (ta réponse doit être du Markdown propre, directement insérable dans la fiche, sans formule de politesse ni préambule inutile) :
${REGLES_FORMAT_IA}
- Appuie-toi en priorité sur le contenu de la fiche fournie et reste fidèle à son niveau.`;

export function tronquerContexte(
  md: string,
  maxCaracteres = LONGUEUR_MAX_CONTEXTE_IA,
): string {
  const normalise = md.replace(/\r\n?/g, "\n");
  if (normalise.length <= maxCaracteres) {
    return normalise;
  }

  const suffixe = "\n\n[… contenu tronqué]";
  if (maxCaracteres <= suffixe.length) {
    return normalise.slice(0, Math.max(0, maxCaracteres));
  }

  return `${normalise.slice(0, maxCaracteres - suffixe.length).trimEnd()}${suffixe}`;
}

export function construirePromptAction(action: ActionIa, promptLibre?: string): string {
  const precision = promptLibre?.trim() ?? "";

  switch (action) {
    case "simplifier":
      return precision
        ? `Explique beaucoup plus simplement le passage ou la notion suivante en lien avec la fiche : « ${precision} ». Utilise une analogie intuitive, des étapes courtes et un encadré \`> [!exemple]\`.`
        : "Explique les notions clés de cette fiche beaucoup plus simplement, avec une analogie intuitive, des points essentiels faciles à mémoriser et un encadré `> [!exemple]`.";

    case "mermaid":
      return precision
        ? `Génère un schéma Mermaid clair et valide (dans un bloc \`\`\`mermaid\`\`\`) centré sur : « ${precision} ». Ajoute une courte légende en 2 à 3 puces.`
        : "Génère un schéma Mermaid clair et valide (dans un bloc ```mermaid```) synthétisant les concepts et liens principaux de cette fiche, suivi d'une courte légende en 2 à 3 puces.";

    case "questions":
      return precision
        ? `Propose 5 questions de révision progressives ciblées sur « ${precision} » (de la compréhension directe à l'application). Formate chaque question dans un bloc \`<details><summary>Question N — ...</summary>...</details>\` avec sa réponse claire et exacte.`
        : "Propose 5 questions de révision progressives portant sur cette fiche (compréhension, formule/méthode, piège classique). Formate chaque question dans un bloc `<details><summary>Question N — ...</summary>...</details>` avec sa réponse claire et exacte.";

    case "approfondir":
      return precision
        ? `Approfondis le point suivant de la fiche : « ${precision} ». Détaille les nuances, cas limites ou pièges fréquents (avec \`> [!attention]\`) et un exemple concret.`
        : "Approfondis un point central ou délicat de cette fiche : détaille les nuances, les cas limites, un piège classique dans un encadré `> [!attention]` et une application concrète.";

    case "libre":
      return precision;
  }
}

function construireContexteSysteme(contexte: ContexteFicheIa): string {
  const lignes: string[] = [`Fiche actuelle : ${contexte.titre}`];

  if (contexte.resume?.trim()) {
    lignes.push(`Résumé : ${contexte.resume.trim()}`);
  }
  if (contexte.tags && contexte.tags.length > 0) {
    lignes.push(`Tags : ${contexte.tags.join(", ")}`);
  }
  if (contexte.titresMatiere && contexte.titresMatiere.length > 0) {
    const titres = contexte.titresMatiere.slice(0, 30);
    lignes.push(`Autres fiches de la même matière : ${titres.join(" ; ")}`);
  }

  const contenu = tronquerContexte(contexte.contenuMd, LONGUEUR_MAX_CONTEXTE_IA).trim();
  lignes.push(
    "",
    "--- CONTENU DE LA FICHE ---",
    contenu.length > 0 ? contenu : "(Fiche actuellement vide.)",
    "--- FIN DE LA FICHE ---",
  );

  return lignes.join("\n");
}

function listerFournisseursConfigures(): ConfigFournisseur[] {
  const fournisseurs: ConfigFournisseur[] = [];

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    fournisseurs.push({
      id: "groq",
      endpoint: "https://api.groq.com/openai/v1/chat/completions",
      apiKey: groqKey,
      model: process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b",
    });
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    fournisseurs.push({
      id: "gemini",
      endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      apiKey: geminiKey,
      model: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
    });
  }

  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    fournisseurs.push({
      id: "openrouter",
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      apiKey: openRouterKey,
      model:
        process.env.OPENROUTER_MODEL?.trim() ||
        "meta-llama/llama-3.3-70b-instruct:free",
    });
  }

  return fournisseurs;
}

export async function appelerIa(requete: RequeteIa): Promise<ResultatIa> {
  const messages: MessageOpenAi[] = [
    { role: "system", content: PROMPT_SYSTEME_IA },
    { role: "system", content: construireContexteSysteme(requete.contexte) },
  ];

  if (requete.historique && requete.historique.length > 0) {
    for (const msg of requete.historique.slice(-(MAX_TOURS_HISTORIQUE_IA * 2))) {
      messages.push({ role: msg.role, content: msg.contenu });
    }
  }

  messages.push({
    role: "user",
    content: construirePromptAction(requete.action, requete.question),
  });

  return appelerFournisseurs(messages);
}

// Chaîne de fallback Groq → Gemini → OpenRouter, partagée par l'assistant de fiche et l'assistant global.
export async function appelerFournisseurs(
  messages: MessageOpenAi[],
  maxTokens: number = MAX_TOKENS_IA,
): Promise<ResultatIa> {
  const fournisseurs = listerFournisseursConfigures();
  if (fournisseurs.length === 0) {
    throw new ErreurIa(
      "L'assistant IA n'est pas encore configuré. Ajoutez GROQ_API_KEY dans les variables d'environnement.",
      "NON_CONFIGURE",
      503,
    );
  }

  let dernierStatut = 503;
  // Budget partagé de 25 s sur toute la chaîne de fallback pour rester sous maxDuration = 30 s.
  const deadline = Date.now() + TIMEOUT_TOTAL_IA_MS;

  for (let index = 0; index < fournisseurs.length; index += 1) {
    const fournisseur = fournisseurs[index];
    const remainingMs = deadline - Date.now();
    if (remainingMs <= DELAI_MIN_RESTANT_MS) {
      break;
    }

    const resteFallback = index < fournisseurs.length - 1;
    const timeoutMs = resteFallback
      ? Math.min(TIMEOUT_FOURNISSEUR_INTERMEDIAIRE_MS, remainingMs)
      : remainingMs;

    try {
      const res = await fetch(fournisseur.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${fournisseur.apiKey}`,
        },
        body: JSON.stringify({
          model: fournisseur.model,
          messages,
          max_tokens: maxTokens,
          temperature: 0.4,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.ok) {
        const data = (await res.json()) as ReponseChatCompletions;
        const contenu = data.choices?.[0]?.message?.content?.trim() ?? "";
        if (contenu.length > 0) {
          return {
            markdown: contenu,
            fournisseur: fournisseur.id,
            ...(data.choices?.[0]?.finish_reason === "length" ? { tronque: true } : {}),
          };
        }
        dernierStatut = 502;
        continue;
      }

      if (res.status === 429 || res.status >= 500) {
        dernierStatut = res.status;
        continue;
      }

      if (res.status === 404) {
        if (resteFallback) {
          dernierStatut = 404;
          continue;
        }
        throw new ErreurIa(
          `Modèle IA introuvable (${fournisseur.model}). Vérifiez la variable de modèle configurée.`,
          "FOURNISSEUR_INDISPONIBLE",
          502,
        );
      }

      if (res.status === 401 || res.status === 403) {
        throw new ErreurIa(
          "Clé API refusée par le fournisseur IA. Vérifiez la clé configurée.",
          "FOURNISSEUR_INDISPONIBLE",
          502,
        );
      }

      throw new ErreurIa(
        `Le fournisseur IA a refusé la requête (HTTP ${res.status}).`,
        "FOURNISSEUR_INDISPONIBLE",
        502,
      );
    } catch (erreur) {
      if (erreur instanceof ErreurIa) {
        throw erreur;
      }
      // Erreur réseau ou dépassement du timeout : bascule vers le fournisseur suivant.
      dernierStatut = 503;
    }
  }

  if (dernierStatut === 429) {
    throw new ErreurIa(
      "Limite de requêtes IA atteinte temporairement. Réessayez dans quelques instants.",
      "RATE_LIMIT",
      429,
    );
  }

  throw new ErreurIa(
    "L'assistant IA est momentanément indisponible. Réessayez dans un instant.",
    "FOURNISSEUR_INDISPONIBLE",
    503,
  );
}
