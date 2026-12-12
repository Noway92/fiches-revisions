"use client";

import {
  AlertTriangle,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  WifiOff,
  Workflow,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import {
  abonnerThemeDocument,
  lireThemeDocument,
  type ThemeCourant,
} from "@/lib/theme-client";

// File partagée : évite les collisions entre plusieurs blocs Mermaid sur mermaid.initialize().
let fileRenduMermaid: Promise<unknown> = Promise.resolve();

function nettoyerNoeudErreurMermaid(id: string) {
  if (typeof document === "undefined") return;
  const orphelin = document.getElementById(`d${id}`);
  if (orphelin) orphelin.remove();
}

interface MermaidBlockProps {
  code: string;
  horsLigne?: boolean;
}

export default function MermaidBlock({ code, horsLigne = false }: MermaidBlockProps) {
  const reactId = useId();
  const conteneurRef = useRef<HTMLDivElement | null>(null);
  const compteurRenduRef = useRef(0);

  const [visible, setVisible] = useState(false);
  const theme = useSyncExternalStore(
    abonnerThemeDocument,
    lireThemeDocument,
    () => "dark" as ThemeCourant,
  );
  const [svg, setSvg] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [indispoHorsLigne, setIndispoHorsLigne] = useState(false);
  const [pleinEcran, setPleinEcran] = useState(false);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const el = conteneurRef.current;
    if (!el || visible) return;

    if (typeof IntersectionObserver === "undefined") {
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px 0px" },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;

    let annule = false;
    compteurRenduRef.current += 1;
    const idPropre = `mmd-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}-${compteurRenduRef.current}`;

    const tache = fileRenduMermaid
      .catch(() => undefined)
      .then(async () => {
        if (annule) return;
        try {
          const { default: mermaid } = await import("mermaid");
          if (annule) return;

          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: theme === "dark" ? "dark" : "default",
            fontFamily: "inherit",
          });

          const { svg: renduSvg } = await mermaid.render(idPropre, code);
          if (!annule) {
            setSvg(renduSvg);
            setErreur(null);
            setIndispoHorsLigne(false);
          }
        } catch (err) {
          nettoyerNoeudErreurMermaid(idPropre);
          if (!annule) {
            setSvg(null);
            const message = err instanceof Error ? err.message : "";
            const estOffline =
              horsLigne ||
              (typeof navigator !== "undefined" && !navigator.onLine) ||
              /ChunkLoadError|Failed to fetch dynamically imported module|Loading chunk/i.test(
                message,
              );
            if (estOffline) {
              setIndispoHorsLigne(true);
              setErreur(null);
            } else {
              setIndispoHorsLigne(false);
              setErreur(message || "Syntaxe Mermaid invalide.");
            }
          }
        }
      });

    fileRenduMermaid = tache;

    return () => {
      annule = true;
    };
  }, [visible, code, theme, reactId, horsLigne]);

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

  function ouvrirPleinEcran() {
    setZoom(1);
    setPleinEcran(true);
  }

  return (
    <>
      <figure
        ref={conteneurRef}
        className="my-5 overflow-hidden rounded-2xl border border-border bg-surface"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/80 px-3.5 py-2">
          <div className="flex items-center gap-2 text-xs font-medium text-text-muted">
            <Workflow className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>Schéma Mermaid</span>
          </div>

          {svg ? (
            <button
              type="button"
              onClick={ouvrirPleinEcran}
              aria-label="Afficher le schéma Mermaid en plein écran"
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-text-muted transition-colors hover:bg-surface-hover hover:text-text active:scale-95"
            >
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Plein écran</span>
            </button>
          ) : null}
        </div>

        {indispoHorsLigne ? (
          <div className="space-y-3 p-4">
            <div className="flex items-start gap-2 rounded-xl border border-border bg-bg px-3 py-2.5 text-xs text-text-muted">
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold text-text">
                  Rendu Mermaid indisponible hors-ligne
                </p>
                <p className="mt-0.5">
                  Ouvre une fois un schéma Mermaid en ligne pour mettre le moteur en cache.
                </p>
              </div>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-border bg-bg p-3 font-mono text-xs leading-relaxed text-text">
              <code>{code}</code>
            </pre>
          </div>
        ) : erreur ? (
          <div className="space-y-3 p-4">
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2.5 text-xs text-danger"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold">Impossible de rendre ce schéma Mermaid</p>
                <p className="mt-0.5 break-words opacity-90">{erreur}</p>
              </div>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-border bg-bg p-3 font-mono text-xs leading-relaxed text-text">
              <code>{code}</code>
            </pre>
          </div>
        ) : svg ? (
          <div className="overflow-x-auto p-4">
            <div
              className="mermaid-svg flex justify-center [&_svg]:h-auto [&_svg]:max-w-full"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          </div>
        ) : (
          <div className="flex min-h-28 items-center justify-center p-6 text-xs text-text-muted">
            Chargement du schéma…
          </div>
        )}
      </figure>

      {pleinEcran && svg ? (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-bg/95 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Schéma Mermaid en plein écran"
        >
          <div
            className="flex items-center justify-between gap-2 border-b border-border bg-surface px-4 pb-2.5"
            style={{ paddingTop: "max(0.625rem, env(safe-area-inset-top))" }}
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-text">
              <Workflow className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Schéma Mermaid</span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                aria-label="Dézoomer"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-bg text-text transition-colors hover:bg-surface-hover active:scale-95"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                aria-label="Réinitialiser le zoom à 100 %"
                className="inline-flex h-11 min-w-14 items-center justify-center gap-1 rounded-xl border border-border bg-bg px-2 text-xs font-medium text-text transition-colors hover:bg-surface-hover active:scale-95"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{Math.round(zoom * 100)}%</span>
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                aria-label="Zoomer"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-bg text-text transition-colors hover:bg-surface-hover active:scale-95"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setPleinEcran(false)}
                aria-label="Fermer le plein écran"
                className="ml-1 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-bg text-text-muted transition-colors hover:bg-surface-hover hover:text-text active:scale-95"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 overflow-auto p-4 touch-pan-x touch-pan-y touch-pinch-zoom sm:p-8"
            style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }}
          >
            <div
              className="mx-auto flex min-h-full items-center justify-center"
              style={{ width: `${Math.round(zoom * 100)}%`, minWidth: "100%" }}
            >
              <div
                className="mermaid-svg w-full [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:w-full"
                dangerouslySetInnerHTML={{ __html: svg }}
              />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
