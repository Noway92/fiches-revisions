import "server-only";

import type { Element, ElementContent, Root as HastRoot } from "hast";
import type { Blockquote, Paragraph, PhrasingContent, Root as MdastRoot } from "mdast";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import type { Schema } from "hast-util-sanitize";
import { estSlugSchemaValide } from "./schema-slug";
import { slugifier } from "./slug";

export type MarkdownSegment =
  | { type: "html"; html: string }
  | { type: "mermaid"; code: string }
  | { type: "schema"; slug: string; label?: string };

export interface TocHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

type RawChunk =
  | { type: "prose"; markdown: string }
  | { type: "mermaid"; code: string }
  | { type: "schema"; slug: string; label?: string };

type TypeCallout = "definition" | "formule" | "attention" | "exemple";

const TITRES_CALLOUT: Record<TypeCallout, string> = {
  definition: "Définition",
  formule: "Formule",
  attention: "Attention",
  exemple: "Exemple",
};

const REGEX_LIGNE_SCHEMA = /^\s*::schema\[([^\]]+)\](?:\s+(.+))?\s*$/;
const REGEX_OUVERTURE_FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const REGEX_CALLOUT_ENTETE = /^\[!([^\]]+)\](?:[ \t]+([^\r\n]*))?(?:\r?\n)?/;
const REGEX_CLASSE_CALLOUT = /^callout(?:-(?:definition|formule|attention|exemple|title))?$/;
const REGEX_CLASSE_LANGAGE = /^language-[a-z0-9_+-]+$/i;

// Préfixe anti-DOM-clobbering partagé entre la génération des ancres et rehype-sanitize.
const PREFIXE_ID_ANCRE = "sec-";

const ATTRIBUTS_BASE_SANS_OPEN = (defaultSchema.attributes?.["*"] ?? []).filter(
  (attr) => attr !== "open",
);

const SCHEMA_SANITISATION: Schema = {
  ...defaultSchema,
  clobber: defaultSchema.clobber,
  clobberPrefix: PREFIXE_ID_ANCRE,
  strip: ["script", "style", "iframe"],
  tagNames: (defaultSchema.tagNames ?? []).filter(
    (tag) => tag !== "script" && tag !== "style" && tag !== "iframe",
  ),
  protocols: {
    cite: ["http", "https"],
    href: ["http", "https", "mailto"],
    longDesc: ["http", "https"],
    src: ["http", "https"],
  },
  attributes: {
    ...defaultSchema.attributes,
    "*": ATTRIBUTS_BASE_SANS_OPEN,
    a: [
      ...(defaultSchema.attributes?.a ?? []).filter((entry) => {
        const nom = typeof entry === "string" ? entry : entry[0];
        return !nom.toLowerCase().startsWith("data");
      }),
    ],
    section: [["className", "footnotes"]],
    details: ["open"],
    summary: [...(defaultSchema.attributes?.summary ?? [])],
    h1: ["id"],
    h2: ["id", ["className", "sr-only"]],
    h3: ["id"],
    h4: ["id"],
    h5: ["id"],
    h6: ["id"],
    div: [["className", REGEX_CLASSE_CALLOUT]],
    p: [["className", REGEX_CLASSE_CALLOUT]],
    code: [["className", "math-inline", "math-display", REGEX_CLASSE_LANGAGE]],
    span: [["className", "math-inline", "math-display", REGEX_CLASSE_LANGAGE]],
  },
};

function normaliserTypeCallout(brut: string): TypeCallout | null {
  const normalise = brut
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (
    normalise === "definition" ||
    normalise === "formule" ||
    normalise === "attention" ||
    normalise === "exemple"
  ) {
    return normalise;
  }
  return null;
}

