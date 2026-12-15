# Fiches de révision

PWA mobile-first Next.js 16 (déployée sur Vercel `cdg1`) pour organiser, consulter, rechercher et enrichir des fiches de révision personnelles stockées sur la base Supabase partagée (`eu-west-3`), avec authentification Google par liste blanche, schémas sandboxés et assistant IA.

Plan complet : `docs/plans/2026-12-12-fiches-revisions-v1.md`.
Documentation utilisateur & installation : `README.md`.

## Commandes

- `npm run dev` — serveur de développement (sous Windows PowerShell, passer un port avec `npx next dev -p 3123`).
- `npm run build` / `npm run start` — build et serveur de production (`npx next start -p 3123` pour les vérifications locales).
- `npm run typecheck` — vérification TypeScript (`tsc --noEmit`).
- `npm run lint` — ESLint (`eslint-config-next`).
- `npm run test` — tests unitaires Vitest (`vitest run`).
- `npm run sync:fiches` / `npm run sync:pull` — synchronisation locale PC ↔ Supabase 3-voies. Sous Windows PowerShell, pour passer des options : `npx tsx scripts/sync-fiches.ts --dry-run` (ou `npm run sync:fiches '--' --dry-run`) et `npx tsx scripts/sync-pull.ts --dry-run` (ou `npm run sync:pull '--' --dry-run`).

## Structure actuelle (V1 + Mode hors-ligne lecture seule)

