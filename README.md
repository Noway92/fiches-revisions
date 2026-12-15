# Fiches de révision

PWA **mobile-first** (Next.js 16, Tailwind CSS v4, Supabase Auth/PostgreSQL) pour consulter, rechercher et enrichir ses fiches de révision personnelles, déployée sur Vercel (`cdg1`).

## Fonctionnalités actuelles

- **Bibliothèque mobile-first (`/`)** :
  - Barre de recherche instantanée combinant filtrage local et recherche plein texte PostgreSQL en français (`tsvector` + `websearch`) sans jamais télécharger `contenu_md` dans la liste.
  - Ruban horizontal de matières avec compteurs, filtre **Favoris**, filtre par **tags** et bascule favori en 1 geste avec mise à jour optimiste.
  - Tiroir *bottom-sheet* mobile (modale sur ordinateur) pour créer, renommer, colorer, choisir une icône, réordonner et supprimer les matières (protection `409` si la matière contient encore des fiches).
  - En-tête compact givré avec respect des *safe areas* iOS, raccourci création et bascule instantanée **Sombre / Clair « papier »** sans flash au chargement.
- **Lecteur de fiche (`/fiches/[id]`) & Éditeur mobile (`/fiches/nouvelle`)** :
  - Rendu Markdown GFM, encadrés pédagogiques (`> [!definition]`, `> [!formule]`, `> [!attention]`, `> [!exemple]`), blocs dépliables `<details>` (*Se tester*), sommaire automatique (`TocSheet` en *bottom-sheet* mobile / colonne latérale PC) et formules **KaTeX** exécutés **exclusivement côté serveur** (`lib/markdown.ts`, 0 Ko de parseur/math côté client).
  - Pipeline anti-XSS strict : sanitisation (`rehype-sanitize`) appliquée avant `rehype-katex` (`trust: false`), suppression des scripts/styles/iframes/gestionnaires `on*`/liens `javascript:` et attributs `data-*`.
  - Blocs **Mermaid** chargés dynamiquement côté client (`IntersectionObserver` + `import("mermaid")`, `securityLevel: "strict"`) avec modale plein écran zoomable/scrollable et synchronisation du thème.
  - **Schémas HTML riches (`public/schemas/*.html`)** affichés via `::schema[mon-schema.html] Titre` en carte légère *click-to-load* (« Afficher ici » ou « Plein écran ») dans un `<iframe>` sandboxé (`sandbox="allow-scripts"`, jamais `allow-same-origin`).
  - Éditeur mobile `<textarea>` avec barre de raccourcis tactiles et onglet **Aperçu** rendu côté serveur via `POST /api/apercu` (édition `PATCH` sans jamais toucher `source_hash`).
- **Assistant IA contextuel (`IaSheet` & `POST /api/ia`)** :
  - Accessible depuis le bouton **IA** de chaque fiche : tiroir *bottom-sheet* sur mobile (`85dvh`) et panneau latéral sur ordinateur (`440px`), avec 4 actions rapides (*Expliquer plus simplement*, *Schéma Mermaid*, *5 questions de révision*, *Approfondir un point*) et un champ de question libre (session éphémère en mémoire limitée à 5 tours).
  - Contexte chargé exclusivement côté serveur par `ficheId` via Supabase RLS (contenu tronqué à 25 000 car. + titres des autres fiches de la même matière), client `fetch` OpenAI-compatible sans SDK avec fallback automatique **Groq** → **Gemini** → **OpenRouter** (`429`/`5xx`/réseau).
  - Chaque réponse est pré-rendue et sanitisée côté serveur (`lib/markdown.ts`, incluant KaTeX, encadrés, `<details>` et blocs Mermaid) avant clic explicite sur **« Ajouter à la fiche »** (`PATCH /api/fiches/[id]` sans modifier `source_hash` + `router.refresh()`).
