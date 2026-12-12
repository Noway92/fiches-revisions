import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const requireUserMock = vi.fn();
const obtenirFicheMock = vi.fn();
const listerFichesMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireUser: () => requireUserMock(),
}));

vi.mock("@/lib/db/fiches", () => ({
  obtenirFiche: (...args: unknown[]) => obtenirFicheMock(...args),
  listerFiches: (...args: unknown[]) => listerFichesMock(...args),
}));

import { maxDuration, POST } from "@/app/api/ia/route";
import {
  appelerIa,
  construirePromptAction,
  ErreurIa,
  LONGUEUR_MAX_CONTEXTE_IA,
  tronquerContexte,
} from "@/lib/ia";
import type { FicheDetail, FicheListItem } from "@/lib/types";

const VALID_FICHE_ID = "11111111-2222-4333-8444-555555555555";
const VALID_MATIERE_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

const ENV_KEYS = [
  "GROQ_API_KEY",
  "GROQ_MODEL",
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "OPENROUTER_API_KEY",
  "OPENROUTER_MODEL",
] as const;

const originalEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};
const originalFetch = globalThis.fetch;

function reponseChatJson(content: string, status = 200): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content } }],
    }),
    {
      status,
      headers: { "Content-Type": "application/json" },
    },
  );
}

function creerFicheTest(overrides: Partial<FicheDetail> = {}): FicheDetail {
  return {
    id: VALID_FICHE_ID,
    user_id: "user-1",
    matiere_id: VALID_MATIERE_ID,
    titre: "Intégration par parties",
    slug: "integration-par-parties",
    resume: "Formule et méthode d'intégration par parties.",
    contenu_md: "## Formule\n\n$$\\int u'v = [uv] - \\int uv'$$",
    tags: ["analyse", "calcul"],
    favori: false,
    source_hash: "hash-pc-1",
    cree_le: "2026-12-10T10:00:00Z",
    mis_a_jour_le: "2026-12-11T10:00:00Z",
    ...overrides,
  };
}

function creerRequeteJson(corps: unknown): Request {
  return new Request("http://localhost:3000/api/ia", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corps),
  });
}

beforeEach(() => {
  requireUserMock.mockReset();
  obtenirFicheMock.mockReset();
  listerFichesMock.mockReset();

  for (const key of ENV_KEYS) {
    originalEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of ENV_KEYS) {
    const val = originalEnv[key];
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }
  vi.restoreAllMocks();
});

describe("lib/ia — helpers tronquerContexte & construirePromptAction", () => {
  it("tronque le contexte au-delà de 25 000 caractères tout en normalisant CRLF", () => {
    const court = "Ligne 1\r\nLigne 2";
    expect(tronquerContexte(court, LONGUEUR_MAX_CONTEXTE_IA)).toBe("Ligne 1\nLigne 2");

    const tresLong = "A".repeat(30_000);
    const tronque = tronquerContexte(tresLong, LONGUEUR_MAX_CONTEXTE_IA);
    expect(tronque.length).toBeLessThanOrEqual(25_000);
    expect(tronque).toContain("contenu tronqué");
  });

  it("construit les prompts pour les 4 actions rapides et la question libre", () => {
    expect(construirePromptAction("simplifier")).toContain("[!exemple]");
    expect(construirePromptAction("mermaid")).toContain("mermaid");
    expect(construirePromptAction("questions")).toContain("<details>");
    expect(construirePromptAction("approfondir", "cas limites")).toContain("cas limites");
    expect(construirePromptAction("libre", "  Pourquoi ?  ")).toBe("Pourquoi ?");
  });
});

