"use client";

import {
  Check,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ActionIa, FournisseurIa, MessageHistoriqueIa } from "@/lib/ia";
import type { MarkdownSegment } from "@/lib/markdown";
import type { FicheDetail } from "@/lib/types";
import MarkdownSegmentsView from "./MarkdownSegmentsView";

interface IaSheetProps {
  fiche: FicheDetail;
  ouvert: boolean;
  onFermer: () => void;
}

interface TourIa {
  id: string;
  libelleUtilisateur: string;
  promptHistorique: string;
  markdown: string;
  previewSegments: MarkdownSegment[];
  fournisseur: FournisseurIa;
  ajoute: boolean;
  ajoutEnCours: boolean;
  erreurAjout: string | null;
}

const MAX_TOURS_MEMOIRE = 5;
const LONGUEUR_MAX_QUESTION = 2_000;

const ACTIONS_RAPIDES: ReadonlyArray<{
  action: Exclude<ActionIa, "libre">;
  label: string;
}> = [
  { action: "simplifier", label: "Expliquer plus simplement" },
  { action: "mermaid", label: "Schéma Mermaid" },
  { action: "questions", label: "5 questions de révision" },
  { action: "approfondir", label: "Approfondir un point" },
];

const NOMS_FOURNISSEURS: Record<FournisseurIa, string> = {
  groq: "Groq",
  gemini: "Gemini",
  openrouter: "OpenRouter",
};

