import { notFound } from "next/navigation";
import FicheReader from "@/app/components/FicheReader";
import { obtenirFiche } from "@/lib/db/fiches";
import { listerMatieres } from "@/lib/db/matieres";
import { renderMarkdownSegments } from "@/lib/markdown";
import { supabase } from "@/lib/supabase";
import { estUuidValide } from "@/lib/validation";

export const dynamic = "force-dynamic";

interface PageFicheProps {
  params: Promise<{ id: string }>;
}

export default async function PageFiche({ params }: PageFicheProps) {
  const { id } = await params;
  if (!estUuidValide(id)) {
    notFound();
  }

  const db = await supabase();
  const [fiche, matieres] = await Promise.all([
    obtenirFiche(db, id),
    listerMatieres(db),
  ]);

  if (!fiche) {
    notFound();
  }

  const { segments, headings } = await renderMarkdownSegments(fiche.contenu_md);
  const matiere = matieres.find((m) => m.id === fiche.matiere_id);

  return (
    <FicheReader
      fiche={fiche}
      matiere={matiere}
      matieres={matieres}
      segments={segments}
      headings={headings}
    />
  );
}
