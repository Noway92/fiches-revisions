import { describe, expect, it } from "vitest";
import {
  calculerHashCanonique,
  correspondForceSlug,
  deciderActionPull,
  deciderActionPush,
  estFichierFicheSynchronisable,
  estSlugSyncValide,
  formaterFichierFiche,
  normaliserFinsDeLigne,
  normaliserTagsSync,
  parserFichierFiche,
  parseSyncArgs,
} from "@/lib/sync-core";
import { validerChampsFiche } from "@/lib/validation";

describe("normaliserFinsDeLigne & normaliserTagsSync", () => {
  it("normalise CRLF et CR en LF", () => {
    expect(normaliserFinsDeLigne("ligne 1\r\nligne 2\rligne 3\n")).toBe(
      "ligne 1\nligne 2\nligne 3\n",
    );
  });

  it("nettoie, déduplique, met en minuscules et trie les tags de façon déterministe", () => {
    expect(
      normaliserTagsSync(["  Examen ", "Algèbre", "examen", "", "   ", "TP   2", "algèbre"]),
    ).toEqual(["algèbre", "examen", "tp 2"]);
  });
});

describe("calculerHashCanonique", () => {
  it("produit le même hash pour CRLF Windows et LF Unix", () => {
    const lf = calculerHashCanonique({
      titre: "  Théorème de Bayes  ",
      resume: "Ligne 1\nLigne 2\n",
      tags: ["Probabilités", "Examen"],
      contenu_md: "# Bayes\n\nFormule : $P(A|B)$\n\n",
    });

    const crlf = calculerHashCanonique({
      titre: "Théorème de Bayes",
      resume: "Ligne 1\r\nLigne 2",
      tags: ["examen", "  probabilités  ", "EXAMEN"],
      contenu_md: "# Bayes\r\n\r\nFormule : $P(A|B)$\r\n",
    });

    expect(lf).toMatch(/^[0-9a-f]{64}$/);
    expect(crlf).toBe(lf);
  });

  it("exclut favori, couleur et icone du hash canonique", () => {
    const base = {
      titre: "Lois de Newton",
      matiere: "Physique",
      resume: "Les trois lois fondamentales de la mécanique.",
      tags: ["mécanique", "bac"],
      contenu_md: "## Première loi\n\nPrincipe d'inertie.",
    };

    const ficheA = parserFichierFiche(
      formaterFichierFiche({
        ...base,
        favori: false,
        couleur: "#6366f1",
        icone: "atom",
      }),
      "physique/lois-de-newton.md",
    );

    const ficheB = parserFichierFiche(
      formaterFichierFiche({
        ...base,
        favori: true,
        couleur: "#10b981",
        icone: "flask",
      }),
      "physique/lois-de-newton.md",
    );

    expect(ficheA.favori).toBe(false);
    expect(ficheB.favori).toBe(true);
    expect(calculerHashCanonique(ficheA)).toBe(calculerHashCanonique(ficheB));
  });

  it("change de hash dès qu'un champ métier (titre, resume, tags ou contenu_md) change", () => {
    const base = {
      titre: "Intégration par parties",
      resume: "Formule u'v.",
      tags: ["analyse"],
      contenu_md: "Contenu initial.",
    };
    const hBase = calculerHashCanonique(base);

    expect(calculerHashCanonique({ ...base, titre: "Intégration par parties (v2)" })).not.toBe(
      hBase,
    );
    expect(calculerHashCanonique({ ...base, resume: "Formule u'v et exemples." })).not.toBe(hBase);
    expect(calculerHashCanonique({ ...base, tags: ["analyse", "examen"] })).not.toBe(hBase);
    expect(calculerHashCanonique({ ...base, contenu_md: "Contenu modifié." })).not.toBe(hBase);
  });
});