```
proxy.ts                       protège toutes les routes (pages, /schemas/*, /api/*) sauf /connexion, /hors-ligne (coquille vide), /auth/* et assets PWA
next.config.ts                 rendu dynamique standard (sans cacheComponents) + en-têtes CSP/nosniff/no-store sur /schemas/:path*
vercel.json                    région Paris ("cdg1")
vitest.config.ts               config Vitest (alias @ + mock server-only pour tests/markdown-security.test.ts et tests/ia.test.ts)
lib/auth.ts                    liste blanche EMAILS_AUTORISES + helper requireUser() (401/403) pour routes /api/*
lib/supabase.ts                client Supabase serveur (@supabase/ssr + cookies, clé anon + RLS)
lib/supabase-navigateur.ts     client Supabase navigateur (utilisé sur /connexion)
lib/icone.tsx                  dessin vectoriel de l'icône PWA (ImageResponse, zone sûre maskable ~72 %)
lib/types.ts                   types Matiere, FicheListItem (sans contenu_md/fts), FicheDetail, icônes et palette de couleurs
lib/slug.ts                    générateur de slugs ASCII français (accents, ligatures, fallback sûr)
lib/schema-slug.ts             validation stricte isomorphe des noms de schémas HTML (/^[a-z0-9][a-z0-9_-]*\.html$/i)
lib/theme-client.ts            lecture et abonnement réactif au thème document (`data-theme`) partagés par MermaidBlock et SchemaCard
lib/markdown.ts                pipeline Markdown serveur uniquement (import "server-only") : GFM, callouts, ancres TOC, rehype-sanitize strict, KaTeX (trust: false), extraction Mermaid et ::schema[...]
lib/ia.ts                      client IA serveur uniquement (import "server-only") sans SDK : fetch OpenAI-compatible Groq → Gemini → OpenRouter (fallback 429/5xx/réseau, budget global partagé 25 s plafonné à 12 s par fournisseur intermédiaire, max_tokens 1500, troncature contexte 25 000 car.) ; `appelerFournisseurs` est partagé avec l'assistant global
lib/ia-global.ts               assistant IA global serveur uniquement : index compact de la bibliothèque (codes M1/F12, jamais d'UUID), placement d'une information (JSON + `===MARKDOWN===`, codes validés, repli « nouvelle fiche »), sélection de fiches puis réponse sourcée
app/api/ia/global/route.ts     POST assistant global (requireUser, maxDuration=60) : modes `chercher` (≤ 2 000 car.) et `ajouter` (10–12 000 car.), index chargé côté serveur via RLS
app/components/AssistantGlobalSheet.tsx tiroir de l'assistant global (onglets Chercher/Ajouter, choix de destination : fiche recommandée, alternatives, autre fiche ou nouvelle fiche, aperçu puis GET+PATCH ou POST)
lib/validation.ts              validateurs/sanitiseurs stricts (UUID, matières, fiches, tags, liste blanche PATCH sans source_hash)
lib/sync-core.ts               cœur pur de synchronisation 3-voies : hash canonique sha256 ({ titre, resume, tags, contenu_md }, LF, sans favori), parsing/formatage YAML (gray-matter), décisions push/pull et parsing CLI
lib/hors-ligne.ts              types SnapshotHorsLigne, empreinte de version légère, extraction texte de recherche et filtrage hors-ligne sans accent
lib/cache-hors-ligne.ts        persistance IndexedDB (lecture/écriture/vidage) du snapshot hors-ligne côté navigateur
lib/db/erreurs.ts              erreurs typées DB (ErreurConflit, ErreurIntrouvable, lecture code Postgres)
lib/db/matieres.ts             CRUD RLS sur rev_matieres (gestion collisions 23505 et restrict 23503 -> 409)
lib/db/fiches.ts               CRUD + recherche FTS français sur rev_fiches (FICHE_LIST_COLUMNS sans contenu_md/fts, PATCH sans source_hash)
scripts/sync-client.ts         chargement .env.local (dotenv), client Supabase service_role local uniquement, résolution user_id par SYNC_USER_EMAIL, requêtes scopées .eq("user_id", userId)
scripts/sync-fiches.ts         CLI PC → Supabase (--dry-run, --force <slug>, --dir) : crée matières/fiches, pousse diffs locaux, refuse mobile-newer/conflict (exit 1), préserve favori, ne supprime jamais les fiches distantes
scripts/sync-pull.ts           CLI Supabase → PC (--dry-run, --force <slug>, --dir) : télécharge fiches distantes, avance source_hash par CAS optimiste sur mis_a_jour_le, écrit <slug>.remote.md en cas de conflit (exit 1)
fiches/README.md               documentation du dossier fiches/<matiere-slug>/<fiche-slug>.md (frontmatter YAML, commandes PowerShell, règles 3-voies et résolution de conflits)
app/layout.tsx                 fonts Google (Plus Jakarta Sans, JetBrains Mono), script pré-peinture thème, Nav sticky, meta PWA iOS
app/globals.css                Tailwind v4 + tokens CSS sémantiques sombre (défaut) / clair « papier » + callouts + typographie .fiche-prose
app/page.tsx                   bibliothèque serveur (charge matières + métadonnées fiches, repli propre si base non migrée)
app/loading.tsx                squelette mobile-first de la bibliothèque
app/fiches/layout.tsx          charge katex/dist/katex.min.css uniquement sur les routes /fiches/*
app/fiches/[id]/page.tsx       lecteur RSC (valide UUID, charge fiche/matières, rend Markdown/KaTeX côté serveur)
app/fiches/[id]/loading.tsx    squelette léger de lecture de fiche
app/fiches/nouvelle/page.tsx   création de fiche (charge matières côté serveur + FicheEditor mode="create")
app/components/Nav.tsx         en-tête sticky givré avec safe-area, raccourci +, ThemeToggle et déconnexion avec purge IndexedDB (masqué sur /connexion et /hors-ligne)
app/components/ThemeToggle.tsx bascule instantanée sombre / clair sans flash (localStorage + dataset.theme + colorScheme)
app/components/MatiereIcon.tsx registre d'icônes Lucide pour les matières
app/components/FicheCard.tsx   carte de fiche épurée (matière, titre, résumé 2 lignes, tags, date courte, étoile favori optimiste)
app/components/MatiereSheet.tsx bottom-sheet mobile / modale desktop de gestion des matières (créer, éditer, réordonner, supprimer)
app/components/BibliothequeClient.tsx recherche instantanée + FTS serveur anti-rebond (relancé à la création d'une fiche), bouton ✨ vers l'assistant global (chargé à la demande via next/dynamic), ruban matières, filtre favoris/tags, grille responsive
tests/ia-global.test.ts        tests unitaires Vitest pour lib/ia-global (index, placement, sélection, codes inventés) et POST /api/ia/global (auth, validation, modes ajouter/chercher, XSS)
app/components/MarkdownSegmentsView.tsx rendu des segments MarkdownSegment[] (HTML sanitisé, MermaidBlock, SchemaCard)
app/components/MermaidBlock.tsx chargement paresseux de mermaid (IntersectionObserver + import() + securityLevel: "strict") + modale plein écran zoomable
app/components/SchemaCard.tsx  carte légère click-to-load pour public/schemas/*.html (iframe sandbox="allow-scripts" uniquement au clic)
app/components/TocSheet.tsx    sommaire sticky sur PC (TocSidebar) et tiroir bottom-sheet sur mobile (TocMobileSheet)
app/components/IaSheet.tsx     tiroir IA (bottom-sheet mobile / panneau latéral PC) : 4 actions rapides, question libre, 5 tours en mémoire, aperçu MarkdownSegmentsView, insertion 1 clic via PATCH sans source_hash + router.refresh()
app/components/FicheEditor.tsx éditeur mobile Markdown (<textarea> + barre de raccourcis + onglet Aperçu via POST /api/apercu, PATCH sans source_hash)
app/components/FicheReader.tsx lecteur mobile-first (favori optimiste, sommaire, déclencheur IA, édition inline, suppression confirmée)
app/components/SyncHorsLigne.tsx synchronisation silencieuse en arrière-plan vers IndexedDB via GET /api/hors-ligne (purge sur 401/403)
app/components/HorsLigneApp.tsx lecteur & recherche hors-ligne en lecture seule depuis IndexedDB (KaTeX, callouts, Mermaid, sommaire)
app/hors-ligne/page.tsx        coquille statique vide sans donnée privée (importe KaTeX CSS) pré-cachée par sw.js
app/api/hors-ligne/route.ts    GET snapshot hors-ligne (requireUser, Cache-Control: private, no-store, court-circuit ?version=, rendu serveur sanitisé)
app/api/matieres/route.ts      GET, POST matières (requireUser)
app/api/matieres/[id]/route.ts PATCH, DELETE matière (UUID vérifié, 409 sur 23503)
app/api/fiches/route.ts        GET (?q=&matiereId=&tag=&favori=1, sans contenu_md/fts), POST fiche (requireUser)
app/api/fiches/[id]/route.ts   GET, PATCH (sans jamais modifier source_hash), DELETE fiche (requireUser)
app/api/apercu/route.ts        POST aperçu Markdown serveur (requireUser, payload borné à 100 000 car.)
app/api/ia/route.ts            POST assistant IA contextuel (requireUser, maxDuration=30, chargement fiche + titres matière côté serveur, retour markdown + previewSegments sanitisés)
app/connexion/                 page de connexion Google OAuth mobile-first
app/auth/callback/route.ts     échange de code OAuth + vérification liste blanche (déconnecte si refusé)
app/auth/deconnexion/route.ts  déconnexion POST + redirection 303 vers /connexion
app/manifest.ts, icon.tsx, apple-icon.tsx, icones/[taille]/route.tsx   PWA & icônes dynamiques
app/service-worker.tsx, public/sw.js   service worker (cache assets statiques + coquille vide /hors-ligne + ses chunks CSS/JS ; bascule navigation hors-ligne vers /hors-ligne sans jamais cacher /api/*, /auth/*, /schemas/* ni pages authentifiées)
public/schemas/.gitkeep        dossier des schémas HTML riches générés sur PC (servis sous /schemas/* avec CSP sandbox)
supabase/schema.sql            migration SQL strictement additive (tables rev_matieres et rev_fiches, FTS, GIN, trigger, RLS)
tests/mocks/server-only.ts     mock Vitest pour server-only
tests/auth.test.ts             tests unitaires Vitest pour emailAutorise et requireUser
tests/validation.test.ts       tests unitaires Vitest pour slugifier, validation matières/fiches, tags, allowlist PATCH et projection liste
tests/markdown-security.test.ts tests unitaires Vitest pour GFM, callouts, KaTeX, Mermaid, ::schema et neutralisation XSS/traversal
tests/ia.test.ts               tests unitaires Vitest pour lib/ia (fallback Groq/Gemini/OpenRouter, 503, troncature) et POST /api/ia (auth, validation, chargement serveur, sanitisation XSS)
tests/sync-core.test.ts        tests unitaires Vitest pour lib/sync-core (hash canonique CRLF/LF, exclusion favori, round-trip YAML, décisions push/pull 3-voies, parsing CLI)
tests/offline-cache.test.ts    tests unitaires Vitest pour lib/hors-ligne (version, filtrage, extraction URL) et GET /api/hors-ligne (auth 401, court-circuit ?version=, sanitisation XSS, Cache-Control)
```

