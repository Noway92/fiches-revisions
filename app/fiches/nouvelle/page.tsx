import { Database } from "lucide-react";
import FicheEditor from "@/app/components/FicheEditor";
import { listerMatieres } from "@/lib/db/matieres";
import { supabase } from "@/lib/supabase";
import type { Matiere } from "@/lib/types";
import { estUuidValide } from "@/lib/validation";

export const dynamic = "force-dynamic";

interface PageNouvelleFicheProps {
  searchParams: Promise<{ matiere?: string }>;
}

export default async function PageNouvelleFiche({ searchParams }: PageNouvelleFicheProps) {
  const { matiere } = await searchParams;
  let matieres: Matiere[] = [];
  let erreurConfiguration = false;

  try {
    const db = await supabase();
    matieres = await listerMatieres(db);
  } catch {
    erreurConfiguration = true;
  }

  if (erreurConfiguration) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12">
        <section className="rounded-3xl border border-border bg-surface p-6 text-center shadow-xs">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <Database className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-lg font-semibold tracking-tight">
            Base de données en attente de configuration
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-text-muted">
            Impossible de charger les matières. Vérifiez que la migration{" "}
            <code className="font-mono text-xs text-text">supabase/schema.sql</code> a bien été
            exécutée dans Supabase SQL Editor.
          </p>
        </section>
      </main>
    );
  }

  const matiereIdInitiale = estUuidValide(matiere) ? matiere : undefined;

  return (
    <FicheEditor
      mode="create"
      matieres={matieres}
      matiereIdInitiale={matiereIdInitiale}
    />
  );
}
