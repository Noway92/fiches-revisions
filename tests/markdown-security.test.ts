import { describe, expect, it } from "vitest";
import { renderMarkdownSegments } from "@/lib/markdown";
import { estSlugSchemaValide, SCHEMA_SLUG_REGEX } from "@/lib/schema-slug";

function htmlConcatene(segments: Awaited<ReturnType<typeof renderMarkdownSegments>>["segments"]) {
  return segments
    .filter((s): s is { type: "html"; html: string } => s.type === "html")
    .map((s) => s.html)
    .join("\n");
}

describe("estSlugSchemaValide", () => {
  it("accepte les noms de fichiers HTML simples", () => {
    expect(SCHEMA_SLUG_REGEX.test("cycle-krebs.html")).toBe(true);
    expect(estSlugSchemaValide("mon_schema_01.html")).toBe(true);
    expect(estSlugSchemaValide("Architecture.HTML")).toBe(true);
  });

  it("refuse les traversals, chemins imbriqués, query strings et extensions invalides", () => {
    expect(estSlugSchemaValide("../etc/passwd")).toBe(false);
    expect(estSlugSchemaValide("a.html?x=1")).toBe(false);
    expect(estSlugSchemaValide("sous/dossier.html")).toBe(false);
    expect(estSlugSchemaValide("script.js")).toBe(false);
    expect(estSlugSchemaValide("-debut.html")).toBe(false);
    expect(estSlugSchemaValide("")).toBe(false);
  });
});

describe("renderMarkdownSegments — fonctionnalités Markdown & pédagogiques", () => {
  it("rend les tableaux GFM, listes, tâches et génère un sommaire français dédupliqué", async () => {
    const md = [
      "## Théorème d'Euler",
      "",
      "- Élément 1",
      "- [x] Fait",
      "",
      "| Variable | Unité |",
      "| --- | --- |",
      "| $U$ | Volt |",
      "",
      "### Cas particulier",
      "",
      "### Cas particulier",
    ].join("\n");

    const { segments, headings } = await renderMarkdownSegments(md);
    const html = htmlConcatene(segments);

    expect(html).toContain('<div class="table-wrap"><table>');
    expect(html).toContain("Volt");
    expect(html).toContain('type="checkbox"');
    expect(headings).toEqual([
      { id: "sec-theoreme-d-euler", text: "Théorème d'Euler", level: 2 },
      { id: "sec-cas-particulier", text: "Cas particulier", level: 3 },
      { id: "sec-cas-particulier-2", text: "Cas particulier", level: 3 },
    ]);
    expect(html).toContain('id="sec-theoreme-d-euler"');
    expect(html).toContain('id="sec-cas-particulier-2"');
  });

  it("transforme les encadrés [!definition], [!formule], [!attention], [!exemple] (accents/casse + titre perso)", async () => {
    const md = [
      "> [!DÉFINITION] Continuité",
      "> Une fonction est continue en $a$.",
      "",
      "> [!formule]",
      "> $E = mc^2$",
      "",
      "> [!Attention]",
      "> Ne pas diviser par zéro.",
      "",
      "> [!exemple] Cas simple",
      "> $f(x) = x$.",
    ].join("\n");

    const { segments } = await renderMarkdownSegments(md);
    const html = htmlConcatene(segments);

    expect(html).toContain('<div class="callout callout-definition">');
    expect(html).toContain('<p class="callout-title">Continuité</p>');
    expect(html).toContain('<div class="callout callout-formule">');
    expect(html).toContain('<p class="callout-title">Formule</p>');
    expect(html).toContain('<div class="callout callout-attention">');
    expect(html).toContain('<p class="callout-title">Attention</p>');
    expect(html).toContain('<div class="callout callout-exemple">');
    expect(html).toContain('<p class="callout-title">Cas simple</p>');
  });

  it("conserve les blocs dépliables <details> et <summary> avec attribut open", async () => {
    const md = "<details open>\n<summary>Question</summary>\n\nRéponse exacte.\n</details>";
    const { segments } = await renderMarkdownSegments(md);
    const html = htmlConcatene(segments);

    expect(html).toContain("<details open>");
    expect(html).toContain("<summary>Question</summary>");
    expect(html).toContain("Réponse exacte.");
  });

  it("rend KaTeX inline et display et gère le LaTeX cassé sans lever d'exception", async () => {
    const md = [
      "Formule inline : $\\alpha + \\beta = \\gamma$.",
      "",
      "$$",
      "\\int_0^1 x^2\\,dx = \\frac{1}{3}",
      "$$",
      "",
      "Cassé : $\\newcommand_invalide{abc$",
    ].join("\n");

    const { segments } = await renderMarkdownSegments(md);
    const html = htmlConcatene(segments);

    expect(html).toContain('class="katex"');
    expect(html).toContain('class="katex-display"');
    expect(html).toContain("newcommand_invalide");
  });

  it("extrait les blocs ```mermaid``` et les directives ::schema[...] valides dans l'ordre", async () => {
    const md = [
      "## Architecture",
      "",
      "```mermaid",
      "flowchart LR",
      "  A --> B",
      "```",
      "",
      "::schema[mon-schema.html] Schéma complet",
      "",
      "Paragraphe final.",
    ].join("\n");

    const { segments } = await renderMarkdownSegments(md);

    expect(segments.map((s) => s.type)).toEqual(["html", "mermaid", "schema", "html"]);
    expect(segments[1]).toEqual({
      type: "mermaid",
      code: "flowchart LR\n  A --> B",
    });
    expect(segments[2]).toEqual({
      type: "schema",
      slug: "mon-schema.html",
      label: "Schéma complet",
    });
  });

  it("n'extrait pas ::schema[...] situé à l'intérieur d'un bloc de code", async () => {
    const md = ["```md", "::schema[mon-schema.html]", "```"].join("\n");
    const { segments } = await renderMarkdownSegments(md);

    expect(segments.every((s) => s.type !== "schema")).toBe(true);
    expect(htmlConcatene(segments)).toContain("::schema[mon-schema.html]");
  });
});

