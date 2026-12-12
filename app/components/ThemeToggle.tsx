"use client";

import { Moon, Sun } from "lucide-react";

export default function ThemeToggle() {
  function basculerTheme() {
    const racine = document.documentElement;
    const actuel = racine.dataset.theme === "light" ? "light" : "dark";
    const suivant = actuel === "light" ? "dark" : "light";
    racine.dataset.theme = suivant;
    racine.style.colorScheme = suivant;
    try {
      localStorage.setItem("theme", suivant);
    } catch {
      // Ignore en navigation privée si localStorage est restreint.
    }
  }

  return (
    <button
      type="button"
      onClick={basculerTheme}
      aria-label="Basculer le thème clair ou sombre"
      title="Changer de thème"
      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface text-text-muted transition-colors hover:bg-surface-hover hover:text-text active:scale-95"
    >
      <Sun className="theme-icone-soleil h-[18px] w-[18px]" aria-hidden="true" />
      <Moon className="theme-icone-lune h-[18px] w-[18px]" aria-hidden="true" />
    </button>
  );
}
