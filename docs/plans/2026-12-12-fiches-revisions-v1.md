# Plan — `fiches-revisions` (V1)

> **Convention détectée (`planning-conventions`)** : règle 5 (aucune convention déclarée dans `Site-internet/AGENTS.md` ni `openspec/` / `docs/adr/`) → fichier de plan simple `docs/plans/YYYY-MM-DD-<slug>.md` dans le futur dépôt du projet.
> **Niveau de risque** : **Élevé** (base Supabase partagée en production avec `manga-reader` et `vocab-app`, authentification Google + RLS, route IA + rendu Markdown/schémas HTML).

---

## Objectif & Non-objectifs

**Objectif** : Créer une PWA Next.js 16 **mobile-first**, épurée et rapide (`Site-internet/fiches-revisions`, déployée sur Vercel `cdg1` à 0 €) pour organiser, consulter, rechercher et enrichir des fiches de révision stockées sur la base Supabase partagée (`eu-west-3`), avec assistant IA contextuel (0 € cloud), schémas Mermaid générables à la volée, intégration des schémas HTML riches (`archify` / `diagram-design`) poussés depuis le PC, et synchronisation CLI sûre depuis un dossier local `fiches/`.

**Non-objectifs (V1)** :
- Pas de génération vidéo (ni Remotion/MP4, ni lecteur vidéo dédié).
- Pas de statut de révision (*À revoir / En cours / Maîtrisée*) ni de moteur de flashcards/répétition espacée.
- Pas d'historique de chat IA persisté en base (session éphémère de 3–5 tours côté client ; les réponses utiles sont ajoutées directement à la fiche).
- Pas de lecture hors-ligne complète en V1 (PWA installable avec cache des assets statiques uniquement, comme `manga-reader` — les fiches nécessitent une connexion).
- Pas d'éditeur WYSIWYG lourd (un `<textarea>` Markdown propre + barre de raccourcis mobiles + aperçu serveur).

---

## Décisions actées

