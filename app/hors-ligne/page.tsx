import "katex/dist/katex.min.css";
import type { Metadata } from "next";
import HorsLigneApp from "@/app/components/HorsLigneApp";

export const metadata: Metadata = {
  title: "Fiches de révision — Mode hors-ligne",
};

// Coquille statique vide sans donnée privée : les fiches sont lues localement depuis IndexedDB.
export default function PageHorsLigne() {
  return <HorsLigneApp />;
}
