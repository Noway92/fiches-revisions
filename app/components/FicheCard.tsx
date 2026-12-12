"use client";

import { Star } from "lucide-react";
import Link from "next/link";
import type { FicheListItem, Matiere } from "@/lib/types";
import MatiereIcon from "./MatiereIcon";

interface FicheCardProps {
  fiche: FicheListItem;
  matiere?: Matiere;
  onToggleFavori: (fiche: FicheListItem) => void;
}

function formaterDateCourte(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const maintenant = new Date();
  const debutAujourdhui = new Date(
    maintenant.getFullYear(),
    maintenant.getMonth(),
    maintenant.getDate(),
  ).getTime();
  const debutDate = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
  const diffJours = Math.round((debutAujourdhui - debutDate) / 86_400_000);

  if (diffJours === 0) return "Aujourd'hui";
  if (diffJours === 1) return "Hier";
  if (diffJours > 1 && diffJours < 7) return `Il y a ${diffJours} j`;

  const memeAnnee = date.getFullYear() === maintenant.getFullYear();
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    ...(memeAnnee ? {} : { year: "numeric" }),
  }).format(date);
}

export default function FicheCard({ fiche, matiere, onToggleFavori }: FicheCardProps) {
  const couleur = matiere?.couleur ?? "#6366f1";
  const tagsVisibles = fiche.tags.slice(0, 3);
  const tagsRestants = Math.max(0, fiche.tags.length - tagsVisibles.length);

  return (
    <article className="group relative flex flex-col justify-between rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-accent/45 hover:bg-surface-elevated/60 active:scale-[0.99]">
      <div>
        <div className="flex items-start justify-between gap-2">
          {matiere ? (
            <span
              className="inline-flex max-w-[78%] items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium"
              style={{
                backgroundColor: `${couleur}18`,
                borderColor: `${couleur}38`,
                color: couleur,
              }}
            >
              <MatiereIcon icone={matiere.icone} className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{matiere.nom}</span>
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-border bg-surface-elevated px-2.5 py-1 text-xs text-text-muted">
              Sans matière
            </span>
          )}

          <button
            type="button"
            onClick={() => onToggleFavori(fiche)}
            aria-label={fiche.favori ? "Retirer des favoris" : "Ajouter aux favoris"}
            aria-pressed={fiche.favori}
            className="relative z-10 -mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-surface-hover hover:text-text active:scale-95"
          >
            <Star
              className={
                fiche.favori
                  ? "h-[18px] w-[18px] fill-amber-400 text-amber-400"
                  : "h-[18px] w-[18px]"
              }
              aria-hidden="true"
            />
          </button>
        </div>

        <h2 className="mt-2.5 line-clamp-2 text-[15px] font-semibold leading-snug tracking-tight text-text transition-colors group-hover:text-accent">
          <Link
            href={`/fiches/${fiche.id}`}
            className="after:absolute after:inset-0 after:rounded-2xl focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent"
          >
            {fiche.titre}
          </Link>
        </h2>

        {fiche.resume ? (
          <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-text-muted">
            {fiche.resume}
          </p>
        ) : null}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 pt-1">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {tagsVisibles.map((tag) => (
            <span
              key={tag}
              className="max-w-28 truncate rounded-md bg-surface-elevated px-2 py-0.5 text-[11px] font-medium text-text-muted"
            >
              #{tag}
            </span>
          ))}
          {tagsRestants > 0 ? (
            <span className="rounded-md bg-surface-elevated px-1.5 py-0.5 text-[11px] font-medium text-text-muted">
              +{tagsRestants}
            </span>
          ) : null}
        </div>

        <time
          dateTime={fiche.mis_a_jour_le}
          suppressHydrationWarning
          className="shrink-0 text-[11px] font-medium text-text-muted"
        >
          {formaterDateCourte(fiche.mis_a_jour_le)}
        </time>
      </div>
    </article>
  );
}