- **D1 — Stack & hébergement** : Next.js 16 + React 19 + TypeScript + Tailwind v4 + npm dans `C:\Users\DELL\Documents\Projet\Site-internet\fiches-revisions`, `vercel.json` fixé à `{"regions": ["cdg1"]}` (convention `Site-internet/AGENTS.md`). Rendu dynamique standard Next.js 16 (**sans** `cacheComponents: true`, évitant le surcoût `<Suspense>`/`connection()` et les risques de cache périmé sur une app 100 % authentifiée et éditable).
- **D2 — Base Supabase partagée (additif uniquement)** : Réutilisation du projet Supabase existant (`eu-west-3`) sans jamais toucher aux tables existantes (`series`, `series_sources`, `progression`, `historique`, `sites_etat`, `vocabulary`). Uniquement **2 tables préfixées** : `rev_matieres` et `rev_fiches`, avec `user_id uuid not null references auth.users(id) on delete cascade default auth.uid()`, contraintes `unique`, `on delete restrict` sur `matiere_id`, colonne générée stockée `fts tsvector` (français) + index GIN, trigger `before update` pour `mis_a_jour_le`, et RLS stricte (`auth.uid() = user_id` + filtre email autorisé configurable dans `schema.sql`, conforme à `Site-internet/AGENTS.md`).
- **D3 — Auth privée (Google OAuth + liste blanche)** : Réutilisation du pattern `manga-reader` (`@supabase/ssr`, `proxy.ts`, `EMAILS_AUTORISES`, `/connexion`, `/auth/callback`, `/auth/deconnexion`). Aucune clé `service_role` dans Vercel. Défense-en-profondeur : helper serveur `requireUser()` appelé dans chaque route `/api/*`, vérifiant à la fois `supabase.auth.getUser()` (`401` si absent) et `emailAutorise(user.email)` (`403` si non autorisé).
- **D4 — Direction visuelle mobile-first & épurée** : Priorité absolue au smartphone (shell léger, cibles tactiles ≥ 44 px, safe areas iOS `statusBarStyle: "black"`, `viewportFit: "cover"`, filtres matières horizontaux, tiroirs *bottom-sheet* sur mobile pour l'IA et le sommaire). Mode **sombre par défaut + mode clair « papier »**, piloté par tokens CSS sémantiques dans `globals.css` + `@theme` Tailwind v4 (script pré-peinture anti-flash) pour faciliter les itérations visuelles post-V1.
- **D5 — Performance & sécurité du lecteur de fiche (pipeline unique serveur)** :
  - `lib/markdown.ts` protégé par `import "server-only"` : le rendu Markdown + GFM + encadrés (*Définition / Formule / Attention / Exemple*) + `<details>` (*Se tester*) + **KaTeX** s'exécute **exclusivement côté serveur** (RSC pour la lecture, `POST /api/apercu` pour l'onglet Aperçu de l'éditeur, et inclus dans la réponse de `POST /api/ia`) → ~0 Ko de parseur/math envoyé au mobile et un seul pipeline sanitisé.
  - Ordre anti-XSS strict : `remark-parse` → `remark-gfm` → `remark-math` → plugins callouts/`::schema` → `remark-rehype({ allowDangerousHtml: true })` → `rehype-raw` → **`rehype-sanitize`** (schéma strict autorisant `<details>`, `<summary>`, classes callout, classes math, et attribut `data-schema` uniquement si la valeur correspond au regex strict) → **`rehype-katex`** (`{ trust: false, throwOnError: false }`, toujours après la sanitisation).
  - **Mermaid** chargé dynamiquement côté client uniquement sur les blocs présents (`await import("mermaid")`, `securityLevel: "strict"`), avec modale plein écran scrollable/zoomable nativement sur mobile.
  - **Schémas HTML locaux (`public/schemas/*.html`)** générés via `archify`/`diagram-design` sur PC : validation stricte du nom `/^[a-z0-9][a-z0-9_-]*\.html$/i` (dans le parseur serveur **et** dans `SchemaCard`), chargement **au clic uniquement** (`<SchemaCard>` → modale/encart `iframe` avec `?embed=1&theme=dark|light` pour éviter de charger ~1 Mo sur 4G), `sandbox="allow-scripts"` (jamais `allow-same-origin`), route protégée par `proxy.ts`, et en-têtes exacts sur `/schemas/:path*` dans `next.config.ts` :
    - `Content-Security-Policy: sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src data: https://fonts.gstatic.com; img-src data: blob:; script-src 'unsafe-inline';`
    - `X-Content-Type-Options: nosniff`
    - `Cache-Control: private, no-store`
- **D6 — Assistant IA (0 € cloud, sans SDK lourd)** : Route `POST /api/ia` (`maxDuration = 30`, timeout 25 s) utilisant un client `fetch` OpenAI-compatible (~40 lignes) vers **Groq** (`GROQ_API_KEY`) avec fallback optionnel **Gemini** (`https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`, `GEMINI_API_KEY`) et **OpenRouter `:free`** (`OPENROUTER_API_KEY`). La route charge le contexte **côté serveur** via `ficheId` (client Supabase RLS : contenu de la fiche tronqué à 25 000 car. + titres des autres fiches de la même matière), borne la question à 2 000 car. et `max_tokens: 1500`, et renvoie `{ markdown, previewSegments }` (pré-rendu sécurisé par `lib/markdown.ts`). Aperçu obligatoire avant clic explicite sur **« Ajouter à la fiche »** (`PATCH /api/fiches/[id]` sans modifier `source_hash`, suivi de `router.refresh()`).
- **D7 — Synchronisation PC ↔ Supabase anti-écrasement (3-voies)** :
  - Dossier local `fiches/<matiere-slug>/<fiche-slug>.md` (frontmatter YAML : `titre`, `matiere`, `resume`, `tags`, `favori`, `couleur`, `icone`).
  - **Payload canonique hashé (`sha256`)** : JSON normalisé en LF (`\r\n` → `\n`) contenant exactement `{ titre, resume, tags, contenu_md }` (tags nettoyés et triés).
  - **Champs possédés par la base sur mise à jour** : `favori` est appliqué uniquement à la création initiale (jamais écrasé par `sync:fiches`, exclu du hash afin qu'épingler une fiche sur mobile ne bloque pas le push) ; `couleur` et `icone` servent uniquement de valeurs par défaut à la création d'une nouvelle `rev_matieres`.
  - **Scripts locaux** (`npm run sync:fiches` et `npm run sync:pull`, ou directement `npx tsx scripts/sync-fiches.ts ...` sous Windows PowerShell pour passer des flags sans souci de `--`) utilisant `SUPABASE_SERVICE_ROLE_KEY` + `SYNC_USER_EMAIL` **uniquement en local** (`.env.local`), chaque requête filtrée par `.eq("user_id", userId)`.
  - **Règles d'état `(localHash, remoteCurrentHash, source_hash)`** :
    - `source_hash === null` (fiche créée sur mobile) : sur `sync:fiches`, si un fichier local du même `(matiere_slug, fiche_slug)` existe avec `localHash !== remoteCurrentHash` → `conflict` (refusé) ; si égal → rattache `source_hash = localHash`. Sur `sync:pull` → écrit le fichier dans `fiches/` et fixe `source_hash = remoteCurrentHash` (compare-and-swap sur `mis_a_jour_le`).
    - `localHash === remoteCurrentHash` → `in-sync` (rien à faire ; répare `source_hash` s'il diffère).
    - `remoteCurrentHash === source_hash && localHash !== source_hash` → `push` (met à jour la fiche + `source_hash = localHash`).
    - `remoteCurrentHash !== source_hash && localHash === source_hash` → `mobile-newer` : `sync:fiches` refuse d'écraser (code de sortie non nul + message invitant à lancer `sync:pull`) ; `sync:pull` écrit la version distante dans `fiches/` **et** avance `rev_fiches.source_hash = remoteCurrentHash` via compare-and-swap optimiste (`.eq("mis_a_jour_le", pulledTimestamp)`) afin que l'édition PC suivante redevienne un `push` propre.
    - `remoteCurrentHash !== source_hash && localHash !== source_hash` → `conflict` : `sync:fiches` refuse (code non nul, surcharge explicite via `--force <slug>`) ; `sync:pull` refuse d'écraser le fichier local modifié et écrit `<slug>.remote.md` à côté pour fusion propre par diff (sauf `--force`).
    - Aucune suppression automatique des fiches absentes en local (avertissement uniquement).

---

## Schéma SQL cible (`supabase/schema.sql`, strictement additif)

- `rev_matieres` : `id uuid pk default gen_random_uuid()`, `user_id uuid not null references auth.users(id) on delete cascade default auth.uid()`, `nom text not null`, `slug text not null`, `couleur text not null default '#6366f1'`, `icone text not null default 'book'`, `ordre integer not null default 0`, `cree_le timestamptz not null default now()`, `unique (user_id, slug)`.
- `rev_fiches` : `id uuid pk default gen_random_uuid()`, `user_id uuid not null references auth.users(id) on delete cascade default auth.uid()`, `matiere_id uuid not null references rev_matieres(id) on delete restrict`, `titre text not null`, `slug text not null`, `resume text not null default ''`, `contenu_md text not null default ''`, `tags text[] not null default '{}'`, `favori boolean not null default false`, `source_hash text`, `cree_le timestamptz not null default now()`, `mis_a_jour_le timestamptz not null default now()`, `fts tsvector generated always as (to_tsvector('french', coalesce(titre, '') || ' ' || coalesce(resume, '') || ' ' || coalesce(contenu_md, ''))) stored`, `unique (user_id, matiere_id, slug)`.
- Trigger `rev_fiches_set_mis_a_jour_le` (`before update on rev_fiches`) qui renseigne `new.mis_a_jour_le = now()` (sauf si l'appel met uniquement à jour `source_hash` lors d'un `sync:pull`).
- Index : `rev_fiches_user_matiere_idx (user_id, matiere_id)`, `rev_fiches_user_maj_idx (user_id, mis_a_jour_le desc)`, `rev_fiches_tags_gin_idx using gin (tags)`, et `rev_fiches_fts_idx using gin (fts)`.
- RLS activée sur `rev_matieres` et `rev_fiches` avec policies `for all to authenticated using (auth.uid() = user_id and lower(coalesce(auth.jwt() ->> 'email', '')) = any(array['<email-autorise>'])) with check (auth.uid() = user_id and lower(coalesce(auth.jwt() ->> 'email', '')) = any(array['<email-autorise>']))` (placeholder explicite à renseigner par l'utilisateur avant exécution dans Supabase SQL Editor, bloquant toute écriture d'un compte Google non autorisé dans la base partagée).

---

## Tâches (tranches verticales)

> **Règle de documentation (`Site-internet/AGENTS.md`)** : avant chaque commit de tâche (T1 à T6b), vérifier et mettre à jour `AGENTS.md` et `README.md` du projet pour qu'ils reflètent les changements effectués.

### T1 — Socle Next.js 16, Auth Google (`proxy.ts`), PWA & migration SQL additive
- **Depends on** : none
- **Files** : `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `vercel.json`, `eslint.config.*`, `vitest.config.ts`, `.gitignore`, `.env.example`, `AGENTS.md`, `README.md`, `supabase/schema.sql`, `lib/auth.ts`, `lib/supabase.ts`, `lib/supabase-navigateur.ts`, `proxy.ts`, `app/layout.tsx`, `app/globals.css`, `app/manifest.ts`, `app/icon.tsx`, `app/apple-icon.tsx`, `app/icones/[taille]/route.tsx`, `lib/icone.tsx`, `public/sw.js`, `app/service-worker.tsx`, `app/connexion/**`, `app/auth/**`, `tests/auth.test.ts`
- **Shared resources** : `package.json` / `package-lock.json`, port `3000` / `3123`, projet Supabase partagé (fichier SQL généré localement uniquement — **ne jamais exécuter automatiquement**).
- **Critères d'acceptation** :
  - Projet initialisé avec `vercel.json` (`{"regions": ["cdg1"]}`), script `"typecheck": "tsc --noEmit"` dans `package.json`, `.env*` + `!.env.example` dans `.gitignore`, Tailwind v4 + tokens clair/sombre + script pré-peinture thème, PWA installable (`manifest.ts`, icônes dynamiques `192`/`512`/`maskable`, `sw.js` assets statiques uniquement, `appleWebApp.statusBarStyle: "black"`).
  - `proxy.ts` protège toutes les routes (y compris `/schemas/*` et `/api/*`) sauf `/connexion`, `/auth/`, `/_next/*`, icônes/manifest/`sw.js`.
  - `requireUser()` dans `lib/auth.ts` vérifie `supabase.auth.getUser()` (`401` si non connecté) **et** `emailAutorise(user.email)` (`403` si email absent de `EMAILS_AUTORISES`).
  - `next.config.ts` applique sur `/schemas/:path*` les en-têtes exacts `Content-Security-Policy` (`sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src data: https://fonts.gstatic.com; img-src data: blob:; script-src 'unsafe-inline';`), `X-Content-Type-Options: nosniff` et `Cache-Control: private, no-store`.
  - `supabase/schema.sql` est strictement additif (tables `rev_*` uniquement), idempotent (`if not exists`), inclut la colonne générée `fts`, le trigger `mis_a_jour_le`, les index GIN et la RLS complète avec filtre email.
- **Vérification** :
  ```bash
  npm run typecheck && npm run lint && npm run test -- tests/auth.test.ts && npm run build
  ```

### T2 — Bibliothèque mobile-first : Matières, Fiches (liste/recherche) & Thème
- **Depends on** : T1 (commit sur la branche de session)
- **Files** : `lib/types.ts`, `lib/slug.ts`, `lib/db/matieres.ts`, `lib/db/fiches.ts`, `app/page.tsx`, `app/loading.tsx`, `app/api/matieres/**`, `app/api/fiches/**`, `app/components/Nav.tsx`, `app/components/ThemeToggle.tsx`, `app/components/BibliothequeClient.tsx`, `app/components/MatiereSheet.tsx`, `app/components/FicheCard.tsx`, `tests/validation.test.ts`, `AGENTS.md`, `README.md`
- **Shared resources** : tables `rev_matieres` et `rev_fiches` (via RLS utilisateur), port `3000`.
- **Critères d'acceptation** :
  - Page d'accueil pensée d'abord pour téléphone : barre de recherche instantanée (recherche serveur via `.textSearch("fts", q, { type: "websearch", config: "french" })` + filtre tags via `.contains("tags", ...)`), ruban horizontal de matières cliquables, filtre favoris, cartes de fiches épurées (titre, matière, tags, date, étoile favori), cibles tactiles ≥ 44 px.
  - Les requêtes de liste et de recherche ne sélectionnent **jamais** `contenu_md` ni `fts` (poids minimal sur 4G).
  - CRUD complet sur les matières (créer, renommer, couleur/icône, réordonner, supprimer avec message clair si des fiches y sont rattachées via `on delete restrict`) et création/suppression/favori de fiches via routes `/api/*` protégées par `requireUser()`.
  - Bascule Clair / Sombre instantanée (persistée en `localStorage`, sans flash au chargement).
- **Vérification** :
  ```bash
  npm run typecheck && npm run lint && npm run test -- tests/validation.test.ts && npm run build
  ```

### T3 — Lecteur de fiche (RSC Markdown, KaTeX, Mermaid lazy, Schémas HTML sandboxés) & Éditeur mobile
- **Depends on** : T2 (commit sur la branche de session)
- **Files** : `package.json`, `package-lock.json`, `lib/markdown.ts`, `app/api/apercu/route.ts`, `app/fiches/[id]/page.tsx`, `app/fiches/[id]/loading.tsx`, `app/fiches/nouvelle/page.tsx`, `app/components/FicheReader.tsx`, `app/components/MermaidBlock.tsx`, `app/components/SchemaCard.tsx`, `app/components/TocSheet.tsx`, `app/components/FicheEditor.tsx`, `public/schemas/.gitkeep`, `tests/markdown-security.test.ts`, `AGENTS.md`, `README.md`
- **Shared resources** : `package.json` / `package-lock.json`, dossier `public/schemas/`, port `3000`.
- **Critères d'acceptation** :
  - `lib/markdown.ts` (`import "server-only"`) assure le rendu unique côté serveur : Markdown GFM, KaTeX (`{ trust: false, throwOnError: false }`), encadrés (`> [!definition]`, `> [!formule]`, `> [!attention]`, `> [!exemple]`), blocs dépliables `<details>` (*Se tester*), sommaire automatique (`TocSheet` en *bottom-sheet* mobile / colonne latérale PC).
  - `POST /api/apercu` (protégé par `requireUser()`, payload borné) réutilise `lib/markdown.ts` pour l'onglet Aperçu de `FicheEditor` afin de ne jamais embarquer remark/rehype/KaTeX côté client.
  - Tests XSS Vitest validés : `<script>`, `<img onerror>`, `onclick` sur `<details>`, `javascript:`, `::schema[../etc/passwd]`, `::schema[a.html?x=1]`, et injection HTML brute `<div data-schema="../etc/passwd">` sont tous neutralisés.
  - `MermaidBlock` charge `mermaid` dynamiquement côté client (`securityLevel: "strict"`), avec modale plein écran scrollable/zoomable nativement ; les fiches sans Mermaid ne chargent pas le chunk `mermaid`.
  - `SchemaCard` valide le regex strict, affiche uniquement une carte légère au chargement, et ne monte `<iframe src="/schemas/<slug>.html?embed=1&theme=..." sandbox="allow-scripts">` qu'au clic.
  - `FicheEditor` (`<textarea>` mobile + raccourcis Titre / Encadré / Formule / Mermaid / Bloc caché + onglet Aperçu via `/api/apercu`) sauvegarde via `PATCH /api/fiches/[id]` sans modifier `source_hash`.
- **Vérification** :
  ```bash
  npm run typecheck && npm run lint && npm run test -- tests/markdown-security.test.ts && npm run build
  ```

### T4 — Assistant IA contextuel (`/api/ia`) & insertion en 1 clic
- **Depends on** : T3 (commit sur la branche de session)
- **Files** : `lib/ia.ts`, `app/api/ia/route.ts`, `app/components/IaSheet.tsx`, `tests/ia.test.ts`, `AGENTS.md`, `README.md`
- **Shared resources** : APIs externes Groq / Gemini / OpenRouter (mockées dans Vitest), port `3000`.
- **Critères d'acceptation** :
  - `POST /api/ia` protégé par `requireUser()`, `export const maxDuration = 30`, charge la fiche et les titres des fiches de la même matière **côté serveur** par `ficheId` (via client Supabase RLS), tronque le contexte à 25 000 car., borne la question à 2 000 car., `max_tokens: 1500`, timeout 25 s.
  - Client `fetch` OpenAI-compatible (~40 lignes) : **Groq** primaire + fallback automatique **Gemini** (`https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`) puis **OpenRouter `:free`** si configurés et erreur 429/5xx.
  - La réponse renvoie `{ markdown, previewSegments }` générés par `lib/markdown.ts` (aucun parseur Markdown ajouté côté client).
  - `IaSheet` (*bottom-sheet* mobile / panneau latéral PC) propose 4 actions rapides (*Expliquer plus simplement*, *Générer un schéma Mermaid*, *5 questions de révision*, *Approfondir un point*) + question libre, session en mémoire (5 derniers tours max), aperçu complet (incluant Mermaid via `MermaidBlock`), et bouton **« Ajouter à la fiche »** (`PATCH /api/fiches/[id]` préservant `source_hash` + `router.refresh()`).
- **Vérification** :
  ```bash
  npm run typecheck && npm run lint && npm run test -- tests/ia.test.ts && npm run build
  ```

### T5 — Synchronisation locale PC ↔ Supabase (`fiches/`, `sync:fiches` & `sync:pull`)
- **Depends on** : T3 (séquencé après T3 pour éviter toute collision sur `package.json` / `package-lock.json`)
- **Files** : `package.json`, `package-lock.json`, `fiches/README.md`, `lib/sync-core.ts`, `scripts/sync-fiches.ts`, `scripts/sync-pull.ts`, `tests/sync-core.test.ts`, `AGENTS.md`, `README.md`
- **Shared resources** : `package.json` / `package-lock.json`, dossier local `fiches/`, variables locales `.env.local` (`SUPABASE_SERVICE_ROLE_KEY`, `SYNC_USER_EMAIL`).
- **Critères d'acceptation** :
  - Convention `fiches/<matiere-slug>/<fiche-slug>.md` avec frontmatter YAML (`titre`, `matiere`, `resume`, `tags`, `favori`, `couleur`, `icone`), documentée dans `fiches/README.md` (incluant la syntaxe Windows PowerShell `npx tsx scripts/sync-fiches.ts --dry-run`).
  - `lib/sync-core.ts` implémente la normalisation LF, le hash canonique `sha256({ titre, resume, tags, contenu_md })` (excluant `favori` / `couleur` / `icone`) et toutes les transitions 3-voies (`in-sync`, `push`, `mobile-newer`, `conflict`, ainsi que `source_hash === null`).
  - `sync:fiches` crée les matières manquantes, applique `favori` uniquement à l'insert initial, refuse d'écraser `mobile-newer` ou `conflict` (code de sortie non nul, `--dry-run`, `--force <slug>`), filtre chaque requête par `.eq("user_id", userId)`, et ne supprime jamais les orphelins.
  - `sync:pull` télécharge les fiches créées/modifiées sur mobile dans `fiches/`, avance `source_hash` via compare-and-swap optimiste sur `mis_a_jour_le`, et écrit `<slug>.remote.md` sans écraser en cas de `conflict` local (sauf `--force`).
  - Suite Vitest couvrant les 4 états + `source_hash === null` + équivalence CRLF/LF + cycle complet `push → mobile edit → pull → PC edit → push`.
- **Vérification** :
  ```bash
  npm run typecheck && npm run lint && npm run test -- tests/sync-core.test.ts
  ```

### T6a — Vérification pré-porte (build prod, sécurité non authentifiée, chunk Mermaid & docs)
- **Depends on** : T1, T2, T3, T4, T5 (tous terminés sur la branche de session)
- **Files** : `AGENTS.md`, `README.md`, `tests/**`
- **Shared resources** : port `3123` (`next start`), navigateur headless (contrôle `/connexion` en `390×844` et `1280×800`).
- **Critères d'acceptation** :
  - `typecheck`, `lint`, `test`, `build` tous verts.
  - Sur build de production (`npx next start -p 3123`) avec un fichier témoin temporaire `public/schemas/__smoke-test.html` (supprimé après le contrôle) :
    - `curl -i http://localhost:3123/schemas/__smoke-test.html` retourne `307` vers `/connexion` (non `200`).
    - `curl -i http://localhost:3123/api/fiches` retourne `401`.
    - Inspection des chunks `.next/static/chunks/` confirmant que `mermaid` est isolé dans un chunk asynchrone séparé.
  - Contrôle responsive de `/connexion` (mobile `390×844` + desktop `1280×800`, modes clair et sombre).
  - `AGENTS.md` et `README.md` complets (procédure SQL Supabase, Redirect URLs, variables Vercel/Groq, commandes PowerShell).
- **Vérification** :
  ```bash
  npm run typecheck && npm run lint && npm run test && npm run build
  ```
  Puis sur build prod (`npx next start -p 3123`, serveur arrêté ensuite) :
  ```bash
  curl.exe -s -o NUL -w "%{http_code}\n" http://localhost:3123/schemas/__smoke-test.html
  curl.exe -s -o NUL -w "%{http_code}\n" http://localhost:3123/api/fiches
  ```

### T6b — Vérification post-porte (audit authentifié mobile/desktop, headers `/schemas/*` & roundtrip sync)
- **Depends on** : T6a + **Porte manuelle** (SQL exécuté, Redirect URLs ajoutées, `.env.local` configuré)
- **Files** : aucun fichier de code attendu (correctifs mineurs uniquement si défaut constaté, avec mise à jour docs).
- **Shared resources** : base Supabase partagée (`rev_*` uniquement), port `3000` / `3123`, navigateur authentifié (`390×844` + `1280×800`).
- **Critères d'acceptation** :
  - Requête authentifiée sur `/schemas/__smoke-test.html` (puis un vrai schéma `archify`) retourne `200` avec les en-têtes `Content-Security-Policy: sandbox allow-scripts...`, `X-Content-Type-Options: nosniff` et `Cache-Control: private, no-store`, et s'affiche dans `<SchemaCard>` en sombre et clair sans erreur console bloquante.
  - Audit visuel & responsive authentifié (`390×844` et `1280×800`, modes clair et sombre) sur `/`, `/fiches/[id]`, `IaSheet`, `TocSheet`, `FicheEditor` : aucun débordement horizontal, cibles ≥ 44 px, safe areas propres, contrastes lisibles.
  - Roundtrip complet validé sur une fiche test : `sync:fiches` → édition + étoile favori sur l'interface → `sync:fiches` échoue proprement (exit non nul) → `sync:pull` → nouvelle édition PC → `sync:fiches` réussit en conservant l'étoile favori.
- **Vérification** :
  ```bash
  npx tsx scripts/sync-fiches.ts --dry-run
  ```
  + checklist HTTP/UI ci-dessus documentée dans le rapport de vérification.

---

## Découpage des livraisons (Delivery cuts)

- **Livraison 1 — Code complet (T1 → T6a)** : tout le code, les tests unitaires et la vérification pré-porte sur le nouveau dépôt `Site-internet/fiches-revisions`.
- **Porte manuelle (entre T6a et T6b)** — justification : la base Supabase est partagée en production avec `manga-reader` et `vocab-app` et `Site-internet/AGENTS.md` impose une validation explicite avant toute écriture Supabase / Vercel :
  1. Remplacer `<email-autorise>` dans `supabase/schema.sql` et exécuter le script dans Supabase SQL Editor.
  2. Ajouter les Redirect URLs (`http://localhost:3000/**`, URL Vercel prod + previews) dans Supabase Auth → URL Configuration.
  3. Renseigner `.env.local` (et, au déploiement, les variables Vercel `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `EMAILS_AUTORISES`, `GROQ_API_KEY`, et optionnellement `GEMINI_API_KEY` / `OPENROUTER_API_KEY`).
- **Livraison 2 — Validation en conditions réelles (T6b)** : audit authentifié mobile/desktop, vérification headers `/schemas/*` en `200` et roundtrip `sync:fiches` / `sync:pull`.

---

## Risques & Rollback

| Risque | Mitigation | Rollback |
|---|---|---|
| **Impact sur la base Supabase partagée (`manga-reader`, `vocab-app`)** | Tables strictement préfixées `rev_*`, script SQL purement additif sans `DROP`/`ALTER` sur l'existant, RLS filtrant par email autorisé, revue manuelle avant exécution. | `DROP TABLE IF EXISTS rev_fiches, rev_matieres; DROP FUNCTION IF EXISTS rev_fiches_set_mis_a_jour_le;` (zéro impact sur les autres apps). |
| **Écrasement d'une édition mobile par `sync:fiches`** | Garde 3-voies `source_hash` normalisé LF, `favori` possédé par la base, avance optimiste de `source_hash` sur `sync:pull`, refus par défaut et aucune suppression automatique. | Récupérer l'état précédent via Git (côté PC) ou `<slug>.remote.md` / `sync:pull` avant tout `--force`. |
| **Faille XSS via Markdown, IA ou schémas HTML** | Pipeline serveur unique (`import "server-only"`), `rehype-sanitize` avant `rehype-katex` (`trust: false`), validation stricte `data-schema`, Mermaid `securityLevel: "strict"`, `iframe sandbox="allow-scripts"` + CSP exact sur `/schemas/:path*`. | Désactiver le rendu `::schema` ou retirer un fichier défectueux de `public/schemas/` en 1 commit. |
| **Limite gratuite Groq (200k tokens/jour) atteinte en période d'examens** | Contexte chargé côté serveur et borné à 25k car., `max_tokens: 1500`, fallback optionnel Gemini (endpoint OpenAI-compatible) / OpenRouter `:free`. | Ajouter `GEMINI_API_KEY` ou `OPENROUTER_API_KEY` dans Vercel sans modifier le code. |
| **Lourdeur mobile sur fiches contenant des schémas `archify` (~1 Mo)** | Rendu serveur RSC (~0 Ko parseur/KaTeX client), requêtes de liste sans `contenu_md`, Mermaid lazy-loaded, `<SchemaCard>` chargé uniquement au clic. | Revenir à une ouverture dans un onglet dédié sandboxé si un appareil mobile rame sur un gros schéma. |

---

## Questions en suspens

- **Sous-domaine cible** (ex. `fiches.leyhuelic.fr` ou `revisions.leyhuelic.fr`) : à préciser au moment du déploiement Vercel pour configurer les Redirect URLs Supabase.
- **Premier lot de photos papier** : dès que l'app est prête (ou en parallèle), l'utilisateur pourra déposer 2–3 photos test pour calibrer le modèle de fiche `.md` (niveau de détail, encadrés, schémas) avant de traiter le reste par lots via `fiches/` + `npm run sync:fiches`.
