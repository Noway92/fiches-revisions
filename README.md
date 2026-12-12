# Fiches de révision

PWA **mobile-first** (Next.js 16, Tailwind CSS v4, Supabase Auth/PostgreSQL) pour consulter, rechercher et enrichir ses fiches de révision personnelles, déployée sur Vercel (`cdg1`).

## Architecture (socle V1)

- **Framework** : Next.js 16 (App Router, rendu dynamique standard), React 19, TypeScript strict, Tailwind CSS v4.
- **Authentification** : Google OAuth via Supabase Auth (`@supabase/ssr`), protection globale par `proxy.ts` (y compris `/schemas/*` et `/api/*`), liste blanche `EMAILS_AUTORISES` et défense-en-profondeur `requireUser()` sur chaque route API.
- **Base de données** : tables strictement préfixées `rev_matieres` et `rev_fiches` sur le projet Supabase partagé (`eu-west-3`), avec recherche plein texte français (`tsvector` + index GIN), trigger `mis_a_jour_le` et Row Level Security (RLS).
- **PWA & thème** : installable sur mobile (manifeste, icônes dynamiques `192`/`512`/`maskable`, service worker limité aux assets statiques), mode sombre par défaut et mode clair « papier » sans flash au chargement.
- **Isolation des schémas HTML** : en-têtes `Content-Security-Policy` (`sandbox allow-scripts; ...`), `X-Content-Type-Options: nosniff` et `Cache-Control: private, no-store` appliqués sur `/schemas/:path*`.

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
