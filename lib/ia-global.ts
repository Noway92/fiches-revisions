import "server-only";
import {
  appelerFournisseurs,
  ErreurIa,
  REGLES_FORMAT_IA,
  tronquerContexte,
  type FournisseurIa,
  type MessageOpenAi,
} from "./ia";
import type { FicheListItem, Matiere } from "./types";

export const MODES_IA_GLOBAL = ["chercher", "ajouter"] as const;
export type ModeIaGlobal = (typeof MODES_IA_GLOBAL)[number];

export const LONGUEUR_MAX_QUESTION_GLOBAL = 2_000;
export const LONGUEUR_MAX_TEXTE_AJOUT = 12_000;
export const LONGUEUR_MIN_TEXTE_AJOUT = 10;

export const MAX_FICHES_RECHERCHE = 3;
export const LONGUEUR_EXTRAIT_FICHE = 7_000;
const MAX_TOKENS_PLACEMENT = 3_000;
const MAX_TOKENS_PLACEMENT_PLAFOND = 8_000;
const MAX_TOKENS_SELECTION = 600;
const MAX_TOKENS_REPONSE = 2_500;
// shortcut: l'index envoyé à l'IA est borné à 150 fiches ; au-delà, passer à une présélection FTS/embeddings.
const MAX_FICHES_INDEX = 150;
const LONGUEUR_RESUME_INDEX = 150;
const MAX_ALTERNATIVES = 2;
const MAX_TAGS_PROPOSES = 8;
const SEPARATEUR_MARKDOWN = /^[ \t]*={3,}[ \t]*MARKDOWN[ \t]*={3,}[ \t]*$/im;

export interface IndexBibliotheque {
  texte: string;
  fichesParCode: Map<string, FicheListItem>;
  matieresParCode: Map<string, Matiere>;
}

export interface PropositionPlacement {
  decision: "existante" | "nouvelle";
  ficheId: string | null;
  matiereId: string | null;
  titre: string;
  resume: string;
  tags: string[];
  raison: string;
  alternatives: Array<{ ficheId: string; raison: string }>;
}

export interface ResultatPlacement {
  proposition: PropositionPlacement;
  markdown: string;
  fournisseur: FournisseurIa;
}

export interface ExtraitFiche {
  titre: string;
  matiere: string;
  contenuMd: string;
}

function tronquerTexte(valeur: string, max: number): string {
  const propre = valeur.replace(/\s+/g, " ").trim();
  return propre.length <= max ? propre : `${propre.slice(0, max - 1).trimEnd()}…`;
}

// Codes courts (M1, F12) à la place des UUID : moins de tokens et aucune ID inventée possible côté IA.
export function construireIndex(matieres: Matiere[], fiches: FicheListItem[]): IndexBibliotheque {
  const matieresParCode = new Map<string, Matiere>();
  const codeParMatiereId = new Map<string, string>();
  const lignesMatieres = matieres.map((matiere, i) => {
    const code = `M${i + 1}`;
    matieresParCode.set(code, matiere);
    codeParMatiereId.set(matiere.id, code);
    return `${code} | ${matiere.nom}`;
  });

  const ordreMatiere = new Map(matieres.map((m, i) => [m.id, i]));
  const triees = fiches
    .filter((f) => codeParMatiereId.has(f.matiere_id))
    .sort(
      (a, b) =>
        (ordreMatiere.get(a.matiere_id) ?? 0) - (ordreMatiere.get(b.matiere_id) ?? 0) ||
        a.titre.localeCompare(b.titre, "fr"),
    )
    .slice(0, MAX_FICHES_INDEX);

  const fichesParCode = new Map<string, FicheListItem>();
  const lignesFiches = triees.map((fiche, i) => {
    const code = `F${i + 1}`;
    fichesParCode.set(code, fiche);
    const tags = fiche.tags.length > 0 ? ` | tags: ${fiche.tags.join(", ")}` : "";
    const resume = fiche.resume
      ? ` | ${tronquerTexte(fiche.resume, LONGUEUR_RESUME_INDEX)}`
      : "";
    return `${code} | ${codeParMatiereId.get(fiche.matiere_id)} | ${fiche.titre}${tags}${resume}`;
  });

  const texte = [
    "MATIÈRES (code | nom)",
    ...(lignesMatieres.length > 0 ? lignesMatieres : ["(aucune)"]),
    "",
    "FICHES (code | matière | titre | tags | résumé)",
    ...(lignesFiches.length > 0 ? lignesFiches : ["(aucune)"]),
  ].join("\n");

  return { texte, fichesParCode, matieresParCode };
}

function extraireJsonObjet(brut: string): unknown {
  const debut = brut.indexOf("{");
  const fin = brut.lastIndexOf("}");
  if (debut === -1 || fin <= debut) return null;
  try {
    return JSON.parse(brut.slice(debut, fin + 1));
  } catch {
    return null;
  }
}

