"use client";

import { BookOpen, AlertCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { viderCacheHorsLigne } from "@/lib/cache-hors-ligne";
import { supabaseNavigateur } from "@/lib/supabase-navigateur";

const MESSAGES_ERREUR: Record<string, string> = {
  "non-autorise": "Ce compte Google n'est pas autorisé à accéder à cet espace.",
  echec: "La connexion a échoué. Réessaie dans quelques instants.",
};

export default function ConnexionClient() {
  const erreur = useSearchParams().get("erreur");
  const [enCours, setEnCours] = useState(false);
  const [probleme, setProbleme] = useState("");

  useEffect(() => {
    void viderCacheHorsLigne();
  }, []);

  async function seConnecter() {
    setEnCours(true);
    setProbleme("");
    try {
      const { error } = await supabaseNavigateur().auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: { prompt: "select_account" },
        },
      });
      if (error) {
        setProbleme(error.message);
        setEnCours(false);
      }
    } catch (err) {
      setProbleme(err instanceof Error ? err.message : "Erreur de connexion.");
      setEnCours(false);
    }
  }

  const messageAffiche = probleme || (erreur ? MESSAGES_ERREUR[erreur] || "Erreur de connexion." : "");

  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-5 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-7 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <BookOpen className="h-6 w-6" aria-hidden="true" />
          </div>

          <h1 className="mt-5 text-xl font-semibold tracking-tight text-text">
            Fiches de révision
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-text-muted">
            Accès privé. Connecte-toi avec ton compte Google autorisé.
          </p>
        </div>

        <button
          type="button"
          onClick={seConnecter}
          disabled={enCours}
          className="mt-6 flex min-h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.47-1.69 4.31-5.27 4.31-3.17 0-5.76-2.63-5.76-5.89s2.59-5.89 5.76-5.89c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 3.69 14.69 2.7 12.17 2.7 6.99 2.7 2.8 6.89 2.8 12.5s4.19 9.8 9.37 9.8c5.41 0 9-3.8 9-9.16 0-.62-.07-1.1-.15-2.04Z"
            />
          </svg>
          <span>{enCours ? "Redirection…" : "Se connecter avec Google"}</span>
        </button>

        {messageAffiche && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-3 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{messageAffiche}</span>
          </div>
        )}
      </div>
    </main>
  );
}
