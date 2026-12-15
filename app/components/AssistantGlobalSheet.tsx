"use client";

import {
  Check,
  FilePlus2,
  Loader2,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import "katex/dist/katex.min.css";
import type { FournisseurIa } from "@/lib/ia";
import type { PropositionPlacement } from "@/lib/ia-global";
import type { MarkdownSegment } from "@/lib/markdown";
import type { FicheDetail, FicheListItem, Matiere } from "@/lib/types";
import MarkdownSegmentsView from "./MarkdownSegmentsView";

interface AssistantGlobalSheetProps {
  ouvert: boolean;
  onFermer: () => void;
  matieres: Matiere[];
  fiches: FicheListItem[];
  /** Texte de la barre de recherche, repris comme question à l'ouverture. */
  questionInitiale: string;
  onFicheCreee: (fiche: FicheDetail) => void;
}

type Mode = "chercher" | "ajouter";

interface ReponseChercher {
  previewSegments: MarkdownSegment[];
  sources: Array<{ id: string; titre: string }>;
  fournisseur?: FournisseurIa;
}

interface ReponseAjouter {
  proposition: PropositionPlacement;
  markdown: string;
  previewSegments: MarkdownSegment[];
  fournisseur: FournisseurIa;
}

interface Succes {
  ficheId: string;
  titre: string;
  creee: boolean;
}

const LONGUEUR_MAX_QUESTION = 2_000;
const LONGUEUR_MAX_TEXTE_AJOUT = 12_000;
const VALEUR_NOUVELLE = "__nouvelle__";

const NOMS_FOURNISSEURS: Record<FournisseurIa, string> = {
  groq: "Groq",
  gemini: "Gemini",
  openrouter: "OpenRouter",
};

async function lireErreur(res: Response, defaut: string): Promise<string> {
  const payload = (await res.json().catch(() => ({}))) as { erreur?: string };
  return payload.erreur ?? defaut;
}

export default function AssistantGlobalSheet({
  ouvert,
  onFermer,
  matieres,
  fiches,
  questionInitiale,
  onFicheCreee,
}: AssistantGlobalSheetProps) {
  const [mode, setMode] = useState<Mode>("chercher");
  const [question, setQuestion] = useState("");
  const [texteAjout, setTexteAjout] = useState("");
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [reponseChercher, setReponseChercher] = useState<ReponseChercher | null>(null);
  const [reponseAjouter, setReponseAjouter] = useState<ReponseAjouter | null>(null);

  // Destination : id de fiche existante, ou VALEUR_NOUVELLE.
  const [destination, setDestination] = useState<string>(VALEUR_NOUVELLE);
  const [autresChoisies, setAutresChoisies] = useState<string[]>([]);
  const [titreNouvelle, setTitreNouvelle] = useState("");
  const [matiereNouvelleId, setMatiereNouvelleId] = useState("");
  const [applicationEnCours, setApplicationEnCours] = useState(false);
  const [succes, setSucces] = useState<Succes | null>(null);

  // Reprend la recherche saisie dans la bibliothèque à chaque ouverture (ajustement d'état pendant le rendu).
  const [ouvertPrecedent, setOuvertPrecedent] = useState(false);
  if (ouvert !== ouvertPrecedent) {
    setOuvertPrecedent(ouvert);
    if (ouvert && questionInitiale.trim()) {
      setMode("chercher");
      setQuestion(questionInitiale.trim().slice(0, LONGUEUR_MAX_QUESTION));
      setReponseChercher(null);
    }
  }

  function changerMode(suivant: Mode) {
    setMode(suivant);
    setErreur(null);
    setSucces(null);
  }

  const fichesParId = useMemo(() => new Map(fiches.map((f) => [f.id, f])), [fiches]);
  const matieresParId = useMemo(() => new Map(matieres.map((m) => [m.id, m])), [matieres]);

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

  const fichesProposees = useMemo(() => {
    if (!reponseAjouter) return [];
    const { proposition } = reponseAjouter;
    const ids = [
      ...(proposition.ficheId ? [proposition.ficheId] : []),
      ...proposition.alternatives.map((a) => a.ficheId),
      ...autresChoisies,
    ];
    return [...new Set(ids)].filter((id) => fichesParId.has(id));
  }, [reponseAjouter, autresChoisies, fichesParId]);

  const raisonParFiche = useMemo(() => {
    const raisons = new Map<string, string>();
    if (!reponseAjouter) return raisons;
    const { proposition } = reponseAjouter;
    if (proposition.ficheId) raisons.set(proposition.ficheId, proposition.raison);
    for (const alt of proposition.alternatives) raisons.set(alt.ficheId, alt.raison);
    return raisons;
  }, [reponseAjouter]);

  const matiereEffective = matiereNouvelleId || matieres[0]?.id || "";
  const texteCourant = mode === "chercher" ? question : texteAjout;
  const longueurMax = mode === "chercher" ? LONGUEUR_MAX_QUESTION : LONGUEUR_MAX_TEXTE_AJOUT;
  const peutEnvoyer =
    !chargement &&
    !applicationEnCours &&
    (mode === "chercher" ? question.trim().length > 0 : texteAjout.trim().length >= 10);

  async function envoyer(e?: FormEvent) {
    e?.preventDefault();
    if (!peutEnvoyer) return;

    setChargement(true);
    setErreur(null);
    setSucces(null);

    try {
      const res = await fetch("/api/ia/global", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, texte: texteCourant.trim() }),
      });
      if (!res.ok) {
        setErreur(await lireErreur(res, "Impossible d'obtenir une réponse de l'assistant IA."));
        return;
      }

      if (mode === "chercher") {
        const payload = (await res.json()) as ReponseChercher;
        setReponseChercher(payload);
        return;
      }

      const payload = (await res.json()) as ReponseAjouter;
      setReponseAjouter(payload);
      setAutresChoisies([]);
      setDestination(payload.proposition.ficheId ?? VALEUR_NOUVELLE);
      setTitreNouvelle(payload.proposition.titre);
      setMatiereNouvelleId(payload.proposition.matiereId ?? "");
    } catch {
      setErreur("Erreur réseau lors de la communication avec l'assistant IA.");
    } finally {
      setChargement(false);
    }
  }

  async function appliquer() {
    if (!reponseAjouter || applicationEnCours) return;
    const ajout = reponseAjouter.markdown.trim();

    setApplicationEnCours(true);
    setErreur(null);

    try {
      if (destination === VALEUR_NOUVELLE) {
        const titre = titreNouvelle.trim();
        if (!titre || !matiereEffective) {
          setErreur("Renseignez un titre et une matière pour la nouvelle fiche.");
          return;
        }
        const res = await fetch("/api/fiches", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            matiere_id: matiereEffective,
            titre,
            resume: reponseAjouter.proposition.resume,
            tags: reponseAjouter.proposition.tags,
            contenu_md: `${ajout}\n`,
          }),
        });
        if (!res.ok) {
          setErreur(await lireErreur(res, "Impossible de créer la fiche."));
          return;
        }
        const { fiche } = (await res.json()) as { fiche: FicheDetail };
        onFicheCreee(fiche);
        setSucces({ ficheId: fiche.id, titre: fiche.titre, creee: true });
      } else {
        // Contenu relu juste avant l'écriture pour ne pas écraser une modification récente.
        const lecture = await fetch(`/api/fiches/${destination}`);
        if (!lecture.ok) {
          setErreur(await lireErreur(lecture, "Impossible de lire la fiche cible."));
          return;
        }
        const { fiche } = (await lecture.json()) as { fiche: FicheDetail };
        const base = fiche.contenu_md.trimEnd();
        // PATCH sans source_hash : préserve la détection 3-voies côté synchro PC.
        const res = await fetch(`/api/fiches/${destination}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contenu_md: base.length > 0 ? `${base}\n\n${ajout}\n` : `${ajout}\n`,
          }),
        });
        if (!res.ok) {
          setErreur(await lireErreur(res, "Impossible d'ajouter ce bloc à la fiche."));
          return;
        }
        setSucces({ ficheId: fiche.id, titre: fiche.titre, creee: false });
      }
      setReponseAjouter(null);
      setTexteAjout("");
    } catch {
      setErreur("Erreur réseau lors de l'enregistrement.");
    } finally {
      setApplicationEnCours(false);
    }
  }

  if (!ouvert) return null;

  const classeOnglet = (actif: boolean) =>
    actif
      ? "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent-soft px-3 text-sm font-semibold text-accent"
      : "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium text-text-muted transition-colors hover:bg-surface-hover hover:text-text";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[2px] md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titre-assistant-global"
      onClick={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
    >
      <div className="animate-sheet-entree flex h-[90dvh] w-full flex-col rounded-t-3xl border-t border-border bg-bg shadow-2xl md:h-full md:w-[480px] md:max-w-[92vw] md:rounded-none md:border-l md:border-t-0">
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
                id="titre-assistant-global"
                className="text-base font-semibold leading-tight tracking-tight text-text"
              >
                Assistant global
              </h2>
              <p className="truncate text-xs text-text-muted">Toutes vos fiches</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onFermer}
            aria-label="Fermer l'assistant IA"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div role="tablist" aria-label="Mode" className="flex gap-1.5 border-b border-border/80 px-4 py-2 sm:px-5">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "chercher"}
            disabled={chargement}
            onClick={() => changerMode("chercher")}
            className={classeOnglet(mode === "chercher")}
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            Chercher
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "ajouter"}
            disabled={chargement}
            onClick={() => changerMode("ajouter")}
            className={classeOnglet(mode === "ajouter")}
          >
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            Ajouter
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          <form onSubmit={(e) => void envoyer(e)} className="space-y-2.5">
            <label htmlFor="champ-ia-global" className="text-xs leading-relaxed text-text-muted">
              {mode === "chercher"
                ? "Posez une question : l'assistant retrouve les fiches concernées et répond à partir d'elles."
                : "Collez une information : l'assistant propose la fiche la plus adaptée (ou une nouvelle) et la met en forme. Vous gardez le dernier mot."}
            </label>
            <textarea
              id="champ-ia-global"
              rows={mode === "chercher" ? 3 : 7}
              maxLength={longueurMax}
              value={texteCourant}
              onChange={(e) =>
                mode === "chercher" ? setQuestion(e.target.value) : setTexteAjout(e.target.value)
              }
              onKeyDown={(e) => {
                if (
                  mode === "chercher" &&
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  void envoyer();
                }
              }}
              placeholder={
                mode === "chercher"
                  ? "Ex. : quelle est la différence entre LIME et SHAP ?"
                  : "Collez ici le cours, la note ou le résumé à ranger…"
              }
              disabled={chargement || applicationEnCours}
              className="w-full resize-y rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm leading-snug text-text placeholder:text-text-muted focus:border-accent focus:outline-none disabled:opacity-60"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] tabular-nums text-text-muted">
                {texteCourant.length.toLocaleString("fr-FR")} /{" "}
                {longueurMax.toLocaleString("fr-FR")}
              </span>
              <button
                type="submit"
                disabled={!peutEnvoyer}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-92 active:scale-[0.98] disabled:opacity-50"
              >
                {chargement ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                {mode === "chercher" ? "Chercher" : "Proposer un emplacement"}
              </button>
            </div>
          </form>

          {chargement ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2.5 rounded-2xl border border-border bg-surface px-4 py-3 text-sm text-text-muted"
            >
              <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
              <span>{mode === "chercher" ? "Recherche dans vos fiches…" : "Analyse en cours…"}</span>
            </div>
          ) : null}

          {erreur ? (
            <div
              role="alert"
              className="rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {erreur}
            </div>
          ) : null}

          {succes ? (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-2xl border border-callout-exemple-border/40 bg-callout-exemple-bg px-4 py-3 text-sm text-callout-exemple-text"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {succes.creee ? "Fiche créée" : "Ajouté à"} « {succes.titre} »
                </span>
              </span>
              <Link
                href={`/fiches/${succes.ficheId}`}
                className="inline-flex min-h-11 shrink-0 items-center font-semibold underline"
              >
                Ouvrir
              </Link>
            </div>
          ) : null}

          {mode === "chercher" && reponseChercher ? (
            <section className="min-w-0 overflow-x-hidden rounded-2xl border border-border bg-surface p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-accent">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Réponse
                </span>
                {reponseChercher.fournisseur ? (
                  <span className="text-[11px] text-text-muted">
                    {NOMS_FOURNISSEURS[reponseChercher.fournisseur]}
                  </span>
                ) : null}
              </div>
              <MarkdownSegmentsView segments={reponseChercher.previewSegments} />
              {reponseChercher.sources.length > 0 ? (
                <div className="mt-3.5 border-t border-border/80 pt-3">
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                    Fiches consultées
                  </p>
                  <ul className="flex flex-wrap gap-1.5">
                    {reponseChercher.sources.map((source) => (
                      <li key={source.id}>
                        <Link
                          href={`/fiches/${source.id}`}
                          className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface-elevated/70 px-3 text-xs font-medium text-text transition-colors hover:bg-surface-hover"
                        >
                          {source.titre}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          ) : null}

          {mode === "ajouter" && reponseAjouter ? (
            <section className="space-y-4">
              <fieldset className="space-y-2">
                <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-muted">
                  Où l&apos;ajouter ?
                </legend>

                {fichesProposees.map((id) => {
                  const fiche = fichesParId.get(id)!;
                  const recommandee = id === reponseAjouter.proposition.ficheId;
                  const raison = raisonParFiche.get(id);
                  return (
                    <label
                      key={id}
                      className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border px-3.5 py-3 transition-colors ${
                        destination === id
                          ? "border-accent bg-accent-soft"
                          : "border-border bg-surface hover:bg-surface-hover"
                      }`}
                    >
                      <input
                        type="radio"
                        name="destination-ia"
                        checked={destination === id}
                        onChange={() => setDestination(id)}
                        className="mt-1 accent-[var(--color-accent)]"
                      />
                      <span className="min-w-0 text-sm">
                        <span className="block font-medium text-text">
                          {fiche.titre}
                          {recommandee ? (
                            <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold uppercase text-accent-fg">
                              Recommandée
                            </span>
                          ) : null}
                        </span>
                        <span className="block text-xs text-text-muted">
                          {matieresParId.get(fiche.matiere_id)?.nom ?? ""}
                          {raison ? ` — ${raison}` : ""}
                        </span>
                      </span>
                    </label>
                  );
                })}

                <label
                  className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border px-3.5 py-3 transition-colors ${
                    destination === VALEUR_NOUVELLE
                      ? "border-accent bg-accent-soft"
                      : "border-border bg-surface hover:bg-surface-hover"
                  }`}
                >
                  <input
                    type="radio"
                    name="destination-ia"
                    checked={destination === VALEUR_NOUVELLE}
                    onChange={() => setDestination(VALEUR_NOUVELLE)}
                    className="mt-1 accent-[var(--color-accent)]"
                  />
                  <span className="min-w-0 text-sm">
                    <span className="block font-medium text-text">
                      Créer une nouvelle fiche
                      {reponseAjouter.proposition.decision === "nouvelle" ? (
                        <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold uppercase text-accent-fg">
                          Recommandée
                        </span>
                      ) : null}
                    </span>
                    {reponseAjouter.proposition.decision === "nouvelle" &&
                    reponseAjouter.proposition.raison ? (
                      <span className="block text-xs text-text-muted">
                        {reponseAjouter.proposition.raison}
                      </span>
                    ) : null}
                  </span>
                </label>

                {destination === VALEUR_NOUVELLE ? (
                  <div className="space-y-2 rounded-2xl border border-border bg-surface p-3.5">
                    <label className="block text-xs text-text-muted">
                      Titre
                      <input
                        type="text"
                        value={titreNouvelle}
                        maxLength={160}
                        onChange={(e) => setTitreNouvelle(e.target.value)}
                        className="mt-1 h-11 w-full rounded-xl border border-border bg-bg px-3 text-sm text-text focus:border-accent focus:outline-none"
                      />
                    </label>
                    <label className="block text-xs text-text-muted">
                      Matière
                      <select
                        value={matiereEffective}
                        onChange={(e) => setMatiereNouvelleId(e.target.value)}
                        className="mt-1 h-11 w-full rounded-xl border border-border bg-bg px-3 text-sm text-text focus:border-accent focus:outline-none"
                      >
                        {matieres.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.nom}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : null}

                <label className="block text-xs text-text-muted">
                  Ou choisir une autre fiche
                  <select
                    value=""
                    onChange={(e) => {
                      const id = e.target.value;
                      if (!id) return;
                      setAutresChoisies((liste) => (liste.includes(id) ? liste : [...liste, id]));
                      setDestination(id);
                    }}
                    className="mt-1 h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-text focus:border-accent focus:outline-none"
                  >
                    <option value="">Sélectionner…</option>
                    {matieres.map((m) => (
                      <optgroup key={m.id} label={m.nom}>
                        {fiches
                          .filter((f) => f.matiere_id === m.id)
                          .map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.titre}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              </fieldset>

              <div className="min-w-0 overflow-x-hidden rounded-2xl border border-border bg-surface p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-accent">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    Aperçu du bloc
                  </span>
                  <span className="text-[11px] text-text-muted">
                    {NOMS_FOURNISSEURS[reponseAjouter.fournisseur]}
                  </span>
                </div>
                <MarkdownSegmentsView segments={reponseAjouter.previewSegments} />
              </div>

              <button
                type="button"
                onClick={() => void appliquer()}
                disabled={
                  chargement ||
                  applicationEnCours ||
                  (destination === VALEUR_NOUVELLE && (!titreNouvelle.trim() || !matiereEffective))
                }
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-92 active:scale-[0.98] disabled:opacity-50"
              >
                {applicationEnCours ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="h-4 w-4" aria-hidden="true" />
                )}
                {destination === VALEUR_NOUVELLE
                  ? "Créer la fiche"
                  : `Ajouter à « ${fichesParId.get(destination)?.titre ?? ""} »`}
              </button>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
