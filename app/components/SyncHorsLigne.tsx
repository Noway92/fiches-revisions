"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import {
  ecrireSnapshotHorsLigne,
  lireSnapshotHorsLigne,
  obtenirGenerationPurge,
  viderCacheHorsLigne,
} from "@/lib/cache-hors-ligne";
import type { SnapshotHorsLigne } from "@/lib/hors-ligne";

const DELAI_MIN_ENTRE_SYNCS_MS = 15_000;

interface ReponseApiHorsLigne {
  aJour: boolean;
  version?: string;
  snapshot?: SnapshotHorsLigne;
}

export default function SyncHorsLigne() {
  const pathname = usePathname();
  const derniereSyncRef = useRef(0);
  const enCoursRef = useRef(false);
  const coquilleRafraichieRef = useRef(false);

  const desactive =
    pathname === "/connexion" ||
    pathname.startsWith("/connexion/") ||
    pathname === "/hors-ligne" ||
    pathname.startsWith("/auth/");

  useEffect(() => {
    if (desactive) return;
    let actif = true;
    let controleurCourant: AbortController | null = null;

    async function synchroniser(forcer = false) {
      if (!actif || enCoursRef.current) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;

      const maintenant = Date.now();
      if (!forcer && maintenant - derniereSyncRef.current < DELAI_MIN_ENTRE_SYNCS_MS) {
        return;
      }

      enCoursRef.current = true;
      const generationDepart = obtenirGenerationPurge();
      const controleur = new AbortController();
      controleurCourant = controleur;

      try {
        const existant = await lireSnapshotHorsLigne();
        if (!actif || controleur.signal.aborted) return;

        const params = existant?.version
          ? `?version=${encodeURIComponent(existant.version)}`
          : "";
        const res = await fetch(`/api/hors-ligne${params}`, {
          method: "GET",
          cache: "no-store",
          signal: controleur.signal,
        });

        if (!actif || controleur.signal.aborted) return;

        if (res.status === 401 || res.status === 403) {
          await viderCacheHorsLigne();
          return;
        }
        if (!res.ok) return;

        const data = (await res.json()) as ReponseApiHorsLigne;
        if (!actif || controleur.signal.aborted) return;

        derniereSyncRef.current = Date.now();
        if (!data.aJour && data.snapshot) {
          await ecrireSnapshotHorsLigne(data.snapshot, generationDepart);
        }

        // Rafraîchit discrètement la coquille /hors-ligne en SW une fois par session (suit les déploiements).
        if (!coquilleRafraichieRef.current && navigator.serviceWorker?.controller) {
          coquilleRafraichieRef.current = true;
          navigator.serviceWorker.controller.postMessage({ type: "REFRESH_OFFLINE_SHELL" });
        }
      } catch {
        // Silencieux en cas de perte réseau ou d'annulation : le cache existant reste intact.
      } finally {
        if (controleurCourant === controleur) {
          controleurCourant = null;
        }
        enCoursRef.current = false;
      }
    }

    // Laisse la peinture initiale respirer avant de synchroniser en arrière-plan.
    const timer = window.setTimeout(() => {
      void synchroniser(false);
    }, 600);

    function onOnline() {
      void synchroniser(true);
    }

    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        void synchroniser(false);
      }
    }

    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      actif = false;
      window.clearTimeout(timer);
      controleurCourant?.abort();
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [desactive, pathname]);

  return null;
}
