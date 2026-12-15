"use client";

import {
  BookOpen,
  FolderPlus,
  Loader2,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FicheDetail, FicheListItem, Matiere } from "@/lib/types";
import FicheCard from "./FicheCard";
import MatiereIcon from "./MatiereIcon";
import MatiereSheet from "./MatiereSheet";

// Chunk séparé : embarque le CSS KaTeX (nécessaire aux formules du tiroir) sans alourdir le chargement initial de `/`.
const AssistantGlobalSheet = dynamic(() => import("./AssistantGlobalSheet"));

interface BibliothequeClientProps {
  matieresInitiales: Matiere[];
  fichesInitiales: FicheListItem[];
}

function normaliserTexteRecherche(valeur: string): string {
  return valeur
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export default function BibliothequeClient({
  matieresInitiales,
  fichesInitiales,
}: BibliothequeClientProps) {
  const [matieres, setMatieres] = useState<Matiere[]>(matieresInitiales);
  const [toutesFiches, setToutesFiches] = useState<FicheListItem[]>(fichesInitiales);
  const [fichesServeur, setFichesServeur] = useState<{
    query: string;
    fiches: FicheListItem[];
  } | null>(null);
  const [recherche, setRecherche] = useState("");
  const [rechercheEnCours, setRechercheEnCours] = useState(false);
  const [matiereActiveId, setMatiereActiveId] = useState<string | null>(null);
  const [favorisUniquement, setFavorisUniquement] = useState(false);
  const [tagActif, setTagActif] = useState<string | null>(null);
  const [sheetOuverte, setSheetOuverte] = useState(false);
  const [assistantOuvert, setAssistantOuvert] = useState(false);
  // Monté à la première ouverture seulement (chargement différé), puis conservé pour garder son état.
  const [assistantMonte, setAssistantMonte] = useState(false);
  const fermerAssistant = useCallback(() => setAssistantOuvert(false), []);
  const ouvrirAssistant = useCallback(() => {
    setAssistantMonte(true);
    setAssistantOuvert(true);
  }, []);
  const [erreurAction, setErreurAction] = useState<string | null>(null);

  const matieresParId = useMemo(
    () => new Map(matieres.map((m) => [m.id, m])),
    [matieres],
  );

  const compteursParMatiere = useMemo(() => {
    const compteurs: Record<string, number> = {};
    for (const fiche of toutesFiches) {
      compteurs[fiche.matiere_id] = (compteurs[fiche.matiere_id] ?? 0) + 1;
    }
    return compteurs;
  }, [toutesFiches]);

  const nbFavoris = useMemo(
    () => toutesFiches.filter((f) => f.favori).length,
    [toutesFiches],
  );

  // Tags populaires issus des fiches de la matière active (ou de toute la bibliothèque).
  const tagsDisponibles = useMemo(() => {
    const frequences = new Map<string, number>();
    for (const fiche of toutesFiches) {
      if (matiereActiveId && fiche.matiere_id !== matiereActiveId) continue;
      for (const tag of fiche.tags) {
        frequences.set(tag, (frequences.get(tag) ?? 0) + 1);
      }
    }
    const tries = [...frequences.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"))
      .slice(0, 14)
      .map(([tag]) => tag);

    if (tagActif && !tries.includes(tagActif)) {
      tries.unshift(tagActif);
    }
    return tries;
  }, [toutesFiches, matiereActiveId, tagActif]);

  // Recherche plein-texte serveur (PostgreSQL FTS français) avec anti-rebond pour inclure `contenu_md`.
  useEffect(() => {
    const q = recherche.trim();
    if (!q) return;

    const controleur = new AbortController();
    const minuteur = window.setTimeout(async () => {
      setRechercheEnCours(true);
      try {
        const params = new URLSearchParams({ q });
        const res = await fetch(`/api/fiches?${params.toString()}`, {
          signal: controleur.signal,
        });
        if (!res.ok) return;
        const payload = (await res.json()) as { fiches?: FicheListItem[] };
        if (Array.isArray(payload.fiches)) {
          setFichesServeur({ query: q, fiches: payload.fiches });
        }
      } catch (err) {
        if ((err as { name?: string }).name !== "AbortError") {
          // Garde le filtrage local actif en cas d'indisponibilité réseau ponctuelle.
        }
      } finally {
        if (!controleur.signal.aborted) {
          setRechercheEnCours(false);
        }
      }
    }, 280);

    return () => {
      window.clearTimeout(minuteur);
      controleur.abort();
      setRechercheEnCours(false);
    };
  // Relance la recherche plein texte quand la liste change (fiche créée) : le serveur peut la trouver via `contenu_md`.
  }, [recherche, toutesFiches.length]);

  const fichesAffichees = useMemo(() => {
    const q = recherche.trim();
    let base: FicheListItem[];

    if (!q) {
      base = toutesFiches;
    } else {
      const termes = normaliserTexteRecherche(q).split(/\s+/).filter(Boolean);
      const locales = toutesFiches.filter((fiche) => {
        const nomMatiere = matieresParId.get(fiche.matiere_id)?.nom ?? "";
        const foin = normaliserTexteRecherche(
          `${fiche.titre} ${fiche.resume} ${fiche.tags.join(" ")} ${nomMatiere}`,
        );
        return termes.every((terme) => foin.includes(terme));
      });

      if (fichesServeur && fichesServeur.query === q) {
        // Combine les correspondances plein-texte serveur (`contenu_md`) et le filtrage local instantané.
        const parId = new Map<string, FicheListItem>();
        const localParId = new Map(toutesFiches.map((f) => [f.id, f]));
        for (const item of fichesServeur.fiches) {
          parId.set(item.id, localParId.get(item.id) ?? item);
        }
        for (const item of locales) {
          if (!parId.has(item.id)) parId.set(item.id, item);
        }
        base = [...parId.values()];
      } else {
        base = locales;
      }
    }

    return base.filter((fiche) => {
      if (matiereActiveId && fiche.matiere_id !== matiereActiveId) return false;
      if (favorisUniquement && !fiche.favori) return false;
      if (tagActif && !fiche.tags.includes(tagActif)) return false;
      return true;
    });
  }, [
    recherche,
    toutesFiches,
    fichesServeur,
    matieresParId,
    matiereActiveId,
    favorisUniquement,
    tagActif,
  ]);

  const filtresActifs =
    recherche.trim().length > 0 ||
    matiereActiveId !== null ||
    favorisUniquement ||
    tagActif !== null;

  function mettreAJourRecherche(valeur: string) {
    setRecherche(valeur);
    if (!valeur.trim()) {
      setFichesServeur(null);
      setRechercheEnCours(false);
    }
  }

  function reinitialiserFiltres() {
    setRecherche("");
    setFichesServeur(null);
    setRechercheEnCours(false);
    setMatiereActiveId(null);
    setFavorisUniquement(false);
    setTagActif(null);
  }

  function ajouterFicheCreee(fiche: FicheDetail) {
    // La liste ne garde jamais contenu_md ni source_hash (poids minimal).
    const item: FicheListItem = {
      id: fiche.id,
      user_id: fiche.user_id,
      matiere_id: fiche.matiere_id,
      titre: fiche.titre,
      slug: fiche.slug,
      resume: fiche.resume,
      tags: fiche.tags,
      favori: fiche.favori,
      cree_le: fiche.cree_le,
      mis_a_jour_le: fiche.mis_a_jour_le,
    };
    setToutesFiches((liste) => [item, ...liste]);
  }

  async function basculerFavori(fiche: FicheListItem) {
    const suivant = !fiche.favori;
    setErreurAction(null);

    const appliquer = (liste: FicheListItem[]) =>
      liste.map((item) =>
        item.id === fiche.id ? { ...item, favori: suivant } : item,
      );

    setToutesFiches(appliquer);
    setFichesServeur((prev) => (prev ? { ...prev, fiches: appliquer(prev.fiches) } : prev));

    try {
      const res = await fetch(`/api/fiches/${fiche.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favori: suivant }),
      });
      if (!res.ok) {
        throw new Error("Échec mise à jour favori");
      }
    } catch {
      const restaurer = (liste: FicheListItem[]) =>
        liste.map((item) =>
          item.id === fiche.id ? { ...item, favori: fiche.favori } : item,
        );
      setToutesFiches(restaurer);
      setFichesServeur((prev) => (prev ? { ...prev, fiches: restaurer(prev.fiches) } : prev));
      setErreurAction("Impossible de mettre à jour le favori.");
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 pb-12 pt-4">
      {/* Barre de recherche instantanée + plein-texte serveur */}
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-text-muted">
            {rechercheEnCours ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin text-accent" aria-hidden="true" />
            ) : (
              <Search className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
          </span>
          <input
            type="search"
            value={recherche}
            onChange={(e) => mettreAJourRecherche(e.target.value)}
            placeholder="Rechercher un titre, un tag ou un concept…"
            aria-label="Rechercher dans les fiches"
            className="h-12 w-full rounded-2xl border border-border bg-surface pl-11 pr-12 text-[15px] text-text placeholder:text-text-muted/80 shadow-xs transition-colors focus:border-accent focus:outline-none"
          />
          {recherche ? (
            <button
              type="button"
              onClick={() => mettreAJourRecherche("")}
              aria-label="Effacer la recherche"
              className="absolute inset-y-0 right-1 my-auto inline-flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-colors hover:text-text"
            >
              <X className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          onClick={ouvrirAssistant}
          aria-label="Ouvrir l'assistant IA global"
          title="Assistant IA : chercher ou ajouter une information"
          className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-accent/40 bg-accent-soft text-accent transition-colors hover:bg-accent hover:text-accent-fg active:scale-95"
        >
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Ruban horizontal de matières */}
      <section aria-label="Filtrer par matière" className="mt-3.5">
        <div className="no-scrollbar -mx-4 flex snap-x items-center gap-2 overflow-x-auto px-4 pb-1">
          <button
            type="button"
            onClick={() => setMatiereActiveId(null)}
            aria-pressed={matiereActiveId === null}
            className={
              matiereActiveId === null
                ? "inline-flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-full border border-accent bg-accent-soft px-3.5 text-sm font-medium text-accent transition-colors"
                : "inline-flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-sm font-medium text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
            }
          >
            <span>Toutes</span>
            <span className="rounded-full bg-bg/70 px-2 py-0.5 text-xs tabular-nums">
              {toutesFiches.length}
            </span>
          </button>

          {matieres.map((matiere) => {
            const active = matiereActiveId === matiere.id;
            const nb = compteursParMatiere[matiere.id] ?? 0;

            return (
              <button
                key={matiere.id}
                type="button"
                onClick={() => setMatiereActiveId(active ? null : matiere.id)}
                aria-pressed={active}
                className={
                  active
                    ? "inline-flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors"
                    : "inline-flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-sm font-medium text-text transition-colors hover:bg-surface-hover"
                }
                style={
                  active
                    ? {
                        backgroundColor: `${matiere.couleur}20`,
                        borderColor: matiere.couleur,
                        color: matiere.couleur,
                      }
                    : undefined
                }
              >
                <span style={{ color: matiere.couleur }}>
                  <MatiereIcon icone={matiere.icone} className="h-4 w-4" />
                </span>
                <span className="max-w-40 truncate">{matiere.nom}</span>
                <span className="rounded-full bg-bg/70 px-2 py-0.5 text-xs tabular-nums text-text-muted">
                  {nb}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setSheetOuverte(true)}
            className="inline-flex min-h-11 shrink-0 snap-start items-center gap-1.5 rounded-full border border-dashed border-border bg-transparent px-3.5 text-sm font-medium text-text-muted transition-colors hover:border-accent/50 hover:bg-surface hover:text-text"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>Gérer</span>
          </button>
        </div>
      </section>

      {/* Filtres secondaires : Favoris + tags */}
      <section aria-label="Filtres secondaires" className="mt-2">
        <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1">
          <button
            type="button"
            onClick={() => setFavorisUniquement((v) => !v)}
            aria-pressed={favorisUniquement}
            className={
              favorisUniquement
                ? "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-400/12 px-3.5 text-xs font-medium text-amber-400 transition-colors"
                : "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
            }
          >
            <Star
              className={
                favorisUniquement
                  ? "h-3.5 w-3.5 fill-amber-400 text-amber-400"
                  : "h-3.5 w-3.5"
              }
              aria-hidden="true"
            />
            <span>Favoris</span>
            <span className="tabular-nums opacity-80">{nbFavoris}</span>
          </button>

          {tagsDisponibles.map((tag) => {
            const actif = tagActif === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setTagActif(actif ? null : tag)}
                aria-pressed={actif}
                className={
                  actif
                    ? "inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-accent bg-accent-soft px-3 text-xs font-medium text-accent transition-colors"
                    : "inline-flex min-h-11 shrink-0 items-center rounded-full border border-border bg-surface-elevated/70 px-3 text-xs font-medium text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
                }
              >
                <span>#{tag}</span>
                {actif ? <X className="h-3 w-3" aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      </section>

      {erreurAction ? (
        <div
          role="alert"
          className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm text-danger"
        >
          <span>{erreurAction}</span>
          <button
            type="button"
            onClick={() => setErreurAction(null)}
            aria-label="Fermer le message"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg hover:bg-danger/10"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Résumé discret des résultats quand un filtre est actif */}
      {filtresActifs ? (
        <div className="mt-3 flex items-center justify-between gap-2 text-xs text-text-muted">
          <span>
            {fichesAffichees.length}{" "}
            {fichesAffichees.length > 1 ? "fiches affichées" : "fiche affichée"}
          </span>
          <button
            type="button"
            onClick={reinitialiserFiltres}
            className="min-h-11 rounded-lg px-2 font-medium text-accent hover:underline"
          >
            Réinitialiser
          </button>
        </div>
      ) : null}

      {/* Grille des fiches ou états vides */}
      <section aria-label="Liste des fiches" className="mt-4">
        {matieres.length === 0 && toutesFiches.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border bg-surface/60 px-6 py-14 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <FolderPlus className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="mt-4 text-lg font-semibold tracking-tight">
              Aucune matière encore
            </h1>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-text-muted">
              Commencez par créer une première matière (ex. Mathématiques, Histoire, Droit)
              pour classer vos fiches de révision.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setSheetOuverte(true)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-92"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Créer une matière</span>
              </button>
            </div>
          </div>
        ) : toutesFiches.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border bg-surface/60 px-6 py-14 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <BookOpen className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="mt-4 text-lg font-semibold tracking-tight">
              Aucune fiche pour le moment
            </h1>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-text-muted">
              Vos matières sont prêtes. Ajoutez votre première fiche depuis l&apos;application
              ou synchronisez votre dossier local.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <Link
                href="/fiches/nouvelle"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-92"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Nouvelle fiche</span>
              </Link>
            </div>
          </div>
        ) : fichesAffichees.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border bg-surface/60 px-6 py-12 text-center">
            <h1 className="text-base font-semibold tracking-tight">
              Aucune fiche trouvée
            </h1>
            <p className="mx-auto mt-1.5 max-w-sm text-sm text-text-muted">
              Essayez un autre mot-clé ou retirez un filtre actif.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {recherche.trim() ? (
                <button
                  type="button"
                  onClick={ouvrirAssistant}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-92"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Demander à l&apos;assistant IA
                </button>
              ) : null}
              <button
                type="button"
                onClick={reinitialiserFiltres}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-medium text-text transition-colors hover:bg-surface-hover"
              >
                Réinitialiser les filtres
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {fichesAffichees.map((fiche) => (
              <FicheCard
                key={fiche.id}
                fiche={fiche}
                matiere={matieresParId.get(fiche.matiere_id)}
                onToggleFavori={(cible) => void basculerFavori(cible)}
              />
            ))}
          </div>
        )}
      </section>

      {assistantMonte ? (
        <AssistantGlobalSheet
          ouvert={assistantOuvert}
          onFermer={fermerAssistant}
          matieres={matieres}
          fiches={toutesFiches}
          questionInitiale={recherche}
          onFicheCreee={ajouterFicheCreee}
        />
      ) : null}

      {sheetOuverte ? (
        <MatiereSheet
          matieres={matieres}
          compteursParMatiere={compteursParMatiere}
          onFermer={() => setSheetOuverte(false)}
          onMatieresChange={setMatieres}
          onMatiereSupprimee={(id) => {
            if (matiereActiveId === id) setMatiereActiveId(null);
          }}
        />
      ) : null}
    </main>
  );
}
