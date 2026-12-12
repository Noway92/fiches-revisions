import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  calculerVersionSnapshot,
  cheminRetourValide,
  extraireFicheIdDepuisPathname,
  extraireTexteRecherche,
  filtrerFichesHorsLigne,
  normaliserPourRecherche,
  type FicheHorsLigne,
} from "@/lib/hors-ligne";
import type { Matiere } from "@/lib/types";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(),
}));

vi.mock("@/lib/db/matieres", () => ({
  listerMatieres: vi.fn(),
}));

vi.mock("@/lib/db/fiches", () => ({
  FICHE_DETAIL_COLUMNS:
    "id, user_id, matiere_id, titre, slug, resume, tags, favori, cree_le, mis_a_jour_le, contenu_md, source_hash",
  listerFiches: vi.fn(),
}));

import { GET } from "@/app/api/hors-ligne/route";
import { requireUser } from "@/lib/auth";
import { listerFiches } from "@/lib/db/fiches";
import { listerMatieres } from "@/lib/db/matieres";

const MATIERE_RESEAUX: Matiere = {
  id: "11111111-1111-4111-8111-111111111111",
  user_id: "user-1",
  nom: "Réseaux",
  slug: "reseaux",
  couleur: "#14b8a6",
  icone: "landmark",
  ordre: 0,
  cree_le: "2026-12-12T10:00:00Z",
};

const FICHE_META = {
  id: "22222222-2222-4222-8222-222222222222",
  user_id: "user-1",
  matiere_id: MATIERE_RESEAUX.id,
  titre: "Modèle OSI et TCP/IP",
  slug: "modele-osi-tcp-ip",
  resume: "Les 7 couches réseau",
  tags: ["osi", "tcp"],
  favori: true,
  cree_le: "2026-12-12T10:00:00Z",
  mis_a_jour_le: "2026-12-12T11:00:00Z",
};

describe("lib/hors-ligne", () => {
  it("normalise les accents, garde le code recherchable et exclut mermaid/::schema", () => {
    expect(normaliserPourRecherche("  Réseaux & Équations  ")).toBe("reseaux & equations");
    const texte = extraireTexteRecherche(
      [
        "## Définition",
        "",
        "Le **routage** IP.",
        "```python",
        "def dijkstra_shortest_path():",
        "    return 42",
        "```",
        "```mermaid",
        "graph TD",
        "A-->B",
        "```",
        "::schema[demo.html]",
        "<script>alert(1)</script>",
      ].join("\n"),
    );
    expect(texte).toContain("definition");
    expect(texte).toContain("routage ip");
    expect(texte).toContain("dijkstra_shortest_path");
    expect(texte).not.toContain("graph td");
    expect(texte).not.toContain("::schema");
  });

  it("calcule une version déterministe sensible aux modifications", () => {
    const v1 = calculerVersionSnapshot([MATIERE_RESEAUX], [FICHE_META]);
    const v2 = calculerVersionSnapshot([MATIERE_RESEAUX], [FICHE_META]);
    const v3 = calculerVersionSnapshot([MATIERE_RESEAUX], [{ ...FICHE_META, favori: false }]);

    expect(v1).toBe(v2);
    expect(v1).not.toBe(v3);
  });

  it("extrait uniquement les UUID valides de /fiches/[id]", () => {
    expect(
      extraireFicheIdDepuisPathname("/fiches/22222222-2222-4222-8222-222222222222"),
    ).toBe("22222222-2222-4222-8222-222222222222");
    expect(extraireFicheIdDepuisPathname("/fiches/nouvelle")).toBeNull();
    expect(extraireFicheIdDepuisPathname("/")).toBeNull();
  });

  it("bloque les open-redirects et boucles sur ?depuis= (cheminRetourValide)", () => {
    const origin = "https://fiches.leyhuelic.fr";
    expect(cheminRetourValide("/", origin)).toBe("/");
    expect(
      cheminRetourValide("/fiches/22222222-2222-4222-8222-222222222222", origin),
    ).toBe("/fiches/22222222-2222-4222-8222-222222222222");

    // Vecteurs open-redirect (backslash, tab/newline, double slash, dot-segment, URL absolue)
    expect(cheminRetourValide("/\\evil.com", origin)).toBeNull();
    expect(cheminRetourValide("/\t/evil.com", origin)).toBeNull();
    expect(cheminRetourValide("/\n/evil.com", origin)).toBeNull();
    expect(cheminRetourValide("//evil.com", origin)).toBeNull();
    expect(cheminRetourValide("/..//evil.com", origin)).toBeNull();
    expect(cheminRetourValide("/a/..//evil.com", origin)).toBeNull();
    expect(cheminRetourValide("https://evil.com", origin)).toBeNull();

    // Boucles ou routes techniques interdites
    expect(cheminRetourValide("/hors-ligne", origin)).toBeNull();
    expect(cheminRetourValide("/hors-ligne/", origin)).toBeNull();
    expect(cheminRetourValide("/hors-ligne?x=1", origin)).toBeNull();
    expect(cheminRetourValide("/api/hors-ligne", origin)).toBeNull();
    expect(cheminRetourValide("/auth/deconnexion", origin)).toBeNull();
    expect(cheminRetourValide("/schemas/demo.html", origin)).toBeNull();
  });

  it("filtre par matière, favoris, tag et recherche multi-termes sans accent", () => {
    const ficheReseaux: FicheHorsLigne = {
      ...FICHE_META,
      segments: [],
      headings: [],
      texteRecherche: "couche transport tcp udp routage",
    };
    const ficheDl: FicheHorsLigne = {
      ...FICHE_META,
      id: "33333333-3333-4333-8333-333333333333",
      matiere_id: "99999999-9999-4999-8999-999999999999",
      titre: "Transformers",
      resume: "Attention multi-têtes",
      tags: ["dl"],
      favori: false,
      segments: [],
      headings: [],
      texteRecherche: "self attention softmax",
    };
    const fiches = [ficheReseaux, ficheDl];

    expect(filtrerFichesHorsLigne(fiches, { q: "modele routage" }).map((f) => f.id)).toEqual([
      ficheReseaux.id,
    ]);
    expect(filtrerFichesHorsLigne(fiches, { favoriSeulement: true }).map((f) => f.id)).toEqual([
      ficheReseaux.id,
    ]);
    expect(filtrerFichesHorsLigne(fiches, { tag: "DL" }).map((f) => f.id)).toEqual([ficheDl.id]);
    expect(
      filtrerFichesHorsLigne(fiches, { matiereId: MATIERE_RESEAUX.id }).map((f) => f.id),
    ).toEqual([ficheReseaux.id]);
  });
});

