export default function LoadingFiche() {
  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-5">
      <div className="mb-6 flex items-center justify-between gap-2">
        <div className="h-10 w-28 animate-pulse rounded-xl bg-surface" />
        <div className="flex gap-2">
          <div className="h-11 w-11 animate-pulse rounded-xl bg-surface" />
          <div className="h-11 w-24 animate-pulse rounded-xl bg-surface" />
        </div>
      </div>

      <div className="space-y-4 border-b border-border/70 pb-6">
        <div className="h-6 w-32 animate-pulse rounded-full bg-surface" />
        <div className="h-9 w-3/4 animate-pulse rounded-xl bg-surface" />
        <div className="h-4 w-2/3 animate-pulse rounded-lg bg-surface" />
      </div>

      <div className="mt-7 space-y-3.5">
        <div className="h-5 w-1/2 animate-pulse rounded-lg bg-surface" />
        <div className="h-4 w-full animate-pulse rounded-lg bg-surface" />
        <div className="h-4 w-11/12 animate-pulse rounded-lg bg-surface" />
        <div className="h-24 w-full animate-pulse rounded-2xl bg-surface" />
        <div className="h-4 w-5/6 animate-pulse rounded-lg bg-surface" />
        <div className="h-4 w-3/4 animate-pulse rounded-lg bg-surface" />
      </div>
    </main>
  );
}
