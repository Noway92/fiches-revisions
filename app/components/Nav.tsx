"use client";

import { BookOpen, LogOut, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { FormEvent } from "react";
import { viderCacheHorsLigne } from "@/lib/cache-hors-ligne";
import ThemeToggle from "./ThemeToggle";

export default function Nav() {
  const pathname = usePathname();
  if (
    pathname === "/connexion" ||
    pathname.startsWith("/connexion/") ||
    pathname === "/hors-ligne"
  ) {
    return null;
  }

  async function handleDeconnexion(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    await viderCacheHorsLigne();
    form.submit();
  }

  return (
    <header
      className="sticky top-0 z-30 border-b border-border/80 bg-bg/85 backdrop-blur-md"
      style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}
    >
      <nav
        aria-label="Navigation principale"
        className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 pb-2.5"
      >
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2.5 rounded-xl pr-2 text-text transition-opacity hover:opacity-90"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <BookOpen className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <span className="text-[17px] font-semibold tracking-tight">Fiches</span>
        </Link>

        <div className="flex items-center gap-1.5">
          <Link
            href="/fiches/nouvelle"
            aria-label="Nouvelle fiche"
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-sm font-medium text-accent-fg shadow-xs transition-opacity hover:opacity-92 active:scale-[0.98]"
          >
            <Plus className="h-[18px] w-[18px]" aria-hidden="true" />
            <span className="hidden sm:inline">Nouvelle</span>
          </Link>

          <ThemeToggle />

          <form action="/auth/deconnexion" method="post" onSubmit={handleDeconnexion}>
            <button
              type="submit"
              aria-label="Se déconnecter"
              title="Se déconnecter"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface text-text-muted transition-colors hover:bg-surface-hover hover:text-text active:scale-95"
            >
              <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </form>
        </div>
      </nav>
    </header>
  );
}