describe("deciderActionPush", () => {
  it("retourne create si la fiche n'existe pas à distance", () => {
    expect(
      deciderActionPush({
        localHash: "H1",
        remoteCurrentHash: null,
        sourceHash: null,
        existeDistant: false,
      }),
    ).toBe("create");
  });

  it("retourne in-sync si local, distant et source_hash coïncident", () => {
    expect(
      deciderActionPush({
        localHash: "H1",
        remoteCurrentHash: "H1",
        sourceHash: "H1",
        existeDistant: true,
      }),
    ).toBe("in-sync");
  });

  it("retourne repair-hash si local et distant sont identiques mais source_hash est null ou obsolète", () => {
    expect(
      deciderActionPush({
        localHash: "H1",
        remoteCurrentHash: "H1",
        sourceHash: null,
        existeDistant: true,
      }),
    ).toBe("repair-hash");

    expect(
      deciderActionPush({
        localHash: "H2",
        remoteCurrentHash: "H2",
        sourceHash: "H1",
        existeDistant: true,
      }),
    ).toBe("repair-hash");
  });

  it("retourne conflict si source_hash est null (créée sur mobile) et le fichier local diffère", () => {
    expect(
      deciderActionPush({
        localHash: "H_LOCAL",
        remoteCurrentHash: "H_MOBILE",
        sourceHash: null,
        existeDistant: true,
      }),
    ).toBe("conflict");
  });

  it("retourne push si seul le fichier local a évolué par rapport à source_hash", () => {
    expect(
      deciderActionPush({
        localHash: "H2",
        remoteCurrentHash: "H1",
        sourceHash: "H1",
        existeDistant: true,
      }),
    ).toBe("push");
  });

  it("retourne mobile-newer si seule la version distante a évolué par rapport à source_hash", () => {
    expect(
      deciderActionPush({
        localHash: "H1",
        remoteCurrentHash: "H2",
        sourceHash: "H1",
        existeDistant: true,
      }),
    ).toBe("mobile-newer");
  });

  it("retourne conflict si local et distant ont tous deux divergé de source_hash", () => {
    expect(
      deciderActionPush({
        localHash: "H_PC",
        remoteCurrentHash: "H_MOBILE",
        sourceHash: "H1",
        existeDistant: true,
      }),
    ).toBe("conflict");
  });
});

describe("deciderActionPull", () => {
  it("retourne pull-new si le fichier local n'existe pas", () => {
    expect(
      deciderActionPull({
        localHash: null,
        remoteCurrentHash: "H1",
        sourceHash: null,
        existeLocal: false,
      }),
    ).toBe("pull-new");
  });

  it("retourne in-sync si local, distant et source_hash coïncident", () => {
    expect(
      deciderActionPull({
        localHash: "H1",
        remoteCurrentHash: "H1",
        sourceHash: "H1",
        existeLocal: true,
      }),
    ).toBe("in-sync");
  });

  it("retourne repair-hash si local et distant sont identiques mais source_hash diffère ou est null", () => {
    expect(
      deciderActionPull({
        localHash: "H1",
        remoteCurrentHash: "H1",
        sourceHash: null,
        existeLocal: true,
      }),
    ).toBe("repair-hash");

    expect(
      deciderActionPull({
        localHash: "H2",
        remoteCurrentHash: "H2",
        sourceHash: "H1",
        existeLocal: true,
      }),
    ).toBe("repair-hash");
  });

  it("retourne pull-update si local correspond à source_hash et distant a changé", () => {
    expect(
      deciderActionPull({
        localHash: "H1",
        remoteCurrentHash: "H2",
        sourceHash: "H1",
        existeLocal: true,
      }),
    ).toBe("pull-update");
  });

  it("retourne conflict si source_hash est null et local diffère du distant", () => {
    expect(
      deciderActionPull({
        localHash: "H_LOCAL",
        remoteCurrentHash: "H_REMOTE",
        sourceHash: null,
        existeLocal: true,
      }),
    ).toBe("conflict");
  });

  it("retourne local-ahead si seul le fichier local a évolué par rapport à source_hash", () => {
    expect(
      deciderActionPull({
        localHash: "H_PC",
        remoteCurrentHash: "H1",
        sourceHash: "H1",
        existeLocal: true,
      }),
    ).toBe("local-ahead");
  });

  it("retourne conflict si local et distant ont tous deux divergé de source_hash", () => {
    expect(
      deciderActionPull({
        localHash: "H_PC",
        remoteCurrentHash: "H_MOBILE",
        sourceHash: "H1",
        existeLocal: true,
      }),
    ).toBe("conflict");
  });

  it("scénario pull-before-push : fiche A modifiée sur PC et fiche B modifiée sur mobile", () => {
    // Fiche A : éditée uniquement sur PC → local-ahead (non bloquante au pull)
    expect(
      deciderActionPull({
        localHash: "H_A_PC",
        remoteCurrentHash: "H_A_BASE",
        sourceHash: "H_A_BASE",
        existeLocal: true,
      }),
    ).toBe("local-ahead");

    // Fiche B : éditée uniquement sur mobile → pull-update (téléchargée proprement)
    expect(
      deciderActionPull({
        localHash: "H_B_BASE",
        remoteCurrentHash: "H_B_MOBILE",
        sourceHash: "H_B_BASE",
        existeLocal: true,
      }),
    ).toBe("pull-update");
  });
});

