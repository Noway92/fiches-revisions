import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const requireUserMock = vi.fn();
const obtenirFicheMock = vi.fn();
const listerFichesMock = vi.fn();
const listerMatieresMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireUser: () => requireUserMock(),
}));

vi.mock("@/lib/db/fiches", () => ({
  obtenirFiche: (...args: unknown[]) => obtenirFicheMock(...args),
  listerFiches: (...args: unknown[]) => listerFichesMock(...args),
}));

vi.mock("@/lib/db/matieres", () => ({
  listerMatieres: (...args: unknown[]) => listerMatieresMock(...args),
}));

import { POST } from "@/app/api/ia/global/route";
import {
  analyserPlacement,
  analyserSelection,
  construireIndex,
} from "@/lib/ia-global";
import type { FicheDetail, FicheListItem, Matiere } from "@/lib/types";

const MATIERE_RESEAUX = "aaaaaaaa-0000-4000-8000-000000000001";
const MATIERE_CLOUD = "aaaaaaaa-0000-4000-8000-000000000002";
const FICHE_OSI = "bbbbbbbb-0000-4000-8000-000000000001";
const FICHE_IAC = "bbbbbbbb-0000-4000-8000-000000000002";

const matieres = [
  { id: MATIERE_RESEAUX, nom: "Réseaux", ordre: 0 },
  { id: MATIERE_CLOUD, nom: "DevOps, Cloud & Sécurité", ordre: 1 },
] as Matiere[];

function fiche(id: string, matiere_id: string, titre: string): FicheListItem {
  return {
    id,
    user_id: "u1",
    matiere_id,
    titre,
    slug: titre.toLowerCase(),
    resume: `Résumé de ${titre}`,
    tags: ["tag-a"],
    favori: false,
    cree_le: "2026-12-10T10:00:00Z",
    mis_a_jour_le: "2026-12-10T10:00:00Z",
  };
}

const fiches = [
  fiche(FICHE_IAC, MATIERE_CLOUD, "IaC et Cloud"),
  fiche(FICHE_OSI, MATIERE_RESEAUX, "Modèle OSI"),
];
// Tri : matières dans l'ordre, puis titre → F1 = Modèle OSI, F2 = IaC et Cloud.
const index = construireIndex(matieres, fiches);

const ENV_KEYS = ["GROQ_API_KEY", "GEMINI_API_KEY", "OPENROUTER_API_KEY"] as const;
const originalFetch = globalThis.fetch;
const originalEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

function reponseChat(content: string): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function requete(corps: unknown): Request {
  return new Request("http://localhost:3000/api/ia/global", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corps),
  });
}

beforeEach(() => {
  requireUserMock.mockReset();
  obtenirFicheMock.mockReset();
  listerFichesMock.mockReset();
  listerMatieresMock.mockReset();
  for (const key of ENV_KEYS) {
    originalEnv[key] = process.env[key];
    delete process.env[key];
  }
  process.env.GROQ_API_KEY = "test-key";

  requireUserMock.mockResolvedValue({
    ok: true,
    user: { id: "u1" } as User,
    supabase: {} as SupabaseClient,
  });
  listerMatieresMock.mockResolvedValue(matieres);
  listerFichesMock.mockResolvedValue(fiches);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of ENV_KEYS) {
    const val = originalEnv[key];
    if (val === undefined) delete process.env[key];
    else process.env[key] = val;
  }
  vi.restoreAllMocks();
});

describe("construireIndex", () => {
  it("attribue des codes courts triés par matière puis titre, sans exposer d'UUID", () => {
    expect(index.fichesParCode.get("F1")?.id).toBe(FICHE_OSI);
    expect(index.fichesParCode.get("F2")?.id).toBe(FICHE_IAC);
    expect(index.matieresParCode.get("M2")?.id).toBe(MATIERE_CLOUD);
    expect(index.texte).toContain("F2 | M2 | IaC et Cloud");
    expect(index.texte).not.toContain(FICHE_IAC);
  });
});

describe("analyserPlacement", () => {
  it("retient une fiche existante et ses alternatives valides uniquement", () => {
    const brut = `{"decision":"existante","fiche":"F2","raison":"Cloud","alternatives":[{"fiche":"F1","raison":"proche"},{"fiche":"F99","raison":"inventée"},{"fiche":"F2","raison":"doublon"}]}
===MARKDOWN===
## Stockage objet

- Bucket`;
    const { proposition, markdown } = analyserPlacement(brut, index);
    expect(proposition.decision).toBe("existante");
    expect(proposition.ficheId).toBe(FICHE_IAC);
    expect(proposition.matiereId).toBe(MATIERE_CLOUD);
    expect(proposition.alternatives).toEqual([{ ficheId: FICHE_OSI, raison: "proche" }]);
    expect(proposition.raison).toBe("Cloud");
    expect(analyserPlacement(brut.replace('"Cloud"', '"Voir F2 en M2"'), index).proposition.raison).toBe(
      "Voir « IaC et Cloud » en « DevOps, Cloud & Sécurité »",
    );
    expect(proposition.titre).toBe("Stockage objet");
    expect(markdown).toBe("## Stockage objet\n\n- Bucket");
  });

  it("bascule en nouvelle fiche quand le code de fiche est inconnu et nettoie les tags", () => {
    const brut = `Voici : {"decision":"existante","fiche":"F42","matiere":"M1","titre":"Nouveau","resume":"R","tags":["#S3","Objet Storage","s3"]}
===MARKDOWN===
## Nouveau`;
    const { proposition } = analyserPlacement(brut, index);
    expect(proposition.decision).toBe("nouvelle");
    expect(proposition.ficheId).toBeNull();
    expect(proposition.matiereId).toBe(MATIERE_RESEAUX);
    expect(proposition.tags).toEqual(["s3", "objet-storage"]);
  });

  it("rejette une réponse sans séparateur, sans JSON ou sans Markdown", () => {
    expect(() => analyserPlacement('{"decision":"nouvelle"}', index)).toThrow();
    expect(() => analyserPlacement("pas de json\n===MARKDOWN===\n## X", index)).toThrow();
    expect(() => analyserPlacement('{"decision":"nouvelle"}\n===MARKDOWN===\n  ', index)).toThrow();
  });
});

