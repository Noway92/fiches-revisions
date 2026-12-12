"use client";

import {
  ArrowLeft,
  List,
  Loader2,
  Pencil,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { MarkdownSegment, TocHeading } from "@/lib/markdown";
import type { FicheDetail, Matiere } from "@/lib/types";
import FicheEditor from "./FicheEditor";
import IaSheet from "./IaSheet";
import MarkdownSegmentsView from "./MarkdownSegmentsView";
import MatiereIcon from "./MatiereIcon";
import { TocMobileSheet, TocSidebar } from "./TocSheet";

interface FicheReaderProps {
  fiche: FicheDetail;
  matiere?: Matiere;
  matieres: Matiere[];
  segments: MarkdownSegment[];
  headings: TocHeading[];
}

function formaterDateComplete(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

export default function FicheReader({
  fiche,
  matiere,
  matieres,
  segments,
  headings,
}: FicheReaderProps) {
  const router = useRouter();
  const [modeEdition, setModeEdition] = useState(false);
  const [favoriOverride, setFavoriOverride] = useState<{
    base: boolean;
    valeur: boolean;
  } | null>(null);
  const [tocOuvert, setTocOuvert] = useState(false);
  const [iaOuvert, setIaOuvert] = useState(false);
  const [confirmationSuppression, setConfirmationSuppression] = useState(false);
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const favori =
    favoriOverride && favoriOverride.base === fiche.favori
      ? favoriOverride.valeur
      : fiche.favori;

  useEffect(() => {
    if (!confirmationSuppression) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !suppressionEnCours) {
        setConfirmationSuppression(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmationSuppression, suppressionEnCours]);

  async function basculerFavori() {
    const precedent = favori;
    const cible = !precedent;
    setFavoriOverride({ base: fiche.favori, valeur: cible });
    setErreur(null);
    try {
      const res = await fetch(`/api/fiches/${fiche.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favori: cible }),
      });
      if (!res.ok) {
        setFavoriOverride({ base: fiche.favori, valeur: precedent });
        setErreur("Impossible de mettre à jour le statut favori.");
      }
    } catch {
      setFavoriOverride({ base: fiche.favori, valeur: precedent });
      setErreur("Erreur réseau lors de la mise à jour du favori.");
    }
  }

  async function confirmerSuppression() {
    setSuppressionEnCours(true);
    setErreur(null);
    try {
      const res = await fetch(`/api/fiches/${fiche.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { erreur?: string };
        setErreur(payload.erreur ?? "Impossible de supprimer cette fiche.");
        setConfirmationSuppression(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setErreur("Erreur réseau lors de la suppression.");
      setConfirmationSuppression(false);
    } finally {
      setSuppressionEnCours(false);
    }
  }

  if (modeEdition) {
    return (
      <FicheEditor
        mode="edit"
        matieres={matieres}
        ficheInitiale={{ ...fiche, favori }}
        onCancel={() => setModeEdition(false)}
        onSaved={() => {
          setModeEdition(false);
          router.refresh();
        }}
      />
    );
  }

  const couleur = matiere?.couleur ?? "#6366f1";
  const aSommaire = headings.length > 0;

  return (
    <>
      <main className="mx-auto max-w-5xl px-4 pb-20 pt-4 sm:pt-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2.5 text-sm font-medium text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Bibliothèque</span>
          </Link>

          <div className="flex items-center gap-1.5">
            {aSommaire ? (
              <button
                type="button"
                onClick={() => setTocOuvert(true)}
                aria-label="Ouvrir le sommaire"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text transition-colors hover:bg-surface-hover active:scale-95 lg:hidden"
              >
                <List className="h-4 w-4 text-accent" aria-hidden="true" />
                <span>Sommaire</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setIaOuvert(true)}
              aria-label="Ouvrir l'assistant IA"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-accent/35 bg-accent-soft px-3 text-sm font-medium text-accent transition-colors hover:bg-accent/20 active:scale-95"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>IA</span>
            </button>

            <button
              type="button"
              onClick={() => void basculerFavori()}
              aria-label={favori ? "Retirer des favoris" : "Ajouter aux favoris"}
              aria-pressed={favori}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface text-text-muted transition-colors hover:bg-surface-hover hover:text-text active:scale-95"
            >
              <Star
                className={
                  favori
                    ? "h-[18px] w-[18px] fill-amber-400 text-amber-400"
                    : "h-[18px] w-[18px]"
                }
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => setModeEdition(true)}
              aria-label="Modifier la fiche"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-text transition-colors hover:bg-surface-hover active:scale-95"
            >
              <Pencil className="h-4 w-4 text-accent" aria-hidden="true" />
              <span className="hidden sm:inline">Modifier</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmationSuppression(true)}
              aria-label="Supprimer la fiche"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface text-text-muted transition-colors hover:border-danger/35 hover:bg-danger-soft hover:text-danger active:scale-95"
            >
              <Trash2 className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </div>
        </div>

        {erreur ? (
          <div
            role="alert"
            className="mb-5 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            {erreur}
          </div>
        ) : null}

        <div
          className={
            aSommaire
              ? "lg:flex lg:items-start lg:justify-between lg:gap-10"
              : "mx-auto max-w-3xl"
          }
        >
          <article className="min-w-0 flex-1 max-w-3xl">
            <header className="mb-7 border-b border-border/80 pb-6">
              <div className="flex flex-wrap items-center gap-2">
                {matiere ? (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: `${couleur}18`,
                      borderColor: `${couleur}38`,
                      color: couleur,
                    }}
                  >
                    <MatiereIcon icone={matiere.icone} className="h-3.5 w-3.5 shrink-0" />
                    <span>{matiere.nom}</span>
                  </span>
                ) : null}

                <time
                  dateTime={fiche.mis_a_jour_le}
                  suppressHydrationWarning
                  className="text-xs text-text-muted"
                >
                  Mis à jour le {formaterDateComplete(fiche.mis_a_jour_le)}
                </time>
              </div>

              <h1 className="mt-3.5 text-2xl font-bold leading-tight tracking-tight text-text sm:text-3xl">
                {fiche.titre}
              </h1>

              {fiche.resume ? (
                <p className="mt-2.5 text-[15px] leading-relaxed text-text-muted">
                  {fiche.resume}
                </p>
              ) : null}

              {fiche.tags.length > 0 ? (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {fiche.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-lg bg-surface-elevated px-2.5 py-1 text-xs font-medium text-text-muted"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              ) : null}
            </header>

            {segments.length === 0 ? (
              <section className="rounded-2xl border border-dashed border-border bg-surface/50 px-5 py-10 text-center">
                <p className="text-sm text-text-muted">
                  Cette fiche ne contient pas encore de contenu.
                </p>
                <button
                  type="button"
                  onClick={() => setModeEdition(true)}
                  className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-92"
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  <span>Rédiger le contenu</span>
                </button>
              </section>
            ) : (
              <MarkdownSegmentsView segments={segments} />
            )}
          </article>

          {aSommaire ? <TocSidebar headings={headings} /> : null}
        </div>
      </main>

      <TocMobileSheet
        headings={headings}
        ouvert={tocOuvert}
        onFermer={() => setTocOuvert(false)}
      />

      <IaSheet
        key={fiche.id}
        fiche={fiche}
        ouvert={iaOuvert}
        onFermer={() => setIaOuvert(false)}
      />

      {confirmationSuppression ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-4 backdrop-blur-[2px] sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titre-confirm-suppression"
          onClick={(e) => {
            if (e.target === e.currentTarget && !suppressionEnCours) {
              setConfirmationSuppression(false);
            }
          }}
        >
          <div
            className="animate-sheet-entree w-full max-w-md rounded-2xl border border-border bg-bg p-5 shadow-2xl"
            style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="titre-confirm-suppression"
                  className="text-base font-semibold tracking-tight text-text"
                >
                  Supprimer cette fiche ?
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-text-muted">
                  « {fiche.titre} » sera supprimée définitivement de votre bibliothèque.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmationSuppression(false)}
                disabled={suppressionEnCours}
                aria-label="Fermer"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-text-muted hover:bg-surface-hover hover:text-text"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmationSuppression(false)}
                disabled={suppressionEnCours}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-surface px-4 text-sm font-medium text-text hover:bg-surface-hover disabled:opacity-60"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void confirmerSuppression()}
                disabled={suppressionEnCours}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-danger px-4 text-sm font-semibold text-white transition-opacity hover:opacity-92 disabled:opacity-60"
              >
                {suppressionEnCours ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Suppression…</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>Supprimer</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
