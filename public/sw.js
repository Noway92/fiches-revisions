// Met en cache les assets statiques + la coquille vide /hors-ligne (zéro donnée privée en Cache Storage).
// Les fiches sont stockées localement dans IndexedDB et purgées à la déconnexion.
const CACHE = "fiches-revisions-v2";
const URL_HORS_LIGNE = "/hors-ligne";

async function precacherCoquilleHorsLigne() {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(URL_HORS_LIGNE, { cache: "no-store" });
    if (!res.ok) return;
    const html = await res.clone().text();
    await cache.put(URL_HORS_LIGNE, res);

    // Pré-cache tous les chunks CSS (dont KaTeX) et JS nécessaires à /hors-ligne dès l'installation.
    const urls = new Set();
    const regex = /(?:src|href)="(\/_next\/static\/[^"]+)"/g;
    let match = regex.exec(html);
    while (match !== null) {
      urls.add(match[1]);
      match = regex.exec(html);
    }

    await Promise.allSettled(
      Array.from(urls).map(async (assetUrl) => {
        const deja = await cache.match(assetUrl);
        if (deja) return;
        const r = await fetch(assetUrl);
        if (r.ok) await cache.put(assetUrl, r);
      }),
    );
  } catch {
    // Hors-ligne au moment de l'install : le pré-cache se refera à la prochaine mise à jour.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacherCoquilleHorsLigne().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((noms) => Promise.all(noms.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => precacherCoquilleHorsLigne())
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const requete = event.request;
  const url = new URL(requete.url);
  if (requete.method !== "GET" || url.origin !== self.location.origin) return;

  // Assets statiques immuables : cache-first.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icones/")) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const enCache = await cache.match(requete);
        if (enCache) return enCache;
        const reponse = await fetch(requete);
        if (reponse.ok) cache.put(requete, reponse.clone());
        return reponse;
      }),
    );
    return;
  }

  // Navigation (pages) : network-first ; en cas d'échec réseau, bascule proprement vers /hors-ligne (IndexedDB).
  // Ne jamais mettre en cache /api/*, /auth/*, /schemas/* ni les pages HTML authentifiées.
  if (
    requete.mode === "navigate" &&
    !url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/auth/") &&
    !url.pathname.startsWith("/schemas/")
  ) {
    event.respondWith(
      fetch(requete).catch(async () => {
        const cache = await caches.open(CACHE);
        const coquille = await cache.match(URL_HORS_LIGNE);
        if (!coquille) {
          return new Response("Hors-ligne", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }
        if (url.pathname === URL_HORS_LIGNE) {
          return coquille;
        }
        const cible = new URL(URL_HORS_LIGNE, self.location.origin);
        cible.searchParams.set("depuis", url.pathname);
        return Response.redirect(cible.href, 302);
      }),
    );
  }
});
