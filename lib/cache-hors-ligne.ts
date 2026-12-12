"use client";

import type { SnapshotHorsLigne } from "./hors-ligne";

const DB_NAME = "fiches-revisions-hors-ligne";
const DB_VERSION = 1;
const STORE_NAME = "snapshot";
const SNAPSHOT_KEY = "courant";

// Incrémenté à chaque purge (déconnexion / /connexion / 401-403) pour empêcher une requête en vol de réécrire IndexedDB.
let generationPurge = 0;

export function obtenirGenerationPurge(): number {
  return generationPurge;
}

function ouvrirBase(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function lireSnapshotHorsLigne(): Promise<SnapshotHorsLigne | null> {
  const db = await ouvrirBase();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(SNAPSHOT_KEY);
      req.onsuccess = () => {
        const valeur = req.result as SnapshotHorsLigne | undefined;
        if (
          valeur &&
          valeur.schemaVersion === 1 &&
          Array.isArray(valeur.matieres) &&
          Array.isArray(valeur.fiches)
        ) {
          resolve(valeur);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => {
        db.close();
        resolve(null);
      };
      tx.onabort = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function ecrireSnapshotHorsLigne(
  snapshot: SnapshotHorsLigne,
  generationAttendue?: number,
): Promise<boolean> {
  if (generationAttendue !== undefined && generationAttendue !== generationPurge) {
    return false;
  }

  const db = await ouvrirBase();
  if (!db) return false;

  if (generationAttendue !== undefined && generationAttendue !== generationPurge) {
    db.close();
    return false;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(snapshot, SNAPSHOT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function viderCacheHorsLigne(): Promise<void> {
  generationPurge += 1;
  const db = await ouvrirBase();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(SNAPSHOT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
