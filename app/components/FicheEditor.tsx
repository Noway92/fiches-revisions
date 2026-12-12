"use client";

import {
  AlertTriangle,
  ArrowLeft,
  BookMarked,
  Check,
  ChevronDown,
  Eye,
  Heading2,
  Layers,
  Lightbulb,
  Loader2,
  PenLine,
  Sigma,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import type { MarkdownSegment } from "@/lib/markdown";
import type { FicheDetail, Matiere } from "@/lib/types";
import MarkdownSegmentsView from "./MarkdownSegmentsView";

interface SnippetMarkdown {
  id: string;
  label: string;
  icone: LucideIcon;
  texte: string;
}

const SNIPPETS_MARKDOWN: readonly SnippetMarkdown[] = [
  {
    id: "titre",
    label: "Titre",
    icone: Heading2,
    texte: "\n## Titre de section\n",
  },
  {
    id: "definition",
    label: "Définition",
    icone: BookMarked,
    texte: "\n> [!definition]\n> Définition claire à retenir.\n",
  },
  {
    id: "formule",
    label: "Formule",
    icone: Sigma,
    texte: "\n> [!formule]\n> $$\n> E = mc^2\n> $$\n",
  },
  {
    id: "attention",
    label: "Attention",
    icone: AlertTriangle,
    texte: "\n> [!attention]\n> Point de vigilance ou piège fréquent.\n",
  },
  {
    id: "exemple",
    label: "Exemple",
    icone: Lightbulb,
    texte: "\n> [!exemple]\n> Exemple concret d'application.\n",
  },
  {
    id: "mermaid",
    label: "Mermaid",
    icone: Workflow,
    texte: "\n```mermaid\nflowchart LR\n  A[Entrée] --> B[Sortie]\n```\n",
  },
  {
    id: "details",
    label: "Se tester",
    icone: ChevronDown,
    texte:
      "\n<details>\n<summary>Question de révision</summary>\n\nRéponse détaillée ici.\n</details>\n",
  },
  {
    id: "schema",
    label: "Schéma",
    icone: Layers,
    texte: "\n::schema[mon-schema.html] Titre du schéma\n",
  },
];

interface FicheEditorProps {
  mode: "create" | "edit";
  matieres: Matiere[];
  ficheInitiale?: FicheDetail;
  matiereIdInitiale?: string;
  onCancel?: () => void;
  onSaved?: (fiche: FicheDetail) => void;
}

export default function FicheEditor({
  mode,
  matieres,
  ficheInitiale,
  matiereIdInitiale,
  onCancel,
  onSaved,
}: FicheEditorProps) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const matiereDefaut =
    ficheInitiale?.matiere_id ??
    (matiereIdInitiale && matieres.some((m) => m.id === matiereIdInitiale)
      ? matiereIdInitiale
      : matieres[0]?.id ?? "");

  const [titre, setTitre] = useState(ficheInitiale?.titre ?? "");
  const [matiereId, setMatiereId] = useState(matiereDefaut);
  const [resume, setResume] = useState(ficheInitiale?.resume ?? "");
  const [tagsText, setTagsText] = useState((ficheInitiale?.tags ?? []).join(", "));
  const [contenuMd, setContenuMd] = useState(ficheInitiale?.contenu_md ?? "");

  const [onglet, setOnglet] = useState<"ecrire" | "apercu">("ecrire");
  const [apercuSegments, setApercuSegments] = useState<MarkdownSegment[]>([]);
  const [apercuChargement, setApercuChargement] = useState(false);
  const [apercuErreur, setApercuErreur] = useState<string | null>(null);

  const [enregistrement, setEnregistrement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  // Charge l'aperçu via le pipeline serveur unique (/api/apercu) à chaque ouverture de l'onglet.
  useEffect(() => {
    if (onglet !== "apercu") return;

    const controller = new AbortController();

    async function chargerApercu() {
      if (contenuMd.trim().length === 0) {
        setApercuSegments([]);
        setApercuErreur(null);
        setApercuChargement(false);
        return;
      }

      setApercuChargement(true);
      setApercuErreur(null);
      try {
        const res = await fetch("/api/apercu", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ markdown: contenuMd }),
          signal: controller.signal,
        });
        const payload = (await res.json().catch(() => ({}))) as {
          segments?: MarkdownSegment[];
          erreur?: string;
        };
        if (!res.ok || !Array.isArray(payload.segments)) {
          setApercuErreur(payload.erreur ?? "Impossible de générer l'aperçu.");
          return;
        }
        setApercuSegments(payload.segments);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setApercuErreur("Erreur réseau lors de la génération de l'aperçu.");
      } finally {
        if (!controller.signal.aborted) {
          setApercuChargement(false);
        }
      }
    }

    void chargerApercu();
    return () => controller.abort();
  }, [onglet, contenuMd]);

  function insererSnippet(snippet: SnippetMarkdown) {
    setOnglet("ecrire");
    const textarea = textareaRef.current;

    if (!textarea) {
      setContenuMd((prev) => `${prev}${snippet.texte}`);
      return;
    }

    const debut = textarea.selectionStart ?? contenuMd.length;
    const fin = textarea.selectionEnd ?? contenuMd.length;
    const avant = contenuMd.slice(0, debut);
    const apres = contenuMd.slice(fin);
    const insertion =
      debut === 0 || avant.endsWith("\n")
        ? snippet.texte.replace(/^\n/, "")
        : snippet.texte;

    const nouveauContenu = `${avant}${insertion}${apres}`;
    const nouvellePosition = avant.length + insertion.length;

    setContenuMd(nouveauContenu);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(nouvellePosition, nouvellePosition);
    });
  }

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    const titreNettoye = titre.trim();
    if (!titreNettoye) {
      setErreur("Le titre de la fiche est requis.");
      return;
    }
    if (!matiereId) {
      setErreur("Sélectionnez une matière.");
      return;
    }

    const tags = tagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    setEnregistrement(true);
    setErreur(null);

    try {
      const url =
        mode === "edit" && ficheInitiale
          ? `/api/fiches/${ficheInitiale.id}`
          : "/api/fiches";
      const method = mode === "edit" ? "PATCH" : "POST";

      // Ne jamais envoyer source_hash : préserve la synchro 3-voies côté PC.
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matiere_id: matiereId,
          titre: titreNettoye,
          resume: resume.trim(),
          tags,
          contenu_md: contenuMd,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        fiche?: FicheDetail;
        erreur?: string;
      };

      if (!res.ok || !payload.fiche) {
        setErreur(
          payload.erreur ??
            (mode === "edit"
              ? "Impossible d'enregistrer les modifications."
              : "Impossible de créer la fiche."),
        );
        return;
      }

      if (onSaved) {
        onSaved(payload.fiche);
      } else {
        router.push(`/fiches/${payload.fiche.id}`);
        router.refresh();
      }
    } catch {
      setErreur("Erreur réseau. Réessayez dans un instant.");
    } finally {
      setEnregistrement(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-4 sm:pt-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2.5 text-sm font-medium text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Annuler</span>
          </button>
        ) : (
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2.5 text-sm font-medium text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Bibliothèque</span>
          </Link>
        )}

        <h1 className="text-base font-semibold tracking-tight text-text">
          {mode === "edit" ? "Modifier la fiche" : "Nouvelle fiche"}
        </h1>

        <div className="w-16" aria-hidden="true" />
      </div>

      {matieres.length === 0 ? (
        <section className="rounded-3xl border border-border bg-surface p-6 text-center">
          <p className="text-sm font-medium text-text">
            Créez d&apos;abord une matière avant d&apos;ajouter une fiche.
          </p>
          <p className="mt-1 text-xs text-text-muted">
            Chaque fiche est rangée dans une matière pour filtrer et réviser rapidement.
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-92"
          >
            Retourner à la bibliothèque
          </Link>
        </section>
      ) : (
        <form onSubmit={soumettre} className="space-y-4">
          {erreur ? (
            <div
              role="alert"
              className="rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {erreur}
            </div>
          ) : null}

          <section className="space-y-3.5 rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div>
              <label
                htmlFor="fiche-titre"
                className="mb-1.5 block text-xs font-medium text-text-muted"
              >
                Titre
              </label>
              <input
                id="fiche-titre"
                type="text"
                required
                maxLength={160}
                value={titre}
                onChange={(e) => setTitre(e.target.value)}
                placeholder="Ex. Théorème de Bayes, Fonctions continues…"
                className="min-h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-sm font-medium text-text placeholder:text-text-muted/70 focus:border-accent focus:outline-none"
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="fiche-matiere"
                  className="mb-1.5 block text-xs font-medium text-text-muted"
                >
                  Matière
                </label>
                <select
                  id="fiche-matiere"
                  required
                  value={matiereId}
                  onChange={(e) => setMatiereId(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-sm text-text focus:border-accent focus:outline-none"
                >
                  {matieres.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nom}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="fiche-tags"
                  className="mb-1.5 block text-xs font-medium text-text-muted"
                >
                  Tags (séparés par des virgules)
                </label>
                <input
                  id="fiche-tags"
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="ex. probabilités, partiel, chapitre 2"
                  className="min-h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-sm text-text placeholder:text-text-muted/70 focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="fiche-resume"
                className="mb-1.5 block text-xs font-medium text-text-muted"
              >
                Résumé court (optionnel)
              </label>
              <input
                id="fiche-resume"
                type="text"
                maxLength={400}
                value={resume}
                onChange={(e) => setResume(e.target.value)}
                placeholder="Une phrase pour repérer la fiche d'un coup d'œil"
                className="min-h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-sm text-text placeholder:text-text-muted/70 focus:border-accent focus:outline-none"
              />
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
              <div
                role="tablist"
                aria-label="Mode d'édition"
                className="inline-flex rounded-xl bg-bg p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={onglet === "ecrire"}
                  onClick={() => setOnglet("ecrire")}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                    onglet === "ecrire"
                      ? "bg-surface-elevated text-text shadow-xs"
                      : "text-text-muted hover:text-text"
                  }`}
                >
                  <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Écrire</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={onglet === "apercu"}
                  onClick={() => setOnglet("apercu")}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                    onglet === "apercu"
                      ? "bg-surface-elevated text-text shadow-xs"
                      : "text-text-muted hover:text-text"
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Aperçu</span>
                </button>
              </div>

              <span className="hidden pr-1 font-mono text-[11px] text-text-muted sm:inline">
                Markdown · KaTeX · Mermaid
              </span>
            </div>

            {onglet === "ecrire" ? (
              <>
                <div
                  aria-label="Raccourcis Markdown"
                  className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-border/80 bg-bg/60 px-3 py-2"
                >
                  {SNIPPETS_MARKDOWN.map((snippet) => {
                    const Icone = snippet.icone;
                    return (
                      <button
                        key={snippet.id}
                        type="button"
                        onClick={() => insererSnippet(snippet)}
                        className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text transition-colors hover:border-accent/45 hover:bg-surface-hover active:scale-95"
                      >
                        <Icone className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        <span>{snippet.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="p-3 sm:p-4">
                  <label htmlFor="fiche-contenu" className="sr-only">
                    Contenu Markdown de la fiche
                  </label>
                  <textarea
                    ref={textareaRef}
                    id="fiche-contenu"
                    rows={16}
                    value={contenuMd}
                    onChange={(e) => setContenuMd(e.target.value)}
                    placeholder={`## L'essentiel\n\nRédigez votre fiche en Markdown…\n\n> [!definition]\n> Formules LaTeX : $f(x) = x^2$ ou $$\\int_a^b f(t)\\,dt$$`}
                    className="min-h-[340px] w-full resize-y rounded-xl border border-border bg-bg p-3.5 font-mono text-[13.5px] leading-relaxed text-text placeholder:text-text-muted/65 focus:border-accent focus:outline-none"
                  />
                </div>
              </>
            ) : (
              <div className="min-h-[340px] p-4 sm:p-6">
                {apercuChargement ? (
                  <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-text-muted">
                    <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
                    <span>Génération de l&apos;aperçu…</span>
                  </div>
                ) : apercuErreur ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
                  >
                    {apercuErreur}
                  </div>
                ) : apercuSegments.length === 0 ? (
                  <p className="py-12 text-center text-sm text-text-muted">
                    Aucun contenu à prévisualiser pour l&apos;instant.
                  </p>
                ) : (
                  <MarkdownSegmentsView segments={apercuSegments} />
                )}
              </div>
            )}
          </section>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            {onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                disabled={enregistrement}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-surface px-4 text-sm font-medium text-text transition-colors hover:bg-surface-hover disabled:opacity-60"
              >
                Annuler
              </button>
            ) : (
              <Link
                href="/"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-surface px-4 text-sm font-medium text-text transition-colors hover:bg-surface-hover"
              >
                Annuler
              </Link>
            )}

            <button
              type="submit"
              disabled={enregistrement}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-fg shadow-xs transition-opacity hover:opacity-92 active:scale-[0.98] disabled:opacity-60"
            >
              {enregistrement ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Enregistrement…</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {mode === "edit" ? "Enregistrer" : "Créer la fiche"}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
