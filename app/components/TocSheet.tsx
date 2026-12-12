"use client";

import { List, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { TocHeading } from "@/lib/markdown";

function defilerVersTitre(id: string) {
  const cible = document.getElementById(id);
  if (!cible) return;
  const reduit =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  cible.scrollIntoView({ behavior: reduit ? "auto" : "smooth", block: "start" });
}

function useActiveHeading(headings: TocHeading[]): string | null {
  const [actif, setActif] = useState<string | null>(headings[0]?.id ?? null);

  useEffect(() => {
    if (headings.length === 0 || typeof IntersectionObserver === "undefined") {
      return;
    }

    const elements = headings
      .map((h) => document.getElementById(h.id))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visibles = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visibles[0]?.target.id) {
          setActif(visibles[0].target.id);
        }
      },
      { rootMargin: "-80px 0px -65% 0px", threshold: 0 },
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [headings]);

  return actif;
}

interface TocSidebarProps {
  headings: TocHeading[];
}

export function TocSidebar({ headings }: TocSidebarProps) {
  const actif = useActiveHeading(headings);

  if (headings.length === 0) return null;

  return (
    <aside
      aria-label="Sommaire de la fiche"
      className="hidden lg:block lg:w-60 lg:shrink-0"
    >
      <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-2xl border border-border bg-surface/70 p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
          <List className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          <span>Sommaire</span>
        </div>

        <nav>
          <ul className="space-y-1">
            {headings.map((heading) => {
              const estActif = actif === heading.id;
              return (
                <li key={heading.id}>
                  <a
                    href={`#${heading.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      defilerVersTitre(heading.id);
                    }}
                    className={`block rounded-lg py-1.5 text-[13px] leading-snug transition-colors ${
                      heading.level === 3 ? "pl-5 pr-2" : "px-2 font-medium"
                    } ${
                      estActif
                        ? "bg-accent-soft text-accent"
                        : "text-text-muted hover:bg-surface-hover hover:text-text"
                    }`}
                  >
                    {heading.text}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </aside>
  );
}

interface TocMobileSheetProps {
  headings: TocHeading[];
  ouvert: boolean;
  onFermer: () => void;
}

export function TocMobileSheet({ headings, ouvert, onFermer }: TocMobileSheetProps) {
  const actif = useActiveHeading(headings);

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

  if (!ouvert || headings.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[2px] lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titre-sheet-sommaire"
      onClick={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
    >
      <div
        className="animate-sheet-entree flex max-h-[78dvh] w-full flex-col rounded-t-3xl border border-border bg-bg shadow-2xl"
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      >
        <div className="flex justify-center pt-2.5" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-border" />
        </div>

        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="flex items-center gap-2">
            <List className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2 id="titre-sheet-sommaire" className="text-base font-semibold tracking-tight">
              Sommaire
            </h2>
          </div>

          <button
            type="button"
            onClick={onFermer}
            aria-label="Fermer le sommaire"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-4 py-3">
          <ul className="space-y-1">
            {headings.map((heading) => {
              const estActif = actif === heading.id;
              return (
                <li key={heading.id}>
                  <a
                    href={`#${heading.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onFermer();
                      requestAnimationFrame(() => defilerVersTitre(heading.id));
                    }}
                    className={`flex min-h-11 items-center rounded-xl text-sm transition-colors ${
                      heading.level === 3 ? "pl-7 pr-3" : "px-3 font-medium"
                    } ${
                      estActif
                        ? "bg-accent-soft text-accent"
                        : "text-text hover:bg-surface-hover"
                    }`}
                  >
                    {heading.text}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}

export default TocMobileSheet;