describe("cycle complet 3-voies : create → mobile edit → push refusé → pull → PC edit → push", () => {
  it("protège l'édition mobile, réaligne source_hash au pull et conserve favori au push suivant", () => {
    const chemin = "mathematiques/theoreme-de-bayes.md";

    // 1. Création initiale sur PC (favori: false)
    let fichierLocal = formaterFichierFiche({
      titre: "Théorème de Bayes",
      matiere: "Mathématiques",
      resume: "Formule initiale",
      tags: ["probabilités"],
      favori: false,
      couleur: "#6366f1",
      icone: "calculator",
      contenu_md: "# Bayes\n\nVersion PC initiale.",
    });

    const parseeV1 = parserFichierFiche(fichierLocal, chemin);
    const h1 = calculerHashCanonique(parseeV1);

    expect(
      deciderActionPush({
        localHash: h1,
        remoteCurrentHash: null,
        sourceHash: null,
        existeDistant: false,
      }),
    ).toBe("create");

    // État base après create
    const remote = {
      titre: parseeV1.titre,
      resume: parseeV1.resume,
      tags: parseeV1.tags,
      contenu_md: parseeV1.contenu_md,
      favori: parseeV1.favori,
      source_hash: h1 as string | null,
    };

    // 2. L'utilisateur édite la fiche sur mobile ET l'épingle en favori (PATCH ne touche pas source_hash)
    remote.contenu_md = "# Bayes\n\nVersion enrichie sur mobile avec l'IA.";
    remote.favori = true;
    const h2 = calculerHashCanonique(remote);
    expect(h2).not.toBe(h1);

    // 3. Un sync:fiches PC avant pull doit être REFUSÉ (mobile-newer)
    expect(
      deciderActionPush({
        localHash: calculerHashCanonique(parserFichierFiche(fichierLocal, chemin)),
        remoteCurrentHash: h2,
        sourceHash: remote.source_hash,
        existeDistant: true,
      }),
    ).toBe("mobile-newer");

    // 4. sync:pull détecte pull-update, met à jour le fichier local et avance source_hash à H2
    expect(
      deciderActionPull({
        localHash: calculerHashCanonique(parserFichierFiche(fichierLocal, chemin)),
        remoteCurrentHash: h2,
        sourceHash: remote.source_hash,
        existeLocal: true,
      }),
    ).toBe("pull-update");

    fichierLocal = formaterFichierFiche({
      titre: remote.titre,
      matiere: "Mathématiques",
      resume: remote.resume,
      tags: remote.tags,
      favori: remote.favori,
      couleur: "#6366f1",
      icone: "calculator",
      contenu_md: remote.contenu_md,
    });
    remote.source_hash = h2;

    // Vérifie que le fichier pullé redonne exactement H2 (in-sync)
    const hashApresPull = calculerHashCanonique(parserFichierFiche(fichierLocal, chemin));
    expect(hashApresPull).toBe(h2);
    expect(
      deciderActionPush({
        localHash: hashApresPull,
        remoteCurrentHash: h2,
        sourceHash: remote.source_hash,
        existeDistant: true,
      }),
    ).toBe("in-sync");

    // 5. L'utilisateur édite maintenant sur PC (même si favori repasse à false dans le YAML)
    fichierLocal = formaterFichierFiche({
      titre: "Théorème de Bayes",
      matiere: "Mathématiques",
      resume: "Formule initiale + exemple",
      tags: ["probabilités", "examen"],
      favori: false,
      contenu_md: "# Bayes\n\nVersion enrichie sur mobile avec l'IA.\n\n## Exemple PC\n\nArbre pondéré.",
    });
    const parseeV3 = parserFichierFiche(fichierLocal, chemin);
    const h3 = calculerHashCanonique(parseeV3);
    expect(h3).not.toBe(h2);

    // 6. sync:fiches autorise maintenant un push propre
    expect(
      deciderActionPush({
        localHash: h3,
        remoteCurrentHash: calculerHashCanonique(remote),
        sourceHash: remote.source_hash,
        existeDistant: true,
      }),
    ).toBe("push");

    // Simulation de l'UPDATE push : favori n'est PAS dans le payload UPDATE
    remote.titre = parseeV3.titre;
    remote.resume = parseeV3.resume;
    remote.tags = parseeV3.tags;
    remote.contenu_md = parseeV3.contenu_md;
    remote.source_hash = h3;

    expect(remote.favori).toBe(true);
    expect(calculerHashCanonique(remote)).toBe(h3);
    expect(
      deciderActionPush({
        localHash: h3,
        remoteCurrentHash: calculerHashCanonique(remote),
        sourceHash: remote.source_hash,
        existeDistant: true,
      }),
    ).toBe("in-sync");
  });
});

