import { Database } from "lucide-react";
import { listerFiches } from "@/lib/db/fiches";
import { listerMatieres } from "@/lib/db/matieres";
import { supabase } from "@/lib/supabase";
import type { FicheListItem, Matiere } from "@/lib/types";
import BibliothequeClient from "./components/BibliothequeClient";

export const dynamic = "force-dynamic";

export default async function PageAccueil() {
  let matieres: Matiere[] = [];
  let fiches: FicheListItem[] = [];
  let erreurConfiguration = false;

  try {
    const db = await supabase();
    [matieres, fiches] = await Promise.all([
      listerMatieres(db),
      listerFiches(db),
    ]);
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
            Impossible de lire les tables <code className="font-mono text-xs text-text">rev_matieres</code> et{" "}
            <code className="font-mono text-xs text-text">rev_fiches</code>. Vérifiez que la migration{" "}
            <code className="font-mono text-xs text-text">supabase/schema.sql</code> a bien été exécutée
            dans Supabase SQL Editor et que les variables d&apos;environnement sont renseignées.
          </p>
        </section>
      </main>
    );
  }

  return (
    <BibliothequeClient
      matieresInitiales={matieres}
      fichesInitiales={fiches}
    />
  );
}
