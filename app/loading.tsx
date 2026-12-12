export default function ChargementBibliotheque() {
  return (
    <main className="mx-auto max-w-5xl px-4 pb-12 pt-4" aria-busy="true" aria-label="Chargement de la bibliothèque">
      {/* Barre de recherche */}
      <div className="h-12 w-full animate-pulse rounded-2xl border border-border bg-surface" />

      {/* Ruban matières */}
      <div className="mt-3.5 flex items-center gap-2 overflow-hidden">
        <div className="h-11 w-24 shrink-0 animate-pulse rounded-full bg-surface" />
        <div className="h-11 w-32 shrink-0 animate-pulse rounded-full bg-surface" />
        <div className="h-11 w-28 shrink-0 animate-pulse rounded-full bg-surface" />
        <div className="h-11 w-24 shrink-0 animate-pulse rounded-full bg-surface" />
      </div>

      {/* Filtres secondaires */}
      <div className="mt-2 flex items-center gap-2 overflow-hidden">
        <div className="h-11 w-24 shrink-0 animate-pulse rounded-full bg-surface" />
        <div className="h-11 w-20 shrink-0 animate-pulse rounded-full bg-surface-elevated" />
        <div className="h-11 w-24 shrink-0 animate-pulse rounded-full bg-surface-elevated" />
      </div>

      {/* Grille de cartes */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <div
            key={index}
            className="flex h-40 animate-pulse flex-col justify-between rounded-2xl border border-border bg-surface p-4"
          >
            <div>
              <div className="h-6 w-28 rounded-full bg-surface-elevated" />
              <div className="mt-3 h-5 w-4/5 rounded-lg bg-surface-elevated" />
              <div className="mt-2 h-4 w-full rounded-lg bg-surface-elevated/70" />
            </div>
            <div className="flex items-center justify-between">
              <div className="h-5 w-20 rounded-md bg-surface-elevated/70" />
              <div className="h-4 w-14 rounded-md bg-surface-elevated/70" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