// Découpe le Markdown en blocs prose, blocs ```mermaid``` et directives ::schema[...] valides.
function decouperEnBlocs(markdown: string): RawChunk[] {
  const lignes = markdown.replace(/\r\n?/g, "\n").split("\n");
  const chunks: RawChunk[] = [];
  let proseBuffer: string[] = [];

  let fenceChar: "`" | "~" | null = null;
  let fenceLen = 0;
  let inMermaid = false;
  let mermaidBuffer: string[] = [];

  function flushProse() {
    if (proseBuffer.length === 0) return;
    const texte = proseBuffer.join("\n");
    proseBuffer = [];
    if (texte.trim().length > 0) {
      chunks.push({ type: "prose", markdown: texte });
    }
  }

  for (const ligne of lignes) {
    if (fenceChar) {
      const regexFermeture = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
      if (regexFermeture.test(ligne)) {
        if (inMermaid) {
          const code = mermaidBuffer.join("\n").trim();
          if (code.length > 0) {
            chunks.push({ type: "mermaid", code });
          }
          mermaidBuffer = [];
          inMermaid = false;
        } else {
          proseBuffer.push(ligne);
        }
        fenceChar = null;
        fenceLen = 0;
        continue;
      }

      if (inMermaid) {
        mermaidBuffer.push(ligne);
      } else {
        proseBuffer.push(ligne);
      }
      continue;
    }

    const matchFence = REGEX_OUVERTURE_FENCE.exec(ligne);
    if (matchFence) {
      const marqueur = matchFence[1];
      const info = matchFence[2].trim();
      const char = marqueur[0] as "`" | "~";

      // En CommonMark, une fence backtick ne peut pas contenir de backtick dans la chaîne d'info.
      if (char === "`" && info.includes("`")) {
        proseBuffer.push(ligne);
        continue;
      }

      const langue = info.split(/\s+/)[0]?.toLowerCase() ?? "";
      fenceChar = char;
      fenceLen = marqueur.length;

      if (langue === "mermaid") {
        flushProse();
        inMermaid = true;
        mermaidBuffer = [];
      } else {
        inMermaid = false;
        proseBuffer.push(ligne);
      }
      continue;
    }

    const matchSchema = REGEX_LIGNE_SCHEMA.exec(ligne);
    if (matchSchema) {
      const slug = matchSchema[1].trim();
      const label = matchSchema[2]?.trim() || undefined;
      if (estSlugSchemaValide(slug)) {
        flushProse();
        chunks.push(label ? { type: "schema", slug, label } : { type: "schema", slug });
        continue;
      }
      // Slug invalide (ex. traversal ou query string) : laissé tel quel en texte brut inerte.
    }

    proseBuffer.push(ligne);
  }

  if (inMermaid) {
    const code = mermaidBuffer.join("\n").trim();
    if (code.length > 0) {
      chunks.push({ type: "mermaid", code });
    }
  } else {
    flushProse();
  }

  return chunks;
}

function transformerCallout(node: Blockquote): void {
  const premier = node.children[0];
  if (!premier || premier.type !== "paragraph") return;

  const premierEnfant = premier.children[0];
  if (!premierEnfant || premierEnfant.type !== "text") return;

  const match = REGEX_CALLOUT_ENTETE.exec(premierEnfant.value);
  if (!match) return;

  const type = normaliserTypeCallout(match[1]);
  if (!type) return;

  const titrePersonnalise = match[2]?.trim();
  const titre = titrePersonnalise || TITRES_CALLOUT[type];

  const reste = premierEnfant.value.slice(match[0].length);
  const nouveauxEnfants: PhrasingContent[] = [...premier.children];
  if (reste.length > 0) {
    nouveauxEnfants[0] = { type: "text", value: reste };
  } else {
    nouveauxEnfants.shift();
    if (nouveauxEnfants[0]?.type === "break") {
      nouveauxEnfants.shift();
    }
  }

  if (nouveauxEnfants.length === 0) {
    node.children.shift();
  } else {
    premier.children = nouveauxEnfants;
  }

  const paragrapheTitre: Paragraph = {
    type: "paragraph",
    data: {
      hName: "p",
      hProperties: { className: ["callout-title"] },
    },
    children: [{ type: "text", value: titre }],
  };

  node.children.unshift(paragrapheTitre);
  node.data = {
    ...node.data,
    hName: "div",
    hProperties: { className: ["callout", `callout-${type}`] },
  };
}

