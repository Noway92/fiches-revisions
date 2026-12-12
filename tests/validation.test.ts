import { describe, expect, it } from "vitest";
import { FICHE_LIST_COLUMNS } from "@/lib/db/fiches";
import { slugifier } from "@/lib/slug";
import {
  estCouleurHexValide,
  estIconeMatiereValide,
  estUuidValide,
  normaliserTags,
  validerCreationFiche,
  validerCreationMatiere,
  validerModificationFiche,
  validerModificationMatiere,
} from "@/lib/validation";

const UUID_VALIDE = "550e8400-e29b-41d4-a716-446655440000";

describe("slugifier", () => {
  it("normalise les accents, ligatures et séparateurs français", () => {
    expect(slugifier("Équations différentielles & intégrales")).toBe(
      "equations-differentielles-integrales",
    );
    expect(slugifier("Cœur d'algèbre — Œuvres & Æther")).toBe(
      "coeur-d-algebre-oeuvres-aether",
    );
  });

  it("supprime les tirets multiples et de bordure", () => {
    expect(slugifier("  --- Chapitre 1 :   Les bases !!! --- ")).toBe("chapitre-1-les-bases");
  });

  it("retourne le fallback sûr si le résultat est vide", () => {
    expect(slugifier("   ???   ")).toBe("sans-titre");
    expect(slugifier("!!!", "matiere")).toBe("matiere");
  });

  it("tronque proprement les chaînes très longues sans tiret final", () => {
    const slug = slugifier("a ".repeat(60));
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("estUuidValide, estCouleurHexValide & estIconeMatiereValide", () => {
  it("valide les UUID standards et rejette le reste", () => {
    expect(estUuidValide(UUID_VALIDE)).toBe(true);
    expect(estUuidValide(UUID_VALIDE.toUpperCase())).toBe(true);
    expect(estUuidValide("pas-un-uuid")).toBe(false);
    expect(estUuidValide("550e8400-e29b-41d4-a716-44665544000")).toBe(false);
    expect(estUuidValide(123)).toBe(false);
    expect(estUuidValide(null)).toBe(false);
  });

  it("valide les couleurs hexadécimales #rrggbb uniquement", () => {
    expect(estCouleurHexValide("#6366F1")).toBe(true);
    expect(estCouleurHexValide("#fff")).toBe(false);
    expect(estCouleurHexValide("6366f1")).toBe(false);
    expect(estCouleurHexValide("#zzzzzz")).toBe(false);
  });

  it("valide uniquement la liste d'icônes autorisées", () => {
    expect(estIconeMatiereValide("calculator")).toBe(true);
    expect(estIconeMatiereValide("file-text")).toBe(true);
    expect(estIconeMatiereValide("inconnue")).toBe(false);
    expect(estIconeMatiereValide(null)).toBe(false);
  });
});

describe("normaliserTags", () => {
  it("nettoie, met en minuscules, déduplique et conserve l'ordre", () => {
    const res = normaliserTags(["  Algèbre ", "algèbre", "", "   ", "TP   2", "Examen"]);
    expect(res).toEqual({ ok: true, data: ["algèbre", "tp 2", "examen"] });
  });

  it("rejette plus de 12 tags distincts", () => {
    const treize = Array.from({ length: 13 }, (_, i) => `tag-${i + 1}`);
    const res = normaliserTags(treize);
    expect(res.ok).toBe(false);
  });

  it("accepte 12 tags après déduplication", () => {
    const douzePlusDoublon = [...Array.from({ length: 12 }, (_, i) => `tag-${i + 1}`), "TAG-1"];
    const res = normaliserTags(douzePlusDoublon);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toHaveLength(12);
  });

  it("rejette un tag dépassant 32 caractères ou un type invalide", () => {
    expect(normaliserTags(["a".repeat(33)]).ok).toBe(false);
    expect(normaliserTags("pas-un-tableau").ok).toBe(false);
    expect(normaliserTags(["ok", 42]).ok).toBe(false);
  });
});

describe("validerCreationMatiere & validerModificationMatiere", () => {
  it("applique les valeurs par défaut et génère le slug à la création", () => {
    const res = validerCreationMatiere({ nom: "  Physique quantique  " });
    expect(res).toEqual({
      ok: true,
      data: {
        nom: "Physique quantique",
        slug: "physique-quantique",
        couleur: "#6366f1",
        icone: "book",
        ordre: 0,
      },
    });
  });

  it("valide les champs complets et ignore les champs non autorisés", () => {
    const res = validerCreationMatiere({
      nom: "Chimie",
      couleur: "#0EA5E9",
      icone: "flask",
      ordre: 3,
      id: UUID_VALIDE,
      user_id: UUID_VALIDE,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual({
        nom: "Chimie",
        slug: "chimie",
        couleur: "#0ea5e9",
        icone: "flask",
        ordre: 3,
      });
      expect("id" in res.data).toBe(false);
      expect("user_id" in res.data).toBe(false);
    }
  });

  it("rejette les noms vides, trop longs, couleurs/icônes/ordres invalides", () => {
    expect(validerCreationMatiere({ nom: "   " }).ok).toBe(false);
    expect(validerCreationMatiere({ nom: "a".repeat(81) }).ok).toBe(false);
    expect(validerCreationMatiere({ nom: "Maths", couleur: "rouge" }).ok).toBe(false);
    expect(validerCreationMatiere({ nom: "Maths", icone: "rocket" }).ok).toBe(false);
    expect(validerCreationMatiere({ nom: "Maths", ordre: 1.5 }).ok).toBe(false);
  });

  it("rejette une modification vide ou ne contenant que des champs interdits", () => {
    expect(validerModificationMatiere({}).ok).toBe(false);
    expect(validerModificationMatiere({ id: UUID_VALIDE, user_id: UUID_VALIDE }).ok).toBe(false);
  });

  it("met à jour le slug uniquement quand le nom est modifié", () => {
    const r1 = validerModificationMatiere({ couleur: "#10B981", ordre: 2 });
    expect(r1).toEqual({ ok: true, data: { couleur: "#10b981", ordre: 2 } });

    const r2 = validerModificationMatiere({ nom: "Histoire médiévale" });
    expect(r2).toEqual({
      ok: true,
      data: { nom: "Histoire médiévale", slug: "histoire-medievale" },
    });
  });
});

describe("validerCreationFiche & validerModificationFiche", () => {
  it("valide une création complète et ignore source_hash / user_id / id / fts", () => {
    const res = validerCreationFiche({
      matiere_id: UUID_VALIDE,
      titre: "  Théorème de Bayes  ",
      resume: "  Formule conditionnelle et arbre pondéré. ",
      contenu_md: "# Bayes\n\nP(A|B) = ...",
      tags: ["Probabilités", "PROBABILITÉS", "Examen"],
      favori: true,
      source_hash: "hash-injecte",
      user_id: UUID_VALIDE,
      id: UUID_VALIDE,
      fts: "injecte",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual({
        matiere_id: UUID_VALIDE,
        titre: "Théorème de Bayes",
        slug: "theoreme-de-bayes",
        resume: "Formule conditionnelle et arbre pondéré.",
        contenu_md: "# Bayes\n\nP(A|B) = ...",
        tags: ["probabilités", "examen"],
        favori: true,
      });
      expect("source_hash" in res.data).toBe(false);
      expect("user_id" in res.data).toBe(false);
      expect("id" in res.data).toBe(false);
      expect("fts" in res.data).toBe(false);
    }
  });

  it("rejette les champs invalides à la création", () => {
    expect(validerCreationFiche({ matiere_id: "invalide", titre: "Ok" }).ok).toBe(false);
    expect(validerCreationFiche({ matiere_id: UUID_VALIDE, titre: "" }).ok).toBe(false);
    expect(
      validerCreationFiche({ matiere_id: UUID_VALIDE, titre: "a".repeat(161) }).ok,
    ).toBe(false);
    expect(
      validerCreationFiche({ matiere_id: UUID_VALIDE, titre: "Ok", resume: "r".repeat(401) }).ok,
    ).toBe(false);
    expect(
      validerCreationFiche({ matiere_id: UUID_VALIDE, titre: "Ok", favori: "oui" }).ok,
    ).toBe(false);
  });

  it("interdit le passage de source_hash, user_id, id ou fts lors d'un PATCH", () => {
    const uniquementInterdits = validerModificationFiche({
      source_hash: "fake-sha256",
      user_id: UUID_VALIDE,
      id: UUID_VALIDE,
      fts: "hack",
      cree_le: "2020-01-01T00:00:00Z",
      mis_a_jour_le: "2020-01-01T00:00:00Z",
    });
    expect(uniquementInterdits.ok).toBe(false);

    const mixte = validerModificationFiche({
      favori: true,
      tags: ["  Formules ", "formules"],
      source_hash: "ne-doit-pas-passer",
      user_id: UUID_VALIDE,
      id: UUID_VALIDE,
      fts: "ne-doit-pas-passer",
    });
    expect(mixte.ok).toBe(true);
    if (mixte.ok) {
      expect(mixte.data).toEqual({ favori: true, tags: ["formules"] });
      expect(Object.keys(mixte.data).sort()).toEqual(["favori", "tags"]);
    }
  });
});

describe("FICHE_LIST_COLUMNS", () => {
  it("n'inclut jamais contenu_md ni fts dans la projection de liste", () => {
    const colonnes = FICHE_LIST_COLUMNS.split(",").map((c) => c.trim());
    expect(colonnes).not.toContain("contenu_md");
    expect(colonnes).not.toContain("fts");
    expect(colonnes).toContain("titre");
    expect(colonnes).toContain("tags");
    expect(colonnes).toContain("favori");
  });
});
