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
- **API protégée (`/api/matieres`, `/api/fiches`, `/api/apercu`, `/api/ia`)** :
  - Toutes les routes vérifient `requireUser()` (session Supabase + liste blanche `EMAILS_AUTORISES`), valident les UUID et sanitifient les entrées (`PATCH /api/fiches/[id]` n'accepte jamais `source_hash`, `user_id`, `id` ni `fts`).
- **Base de données & PWA** :
  - Tables strictement préfixées `rev_matieres` et `rev_fiches` sur le projet Supabase partagé (`eu-west-3`), avec recherche plein texte français (`fts`), index GIN, trigger `mis_a_jour_le` et Row Level Security (RLS).
  - PWA installable (manifeste, icônes dynamiques `192`/`512`/`maskable`, service worker limité aux assets statiques).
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

## Mise en place locale

1. Installer les dépendances :
   ```bash
   npm install
   ```
2. Copier `.env.example` vers `.env.local` et renseigner les variables :
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `EMAILS_AUTORISES` (ex. `prenom.nom@gmail.com`)
   - `GROQ_API_KEY` (et optionnellement `GEMINI_API_KEY`, `OPENROUTER_API_KEY` pour l'assistant IA)
   - En local uniquement (pour la synchro PC à venir en T5) : `SUPABASE_SERVICE_ROLE_KEY` et `SYNC_USER_EMAIL`. Ne jamais les ajouter dans Vercel.
3. **Migration SQL (manuelle)** :
   - Ouvrir `supabase/schema.sql`, remplacer `<email-autorise>` par votre adresse Gmail en minuscules, puis exécuter le script dans **Supabase → SQL Editor**.
   - Le script est strictement additif et idempotent (tables `rev_*` uniquement).
4. **Configuration Auth Supabase** :
   - Dans **Supabase → Authentication → URL Configuration**, vérifier que `http://localhost:3000/**` ainsi que vos URLs Vercel (production et previews) figurent dans les *Redirect URLs*.

## Commandes

```bash
npm run dev        # Serveur de développement (port 3000)
npm run typecheck  # Vérification TypeScript (tsc --noEmit)
npm run lint       # ESLint
npm run test       # Tests unitaires Vitest
npm run build      # Build de production
npm run start      # Serveur de production
```

Sous Windows PowerShell, pour choisir un port précis : `npx next dev -p 3123` ou `npx next start -p 3123`.
