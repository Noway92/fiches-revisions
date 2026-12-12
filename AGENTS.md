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

## Structure actuelle (T2 — Bibliothèque mobile-first)

```
proxy.ts                       protège toutes les routes (pages, /schemas/*, /api/*) sauf /connexion, /auth/* et assets PWA
next.config.ts                 rendu dynamique standard (sans cacheComponents) + en-têtes CSP/nosniff/no-store sur /schemas/:path*
vercel.json                    région Paris ("cdg1")
lib/auth.ts                    liste blanche EMAILS_AUTORISES + helper requireUser() (401/403) pour routes /api/*
lib/supabase.ts                client Supabase serveur (@supabase/ssr + cookies, clé anon + RLS)
lib/supabase-navigateur.ts     client Supabase navigateur (utilisé sur /connexion)
lib/icone.tsx                  dessin vectoriel de l'icône PWA (ImageResponse, zone sûre maskable ~72 %)
lib/types.ts                   types Matiere, FicheListItem (sans contenu_md/fts), FicheDetail, icônes et palette de couleurs
lib/slug.ts                    générateur de slugs ASCII français (accents, ligatures, fallback sûr)
lib/validation.ts              validateurs/sanitiseurs stricts (UUID, matières, fiches, tags, liste blanche PATCH sans source_hash)
lib/db/erreurs.ts              erreurs typées DB (ErreurConflit, ErreurIntrouvable, lecture code Postgres)
lib/db/matieres.ts             CRUD RLS sur rev_matieres (gestion collisions 23505 et restrict 23503 -> 409)
lib/db/fiches.ts               CRUD + recherche FTS français sur rev_fiches (FICHE_LIST_COLUMNS sans contenu_md/fts, PATCH sans source_hash)
app/layout.tsx                 fonts Google (Plus Jakarta Sans, JetBrains Mono), script pré-peinture thème, Nav sticky, meta PWA iOS
app/globals.css                Tailwind v4 + tokens CSS sémantiques sombre (défaut) / clair « papier » + callouts + utilitaires mobile
app/page.tsx                   bibliothèque serveur (charge matières + métadonnées fiches, repli propre si base non migrée)
app/loading.tsx                squelette mobile-first de la bibliothèque
app/components/Nav.tsx         en-tête sticky givré avec safe-area, raccourci +, ThemeToggle et déconnexion (masqué sur /connexion)
app/components/ThemeToggle.tsx bascule instantanée sombre / clair sans flash (localStorage + dataset.theme + colorScheme)
app/components/MatiereIcon.tsx registre d'icônes Lucide pour les matières
app/components/FicheCard.tsx   carte de fiche épurée (matière, titre, résumé 2 lignes, tags, date courte, étoile favori optimiste)
app/components/MatiereSheet.tsx bottom-sheet mobile / modale desktop de gestion des matières (créer, éditer, réordonner, supprimer)
app/components/BibliothequeClient.tsx recherche instantanée + FTS serveur anti-rebond, ruban matières, filtre favoris/tags, grille responsive
app/api/matieres/route.ts      GET, POST matières (requireUser)
app/api/matieres/[id]/route.ts PATCH, DELETE matière (UUID vérifié, 409 sur 23503)
app/api/fiches/route.ts        GET (?q=&matiereId=&tag=&favori=1, sans contenu_md/fts), POST fiche (requireUser)
app/api/fiches/[id]/route.ts   GET, PATCH (sans jamais modifier source_hash), DELETE fiche (requireUser)
app/connexion/                 page de connexion Google OAuth mobile-first
app/auth/callback/route.ts     échange de code OAuth + vérification liste blanche (déconnecte si refusé)
app/auth/deconnexion/route.ts  déconnexion POST + redirection 303 vers /connexion
app/manifest.ts, icon.tsx, apple-icon.tsx, icones/[taille]/route.tsx   PWA & icônes dynamiques
app/service-worker.tsx, public/sw.js   service worker (cache uniquement GET same-origin /_next/static/ et /icones/)
supabase/schema.sql            migration SQL strictement additive (tables rev_matieres et rev_fiches, FTS, GIN, trigger, RLS)
tests/auth.test.ts             tests unitaires Vitest pour emailAutorise et requireUser
tests/validation.test.ts       tests unitaires Vitest pour slugifier, validation matières/fiches, tags, allowlist PATCH et projection liste
```

## Conventions

- Interface, routes et noms de code en **français** ; commentaires brefs uniquement pour le « pourquoi ».
- **Pas de `cacheComponents: true`** : application 100 % authentifiée et éditable en rendu dynamique standard Next.js 16.
- **Sécurité auth** : `proxy.ts` protège toutes les routes (y compris `/schemas/*` et `/api/*`), avec échec fermé (401/307) si les variables Supabase manquent. Toute route `/api/*` appelle `requireUser()` en défense-en-profondeur.
- **Poids minimal sur mobile** : les requêtes de liste et recherche sur `rev_fiches` utilisent exclusivement `FICHE_LIST_COLUMNS` (jamais `contenu_md` ni `fts`).
- **Intégrité synchro 3-voies** : `PATCH /api/fiches/[id]` filtre strictement les champs autorisés et ne modifie jamais `source_hash`, `user_id`, `id` ou `fts`.
- **Base Supabase partagée** : tables strictement préfixées `rev_*`, aucune clé `service_role` dans Vercel ni dans le code web. Le script `supabase/schema.sql` est appliqué manuellement par l'utilisateur dans Supabase SQL Editor après substitution de `<email-autorise>`.
- **Documentation** : mettre à jour `AGENTS.md` et `README.md` avant chaque commit.

## Variables d'environnement

Déclarées dans `.env.example` (ne jamais committer `.env*`, sauf `.env.example`) :

- `NEXT_PUBLIC_SUPABASE_URL` — URL du projet Supabase (`eu-west-3`).
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — clé publique `anon` / Publishable.
- `EMAILS_AUTORISES` — adresses Google autorisées, séparées par des virgules (vide = tout refusé).
- `GROQ_API_KEY` — clé API Groq pour l'assistant IA (T4).
- `GEMINI_API_KEY`, `OPENROUTER_API_KEY` — fallbacks IA optionnels (T4).
- `SUPABASE_SERVICE_ROLE_KEY`, `SYNC_USER_EMAIL` — uniquement en local (`.env.local`) pour les scripts de sync PC (T5), **jamais** dans Vercel.
