export type ThemeCourant = "dark" | "light";

export function lireThemeDocument(): ThemeCourant {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

export function abonnerThemeDocument(callback: () => void): () => void {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
    return () => {};
  }
  const observateur = new MutationObserver(callback);
  observateur.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observateur.disconnect();
}
