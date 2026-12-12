import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Fiches de révision",
    short_name: "Fiches",
    description: "Fiches de révision personnelles, recherche instantanée, schémas et assistant IA.",
    lang: "fr",
    start_url: "/",
    display: "standalone",
    background_color: "#0d1017",
    theme_color: "#0d1017",
    icons: [
      { src: "/icones/192", sizes: "192x192", type: "image/png" },
      { src: "/icones/512", sizes: "512x512", type: "image/png" },
      { src: "/icones/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