- **Assistant IA global (`AssistantGlobalSheet` & `POST /api/ia/global`)** :
  - Bouton ✨ à côté de la barre de recherche de la bibliothèque (la recherche saisie est reprise comme question). Deux onglets :
    - **Chercher** : question libre sur toute la bibliothèque. Un 1er appel IA choisit jusqu'à 3 fiches dans un index compact (matière, titre, tags, résumé), un 2ᵉ répond à partir de leur contenu (tronqué à 7 000 car. chacune) et affiche les **fiches consultées** en liens.
    - **Ajouter** : collez une information brute (≤ 12 000 car.). L'IA propose **la fiche la plus adaptée** (avec la raison et 2 alternatives) ou **une nouvelle fiche** (matière, titre, résumé, tags), et rédige le bloc Markdown sans rien inventer. Vous choisissez la destination (recommandation, alternatives, *autre fiche* parmi toutes, ou *nouvelle fiche* avec titre/matière modifiables), voyez l'aperçu, puis confirmez : ajout en fin de fiche (`GET` puis `PATCH` sans `source_hash`) ou création (`POST /api/fiches`).
  - L'index est construit côté serveur (RLS) avec des codes courts `M1`/`F12` : l'IA ne voit jamais d'UUID et tout code inconnu est ignoré à la validation (`lib/ia-global.ts`).
  - Le tiroir est chargé à la demande (`next/dynamic`, au 1er clic sur ✨) avec le CSS KaTeX nécessaire aux formules : `/` reste léger. Pendant un enregistrement, la saisie et un nouvel envoi sont bloqués (et inversement), et la recherche plein texte est relancée après la création d'une fiche.
  - Limites connues : index borné à 150 fiches (les suivantes ne sont ni recommandées ni retrouvées) ; chaque appel envoie à Groq/Gemini/OpenRouter les titres, tags et résumés de toute la bibliothèque (et le contenu des ≤ 3 fiches consultées en mode *Chercher*) ; une mise en forme tronquée par le fournisseur est refusée (coller le texte en plusieurs parties) ; l'ajout en fin de fiche n'est pas protégé contre une écriture concurrente depuis un autre onglet (le dernier enregistrement l'emporte).
- **Synchronisation locale PC ↔ Supabase (`lib/sync-core.ts`, `scripts/sync-client.ts`, `scripts/sync-fiches.ts`, `scripts/sync-pull.ts`)** :
  - Gestion de vos fiches en fichiers Markdown locaux avec frontmatter YAML dans `fiches/<matiere-slug>/<fiche-slug>.md` (format complet et procédure de fusion documentés dans [`fiches/README.md`](fiches/README.md)).
  - **Protection anti-écrasement 3-voies via `source_hash`** : empreinte canonique `sha256` sur `{ titre, resume, tags, contenu_md }` normalisée en LF (insensible aux fins de ligne CRLF Windows ; `favori`, `couleur` et `icone` sont exclus du hash, et `favori` n'est appliqué qu'à la création initiale sans jamais être écrasé par un push).
  - `scripts/sync-fiches.ts` (`PC → Supabase`) : crée les matières/fiches absentes, pousse uniquement les modifications locales sans conflit, répare `source_hash` si identique, **refuse d'écraser** toute fiche modifiée sur mobile (`mobile-newer`) ou divergente (`conflict`, code sortie `1`, sauf `--force <slug>`), et ne supprime jamais les fiches distantes absentes en local.
  - `scripts/sync-pull.ts` (`Supabase → PC`) : télécharge les fiches créées ou modifiées sur l'application, avance `source_hash` par *compare-and-swap* optimiste sur `mis_a_jour_le` (sans altérer `mis_a_jour_le`), laisse intacte toute fiche en avance localement (`local-ahead`, code sortie `0`, sauf `--force <slug>`), et en cas de conflit local n'écrase pas le fichier `.md` mais écrit `<fiche-slug>.remote.md` à côté (code sortie `1`, sauf `--force <slug>`).
  - Les photos brutes locales placées dans `scans/` sont ignorées par Git (`/scans/` dans `.gitignore`) et ne sont jamais versionnées.
- **API protégée (`/api/matieres`, `/api/fiches`, `/api/apercu`, `/api/ia`, `/api/ia/global`, `/api/hors-ligne`)** :
  - Toutes les routes vérifient `requireUser()` (session Supabase + liste blanche `EMAILS_AUTORISES`), valident les UUID et sanitifient les entrées (`PATCH /api/fiches/[id]` n'accepte jamais `source_hash`, `user_id`, `id` ni `fts`).
- **Base de données, PWA & Mode hors-ligne (lecture seule)** :
  - Tables strictement préfixées `rev_matieres` et `rev_fiches` sur le projet Supabase partagé (`eu-west-3`), avec recherche plein texte français (`fts`), index GIN, trigger `mis_a_jour_le` et Row Level Security (RLS).
  - PWA installable (manifeste, icônes dynamiques `192`/`512`/`maskable`) avec **cache de lecture hors-ligne dans IndexedDB** : après une première connexion avec internet, vos matières et fiches rendues (Markdown, KaTeX, callouts, blocs *Se tester* et Mermaid déjà chargés) restent lisibles et recherchables sans réseau via la coquille `/hors-ligne`, avec vidage automatique à la déconnexion.
  - Isolation des schémas HTML (`/schemas/:path*`) par en-têtes `Content-Security-Policy` (`sandbox allow-scripts; ...`), `X-Content-Type-Options: nosniff` et `Cache-Control: private, no-store`.

## Routes API

| Route | Méthodes | Rôle |
|---|---|---|
| `/api/matieres` | `GET`, `POST` | Lister et créer les matières de l'utilisateur |
| `/api/matieres/[id]` | `PATCH`, `DELETE` | Modifier, réordonner ou supprimer une matière (`409` si non vide) |
| `/api/fiches` | `GET`, `POST` | Lister/rechercher (`?q=&matiereId=&tag=&favori=1`, sans `contenu_md`) et créer une fiche |
| `/api/fiches/[id]` | `GET`, `PATCH`, `DELETE` | Lire le détail, modifier (sans toucher `source_hash`) ou supprimer une fiche |
| `/api/apercu` | `POST` | Rendre un aperçu Markdown/KaTeX sécurisé côté serveur (payload ≤ 100 000 car.) |
| `/api/ia` | `POST` | Assistant IA contextuel (contexte chargé côté serveur par `ficheId`, fallback Groq/Gemini/OpenRouter, aperçu sanitisé) |
| `/api/ia/global` | `POST` | Assistant IA global : `{ mode: "chercher" \| "ajouter", texte }` — réponse sourcée ou proposition d'emplacement + bloc Markdown (index construit côté serveur, `maxDuration = 60`) |
| `/api/hors-ligne` | `GET` | Snapshot hors-ligne (`?version=` pour court-circuit léger, rendu serveur sanitisé, `private, no-store`) |

## Checklist d'activation manuelle (local, Supabase & Vercel)

1. **Installer les dépendances** :
   ```bash
   npm ci
   ```
2. **Appliquer la migration SQL (manuelle)** :
   - Ouvrir `supabase/schema.sql`, remplacer chaque occurrence de `<email-autorise>` par votre adresse Gmail en minuscules (ex. `'prenom.nom@gmail.com'`), puis exécuter le script dans **Supabase → SQL Editor**.
   - Le script est strictement additif et idempotent (tables `rev_matieres` et `rev_fiches` uniquement).
3. **Configurer les URLs de redirection Supabase Auth** :
   - Dans **Supabase → Authentication → URL Configuration**, définir le *Site URL* sur `https://fiches.leyhuelic.fr` et ajouter dans *Redirect URLs* :
     - `https://fiches.leyhuelic.fr/**`
     - `http://localhost:3000/**`
     - les previews Vercel (ex. `https://*-<votre-equipe>.vercel.app/**`)
   - Vérifier que le provider Google est activé dans **Supabase → Authentication → Providers → Google** (voir section suivante).
4. **Configurer `.env.local` et les variables d'environnement Vercel** :
   - Copier `.env.example` vers `.env.local` (jamais commité).
   - **Dans `.env.local` ET dans Vercel (Settings → Environment Variables)** :
     - `NEXT_PUBLIC_SUPABASE_URL` — URL du projet Supabase (`eu-west-3`)
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — clé publique `anon` / Publishable
     - `EMAILS_AUTORISES` — adresse(s) Google autorisée(s), séparées par des virgules (ex. `prenom.nom@gmail.com`)
     - `GROQ_API_KEY` — clé API Groq pour l'assistant IA (`GROQ_MODEL` optionnel)
     - `GEMINI_API_KEY`, `OPENROUTER_API_KEY` *(optionnels)* — fallbacks IA automatiques (`GEMINI_MODEL` / `OPENROUTER_MODEL` optionnels)
   - **Uniquement en local dans `.env.local` (ne JAMAIS ajouter sur Vercel)** pour les scripts de synchronisation PC :
     - `SUPABASE_SERVICE_ROLE_KEY` — clé `service_role` Supabase (utilisée uniquement par `scripts/sync-client.ts`, qui filtre chaque requête par `.eq("user_id", userId)`)
     - `SYNC_USER_EMAIL` — adresse email de votre compte Supabase (après une première connexion Google sur l'application)

## Authentification Google (GCP ↔ Supabase) & gestion des utilisateurs

### Liaison Google Cloud Console (GCP) ↔ Supabase Auth

Le flux d'authentification est :

`fiches.leyhuelic.fr → Supabase Auth → Google OAuth (GCP) → Supabase Auth → fiches.leyhuelic.fr/auth/callback`

- Sur `/connexion`, l'application lance `supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: "<origin>/auth/callback" } })`.
- Le **Client ID** et le **Client Secret** Google restent uniquement dans **Supabase → Authentication → Providers → Google** (jamais dans le code, `.env.local` ou Vercel).
- **Côté Google Cloud Console (GCP)** (*APIs & Services → Credentials → OAuth 2.0 Client ID → Authorized redirect URIs*), déclarer l'URI de callback Supabase :
  - `https://<project-ref>.supabase.co/auth/v1/callback`
- **Côté Supabase** (*Authentication → URL Configuration → Redirect URLs*), autoriser les retours applicatifs :
  - `https://fiches.leyhuelic.fr/**`
  - `http://localhost:3000/**`
  - `https://*-<votre-equipe>.vercel.app/**` *(previews Vercel)*

### Ajouter ou retirer un utilisateur autorisé (2 verrous)

L'accès est protégé par **deux verrous indépendants** qu'il faut mettre à jour ensemble :

1. **Verrou 1 — Google Cloud Console (GCP)** :
   - Ouvrir **Google Auth Platform / OAuth consent screen → Audience → Test users** et ajouter ou retirer l'adresse Google.
   - Ce verrou est requis tant que l'écran de consentement du projet GCP est en mode **Testing** (passer en **In production** lève la limite *Test users* côté Google tout en laissant le Verrou 2 filtrer l'accès).
   - **Attention (projet GCP partagé)** : cette liste *Test users* est partagée à l'échelle du projet GCP avec `manga-reader` et `vocab-app`.
2. **Verrou 2 — Application (Vercel + Supabase RLS)** :
   - **Vercel (et `.env.local`)** : ajouter ou retirer l'adresse dans `EMAILS_AUTORISES` (liste séparée par des virgules, insensible à la casse, vide = tout refusé) dans **Vercel → Settings → Environment Variables**, puis **redéployer**. Cette variable est contrôlée par `proxy.ts` (pages, `/schemas/*`, `/api/*`), par `app/auth/callback/route.ts` (déconnexion immédiate via `signOut()` si refusé) et par `requireUser()` (`lib/auth.ts`) sur chaque route `/api/*`.
   - **Supabase RLS (`supabase/schema.sql`)** : mettre à jour `array['email1@gmail.com', ...]` (en minuscules) dans les deux policies **`rev_matieres_owner_policy`** (table `rev_matieres`) et **`rev_fiches_owner_policy`** (table `rev_fiches`), puis ré-exécuter ces `drop policy` / `create policy` dans **Supabase → SQL Editor**.
   - Chaque compte autorisé reste isolé sur ses propres données (`auth.uid() = user_id`).
   - **Retrait d'accès** : retirer l'adresse du Verrou 2 coupe immédiatement l'accès applicatif (`403` / redirection `/connexion?erreur=non-autorise`) et base de données (RLS), même sur une session déjà ouverte ; la retirer du Verrou 1 empêche toute nouvelle connexion Google tant que le projet GCP est en mode *Testing*.

## Synchronisation PC ↔ Supabase (Windows PowerShell)

Guide complet du format frontmatter YAML, du tableau des règles 3-voies et de la résolution de conflits : [`fiches/README.md`](fiches/README.md).

Sous Windows PowerShell, privilégier `npx tsx` directement ou entourer `--` de guillemets simples (`'--'`) avec `npm run` :

```powershell
# Prévisualisation sans écriture (dry-run)
npx tsx scripts/sync-fiches.ts --dry-run
npx tsx scripts/sync-pull.ts --dry-run

# Équivalents via npm run dans PowerShell
npm run sync:fiches '--' --dry-run
npm run sync:pull '--' --dry-run

# Synchronisation réelle
npx tsx scripts/sync-fiches.ts
npx tsx scripts/sync-pull.ts

# Forcer une fiche précise après vérification d'un conflit
npx tsx scripts/sync-fiches.ts --force <matiere-slug>/<fiche-slug>
npx tsx scripts/sync-pull.ts --force <matiere-slug>/<fiche-slug>
```

## Commandes

```bash
npm run dev          # Serveur de développement (port 3000)
npm run typecheck    # Vérification TypeScript (tsc --noEmit)
npm run lint         # ESLint
npm run test         # Tests unitaires Vitest
npm run build        # Build de production
npm run start        # Serveur de production
npm run sync:fiches  # Pousser fiches/ vers Supabase (3-voies)
npm run sync:pull    # Télécharger les fiches Supabase vers fiches/
```

Sous Windows PowerShell, pour choisir un port précis : `npx next dev -p 3123` ou `npx next start -p 3123`.