describe("analyserSelection", () => {
  it("extrait les codes valides, sans doublon, 3 au maximum", () => {
    expect(analyserSelection("F2, f1, F2, F77", index).map((f) => f.id)).toEqual([
      FICHE_IAC,
      FICHE_OSI,
    ]);
    expect(analyserSelection("AUCUNE", index)).toEqual([]);
  });
});

describe("POST /api/ia/global", () => {
  it("renvoie la réponse d'auth quand l'utilisateur n'est pas connecté", async () => {
    requireUserMock.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ erreur: "Non authentifié." }, { status: 401 }),
    });
    const res = await POST(requete({ mode: "chercher", texte: "s3" }));
    expect(res.status).toBe(401);
  });

  it("valide le mode et la longueur du texte", async () => {
    expect((await POST(requete({ mode: "x", texte: "abc" }))).status).toBe(400);
    expect((await POST(requete({ mode: "chercher", texte: "  " }))).status).toBe(400);
    expect((await POST(requete({ mode: "ajouter", texte: "court" }))).status).toBe(400);
    expect(
      (await POST(requete({ mode: "ajouter", texte: "a".repeat(12_001) }))).status,
    ).toBe(400);
  });

  it("mode ajouter : propose un emplacement validé et un aperçu sanitisé", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      reponseChat(
        `{"decision":"existante","fiche":"F2","raison":"Cloud"}\n===MARKDOWN===\n## Stockage S3\n\n<script>alert(1)</script>\n\nTexte.`,
      ),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const res = await POST(
      requete({ mode: "ajouter", texte: "Systèmes de fichiers S3 : buckets et objets" }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.proposition.ficheId).toBe(FICHE_IAC);
    expect(JSON.stringify(data.previewSegments)).not.toContain("<script");
    // L'IA ne reçoit que des codes courts, jamais les UUID.
    const corpsEnvoye = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(JSON.stringify(corpsEnvoye)).not.toContain(FICHE_IAC);
  });

  it("mode chercher : sélection puis réponse avec les fiches consultées", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reponseChat("F2"))
      .mockResolvedValueOnce(reponseChat("Un bucket est un conteneur racine."));
    globalThis.fetch = fetchMock as typeof fetch;
    obtenirFicheMock.mockResolvedValue({
      ...fiches[0],
      contenu_md: "## GCS\n\nBuckets.",
      source_hash: null,
    } as FicheDetail);

    const res = await POST(requete({ mode: "chercher", texte: "C'est quoi un bucket ?" }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(obtenirFicheMock).toHaveBeenCalledWith(expect.anything(), FICHE_IAC);
    expect(data.sources).toEqual([{ id: FICHE_IAC, titre: "IaC et Cloud" }]);
  });

  it("mode chercher : aucune fiche pertinente → pas de second appel IA", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reponseChat("AUCUNE"));
    globalThis.fetch = fetchMock as typeof fetch;

    const res = await POST(requete({ mode: "chercher", texte: "recette de crêpes" }));
    const data = await res.json();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(data.sources).toEqual([]);
    expect(data.markdown).toContain("Ajouter");
  });

  it("mode ajouter : 409 sans matière, 502 si la réponse est tronquée, max_tokens proportionnel", async () => {
    listerMatieresMock.mockResolvedValueOnce([]);
    expect(
      (await POST(requete({ mode: "ajouter", texte: "Une information assez longue" }))).status,
    ).toBe(409);

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ finish_reason: "length", message: { content: '{"decision":"nouvelle"}\n===MARKDOWN===\n## X' } }],
        }),
        { status: 200 },
      ),
    );
    globalThis.fetch = fetchMock as typeof fetch;
    const res = await POST(requete({ mode: "ajouter", texte: "a".repeat(12_000) }));
    expect(res.status).toBe(502);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string).max_tokens).toBe(8_000);
  });

  it("laisse intacts les codes inconnus du texte (F1-score)", () => {
    const brut = `{"decision":"nouvelle","matiere":"M1","raison":"Parle du F1 et de F99"}\n===MARKDOWN===\n## X`;
    expect(analyserPlacement(brut, index).proposition.raison).toBe(
      "Parle du « Modèle OSI » et de F99",
    );
  });

  it("mode chercher : bibliothèque vide → aucun appel IA", async () => {
    listerFichesMock.mockResolvedValueOnce([]);
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as typeof fetch;
    const res = await POST(requete({ mode: "chercher", texte: "n'importe quoi" }));
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renvoie 502 quand la réponse de placement est inexploitable", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(reponseChat("n'importe quoi")) as typeof fetch;
    const res = await POST(
      requete({ mode: "ajouter", texte: "Une information assez longue à ranger" }),
    );
    expect(res.status).toBe(502);
  });
});