describe("renderMarkdownSegments — sécurité anti-XSS & anti-traversal", () => {
  it("neutralise <script>, <img onerror>, onclick sur <details>, <style> et <iframe>", async () => {
    const md = [
      '<script>alert(1)</script>',
      '<img src="x" onerror="alert(1)" />',
      '<details open onclick="alert(1)"><summary onmouseover="alert(2)">Q</summary>A</details>',
      '<style>body{display:none}</style>',
      '<iframe src="https://evil.example"></iframe>',
    ].join("\n\n");

    const { segments } = await renderMarkdownSegments(md);
    const html = htmlConcatene(segments);

    expect(html).not.toMatch(/<script/i);
    expect(html).not.toContain("alert(1)");
    expect(html).not.toContain("alert(2)");
    expect(html).not.toMatch(/\sonerror\s*=/i);
    expect(html).not.toMatch(/\sonclick\s*=/i);
    expect(html).not.toMatch(/\sonmouseover\s*=/i);
    expect(html).not.toMatch(/<style/i);
    expect(html).not.toContain("display:none");
    expect(html).not.toMatch(/<iframe/i);
    expect(html).toContain("<details open>");
    expect(html).toContain("<summary>Q</summary>");
  });

  it("bloque les liens javascript: en Markdown et via KaTeX \\href (trust: false)", async () => {
    const md = [
      "[lien malveillant](javascript:alert(1))",
      "",
      "$\\href{javascript:alert(1)}{x}$",
    ].join("\n");

    const { segments } = await renderMarkdownSegments(md);
    const html = htmlConcatene(segments);

    // Aucun attribut href (ni sur le lien Markdown, ni généré par KaTeX \href avec trust: false).
    expect(html).not.toMatch(/\bhref\s*=/i);
    expect(html).toContain("#cc0000");
  });

  it("rejette les directives ::schema invalides et supprime data-schema en HTML brut", async () => {
    const md = [
      "::schema[../etc/passwd]",
      "",
      "::schema[a.html?x=1]",
      "",
      '<div data-schema="../etc/passwd" class="evil-class">Contenu</div>',
    ].join("\n");

    const { segments } = await renderMarkdownSegments(md);
    const html = htmlConcatene(segments);

    expect(segments.some((s) => s.type === "schema")).toBe(false);
    expect(html).toContain("::schema[../etc/passwd]");
    expect(html).toContain("::schema[a.html?x=1]");
    expect(html).not.toContain("data-schema");
    expect(html).not.toContain("evil-class");
    expect(html).not.toMatch(/<a\b/i);
  });
});
