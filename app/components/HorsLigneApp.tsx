"use client";

import {
  ArrowLeft,
  BookOpen,
  List,
  RefreshCw,
  Search,
  Star,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { lireSnapshotHorsLigne } from "@/lib/cache-hors-ligne";
import {
  cheminRetourValide,
  extraireFicheIdDepuisPathname,
  filtrerFichesHorsLigne,
  type FicheHorsLigne,
  type SnapshotHorsLigne,
} from "@/lib/hors-ligne";
import type { Matiere } from "@/lib/types";
import MarkdownSegmentsView from "./MarkdownSegmentsView";
import MatiereIcon from "./MatiereIcon";
import ThemeToggle from "./ThemeToggle";
import { TocMobileSheet, TocSidebar } from "./TocSheet";

function abonnerStatutReseau(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function lireStatutReseau(): boolean {
  return typeof navigator !== "undefined" ? navigator.onLine : false;
}

function formaterDateCourte(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "numeric",
      month: "short",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function formaterDateSync(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export default function HorsLigneApp() {
  const [snapshot, setSnapshot] = useState<SnapshotHorsLigne | null>(null);
  const [chargement, setChargement] = useState(true);
  const [ficheActiveId, setFicheActiveId] = useState<string | null>(null);
  const [recherche, setRecherche] = useState("");
  const [matiereActiveId, setMatiereActiveId] = useState<string | null>(null);
  const [favorisSeulement, setFavorisSeulement] = useState(false);
  const [tagActif, setTagActif] = useState<string | null>(null);
  const [sommaireOuvert, setSommaireOuvert] = useState(false);
  const [cheminDepuis, setCheminDepuis] = useState<string | null>(null);
  const reseauRetrouve = useSyncExternalStore(
    abonnerStatutReseau,
    lireStatutReseau,
    () => false,
  );

  useEffect(() => {
    let actif = true;
    const depuisParam =
      typeof window !== "undefined"
        ? cheminRetourValide(
            new URLSearchParams(window.location.search).get("depuis"),
            window.location.origin,
          )
        : null;
    const cheminInitial =
      depuisParam ?? (typeof window !== "undefined" ? window.location.pathname : "/");
    const idDepuisUrl = extraireFicheIdDepuisPathname(cheminInitial);

    void lireSnapshotHorsLigne().then((donnees) => {
      if (!actif) return;
      setCheminDepuis(depuisParam);
      setSnapshot(donnees);
      if (idDepuisUrl && donnees?.fiches.some((f) => f.id === idDepuisUrl)) {
        setFicheActiveId(idDepuisUrl);
      }
      setChargement(false);
    });

    return () => {
      actif = false;
    };
  }, []);

  const matieresParId = useMemo(() => {
    const map = new Map<string, Matiere>();
    for (const m of snapshot?.matieres ?? []) {
      map.set(m.id, m);
    }
    return map;
  }, [snapshot]);

  const compteursMatiere = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of snapshot?.fiches ?? []) {
      counts.set(f.matiere_id, (counts.get(f.matiere_id) ?? 0) + 1);
    }
    return counts;
  }, [snapshot]);

  const tagsDisponibles = useMemo(() => {
    const set = new Set<string>();
    for (const f of snapshot?.fiches ?? []) {
      if (matiereActiveId && f.matiere_id !== matiereActiveId) continue;
      for (const t of f.tags) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "fr"));
  }, [snapshot, matiereActiveId]);

  const fichesFiltrees = useMemo(() => {
    if (!snapshot) return [];
    return filtrerFichesHorsLigne(snapshot.fiches, {
      matiereId: matiereActiveId,
      favoriSeulement: favorisSeulement,
      tag: tagActif,
      q: recherche,
    });
  }, [snapshot, matiereActiveId, favorisSeulement, tagActif, recherche]);

  const ficheActive: FicheHorsLigne | null = useMemo(() => {
    if (!snapshot || !ficheActiveId) return null;
    return snapshot.fiches.find((f) => f.id === ficheActiveId) ?? null;
  }, [snapshot, ficheActiveId]);

  function reessayerEnLigne() {
    if (typeof window === "undefined") return;
    const cible = ficheActiveId ? `/fiches/${ficheActiveId}` : cheminDepuis || "/";
    const urlFinale = new URL(cible, window.location.origin);
    if (urlFinale.origin !== window.location.origin) {
      window.location.assign(new URL("/", window.location.origin).toString());
      return;
    }
    window.location.assign(urlFinale.toString());
  }

  function ouvrirFiche(id: string) {
    setFicheActiveId(id);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  return (
    <div className="min-h-dvh bg-bg text-text">
      <header
        className="sticky top-0 z-30 border-b border-border/80 bg-bg/90 backdrop-blur-md"
        style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 pb-2.5">
          <button
            type="button"
            onClick={() => {
              setSommaireOuvert(false);
              setFicheActiveId(null);
            }}
            className="inline-flex min-h-11 items-center gap-2.5 rounded-xl pr-2 text-left text-text"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <BookOpen className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <span className="flex flex-col">
              <span className="text-[16px] font-semibold leading-tight tracking-tight">
                Fiches
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-muted">
                <WifiOff className="h-3 w-3" aria-hidden="true" />
                Hors-ligne · lecture seule
              </span>
            </span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={reessayerEnLigne}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text transition-colors hover:bg-surface-hover active:scale-95"
            >
              {reseauRetrouve ? (
                <Wifi className="h-4 w-4 text-accent" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-4 w-4 text-text-muted" aria-hidden="true" />
              )}
              <span>{reseauRetrouve ? "Revenir en ligne" : "Réessayer"}</span>
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {chargement ? (
        <main className="mx-auto max-w-5xl px-4 py-8">
          <div className="space-y-3">
            <div className="h-12 animate-pulse rounded-2xl bg-surface" />
            <div className="h-28 animate-pulse rounded-2xl bg-surface" />
            <div className="h-28 animate-pulse rounded-2xl bg-surface" />
          </div>
        </main>
      ) : !snapshot || snapshot.fiches.length === 0 ? (
        <main className="mx-auto flex max-w-md flex-col items-center px-5 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface text-text-muted">
            <WifiOff className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-5 text-lg font-semibold text-text">
            Aucune fiche enregistrée hors-ligne
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-text-muted">
            Connecte-toi une première fois avec internet pour synchroniser tes fiches dans la
            mémoire de cet appareil. Elles resteront ensuite consultables sans connexion.
          </p>
          <button
            type="button"
            onClick={reessayerEnLigne}
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Réessayer en ligne</span>
          </button>
        </main>
      ) : ficheActive ? (
        <main
          className="mx-auto max-w-5xl px-4 pt-5"
          style={{ paddingBottom: "max(2.5rem, env(safe-area-inset-bottom))" }}
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setSommaireOuvert(false);
                setFicheActiveId(null);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-text transition-colors hover:bg-surface-hover"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Toutes les fiches</span>
            </button>

            {ficheActive.headings.length > 0 ? (
              <button
                type="button"
                onClick={() => setSommaireOuvert(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-text transition-colors hover:bg-surface-hover lg:hidden"
              >
                <List className="h-4 w-4 text-text-muted" aria-hidden="true" />
                <span>Sommaire</span>
              </button>
            ) : null}
          </div>

          {ficheActive.headings.length > 0 ? (
            <TocMobileSheet
              headings={ficheActive.headings}
              ouvert={sommaireOuvert}
              onFermer={() => setSommaireOuvert(false)}
            />
          ) : null}

          <div className="lg:flex lg:items-start lg:justify-between lg:gap-10">
            <article className="min-w-0 flex-1 max-w-3xl">
              <header className="mb-6 border-b border-border pb-5">
                {(() => {
                  const matiere = matieresParId.get(ficheActive.matiere_id);
                  if (!matiere) return null;
                  return (
                    <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-text-muted">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: matiere.couleur }}
                        aria-hidden="true"
                      />
                      <MatiereIcon icone={matiere.icone} className="h-3.5 w-3.5" />
                      <span>{matiere.nom}</span>
                    </span>
                  );
                })()}

                <h1 className="text-2xl font-bold tracking-tight text-text sm:text-3xl">
                  {ficheActive.titre}
                </h1>

                {ficheActive.resume ? (
                  <p className="mt-2.5 text-sm leading-relaxed text-text-muted">
                    {ficheActive.resume}
                  </p>
                ) : null}

                {ficheActive.tags.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {ficheActive.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-lg bg-surface px-2.5 py-1 text-xs text-text-muted"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                ) : null}
              </header>

              <MarkdownSegmentsView segments={ficheActive.segments} horsLigne />
            </article>

            {ficheActive.headings.length > 0 ? (
              <TocSidebar headings={ficheActive.headings} />
            ) : null}
          </div>
        </main>
      ) : (
        <main
          className="mx-auto max-w-5xl px-4 pt-4"
          style={{ paddingBottom: "max(2.5rem, env(safe-area-inset-bottom))" }}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface/70 px-3.5 py-2.5 text-xs text-text-muted">
            <span>
              {snapshot.fiches.length} fiche{snapshot.fiches.length > 1 ? "s" : ""} disponible
              {snapshot.fiches.length > 1 ? "s" : ""} hors-ligne
            </span>
            <span>Synchronisé le {formaterDateSync(snapshot.synchroniseLe)}</span>
          </div>

          {/* Barre de recherche locale instantanée */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Rechercher dans tes fiches hors-ligne…"
              aria-label="Rechercher dans tes fiches hors-ligne"
              className="min-h-12 w-full rounded-2xl border border-border bg-surface pr-11 pl-10 text-sm text-text placeholder:text-text-muted focus:border-accent focus:outline-none"
            />
            {recherche ? (
              <button
                type="button"
                onClick={() => setRecherche("")}
                aria-label="Effacer la recherche"
                className="absolute top-1/2 right-1 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-text-muted hover:text-text"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {/* Ruban matières */}
          <div className="no-scrollbar -mx-4 mt-3.5 flex items-center gap-2 overflow-x-auto px-4 pb-1">
            <button
              type="button"
              onClick={() => {
                setMatiereActiveId(null);
                setTagActif(null);
              }}
              className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                matiereActiveId === null
                  ? "border-accent bg-accent text-accent-fg"
                  : "border-border bg-surface text-text-muted hover:bg-surface-hover hover:text-text"
              }`}
            >
              <span>Toutes</span>
              <span className="text-xs opacity-75">{snapshot.fiches.length}</span>
            </button>

            {snapshot.matieres.map((matiere) => {
              const actif = matiereActiveId === matiere.id;
              const nb = compteursMatiere.get(matiere.id) ?? 0;
              return (
                <button
                  key={matiere.id}
                  type="button"
                  onClick={() => {
                    setMatiereActiveId(actif ? null : matiere.id);
                    setTagActif(null);
                  }}
                  className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                    actif
                      ? "border-accent bg-accent text-accent-fg"
                      : "border-border bg-surface text-text-muted hover:bg-surface-hover hover:text-text"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: actif ? "currentColor" : matiere.couleur }}
                    aria-hidden="true"
                  />
                  <MatiereIcon icone={matiere.icone} className="h-3.5 w-3.5" />
                  <span>{matiere.nom}</span>
                  <span className="text-xs opacity-75">{nb}</span>
                </button>
              );
            })}
          </div>

          {/* Filtres secondaires : Favoris + Tags */}
          <div className="no-scrollbar -mx-4 mt-2 flex items-center gap-1.5 overflow-x-auto px-4 pb-1">
            <button
              type="button"
              onClick={() => setFavorisSeulement((v) => !v)}
              className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                favorisSeulement
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-400"
                  : "border-border bg-surface text-text-muted hover:text-text"
              }`}
            >
              <Star
                className="h-3.5 w-3.5"
                fill={favorisSeulement ? "currentColor" : "none"}
                aria-hidden="true"
              />
              <span>Favoris</span>
            </button>

            {tagsDisponibles.map((tag) => {
              const actif = tagActif === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setTagActif(actif ? null : tag)}
                  className={`inline-flex min-h-11 shrink-0 items-center rounded-xl border px-3 text-xs font-medium transition-colors ${
                    actif
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-border bg-surface text-text-muted hover:text-text"
                  }`}
                >
                  #{tag}
                </button>
              );
            })}
          </div>

          {/* Liste des fiches */}
          {fichesFiltrees.length === 0 ? (
            <div className="mt-10 rounded-2xl border border-border bg-surface p-8 text-center">
              <p className="text-sm font-medium text-text">Aucune fiche ne correspond à ce filtre.</p>
              <button
                type="button"
                onClick={() => {
                  setRecherche("");
                  setMatiereActiveId(null);
                  setFavorisSeulement(false);
                  setTagActif(null);
                }}
                className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-border bg-bg px-4 text-xs font-medium text-text hover:bg-surface-hover"
              >
                Réinitialiser les filtres
              </button>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
              {fichesFiltrees.map((fiche) => {
                const matiere = matieresParId.get(fiche.matiere_id);
                return (
                  <button
                    key={fiche.id}
                    type="button"
                    onClick={() => ouvrirFiche(fiche.id)}
                    className="group flex flex-col rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent/50 hover:bg-surface-hover active:scale-[0.99]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {matiere ? (
                        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-bg px-2.5 py-1 text-[11px] font-medium text-text-muted">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: matiere.couleur }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{matiere.nom}</span>
                        </span>
                      ) : (
                        <span />
                      )}
                      {fiche.favori ? (
                        <Star
                          className="h-4 w-4 shrink-0 text-amber-400"
                          fill="currentColor"
                          aria-label="Favori"
                        />
                      ) : null}
                    </div>

                    <h2 className="mt-2.5 line-clamp-2 text-[15px] font-semibold leading-snug text-text">
                      {fiche.titre}
                    </h2>

                    {fiche.resume ? (
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-text-muted">
                        {fiche.resume}
                      </p>
                    ) : null}

                    <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                      <div className="flex min-w-0 flex-wrap gap-1">
                        {fiche.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-md bg-bg px-1.5 py-0.5 text-[11px] text-text-muted"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                      <span className="shrink-0 text-[11px] text-text-muted">
                        {formaterDateCourte(fiche.mis_a_jour_le)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </main>
      )}
    </div>
  );
}
