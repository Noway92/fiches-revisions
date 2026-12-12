// Met en cache uniquement les fichiers statiques de l'interface. Les pages, /schemas/* et /api passent toujours par le réseau.
const CACHE = "fiches-revisions-v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((noms) => Promise.all(noms.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const requete = event.request;
  const url = new URL(requete.url);
  if (requete.method !== "GET" || url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith("/_next/static/") && !url.pathname.startsWith("/icones/")) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const enCache = await cache.match(requete);
      if (enCache) return enCache;
      const reponse = await fetch(requete);
      if (reponse.ok) cache.put(requete, reponse.clone());
      return reponse;
    }),
  );
});