describe("lib/ia — appelerIa & chaîne de fallback Groq -> Gemini -> OpenRouter", () => {
  it("échoue avec ErreurIa 503 si aucune clé API n'est configurée", async () => {
    await expect(
      appelerIa({
        contexte: { titre: "Test", contenuMd: "Contenu" },
        action: "simplifier",
      }),
    ).rejects.toMatchObject({
      name: "ErreurIa",
      code: "NON_CONFIGURE",
      status: 503,
    });
  });

  it("appelle Groq en priorité avec max_tokens=1500 et retourne sa réponse", async () => {
    process.env.GROQ_API_KEY = "gsk_test_key";
    process.env.GEMINI_API_KEY = "gem_test_key";

    const fetchMock = vi.fn().mockResolvedValueOnce(reponseChatJson("## Résumé clair"));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await appelerIa({
      contexte: {
        titre: "Théorème de Bayes",
        contenuMd: "A".repeat(28_000),
        titresMatiere: ["Probabilités conditionnelles"],
      },
      action: "simplifier",
    });

    expect(res).toEqual({ markdown: "## Résumé clair", fournisseur: "groq" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    const body = JSON.parse(String(init.body)) as {
      model: string;
      max_tokens: number;
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.model).toBe("openai/gpt-oss-120b");
    expect(body.max_tokens).toBe(1500);
    // Le contexte système contient la fiche tronquée (<= 25 000 car.) et les titres de la matière.
    const messageContexte = body.messages[1].content;
    expect(messageContexte).toContain("Probabilités conditionnelles");
    expect(messageContexte).toContain("contenu tronqué");
    expect(messageContexte.length).toBeLessThan(26_000);
  });

  it("bascule automatiquement sur Gemini si Groq renvoie 429 ou 500", async () => {
    process.env.GROQ_API_KEY = "gsk_test_key";
    process.env.GEMINI_API_KEY = "gem_test_key";

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(reponseChatJson("Réponse Gemini après 429"))
      .mockResolvedValueOnce(new Response("internal error", { status: 500 }))
      .mockResolvedValueOnce(reponseChatJson("Réponse Gemini après 500"));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res429 = await appelerIa({
      contexte: { titre: "Optique", contenuMd: "Lois de Snell-Descartes" },
      action: "questions",
    });
    expect(res429).toEqual({
      markdown: "Réponse Gemini après 429",
      fournisseur: "gemini",
    });
    expect(fetchMock.mock.calls[1][0]).toBe(
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    );

    const res500 = await appelerIa({
      contexte: { titre: "Optique", contenuMd: "Lois de Snell-Descartes" },
      action: "approfondir",
    });
    expect(res500).toEqual({
      markdown: "Réponse Gemini après 500",
      fournisseur: "gemini",
    });
  });

  it("bascule sur OpenRouter si Groq échoue (erreur réseau) et Gemini renvoie 503", async () => {
    process.env.GROQ_API_KEY = "gsk_test_key";
    process.env.GEMINI_API_KEY = "gem_test_key";
    process.env.OPENROUTER_API_KEY = "or_test_key";

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce(new Response("service unavailable", { status: 503 }))
      .mockResolvedValueOnce(reponseChatJson("Réponse OpenRouter"));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await appelerIa({
      contexte: { titre: "Chimie", contenuMd: "Réactions acido-basiques" },
      action: "mermaid",
    });

    expect(res).toEqual({
      markdown: "Réponse OpenRouter",
      fournisseur: "openrouter",
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][0]).toBe(
      "https://openrouter.ai/api/v1/chat/completions",
    );
  });

  it("lève une ErreurIa 429 quand tous les fournisseurs sont en rate-limit", async () => {
    process.env.GROQ_API_KEY = "gsk_test_key";

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("too many requests", { status: 429 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    let erreurCapturee: unknown;
    try {
      await appelerIa({
        contexte: { titre: "Test", contenuMd: "Texte" },
        action: "simplifier",
      });
    } catch (err) {
      erreurCapturee = err;
    }

    expect(erreurCapturee).toBeInstanceOf(ErreurIa);
    expect((erreurCapturee as ErreurIa).status).toBe(429);
  });

  it("distingue 404 (modèle introuvable) de 401 (clé invalide) et bascule sur fallback en cas de 404", async () => {
    process.env.GROQ_API_KEY = "gsk_test_key";

    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("model not found", { status: 404 }))
      .mockResolvedValueOnce(new Response("unauthorized", { status: 401 })) as unknown as typeof fetch;

    await expect(
      appelerIa({
        contexte: { titre: "Test", contenuMd: "Texte" },
        action: "simplifier",
      }),
    ).rejects.toThrow("Modèle IA introuvable (openai/gpt-oss-120b)");

    await expect(
      appelerIa({
        contexte: { titre: "Test", contenuMd: "Texte" },
        action: "simplifier",
      }),
    ).rejects.toThrow("Clé API refusée");

    process.env.GEMINI_API_KEY = "gem_test_key";
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("model not found", { status: 404 }))
      .mockResolvedValueOnce(reponseChatJson("Secours Gemini OK")) as unknown as typeof fetch;

    const res = await appelerIa({
      contexte: { titre: "Test", contenuMd: "Texte" },
      action: "simplifier",
    });
    expect(res).toEqual({ markdown: "Secours Gemini OK", fournisseur: "gemini" });
  });

  it("borne les timeouts dans un budget global partagé de 25 s et coupe si le délai restant <= 1 s", async () => {
    process.env.GROQ_API_KEY = "gsk_test_key";
    process.env.GEMINI_API_KEY = "gem_test_key";
    process.env.OPENROUTER_API_KEY = "or_test_key";

    let horloge = 100_000;
    vi.spyOn(Date, "now").mockImplementation(() => horloge);
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");

    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () => {
        horloge += 12_000;
        throw new Error("Timeout Groq");
      })
      .mockImplementationOnce(async () => {
        horloge += 12_200;
        return new Response("service unavailable", { status: 503 });
      });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      appelerIa({
        contexte: { titre: "Algèbre", contenuMd: "Matrices" },
        action: "simplifier",
      }),
    ).rejects.toMatchObject({
      name: "ErreurIa",
      code: "FOURNISSEUR_INDISPONIBLE",
      status: 503,
    });

    // Groq et Gemini reçoivent au plus 12 000 ms ; OpenRouter est ignoré car il reste 800 ms <= 1 000 ms.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(timeoutSpy).toHaveBeenNthCalledWith(1, 12_000);
    expect(timeoutSpy).toHaveBeenNthCalledWith(2, 12_000);
  });
});