function remarkCallouts() {
  return function transformer(tree: MdastRoot) {
    function parcourir(noeud: { children?: unknown[] }) {
      if (!Array.isArray(noeud.children)) return;
      for (const enfant of noeud.children) {
        if (!enfant || typeof enfant !== "object") continue;
        const n = enfant as { type?: string; children?: unknown[] };
        if (n.type === "blockquote") {
          transformerCallout(n as Blockquote);
        }
        parcourir(n);
      }
    }
    parcourir(tree);
  };
}

function extraireTexteVisible(noeud: ElementContent | Element): string {
  if (noeud.type === "text") return noeud.value;
  if (noeud.type === "element") {
    if (noeud.tagName === "script" || noeud.tagName === "style" || noeud.tagName === "iframe") {
      return "";
    }
    return noeud.children.map(extraireTexteVisible).join("");
  }
  return "";
}

function rehypeHeadingIds(options: {
  headings: TocHeading[];
  slugCounts: Map<string, number>;
}) {
  return function transformer(tree: HastRoot) {
    function parcourir(noeud: { children?: ElementContent[] }) {
      if (!Array.isArray(noeud.children)) return;
      for (const enfant of noeud.children) {
        if (enfant.type !== "element") continue;

        if (enfant.tagName === "h2" || enfant.tagName === "h3") {
          const texte = extraireTexteVisible(enfant).replace(/\s+/g, " ").trim();
          if (texte.length > 0) {
            const base = slugifier(texte, "section");
            const compteur = (options.slugCounts.get(base) ?? 0) + 1;
            options.slugCounts.set(base, compteur);
            const slugUnique = compteur === 1 ? base : `${base}-${compteur}`;

            enfant.properties = {
              ...enfant.properties,
              id: slugUnique,
            };

            options.headings.push({
              id: `${PREFIXE_ID_ANCRE}${slugUnique}`,
              text: texte,
              level: enfant.tagName === "h2" ? 2 : 3,
            });
          }
        }

        parcourir(enfant);
      }
    }

    parcourir(tree as unknown as { children?: ElementContent[] });
  };
}

// Encapsule les tables GFM dans un conteneur scrollable pour éviter tout débordement mobile.
function rehypeWrapTables() {
  return function transformer(tree: HastRoot) {
    function parcourir(parent: { children?: ElementContent[] }) {
      if (!Array.isArray(parent.children)) return;
      for (let i = 0; i < parent.children.length; i += 1) {
        const enfant = parent.children[i];
        if (enfant.type !== "element") continue;
        if (enfant.tagName === "table") {
          parent.children[i] = {
            type: "element",
            tagName: "div",
            properties: { className: ["table-wrap"] },
            children: [enfant],
          };
          continue;
        }
        parcourir(enfant);
      }
    }

    parcourir(tree as unknown as { children?: ElementContent[] });
  };
}

async function rendreBlocProse(
  markdown: string,
  headings: TocHeading[],
  slugCounts: Map<string, number>,
): Promise<string> {
  const processeur = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkCallouts)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeHeadingIds, { headings, slugCounts })
    .use(rehypeSanitize, SCHEMA_SANITISATION)
    .use(rehypeKatex, { trust: false, strict: "ignore" })
    .use(rehypeWrapTables)
    .use(rehypeStringify);

  const fichier = await processeur.process(markdown);
  return String(fichier);
}

export async function renderMarkdownSegments(
  markdown: string,
): Promise<{ segments: MarkdownSegment[]; headings: TocHeading[] }> {
  const chunks = decouperEnBlocs(markdown);
  const segments: MarkdownSegment[] = [];
  const headings: TocHeading[] = [];
  const slugCounts = new Map<string, number>();

  for (const chunk of chunks) {
    if (chunk.type === "mermaid") {
      segments.push({ type: "mermaid", code: chunk.code });
    } else if (chunk.type === "schema") {
      segments.push(
        chunk.label
          ? { type: "schema", slug: chunk.slug, label: chunk.label }
          : { type: "schema", slug: chunk.slug },
      );
    } else {
      const html = await rendreBlocProse(chunk.markdown, headings, slugCounts);
      if (html.trim().length > 0) {
        segments.push({ type: "html", html });
      }
    }
  }

  return { segments, headings };
}