describe("parserFichierFiche & formaterFichierFiche", () => {
  it("assure un aller-retour fidèle (parse ↔ format) avec frontmatter complet", () => {
    const entree = {
      titre: "Équations différentielles du 1er ordre",
      matiere: "Mathématiques",
      resume: "Résolution de y' + ay = b.",
      tags: ["Analyse", "examen", "analyse"],
      favori: true,
      couleur: "#0EA5E9",
      icone: "calculator" as const,
      contenu_md: "# Cours\n\n> [!formule]\n> $$y(t) = Ce^{-at} + \\frac{b}{a}$$",
    };

    const formate = formaterFichierFiche(entree);
    expect(formate).not.toContain("\r");
    expect(formate.endsWith("\n")).toBe(true);

    const parse1 = parserFichierFiche(formate, "mathematiques/equations-differentielles.md");
    expect(parse1).toEqual({
      relativePath: "mathematiques/equations-differentielles.md",
      matiereSlug: "mathematiques",
      ficheSlug: "equations-differentielles",
      titre: "Équations différentielles du 1er ordre",
      matiere: "Mathématiques",
      resume: "Résolution de y' + ay = b.",
      tags: ["analyse", "examen"],
      favori: true,
      couleur: "#0ea5e9",
      icone: "calculator",
      contenu_md: "# Cours\n\n> [!formule]\n> $$y(t) = Ce^{-at} + \\frac{b}{a}$$",
    });

    // Même fichier avec CRLF Windows doit produire le même hash canonique
    const parseCrlf = parserFichierFiche(
      formate.replace(/\n/g, "\r\n"),
      "fiches\\mathematiques\\equations-differentielles.md",
    );
    expect(calculerHashCanonique(parseCrlf)).toBe(calculerHashCanonique(parse1));
    expect(formaterFichierFiche(parse1)).toBe(formate);
  });

  it("applique des fallbacks propres depuis les slugs quand le frontmatter est minimal", () => {
    const brut = "# Contenu brut sans frontmatter\n\nTexte de révision.\n";
    const parse = parserFichierFiche(brut, "histoire-geo/guerre-froide.md");

    expect(parse.matiereSlug).toBe("histoire-geo");
    expect(parse.ficheSlug).toBe("guerre-froide");
    expect(parse.matiere).toBe("Histoire geo");
    expect(parse.titre).toBe("Guerre froide");
    expect(parse.resume).toBe("");
    expect(parse.tags).toEqual([]);
    expect(parse.favori).toBe(false);
    expect(parse.couleur).toBeUndefined();
    expect(parse.icone).toBeUndefined();
    expect(parse.contenu_md).toBe("# Contenu brut sans frontmatter\n\nTexte de révision.");
  });

  it("préserve les fiches vides et rejette les chemins invalides ou *.remote.md", () => {
    const vide = formaterFichierFiche({
      titre: "Brouillon",
      matiere: "Chimie",
      contenu_md: "",
    });
    const parseVide = parserFichierFiche(vide, "chimie/brouillon.md");
    expect(parseVide.contenu_md).toBe("");
    expect(calculerHashCanonique(parseVide)).toBe(
      calculerHashCanonique({ titre: "Brouillon", resume: "", tags: [], contenu_md: "" }),
    );

    expect(estFichierFicheSynchronisable("bayes.md")).toBe(true);
    expect(estFichierFicheSynchronisable("bayes.remote.md")).toBe(false);
    expect(estFichierFicheSynchronisable(".hidden.md")).toBe(false);
    expect(estFichierFicheSynchronisable("notes.txt")).toBe(false);

    expect(() => parserFichierFiche("# x", "README.md")).toThrow();
    expect(() => parserFichierFiche("# x", "maths/bayes.remote.md")).toThrow();
  });
});

