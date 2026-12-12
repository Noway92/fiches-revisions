"use client";

import { Eye, EyeOff, Layers, Maximize2, WifiOff, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { estSlugSchemaValide } from "@/lib/schema-slug";
import {
  abonnerThemeDocument,
  lireThemeDocument,
  type ThemeCourant,
} from "@/lib/theme-client";

interface SchemaCardProps {
  slug: string;
  label?: string;
  horsLigne?: boolean;
}

export default function SchemaCard({ slug, label, horsLigne = false }: SchemaCardProps) {
  const theme = useSyncExternalStore(
    abonnerThemeDocument,
    lireThemeDocument,
    () => "dark" as ThemeCourant,
  );
  const [afficherIci, setAfficherIci] = useState(false);
  const [pleinEcran, setPleinEcran] = useState(false);

  const valide = estSlugSchemaValide(slug);

  useEffect(() => {
    if (!pleinEcran) return;
    const precedentOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setPleinEcran(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = precedentOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [pleinEcran]);

  if (!valide) return null;

  const titre = label?.trim() || slug.replace(/\.html$/i, "").replace(/[-_]+/g, " ");
  const iframeSrc = `/schemas/${slug}?embed=1&theme=${theme}`;

  return (
    <>
      <section className="my-5 overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Layers className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-text">{titre}</p>
              <p className="truncate font-mono text-xs text-text-muted">{slug}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {horsLigne ? (
              <span className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-bg px-3.5 text-xs font-medium text-text-muted">
                <WifiOff className="h-4 w-4" aria-hidden="true" />
                <span>Disponible avec connexion</span>
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setAfficherIci((prev) => !prev)}
                  aria-expanded={afficherIci}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-bg px-3.5 text-sm font-medium text-text transition-colors hover:bg-surface-hover active:scale-[0.98] sm:flex-initial"
                >
                  {afficherIci ? (
                    <>
                      <EyeOff className="h-4 w-4 text-text-muted" aria-hidden="true" />
                      <span>Masquer</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-4 w-4 text-accent" aria-hidden="true" />
                      <span>Afficher ici</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setPleinEcran(true)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-3.5 text-sm font-medium text-accent-fg transition-opacity hover:opacity-92 active:scale-[0.98] sm:flex-initial"
                >
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  <span>Plein écran</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Chargement au clic uniquement : aucun <iframe> monté avant interaction utilisateur. */}
        {afficherIci ? (
          <div className="border-t border-border bg-bg p-2 sm:p-3">
            <iframe
              src={iframeSrc}
              title={`Schéma interactif : ${titre}`}
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              loading="lazy"
              className="h-[460px] w-full rounded-xl border border-border bg-bg sm:h-[560px]"
            />
          </div>
        ) : null}
      </section>

      {pleinEcran ? (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-bg/95 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Schéma en plein écran : ${titre}`}
        >
          <div
            className="flex items-center justify-between gap-3 border-b border-border bg-surface px-4 pb-2.5"
            style={{ paddingTop: "max(0.625rem, env(safe-area-inset-top))" }}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <Layers className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-text">{titre}</p>
                <p className="truncate font-mono text-[11px] text-text-muted">{slug}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPleinEcran(false)}
              aria-label="Fermer le schéma en plein écran"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-bg text-text-muted transition-colors hover:bg-surface-hover hover:text-text active:scale-95"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div
            className="flex-1 bg-bg p-2 sm:p-4"
            style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
          >
            <iframe
              src={iframeSrc}
              title={`Schéma plein écran : ${titre}`}
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              className="h-full w-full rounded-xl border border-border bg-bg"
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