// Les codes courts (F7, M2) ne doivent pas fuiter dans les textes affichés : on les remplace par le titre / le nom.
// Les codes absents de l'index sont laissés tels quels (« F1 » peut être un F1-score).
function texteOuVide(valeur: unknown, max: number, index?: IndexBibliotheque): string {
  if (typeof valeur !== "string") return "";
  const lisible = index
    ? valeur.replace(/\b([FM])(\d+)\b/g, (brut, type: string) => {
        const code = brut.toUpperCase();
        const nom =
          type === "F" ? index.fichesParCode.get(code)?.titre : index.matieresParCode.get(code)?.nom;
        return nom ? `« ${nom} »` : brut;
      })
    : valeur;
  return tronquerTexte(lisible, max);
}

function normaliserTagsPropose(valeur: unknown): string[] {
  if (!Array.isArray(valeur)) return [];
  const vus = new Set<string>();
  for (const item of valeur) {
    if (typeof item !== "string") continue;
    const tag = item.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");
    if (tag && tag.length <= 32) vus.add(tag);
    if (vus.size >= MAX_TAGS_PROPOSES) break;
  }
  return [...vus];
}

function titreDepuisMarkdown(markdown: string): string {
  const titre = /^#{1,3}[ \t]+(.+)$/m.exec(markdown)?.[1] ?? "";
  return tronquerTexte(titre.replace(/[*_`]/g, ""), 160);
}

function codeDepuis(valeur: unknown): string {
  return typeof valeur === "string" ? valeur.trim().toUpperCase() : "";
}

// Format attendu : une ligne JSON, puis `===MARKDOWN===`, puis le Markdown (évite d'échapper du Markdown dans du JSON).
export function analyserPlacement(brut: string, index: IndexBibliotheque): {
  proposition: PropositionPlacement;
  markdown: string;
} {
  const reponseInvalide = () =>
    new ErreurIa(
      "La réponse de l'assistant est inexploitable. Réessayez.",
      "REPONSE_INVALIDE",
      502,
    );

  const morceaux = brut.split(SEPARATEUR_MARKDOWN);
  if (morceaux.length < 2) throw reponseInvalide();

  const donnees = extraireJsonObjet(morceaux[0]);
  const markdown = morceaux.slice(1).join("\n").trim();
  if (typeof donnees !== "object" || donnees === null || markdown.length === 0) {
    throw reponseInvalide();
  }
  const obj = donnees as Record<string, unknown>;

  const ficheReco = index.fichesParCode.get(codeDepuis(obj.fiche));
  const decision: "existante" | "nouvelle" =
    obj.decision === "existante" && ficheReco ? "existante" : "nouvelle";

  const matiereDemandee = index.matieresParCode.get(codeDepuis(obj.matiere));
  const matiereId =
    decision === "existante"
      ? ficheReco!.matiere_id
      : (matiereDemandee?.id ?? ficheReco?.matiere_id ?? null);

  const alternatives: PropositionPlacement["alternatives"] = [];
  if (Array.isArray(obj.alternatives)) {
    for (const item of obj.alternatives) {
      if (typeof item !== "object" || item === null) continue;
      const alt = item as Record<string, unknown>;
      const fiche = index.fichesParCode.get(codeDepuis(alt.fiche));
      if (!fiche || fiche.id === ficheReco?.id) continue;
      if (alternatives.some((a) => a.ficheId === fiche.id)) continue;
      alternatives.push({ ficheId: fiche.id, raison: texteOuVide(alt.raison, 200, index) });
      if (alternatives.length >= MAX_ALTERNATIVES) break;
    }
  }

  return {
    markdown,
    proposition: {
      decision,
      ficheId: decision === "existante" ? ficheReco!.id : null,
      matiereId,
      titre: texteOuVide(obj.titre, 160) || titreDepuisMarkdown(markdown) || "Nouvelle fiche",
      resume: texteOuVide(obj.resume, 300),
      tags: normaliserTagsPropose(obj.tags),
      raison: texteOuVide(obj.raison, 300, index),
      alternatives,
    },
  };
}

export function analyserSelection(brut: string, index: IndexBibliotheque): FicheListItem[] {
  const trouvees: FicheListItem[] = [];
  for (const code of brut.toUpperCase().match(/\bF\d+\b/g) ?? []) {
    const fiche = index.fichesParCode.get(code);
    if (fiche && !trouvees.includes(fiche)) trouvees.push(fiche);
    if (trouvees.length >= MAX_FICHES_RECHERCHE) break;
  }
  return trouvees;
}

const PROMPT_PLACEMENT = `Tu es l'assistant d'organisation d'une bibliothèque de fiches de révision en français. L'utilisateur colle une information brute. Tu dois (1) décider où la ranger, (2) la rédiger en Markdown prête à être insérée.

Décision :
- "existante" : une fiche couvre déjà ce sujet ou un sujet très proche, l'information la complète naturellement. Donne son code Fxx.
- "nouvelle" : aucune fiche ne convient sans la rendre incohérente. Donne la matière Mxx la plus adaptée (uniquement parmi la liste fournie), un titre court, un résumé de 250 caractères maximum et 3 à 6 tags.
- Préfère "existante" quand le sujet est voisin ; ne crée pas de fiche pour quelques lignes.
- "alternatives" : jusqu'à 2 autres fiches Fxx plausibles (y compris quand tu choisis "nouvelle", si une fiche existante serait un choix acceptable), chacune avec une raison courte. "raison" : une phrase qui justifie ton choix.

Rédaction du Markdown :
- Conserve TOUTES les informations de l'utilisateur, n'invente rien, ne supprime aucun chiffre ni exemple ; améliore seulement la structure.
- Commence par un titre \`##\` (les fiches utilisent \`##\` pour leurs sections), pas de préambule ni de formule de politesse.
- FIDÉLITÉ PRIORITAIRE : n'ajoute aucune section (comparatif, exemple, schéma, question d'entraînement…) absente du texte de l'utilisateur, même si les règles de formatage ci-dessous en mentionnent. N'emploie un encadré que s'il met en valeur une idée déjà présente.
${REGLES_FORMAT_IA}

Format de réponse STRICT (rien avant, rien après) :
{"decision":"existante","fiche":"F3","matiere":"M1","titre":"…","resume":"…","tags":["…"],"raison":"…","alternatives":[{"fiche":"F5","raison":"…"}]}
===MARKDOWN===
## Titre de la section
…`;

const PROMPT_SELECTION = `Tu aides à retrouver des fiches de révision. À partir de l'index fourni et de la question de l'utilisateur, désigne au maximum ${MAX_FICHES_RECHERCHE} fiches les plus susceptibles de contenir la réponse.
Réponds UNIQUEMENT par les codes séparés par des virgules (exemple : F3, F12), ou par AUCUNE si aucune fiche ne semble pertinente.`;

const PROMPT_REPONSE = `Tu es un tuteur pédagogique concis et rigoureux. Réponds en français à la question de l'étudiant à partir des extraits de ses fiches de révision.
- Appuie-toi d'abord sur les fiches et cite la fiche source (titre en gras) quand c'est utile.
- Si une partie de la réponse n'est pas dans les fiches, écris-le explicitement (« Pas dans tes fiches : … ») puis complète brièvement.
- Ta réponse est du Markdown propre, sans préambule.
${REGLES_FORMAT_IA}`;

export async function proposerPlacement(
  texte: string,
  index: IndexBibliotheque,
): Promise<ResultatPlacement> {
  const messages: MessageOpenAi[] = [
    { role: "system", content: PROMPT_PLACEMENT },
    { role: "system", content: index.texte },
    { role: "user", content: `INFORMATION À RANGER :\n${texte}` },
  ];
  // Les modèles à raisonnement comptent leur réflexion dans la limite : marge large, proportionnelle au texte à reformater.
  const maxTokens = Math.min(
    MAX_TOKENS_PLACEMENT_PLAFOND,
    Math.max(MAX_TOKENS_PLACEMENT, Math.ceil(texte.length / 2) + 2_000),
  );
  const resultat = await appelerFournisseurs(messages, maxTokens);
  if (resultat.tronque) {
    throw new ErreurIa(
      "La mise en forme est trop longue pour être générée d'un coup. Collez le texte en plusieurs parties.",
      "REPONSE_INVALIDE",
      502,
    );
  }
  return { ...analyserPlacement(resultat.markdown, index), fournisseur: resultat.fournisseur };
}

export async function choisirFichesPertinentes(
  question: string,
  index: IndexBibliotheque,
): Promise<FicheListItem[]> {
  const resultat = await appelerFournisseurs(
    [
      { role: "system", content: PROMPT_SELECTION },
      { role: "system", content: index.texte },
      { role: "user", content: question },
    ],
    MAX_TOKENS_SELECTION,
  );
  return analyserSelection(resultat.markdown, index);
}

export async function repondreDepuisFiches(question: string, extraits: ExtraitFiche[]) {
  const contexte = extraits
    .map((e) => {
      const contenu = tronquerContexte(e.contenuMd, LONGUEUR_EXTRAIT_FICHE).trim();
      return `--- FICHE : ${e.titre} (${e.matiere}) ---\n${contenu || "(vide)"}`;
    })
    .join("\n\n");

  return appelerFournisseurs(
    [
      { role: "system", content: PROMPT_REPONSE },
      { role: "system", content: contexte },
      { role: "user", content: question },
    ],
    MAX_TOKENS_REPONSE,
  );
}