export default function IaSheet({ fiche, ouvert, onFermer }: IaSheetProps) {
  const router = useRouter();
  const [tours, setTours] = useState<TourIa[]>([]);
  const [question, setQuestion] = useState("");
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const contenuCourantRef = useRef(fiche.contenu_md);
  const ajoutEnCoursRef = useRef(false);
  const compteurTourRef = useRef(0);
  const basListeRef = useRef<HTMLDivElement | null>(null);
  const ajoutEnCoursGlobal = tours.some((t) => t.ajoutEnCours);

  useEffect(() => {
    contenuCourantRef.current = fiche.contenu_md;
  }, [fiche.contenu_md]);

  useEffect(() => {
    if (!ouvert) return;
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
  }, [ouvert, onFermer]);

  useEffect(() => {
    if (!ouvert) return;
    basListeRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [ouvert, tours.length, chargement]);

  async function envoyerRequete(action: ActionIa, texteLibre?: string) {
    if (chargement) return;

    const precision = (texteLibre ?? question).trim();
    if (action === "libre" && precision.length === 0) return;

    const actionRapide = ACTIONS_RAPIDES.find((item) => item.action === action);
    const libelleUtilisateur = actionRapide
      ? precision
        ? `${actionRapide.label} : ${precision}`
        : actionRapide.label
      : precision;

    const historique: MessageHistoriqueIa[] = tours
      .slice(-MAX_TOURS_MEMOIRE)
      .flatMap((tour) => [
        { role: "user" as const, contenu: tour.promptHistorique },
        { role: "assistant" as const, contenu: tour.markdown },
      ]);

    setChargement(true);
    setErreur(null);
    setQuestion("");

    try {
      const res = await fetch("/api/ia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ficheId: fiche.id,
          action,
          question: precision || undefined,
          historique,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        markdown?: string;
        previewSegments?: MarkdownSegment[];
        fournisseur?: FournisseurIa;
        erreur?: string;
      };

      if (!res.ok || !payload.markdown || !Array.isArray(payload.previewSegments)) {
        setErreur(payload.erreur ?? "Impossible d'obtenir une réponse de l'assistant IA.");
        if (action === "libre") {
          setQuestion(precision);
        }
        return;
      }

      compteurTourRef.current += 1;
      const nouveauTour: TourIa = {
        id: `tour-${compteurTourRef.current}`,
        libelleUtilisateur,
        promptHistorique: libelleUtilisateur,
        markdown: payload.markdown,
        previewSegments: payload.previewSegments,
        fournisseur: payload.fournisseur ?? "groq",
        ajoute: false,
        ajoutEnCours: false,
        erreurAjout: null,
      };

      setTours((precedents) => [...precedents, nouveauTour].slice(-MAX_TOURS_MEMOIRE));
    } catch {
      setErreur("Erreur réseau lors de la communication avec l'assistant IA.");
      if (action === "libre") {
        setQuestion(precision);
      }
    } finally {
      setChargement(false);
    }
  }

  async function ajouterALaFiche(tourId: string) {
    if (ajoutEnCoursRef.current) return;
    const cible = tours.find((t) => t.id === tourId);
    if (!cible || cible.ajoute || cible.ajoutEnCours) return;

    ajoutEnCoursRef.current = true;
    setTours((liste) =>
      liste.map((t) =>
        t.id === tourId ? { ...t, ajoutEnCours: true, erreurAjout: null } : t,
      ),
    );

    const base = contenuCourantRef.current.trimEnd();
    const ajout = cible.markdown.trim();
    const nouveauContenu = base.length > 0 ? `${base}\n\n${ajout}\n` : `${ajout}\n`;

    try {
      // PATCH sans source_hash : préserve la détection 3-voies côté synchro PC.
      const res = await fetch(`/api/fiches/${fiche.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contenu_md: nouveauContenu }),
      });

      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { erreur?: string };
        setTours((liste) =>
          liste.map((t) =>
            t.id === tourId
              ? {
                  ...t,
                  ajoutEnCours: false,
                  erreurAjout:
                    payload.erreur ?? "Impossible d'ajouter ce bloc à la fiche.",
                }
              : t,
          ),
        );
        return;
      }

      contenuCourantRef.current = nouveauContenu;
      setTours((liste) =>
        liste.map((t) =>
          t.id === tourId ? { ...t, ajoutEnCours: false, ajoute: true } : t,
        ),
      );
      router.refresh();
    } catch {
      setTours((liste) =>
        liste.map((t) =>
          t.id === tourId
            ? {
                ...t,
                ajoutEnCours: false,
                erreurAjout: "Erreur réseau lors de l'enregistrement.",
              }
            : t,
        ),
      );
    } finally {
      ajoutEnCoursRef.current = false;
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void envoyerRequete("libre");
  }

  function reinitialiserSession() {
    setTours([]);
    setErreur(null);
  }

  if (!ouvert) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[2px] md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titre-sheet-ia"
      onClick={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
    >
      <div className="animate-sheet-entree flex h-[85dvh] w-full flex-col rounded-t-3xl border-t border-border bg-bg shadow-2xl md:h-full md:w-[440px] md:max-w-[92vw] md:rounded-none md:border-l md:border-t-0">
        <div className="flex justify-center pt-2.5 md:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-border" />
        </div>

        <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="titre-sheet-ia"
                className="text-base font-semibold leading-tight tracking-tight text-text"
              >
                Assistant IA
              </h2>
              <p className="truncate text-xs text-text-muted">{fiche.titre}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {tours.length > 0 ? (
              <button
                type="button"
                onClick={reinitialiserSession}
                disabled={chargement || ajoutEnCoursGlobal}
                aria-label="Effacer la conversation"
                title="Nouvelle session"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-surface-hover hover:text-text disabled:opacity-50"
              >
                <RotateCcw className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            ) : null}

            <button
              type="button"
              onClick={onFermer}
              aria-label="Fermer l'assistant IA"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="border-b border-border/80 bg-surface/40 px-4 py-3 sm:px-5">
          <div className="grid grid-cols-2 gap-2">
            {ACTIONS_RAPIDES.map((item) => (
              <button
                key={item.action}
                type="button"
                disabled={chargement}
                onClick={() => void envoyerRequete(item.action)}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-surface px-2.5 py-2 text-center text-xs font-medium leading-snug text-text transition-colors hover:border-accent/40 hover:bg-surface-hover active:scale-[0.98] disabled:opacity-55"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {tours.length === 0 && !chargement ? (
            <div className="rounded-2xl border border-dashed border-border bg-surface/50 px-4 py-6 text-center">
              <Sparkles
                className="mx-auto mb-2.5 h-5 w-5 text-accent"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-text">
                Enrichissez cette fiche en un clic
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-text-muted">
                Choisissez une action rapide ci-dessus ou posez une question libre.
                Chaque réponse est prévisualisée (LaTeX, encadrés, Mermaid) avant
                ajout à votre fiche.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {tours.map((tour) => (
                <div key={tour.id} className="space-y-2.5">
                  <div className="flex justify-end">
                    <p className="max-w-[85%] rounded-2xl rounded-tr-md bg-accent-soft px-3.5 py-2.5 text-sm leading-relaxed text-text">
                      {tour.libelleUtilisateur}
                    </p>
                  </div>

                  <div className="min-w-0 overflow-x-hidden rounded-2xl border border-border bg-surface p-3.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-accent">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        <span>Proposition</span>
                      </span>
                      <span className="text-[11px] text-text-muted">
                        {NOMS_FOURNISSEURS[tour.fournisseur]}
                      </span>
                    </div>

                    <MarkdownSegmentsView segments={tour.previewSegments} />

                    {tour.erreurAjout ? (
                      <p
                        role="alert"
                        className="mt-3 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger"
                      >
                        {tour.erreurAjout}
                      </p>
                    ) : null}

                    <div className="mt-3.5 flex items-center justify-end border-t border-border/80 pt-3">
                      <button
                        type="button"
                        onClick={() => void ajouterALaFiche(tour.id)}
                        disabled={tour.ajoute || ajoutEnCoursGlobal}
                        className={
                          tour.ajoute
                            ? "inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-callout-exemple-border/40 bg-callout-exemple-bg px-3.5 text-xs font-semibold text-callout-exemple-text"
                            : "inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg transition-opacity hover:opacity-92 active:scale-[0.98] disabled:opacity-60"
                        }
                      >
                        {tour.ajoutEnCours ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Ajout en cours…</span>
                          </>
                        ) : tour.ajoute ? (
                          <>
                            <Check className="h-4 w-4" aria-hidden="true" />
                            <span>Ajouté à la fiche ✓</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            <span>Ajouter à la fiche</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {chargement ? (
            <div
              role="status"
              aria-live="polite"
              className="mt-4 flex items-center gap-2.5 rounded-2xl border border-border bg-surface px-4 py-3 text-sm text-text-muted"
            >
              <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
              <span>Génération en cours…</span>
            </div>
          ) : null}

          {erreur ? (
            <div
              role="alert"
              className="mt-4 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {erreur}
            </div>
          ) : null}

          <div ref={basListeRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="border-t border-border bg-bg px-4 pt-3 sm:px-5"
          style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
        >
          <div className="flex items-end gap-2">
            <label htmlFor="champ-question-ia" className="sr-only">
              Poser une question sur cette fiche
            </label>
            <textarea
              id="champ-question-ia"
              rows={2}
              maxLength={LONGUEUR_MAX_QUESTION}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void envoyerRequete("libre");
                }
              }}
              placeholder="Poser une question ou préciser une action…"
              disabled={chargement}
              className="min-h-11 flex-1 resize-none rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm leading-snug text-text placeholder:text-text-muted focus:border-accent focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={chargement || question.trim().length === 0}
              aria-label="Envoyer à l'assistant IA"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg transition-opacity hover:opacity-92 active:scale-95 disabled:opacity-45"
            >
              {chargement ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {question.length > 1600 ? (
            <p className="mt-1 text-right text-[11px] text-text-muted">
              {question.length} / {LONGUEUR_MAX_QUESTION}
            </p>
          ) : null}
        </form>
      </div>
    </div>
  );
}