describe("GET /api/hors-ligne", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refuse les requêtes non authentifiées (401) et non autorisées (403) sans toucher la DB", async () => {
    vi.mocked(requireUser).mockResolvedValueOnce({
      ok: false,
      status: 401,
      response: NextResponse.json({ erreur: "Non connecté." }, { status: 401 }),
    });
    const res401 = await GET(new NextRequest("http://localhost:3000/api/hors-ligne"));
    expect(res401.status).toBe(401);

    vi.mocked(requireUser).mockResolvedValueOnce({
      ok: false,
      status: 403,
      response: NextResponse.json({ erreur: "Compte non autorisé." }, { status: 403 }),
    });
    const res403 = await GET(new NextRequest("http://localhost:3000/api/hors-ligne"));
    expect(res403.status).toBe(403);

    expect(listerMatieres).not.toHaveBeenCalled();
    expect(listerFiches).not.toHaveBeenCalled();
  });

  it("court-circuite sans relire contenu_md quand la version client est déjà à jour", async () => {
    const fromMock = vi.fn();
    vi.mocked(requireUser).mockResolvedValue({
      ok: true,
      user: { id: "user-1", email: "user@example.com" } as never,
      supabase: { from: fromMock } as never,
    });
    vi.mocked(listerMatieres).mockResolvedValue([MATIERE_RESEAUX]);
    vi.mocked(listerFiches).mockResolvedValue([FICHE_META]);

    const version = calculerVersionSnapshot([MATIERE_RESEAUX], [FICHE_META]);
    const res = await GET(
      new NextRequest(`http://localhost:3000/api/hors-ligne?version=${encodeURIComponent(version)}`),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = (await res.json()) as { aJour: boolean; version: string };
    expect(body).toEqual({ aJour: true, version });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("renvoie le snapshot sanitisé sur version périmée (XSS neutralisé, sans contenu_md/source_hash)", async () => {
    const order2 = vi.fn().mockResolvedValue({
      data: [
        {
          ...FICHE_META,
          contenu_md: "## Cours\n\n$E=mc^2$\n\n<script>alert(1)</script>",
          source_hash: "secret-hash",
        },
      ],
      error: null,
    });
    const order1 = vi.fn().mockReturnValue({ order: order2 });
    const select = vi.fn().mockReturnValue({ order: order1 });
    const fromMock = vi.fn().mockReturnValue({ select });

    vi.mocked(requireUser).mockResolvedValue({
      ok: true,
      user: { id: "user-1", email: "user@example.com" } as never,
      supabase: { from: fromMock } as never,
    });
    vi.mocked(listerMatieres).mockResolvedValue([MATIERE_RESEAUX]);
    vi.mocked(listerFiches).mockResolvedValue([FICHE_META]);

    const res = await GET(new NextRequest("http://localhost:3000/api/hors-ligne?version=stale"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");

    const body = (await res.json()) as {
      aJour: boolean;
      version: string;
      snapshot: { version: string; fiches: Array<FicheHorsLigne & Record<string, unknown>> };
    };
    expect(body.aJour).toBe(false);
    expect(body.version).toBe(body.snapshot.version);
    expect(body.snapshot.fiches).toHaveLength(1);
    const fiche = body.snapshot.fiches[0];
    expect("contenu_md" in fiche).toBe(false);
    expect("source_hash" in fiche).toBe(false);
    const htmlConcat = fiche.segments
      .filter((s) => s.type === "html")
      .map((s) => s.html)
      .join("\n");
    expect(htmlConcat).not.toContain("<script");
    expect(htmlConcat).toContain("katex");
  });

  it("retourne 500 avec Cache-Control: private, no-store en cas d'erreur DB", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      vi.mocked(requireUser).mockResolvedValue({
        ok: true,
        user: { id: "user-1", email: "user@example.com" } as never,
        supabase: {} as never,
      });
      vi.mocked(listerMatieres).mockRejectedValue(new Error("DB down"));

      const res = await GET(new NextRequest("http://localhost:3000/api/hors-ligne"));
      expect(res.status).toBe(500);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    } finally {
      consoleSpy.mockRestore();
    }
  });
});
