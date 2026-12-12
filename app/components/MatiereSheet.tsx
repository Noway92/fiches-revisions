"use client";

import {
  ArrowDown,
  ArrowUp,
  Check,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  COULEUR_MATIERE_DEFAUT,
  COULEURS_MATIERE,
  ICONE_MATIERE_DEFAUT,
  ICONES_MATIERE,
  type IconeMatiere,
  type Matiere,
} from "@/lib/types";
import MatiereIcon from "./MatiereIcon";

interface MatiereSheetProps {
  matieres: Matiere[];
  compteursParMatiere: Record<string, number>;
  onFermer: () => void;
  onMatieresChange: (matieres: Matiere[]) => void;
  onMatiereSupprimee: (id: string) => void;
}

export default function MatiereSheet({
  matieres,
  compteursParMatiere,
  onFermer,
  onMatieresChange,
  onMatiereSupprimee,
}: MatiereSheetProps) {
  const [editionId, setEditionId] = useState<string | null>(null);
  const [nom, setNom] = useState("");
  const [couleur, setCouleur] = useState(COULEUR_MATIERE_DEFAUT);
  const [icone, setIcone] = useState<IconeMatiere>(ICONE_MATIERE_DEFAUT);
  const [enCours, setEnCours] = useState(false);
  const [reordonnementEnCours, setReordonnementEnCours] = useState(false);
  const [confirmationSuppressionId, setConfirmationSuppressionId] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    const precedentOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onFermer();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = precedentOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onFermer]);

  function reinitialiserFormulaire() {
    setEditionId(null);
    setNom("");
    setCouleur(COULEUR_MATIERE_DEFAUT);
    setIcone(ICONE_MATIERE_DEFAUT);
    setErreur(null);
  }

  function commencerEdition(matiere: Matiere) {
    setEditionId(matiere.id);
    setNom(matiere.nom);
    setCouleur(matiere.couleur);
    setIcone(matiere.icone);
    setConfirmationSuppressionId(null);
    setErreur(null);
  }

  async function soumettreFormulaire(e: FormEvent) {
    e.preventDefault();
    const nomNettoye = nom.trim();
    if (!nomNettoye) {
      setErreur("Saisissez un nom de matière.");
      return;
    }

    setEnCours(true);
    setErreur(null);

    try {
      if (editionId) {
        const res = await fetch(`/api/matieres/${editionId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nom: nomNettoye, couleur, icone }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          matiere?: Matiere;
          erreur?: string;
        };
        if (!res.ok || !payload.matiere) {
          setErreur(payload.erreur ?? "Impossible de modifier la matière.");
          return;
        }
        const miseAJour = payload.matiere;
        onMatieresChange(
          matieres.map((m) => (m.id === miseAJour.id ? miseAJour : m)),
        );
        reinitialiserFormulaire();
      } else {
        const ordreSuivant =
          matieres.length > 0 ? Math.max(...matieres.map((m) => m.ordre)) + 1 : 0;
        const res = await fetch("/api/matieres", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nom: nomNettoye,
            couleur,
            icone,
            ordre: ordreSuivant,
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          matiere?: Matiere;
          erreur?: string;
        };
        if (!res.ok || !payload.matiere) {
          setErreur(payload.erreur ?? "Impossible de créer la matière.");
          return;
        }
        onMatieresChange([...matieres, payload.matiere]);
        reinitialiserFormulaire();
      }
    } catch {
      setErreur("Erreur réseau. Réessayez dans un instant.");
    } finally {
      setEnCours(false);
    }
  }

  async function deplacerMatiere(index: number, delta: -1 | 1) {
    const cible = index + delta;
    if (cible < 0 || cible >= matieres.length || reordonnementEnCours) return;

    setErreur(null);
    setReordonnementEnCours(true);

    const precedentes = matieres;
    const reordonnees = [...matieres];
    const [deplacee] = reordonnees.splice(index, 1);
    reordonnees.splice(cible, 0, deplacee);

    const avecNouveauxOrdres = reordonnees.map((m, idx) => ({
      ...m,
      ordre: idx,
    }));

    const aMettreAJour = avecNouveauxOrdres.filter((m) => {
      const ancienne = precedentes.find((p) => p.id === m.id);
      return ancienne && ancienne.ordre !== m.ordre;
    });

    onMatieresChange(avecNouveauxOrdres);

    try {
      const reponses = await Promise.all(
        aMettreAJour.map((m) =>
          fetch(`/api/matieres/${m.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ordre: m.ordre }),
          }),
        ),
      );
      if (reponses.some((r) => !r.ok)) {
        onMatieresChange(precedentes);
        setErreur("Impossible d'enregistrer le nouvel ordre.");
      }
    } catch {
      onMatieresChange(precedentes);
      setErreur("Erreur réseau lors du réordonnement.");
    } finally {
      setReordonnementEnCours(false);
    }
  }

  async function executerSuppression(matiere: Matiere) {
    setEnCours(true);
    setErreur(null);
    try {
      const res = await fetch(`/api/matieres/${matiere.id}`, {
        method: "DELETE",
      });
      const payload = (await res.json().catch(() => ({}))) as { erreur?: string };
      if (!res.ok) {
        setErreur(payload.erreur ?? "Impossible de supprimer cette matière.");
        setConfirmationSuppressionId(null);
        return;
      }
      onMatieresChange(matieres.filter((m) => m.id !== matiere.id));
      onMatiereSupprimee(matiere.id);
      if (editionId === matiere.id) {
        reinitialiserFormulaire();
      }
      setConfirmationSuppressionId(null);
    } catch {
      setErreur("Erreur réseau lors de la suppression.");
    } finally {
      setEnCours(false);
    }
  }

  function demanderSuppression(matiere: Matiere) {
    const nbFiches = compteursParMatiere[matiere.id] ?? 0;
    if (nbFiches > 0) {
      // Déclenche directement la réponse 409 du serveur pour afficher le message explicite.
      void executerSuppression(matiere);
      return;
    }
    setErreur(null);
    setConfirmationSuppressionId(matiere.id);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[2px] md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titre-sheet-matieres"
      onClick={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
    >
      <div
        className="animate-sheet-entree flex max-h-[88dvh] w-full flex-col rounded-t-3xl border border-border bg-bg shadow-2xl md:max-w-lg md:rounded-2xl"
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      >
        <div className="flex justify-center pt-2.5 md:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-border" />
        </div>

        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div>
            <h2 id="titre-sheet-matieres" className="text-base font-semibold tracking-tight">
              Gérer les matières
            </h2>
            <p className="text-xs text-text-muted">
              Organisez vos cours, couleurs et icônes.
            </p>
          </div>
          <button
            type="button"
            onClick={onFermer}
            aria-label="Fermer"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {erreur ? (
            <div
              role="alert"
              className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm text-danger"
            >
              {erreur}
            </div>
          ) : null}

          <form
            onSubmit={soumettreFormulaire}
            className="space-y-4 rounded-2xl border border-border bg-surface p-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                {editionId ? "Modifier la matière" : "Nouvelle matière"}
              </span>
              {editionId ? (
                <button
                  type="button"
                  onClick={reinitialiserFormulaire}
                  className="text-xs font-medium text-text-muted hover:text-text"
                >
                  Annuler l&apos;édition
                </button>
              ) : null}
            </div>

            <div>
              <label htmlFor="champ-nom-matiere" className="sr-only">
                Nom de la matière
              </label>
              <input
                id="champ-nom-matiere"
                type="text"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                maxLength={80}
                placeholder="Ex. Mathématiques, Droit civil…"
                className="min-h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-sm text-text placeholder:text-text-muted/70 focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-text-muted">Couleur</p>
              <div className="grid grid-cols-5 gap-2">
                {COULEURS_MATIERE.map((c) => {
                  const selectionnee = couleur.toLowerCase() === c.hex.toLowerCase();
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setCouleur(c.hex)}
                      aria-label={c.nom}
                      aria-pressed={selectionnee}
                      className="flex h-11 items-center justify-center rounded-xl border border-border bg-bg transition-colors hover:bg-surface-hover"
                    >
                      <span
                        className="flex h-6 w-6 items-center justify-center rounded-full"
                        style={{ backgroundColor: c.hex }}
                      >
                        {selectionnee ? (
                          <Check className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-text-muted">Icône</p>
              <div className="grid grid-cols-6 gap-2">
                {ICONES_MATIERE.map((ic) => {
                  const selectionnee = icone === ic;
                  return (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setIcone(ic)}
                      aria-label={`Icône ${ic}`}
                      aria-pressed={selectionnee}
                      className={
                        selectionnee
                          ? "flex h-11 items-center justify-center rounded-xl border text-text transition-colors"
                          : "flex h-11 items-center justify-center rounded-xl border border-border bg-bg text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
                      }
                      style={
                        selectionnee
                          ? {
                              backgroundColor: `${couleur}20`,
                              borderColor: couleur,
                              color: couleur,
                            }
                          : undefined
                      }
                    >
                      <MatiereIcon icone={ic} className="h-[18px] w-[18px]" />
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={enCours}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-92 disabled:opacity-60"
            >
              {editionId ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>{enCours ? "Enregistrement…" : "Enregistrer"}</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{enCours ? "Ajout…" : "Ajouter la matière"}</span>
                </>
              )}
            </button>
          </form>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
              Matières existantes ({matieres.length})
            </h3>

            {matieres.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-text-muted">
                Aucune matière créée pour l&apos;instant.
              </p>
            ) : (
              <ul className="space-y-2">
                {matieres.map((matiere, index) => {
                  const nbFiches = compteursParMatiere[matiere.id] ?? 0;
                  const confirmeSuppression = confirmationSuppressionId === matiere.id;

                  return (
                    <li
                      key={matiere.id}
                      className="rounded-2xl border border-border bg-surface p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5 pl-1">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                            style={{
                              backgroundColor: `${matiere.couleur}1e`,
                              color: matiere.couleur,
                            }}
                          >
                            <MatiereIcon icone={matiere.icone} className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-text">
                              {matiere.nom}
                            </p>
                            <p className="text-xs text-text-muted">
                              {nbFiches} {nbFiches > 1 ? "fiches" : "fiche"}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => void deplacerMatiere(index, -1)}
                            disabled={index === 0 || reordonnementEnCours}
                            aria-label={`Monter ${matiere.nom}`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-surface-hover hover:text-text disabled:opacity-30"
                          >
                            <ArrowUp className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deplacerMatiere(index, 1)}
                            disabled={index === matieres.length - 1 || reordonnementEnCours}
                            aria-label={`Descendre ${matiere.nom}`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-surface-hover hover:text-text disabled:opacity-30"
                          >
                            <ArrowDown className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => commencerEdition(matiere)}
                            aria-label={`Modifier ${matiere.nom}`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => demanderSuppression(matiere)}
                            disabled={enCours}
                            aria-label={`Supprimer ${matiere.nom}`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {confirmeSuppression ? (
                        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2">
                          <span className="text-xs font-medium text-danger">
                            Supprimer « {matiere.nom} » ?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmationSuppressionId(null)}
                              className="min-h-11 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-text"
                            >
                              Annuler
                            </button>
                            <button
                              type="button"
                              onClick={() => void executerSuppression(matiere)}
                              disabled={enCours}
                              className="min-h-11 rounded-lg bg-danger px-2.5 text-xs font-medium text-white disabled:opacity-60"
                            >
                              Confirmer
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
