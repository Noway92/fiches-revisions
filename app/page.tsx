import { BookOpen, LogOut } from "lucide-react";

export default function PageAccueil() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-between px-5 py-8">
      <header className="flex items-center justify-between border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <BookOpen className="h-5 w-5" aria-hidden="true" />
          </span>
          <h1 className="text-lg font-semibold tracking-tight">Fiches de révision</h1>
        </div>

        <form action="/auth/deconnexion" method="post">
          <button
            type="submit"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-3.5 text-sm font-medium text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Déconnexion</span>
          </button>
        </form>
      </header>

      <section className="my-auto py-12 text-center">
        <p className="text-sm font-medium text-accent">Socle prêt</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight">Bibliothèque de fiches</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-text-muted">
          Authentification Google, PWA et système de design sont actifs. Les matières et fiches arrivent à l&apos;étape suivante.
        </p>
      </section>

      <footer className="border-t border-border pt-4 text-center text-xs text-text-muted">
        Fiches de révision — Accès privé
      </footer>
    </main>
  );
}