describe("POST /api/ia — auth, validation, chargement serveur & sanitisation XSS", () => {
  const fakeDb = {} as SupabaseClient;
  const fakeUser = { id: "user-1", email: "etudiant@example.com" } as User;

  it("exporte maxDuration = 30 et vérifie requireUser()", async () => {
    expect(maxDuration).toBe(30);

    requireUserMock.mockResolvedValueOnce({
      ok: false,
      status: 401,
      response: NextResponse.json({ erreur: "Non connecté." }, { status: 401 }),
    });

    const res = await POST(
      creerRequeteJson({ ficheId: VALID_FICHE_ID, action: "simplifier" }),
    );
    expect(res.status).toBe(401);
    expect(obtenirFicheMock).not.toHaveBeenCalled();
  });

  it("rejette un ficheId invalide (400) et une question > 2000 caractères (400)", async () => {
    requireUserMock.mockResolvedValue({ ok: true, user: fakeUser, supabase: fakeDb });

    const resBadUuid = await POST(
      creerRequeteJson({ ficheId: "pas-un-uuid", action: "simplifier" }),
    );
    expect(resBadUuid.status).toBe(400);

    const resTooLong = await POST(
      creerRequeteJson({
        ficheId: VALID_FICHE_ID,
        action: "libre",
        question: "x".repeat(2001),
      }),
    );
    expect(resTooLong.status).toBe(400);

    const resEmptyLibre = await POST(
      creerRequeteJson({
        ficheId: VALID_FICHE_ID,
        action: "libre",
        question: "   ",
      }),
    );
    expect(resEmptyLibre.status).toBe(400);
  });

  it("retourne 404 si la fiche n'existe pas côté Supabase RLS", async () => {
    requireUserMock.mockResolvedValueOnce({ ok: true, user: fakeUser, supabase: fakeDb });
    obtenirFicheMock.mockResolvedValueOnce(null);

    const res = await POST(
      creerRequeteJson({ ficheId: VALID_FICHE_ID, action: "simplifier" }),
    );
    expect(res.status).toBe(404);
  });

  it("retourne 503 avec message explicite si GROQ_API_KEY n'est pas configurée", async () => {
    requireUserMock.mockResolvedValueOnce({ ok: true, user: fakeUser, supabase: fakeDb });
    obtenirFicheMock.mockResolvedValueOnce(creerFicheTest());
    listerFichesMock.mockResolvedValueOnce([]);

    const res = await POST(
      creerRequeteJson({ ficheId: VALID_FICHE_ID, action: "simplifier" }),
    );
    expect(res.status).toBe(503);
    const body = (await res.json()) as { erreur: string; code: string };
    expect(body.code).toBe("NON_CONFIGURE");
    expect(body.erreur).toContain("GROQ_API_KEY");
  });

  it("charge la fiche côté serveur et sanitise la sortie IA (neutralise <script> et onerror)", async () => {
    process.env.GROQ_API_KEY = "gsk_route_key";

    requireUserMock.mockResolvedValueOnce({ ok: true, user: fakeUser, supabase: fakeDb });
    const ficheServeur = creerFicheTest({
      contenu_md: "Contenu officiel serveur sur les séries de Fourier.",
    });
    const fichesSoeurs: FicheListItem[] = [
      {
        id: VALID_FICHE_ID,
        user_id: "user-1",
        matiere_id: VALID_MATIERE_ID,
        titre: ficheServeur.titre,
        slug: ficheServeur.slug,
        resume: "",
        tags: [],
        favori: false,
        cree_le: "2026-12-10T10:00:00Z",
        mis_a_jour_le: "2026-12-11T10:00:00Z",
      },
      {
        id: "99999999-2222-4333-8444-555555555555",
        user_id: "user-1",
        matiere_id: VALID_MATIERE_ID,
        titre: "Transformée de Laplace",
        slug: "transformee-de-laplace",
        resume: "",
        tags: [],
        favori: false,
        cree_le: "2026-12-10T10:00:00Z",
        mis_a_jour_le: "2026-12-11T10:00:00Z",
      },
    ];
    obtenirFicheMock.mockResolvedValueOnce(ficheServeur);
    listerFichesMock.mockResolvedValueOnce(fichesSoeurs);

    const reponseMalveillante = [
      "## Synthèse",
      "",
      '<script>alert("xss")</script>',
      '<img src="https://example.com/a.png" onerror="alert(2)" />',
      "",
      "> [!formule]",
      "> $e^{i\\pi} + 1 = 0$",
      "",
      "```mermaid",
      "flowchart LR",
      "  A --> B",
      "```",
    ].join("\n");

    const fetchMock = vi.fn().mockResolvedValueOnce(reponseChatJson(reponseMalveillante));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await POST(
      creerRequeteJson({
        ficheId: VALID_FICHE_ID,
        action: "libre",
        question: "Résume avec un schéma",
        // Champ intrus ignoré : le serveur doit charger depuis Supabase uniquement.
        contenu_md: "Texte falsifié par le client",
      }),
    );

    expect(res.status).toBe(200);
    expect(obtenirFicheMock).toHaveBeenCalledWith(fakeDb, VALID_FICHE_ID);
    expect(listerFichesMock).toHaveBeenCalledWith(fakeDb, { matiereId: VALID_MATIERE_ID });

    // Vérifie que le texte envoyé au LLM vient uniquement du serveur.
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sentPayload = String(init.body);
    expect(sentPayload).toContain("Contenu officiel serveur sur les séries de Fourier.");
    expect(sentPayload).toContain("Transformée de Laplace");
    expect(sentPayload).not.toContain("Texte falsifié par le client");

    const body = (await res.json()) as {
      markdown: string;
      fournisseur: string;
      previewSegments: Array<
        { type: "html"; html: string } | { type: "mermaid"; code: string }
      >;
    };

    expect(body.fournisseur).toBe("groq");
    expect(body.markdown).toBe(reponseMalveillante);
    expect(body.previewSegments.some((s) => s.type === "mermaid")).toBe(true);

    const html = body.previewSegments
      .filter((s): s is { type: "html"; html: string } => s.type === "html")
      .map((s) => s.html)
      .join("\n");

    expect(html).not.toMatch(/<script/i);
    expect(html).not.toContain('alert("xss")');
    expect(html).not.toMatch(/\sonerror\s*=/i);
    expect(html).toContain("callout-formule");
    expect(html).toContain('class="katex"');
  });
});
