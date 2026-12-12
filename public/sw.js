// Met en cache les assets statiques + la coquille vide /hors-ligne (zéro donnée privée en Cache Storage).
// Les fiches sont stockées localement dans IndexedDB et purgées à la déconnexion.
const CACHE = "fiches-revisions-v2";
const URL_HORS_LIGNE = "/hors-ligne";

async function cacherAssetStatique(cache, assetUrl) {
  const deja = await cache.match(assetUrl);
  if (deja) return deja;
  const r = await fetch(assetUrl);
  if (!r.ok || r.redirected) {
    throw new Error(`Asset statique indisponible: ${assetUrl}`);
  }
  await cache.put(assetUrl, r.clone());
  return r;
}

async function precacherPolicesDepuisCss(cache, cssUrl, cssText) {
  const polices = new Set();
  const baseUrl = new URL(cssUrl, self.location.origin);
  const regex = /url\(\s*["']?([^)"']+\.woff2(?:\?[^)"']*)?)["']?\s*\)/gi;
  let match = regex.exec(cssText);
  while (match !== null) {
    try {
      const resolu = new URL(match[1], baseUrl);
      if (
        resolu.origin === self.location.origin &&
        resolu.pathname.startsWith("/_next/static/")
      ) {
        polices.add(`${resolu.pathname}${resolu.search}`);
      }
    } catch {
      // URL relative malformée ignorée.
    }
    match = regex.exec(cssText);
  }

  await Promise.allSettled(
    Array.from(polices).map((policeUrl) => cacherAssetStatique(cache, policeUrl)),
  );
}

async function precacherCoquilleHorsLigne() {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(URL_HORS_LIGNE, { cache: "no-store" });
    if (!res.ok || res.redirected) return;
    const html = await res.clone().text();

    const assets = new Set();
    const regex = /(?:src|href)="(\/_next\/static\/[^"]+)"/g;
    let match = regex.exec(html);
    while (match !== null) {
      assets.add(match[1]);
      match = regex.exec(html);
    }

    // Commit atomique : on ne publie /hors-ligne en cache que si tous ses chunks CSS/JS sont bien récupérés.
    const cssTextes = [];
    for (const assetUrl of assets) {
      const reponseAsset = await cacherAssetStatique(cache, assetUrl);
      if (new URL(assetUrl, self.location.origin).pathname.endsWith(".css")) {
        cssTextes.push({ assetUrl, texte: await reponseAsset.clone().text() });
      }
    }

    await cache.put(URL_HORS_LIGNE, res);

    // Pré-cache les polices .woff2 (dont KaTeX) référencées dans les CSS de /hors-ligne.
    await Promise.allSettled(
      cssTextes.map(({ assetUrl, texte }) => precacherPolicesDepuisCss(cache, assetUrl, texte)),
    );
  } catch {
    // Hors-ligne ou réseau instable : on conserve l'éventuelle coquille précédente intacte.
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
      .then(async () => {
        const cache = await caches.open(CACHE);
        if (!(await cache.match(URL_HORS_LIGNE))) {
          await precacherCoquilleHorsLigne();
        }
      })
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "REFRESH_OFFLINE_SHELL") {
    event.waitUntil(precacherCoquilleHorsLigne());
  }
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
        if (reponse.ok && !reponse.redirected) cache.put(requete, reponse.clone());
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