describe("parseSyncArgs & correspondForceSlug", () => {
  it("parse --dry-run, --force répétable, --dir et --help", () => {
    expect(
      parseSyncArgs([
        "--dry-run",
        "--force",
        "theoreme-de-bayes",
        "--force=physique/lois-de-newton",
        "--dir",
        "mes-fiches",
      ]),
    ).toEqual({
      dryRun: true,
      forceSlugs: ["theoreme-de-bayes", "physique/lois-de-newton"],
      dir: "mes-fiches",
      help: false,
    });

    expect(parseSyncArgs(["--help"]).help).toBe(true);
    expect(() => parseSyncArgs(["--force"])).toThrow();
    expect(() => parseSyncArgs(["--inconnu"])).toThrow();
  });

  it("fait correspondre --force par fiche-slug ou matiere-slug/fiche-slug", () => {
    const forces = ["bayes", "physique/lois-de-newton.md"];
    expect(correspondForceSlug(forces, "maths", "bayes")).toBe(true);
    expect(correspondForceSlug(forces, "physique", "lois-de-newton")).toBe(true);
    expect(correspondForceSlug(forces, "chimie", "lois-de-newton")).toBe(false);
    expect(correspondForceSlug(forces, "maths", "autre")).toBe(false);
  });

  it("valide strictement les slugs sync et les limites de champs web", () => {
    expect(estSlugSyncValide("mathematiques")).toBe(true);
    expect(estSlugSyncValide("chapitre-1")).toBe(true);
    expect(estSlugSyncValide("../etc")).toBe(false);
    expect(estSlugSyncValide("a/b")).toBe(false);
    expect(estSlugSyncValide("-debut")).toBe(false);
    expect(estSlugSyncValide("Majuscule")).toBe(false);

    expect(
      validerChampsFiche({
        titre: "Fiche valide",
        resume: "Résumé court",
        tags: ["maths", "examen"],
        contenu_md: "# Contenu",
      }).ok,
    ).toBe(true);

    expect(
      validerChampsFiche({
        titre: "a".repeat(161),
        resume: "",
        tags: [],
        contenu_md: "",
      }).ok,
    ).toBe(false);

    expect(
      validerChampsFiche({
        titre: "Ok",
        resume: "r".repeat(401),
        tags: [],
        contenu_md: "",
      }).ok,
    ).toBe(false);

    expect(
      validerChampsFiche({
        titre: "Ok",
        resume: "",
        tags: Array.from({ length: 13 }, (_, i) => `tag-${i}`),
        contenu_md: "",
      }).ok,
    ).toBe(false);

    expect(
      validerChampsFiche({
        titre: "Ok",
        resume: "",
        tags: ["t".repeat(33)],
        contenu_md: "",
      }).ok,
    ).toBe(false);

    expect(
      validerChampsFiche({
        titre: "Ok",
        resume: "",
        tags: [],
        contenu_md: "x".repeat(500_001),
      }).ok,
    ).toBe(false);
  });
});