## Conventions

- Interface, routes et noms de code en **français** ; commentaires brefs uniquement pour le « pourquoi ».
- **Pas de `cacheComponents: true`** : application 100 % authentifiée et éditable en rendu dynamique standard Next.js 16.
- **Sécurité auth** : `proxy.ts` protège toutes les routes (y compris `/schemas/*` et `/api/*`), avec échec fermé (401/307) si les variables Supabase manquent. Toute route `/api/*` appelle `requireUser()` en défense-en-profondeur.
- **Pipeline Markdown serveur unique** : `lib/markdown.ts` commence par `import "server-only"` (0 Ko de unified/remark/rehype/KaTeX dans les bundles clients). L'ordre strict est `remark-parse` → `remark-gfm` → `remark-math` → callouts → `remark-rehype` → `rehype-raw` → ancres TOC → `rehype-sanitize` → `rehype-katex` (`trust: false`) → `rehype-stringify`.
- **Schémas isolés & lazy** : `mermaid` est chargé via `import("mermaid")` dans `MermaidBlock` (chunk async séparé, `securityLevel: "strict"`). `SchemaCard` valide le slug via `lib/schema-slug.ts` et ne monte `<iframe sandbox="allow-scripts">` qu'au clic.
- **Poids minimal sur mobile** : les requêtes de liste et recherche sur `rev_fiches` utilisent exclusivement `FICHE_LIST_COLUMNS` (jamais `contenu_md` ni `fts`). Le CSS KaTeX est importé uniquement dans `app/fiches/layout.tsx`, `app/hors-ligne/page.tsx` et `app/components/AssistantGlobalSheet.tsx` (ce dernier est chargé via `next/dynamic` depuis `BibliothequeClient` au 1er clic sur ✨ : le CSS reste donc absent du chargement initial de `/`).
- **Assistant IA serveur & sans SDK** : `lib/ia.ts` (`import "server-only"`) utilise `fetch` natif OpenAI-compatible (Groq → Gemini → OpenRouter). `POST /api/ia` (`maxDuration = 30`) charge toujours la fiche et les titres de la matière côté serveur via Supabase RLS (jamais depuis le client), borne la question à 2 000 car., tronque le contexte à 25 000 car. et renvoie `previewSegments` sanitisés via `lib/markdown.ts`.
- **Intégrité synchro 3-voies (`lib/sync-core.ts`, `scripts/sync-*.ts`)** :
  - `PATCH /api/fiches/[id]` filtre strictement les champs autorisés et ne modifie jamais `source_hash`, `user_id`, `id` ou `fts`.
  - L'empreinte canonique `source_hash` est un `sha256` sur `{ titre, resume, tags, contenu_md }` normalisé en LF (insensible à CRLF Windows ; `favori`, `couleur` et `icone` sont exclus du hash). `favori` n'est appliqué qu'à la création initiale et jamais écrasé par `sync:fiches`.
  - `sync:fiches` (`PC → Supabase`) applique les états `create` / `in-sync` / `repair-hash` / `push`, refuse avec code de sortie `1` sur `mobile-newer` ou `conflict` (sauf `--force <slug>`), et ne supprime jamais les fiches distantes absentes en local.
  - `sync:pull` (`Supabase → PC`) applique `pull-new` / `in-sync` / `repair-hash` / `pull-update` / `local-ahead`, avance `source_hash` par compare-and-swap optimiste sur `mis_a_jour_le` (le trigger SQL laisse `mis_a_jour_le` intact lors d'un update seul de `source_hash`), laisse intact tout fichier en avance localement (`local-ahead`, code `0`, sauf `--force <slug>`), et sur `conflict` laisse le fichier local intact en écrivant `<slug>.remote.md` à côté (code `1`, sauf `--force <slug>`). Valide les slugs distants et le confinement des chemins dans le dossier cible.
  - Les scripts CLI locaux utilisent `SUPABASE_SERVICE_ROLE_KEY` via `scripts/sync-client.ts` (jamais dans Vercel) et filtrent systématiquement chaque requête par `.eq("user_id", userId)`.
  - Détails complets et procédure de fusion : `fiches/README.md`.
- **Mode hors-ligne lecture seule (`IndexedDB` + `public/sw.js` + `/hors-ligne`)** :
  - Synchronisation silencieuse en arrière-plan vers IndexedDB (`SyncHorsLigne` → `GET /api/hors-ligne?version=...`, court-circuitée par empreinte légère si rien n'a changé, toujours `Cache-Control: private, no-store`).
  - Les fiches stockées dans IndexedDB contiennent uniquement les segments déjà rendus et sanitisés côté serveur (`renderMarkdownSegments`) + un texte de recherche compact (0 Ko de parseur Markdown côté client).
  - `public/sw.js` ne met **jamais** en cache les pages HTML authentifiées, `/api/*`, `/auth/*` ni `/schemas/*` : il pré-cache uniquement les assets statiques et la coquille vide `/hors-ligne` (plus ses chunks CSS/JS dont KaTeX), et bascule proprement vers `/hors-ligne?depuis=...` sur erreur réseau.
  - Le cache IndexedDB est **purgé automatiquement** à la déconnexion (`Nav.tsx`), sur `/connexion` (`ConnexionClient.tsx`) et sur toute réponse `401`/`403` de `/api/hors-ligne`.
- **Photos brutes locales** : `/scans/` est ignoré par `.gitignore` et ne doit jamais être versionné ni poussé sur GitHub.
- **Base Supabase partagée** : tables strictement préfixées `rev_*`, aucune clé `service_role` dans Vercel ni dans le code web. Le script `supabase/schema.sql` est appliqué manuellement par l'utilisateur dans Supabase SQL Editor après substitution de `<email-autorise>`.
- **Documentation** : mettre à jour `AGENTS.md` et `README.md` avant chaque commit.

## Authentification Google (GCP ↔ Supabase) & utilisateurs autorisés

- **Liaison GCP ↔ Supabase Auth** :
  - Flux : `fiches.leyhuelic.fr → Supabase Auth → Google OAuth (GCP) → Supabase Auth → <origin>/auth/callback` (initié sur `/connexion` via `signInWithOAuth`). Le Client ID et le Client Secret Google sont stockés uniquement dans **Supabase → Authentication → Providers → Google** (jamais dans le code, `.env.local` ou Vercel).
  - **GCP** (*APIs & Services → Credentials → OAuth 2.0 Client ID → Authorized redirect URIs*) : déclarer `https://<project-ref>.supabase.co/auth/v1/callback`.
  - **Supabase** (*Authentication → URL Configuration → Redirect URLs*) : autoriser `https://fiches.leyhuelic.fr/**`, `http://localhost:3000/**` et les previews Vercel (`https://*-<votre-equipe>.vercel.app/**`), avec *Site URL* = `https://fiches.leyhuelic.fr`.
- **Ajouter ou retirer un utilisateur autorisé (2 verrous)** :
  1. **Verrou 1 — Google Cloud Console (GCP)** : *Google Auth Platform / OAuth consent screen → Audience → Test users* (requis tant que le projet GCP est en mode *Testing*, sinon passer en *In production*). **Partagé** à l'échelle du projet GCP avec `manga-reader` et `vocab-app`.
  2. **Verrou 2 — Application (Vercel + Supabase RLS)** :
     - **Vercel / `.env.local`** : mettre à jour `EMAILS_AUTORISES` (emails séparés par des virgules, insensible à la casse, vide = tout refusé) puis **redéployer** sur Vercel. Vérifié dans `proxy.ts`, `app/auth/callback/route.ts` (`signOut()` si refusé) et `requireUser()` (`lib/auth.ts`) sur toutes les routes `/api/*`.
     - **Supabase RLS (`supabase/schema.sql`)** : mettre à jour `array[...]` (emails en minuscules) dans `rev_matieres_owner_policy` (`rev_matieres`) et `rev_fiches_owner_policy` (`rev_fiches`) — qui imposent `auth.uid() = user_id` et `lower(coalesce(auth.jwt() ->> 'email', '')) = any(array[...])` — puis ré-exécuter dans **Supabase → SQL Editor**. Chaque compte reste isolé sur ses propres données (`auth.uid() = user_id`).

## Variables d'environnement

Déclarées dans `.env.example` (ne jamais committer `.env*`, sauf `.env.example`) :

- `NEXT_PUBLIC_SUPABASE_URL` — URL du projet Supabase (`eu-west-3`).
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — clé publique `anon` / Publishable.
- `EMAILS_AUTORISES` — adresses Google autorisées, séparées par des virgules (vide = tout refusé).
- `GROQ_API_KEY` — clé API Groq pour l'assistant IA (modèle configurable via `GROQ_MODEL`, défaut `openai/gpt-oss-120b`).
- `GEMINI_API_KEY`, `OPENROUTER_API_KEY` — fallbacks IA optionnels (modèles configurables via `GEMINI_MODEL` / `OPENROUTER_MODEL`).
- `SUPABASE_SERVICE_ROLE_KEY`, `SYNC_USER_EMAIL` — uniquement en local (`.env.local`) pour les scripts de sync PC (`scripts/sync-fiches.ts`, `scripts/sync-pull.ts`), **jamais** dans Vercel.
