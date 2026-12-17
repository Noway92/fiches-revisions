# Dossier `fiches/` — Synchronisation locale PC ↔ Supabase

Ce dossier contient vos fiches de révision au format Markdown avec frontmatter YAML.
Deux scripts CLI locaux permettent de synchroniser ce dossier avec votre compte Supabase **sans jamais écraser silencieusement une édition faite sur téléphone** :

- **`scripts/sync-fiches.ts`** (`sync:fiches`) : pousse les fiches locales vers Supabase.
- **`scripts/sync-pull.ts`** (`sync:pull`) : télécharge vers ce dossier les fiches créées ou modifiées sur l'application.

---

## Arborescence attendue

```text
fiches/
  README.md
  <matiere-slug>/
    <fiche-slug>.md
```

Exemples :

- `fiches/mathematiques/theoreme-de-bayes.md`
- `fiches/physique/lois-de-newton.md`

> Les fichiers `*.remote.md` (créés uniquement lors d'un conflit `sync:pull`), les fichiers cachés (`.gitkeep`) et `fiches/README.md` sont automatiquement ignorés par `sync:fiches`.
>
> **Confidentialité** : les sous-dossiers `fiches/<matiere-slug>/` sont ignorés par git (`.gitignore`) car le dépôt GitHub est public. Les fiches vivent uniquement sur votre PC et dans Supabase : on les sauvegarde avec `sync:fiches`, jamais avec `git push`.

---

## Format d'une fiche (frontmatter YAML)

```markdown
---
titre: Théorème de Bayes
matiere: Mathématiques
resume: Formule de probabilité conditionnelle et méthode par arbre pondéré.
tags:
  - probabilités
  - examen
favori: false
couleur: "#6366f1"
icone: calculator
---

# Théorème de Bayes

> [!formule]
> $$P(A \mid B) = \frac{P(B \mid A)\,P(A)}{P(B)}$$

## Points clés

- Toujours vérifier que $P(B) > 0$.
```

### Rôle des champs

| Champ | Obligatoire | Inclus dans le hash 3-voies | Comportement lors de la synchronisation |
|---|---|---|---|
| `titre` | Non (fallback : nom du fichier) | Oui | Synchronisé dans les deux sens |
| `matiere` | Non (fallback : nom du dossier) | Non | Utilisé pour nommer une matière créée automatiquement |
| `resume` | Non (`""`) | Oui | Synchronisé dans les deux sens |
| `tags` | Non (`[]`) | Oui (normalisés, minuscules, triés) | Synchronisés dans les deux sens |
| `contenu_md` (corps) | Non (`""`) | Oui (normalisé LF `\n`) | Synchronisé dans les deux sens |
| `favori` | Non (`false`) | **Non** | Appliqué **uniquement à la création initiale** ; épingler une fiche sur mobile ne bloque jamais `sync:fiches` et n'est jamais écrasé par un push |
| `couleur` | Non (`#6366f1`) | **Non** | Valeur par défaut uniquement à la création d'une nouvelle matière |
| `icone` | Non (`book`) | **Non** | Valeur par défaut uniquement à la création d'une nouvelle matière (`book`, `calculator`, `atom`, `flask`, `landmark`, `globe`, `code`, `brain`, `scale`, `file-text`, `compass`, `sparkles`) |

---

## Prérequis `.env.local` (PC uniquement)

Renseignez ces variables dans `.env.local` à la racine du projet :

```env
NEXT_PUBLIC_SUPABASE_URL=https://<votre-projet>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<cle-service-role-supabase>
SYNC_USER_EMAIL=votre.adresse@gmail.com
```

> **Sécurité** : n'ajoutez **jamais** `SUPABASE_SERVICE_ROLE_KEY` sur Vercel. Elle sert exclusivement aux scripts locaux, qui filtrent systématiquement chaque requête par `.eq("user_id", userId)`.

---

## Commandes Windows PowerShell

Sous PowerShell, il est recommandé d'appeler directement `npx tsx` pour passer les options sans syntaxe d'échappement, ou d'encadrer `--` par des guillemets simples (`'--'`) avec `npm run`.

### 1. Prévisualiser avant d'écrire (dry-run)

```powershell
npx tsx scripts/sync-fiches.ts --dry-run
npx tsx scripts/sync-pull.ts --dry-run
```

Équivalents via `npm run` dans PowerShell :

```powershell
npm run sync:fiches '--' --dry-run
npm run sync:pull '--' --dry-run
```

### 2. Pousser vos fiches PC → Supabase

```powershell
npx tsx scripts/sync-fiches.ts
# ou sans options :
npm run sync:fiches
```

### 3. Récupérer vos éditions mobile Supabase → PC

```powershell
npx tsx scripts/sync-pull.ts
# ou sans options :
npm run sync:pull
```

### 4. Forcer une fiche précise (après vérification)

Vous pouvez cibler une fiche par `<fiche-slug>` ou `<matiere-slug>/<fiche-slug>` (option répétable) :

```powershell
npx tsx scripts/sync-fiches.ts --force mathematiques/theoreme-de-bayes
npx tsx scripts/sync-pull.ts --force mathematiques/theoreme-de-bayes
```

### 5. Utiliser un autre dossier

```powershell
npx tsx scripts/sync-fiches.ts --dir ./mes-fiches --dry-run
```

---

## Protection anti-écrasement 3-voies

Chaque fiche synchronisée stocke sur Supabase son empreinte canonique `source_hash` (`sha256` sur `{ titre, resume, tags, contenu_md }` en fins de ligne LF, insensible à CRLF Windows et aux changements de `favori`).

| Situation | `sync:fiches` (PC → Supabase) | `sync:pull` (Supabase → PC) |
|---|---|---|
| Nouvelle fiche locale | Crée la fiche et enregistre `source_hash` | — |
| Nouvelle fiche créée sur mobile (`source_hash = null`) | Si fichier local différent : **refus (`conflict`)**, code sortie `1` | Télécharge le fichier local et enregistre `source_hash` |
| Identique des deux côtés | Rien à faire (`in-sync`) ou répare `source_hash` | Rien à faire (`in-sync`) ou répare `source_hash` |
| Modifiée uniquement sur PC | Met à jour Supabase (`push`) sans toucher à `favori` | Laisse le fichier local intact (`local-ahead`, pas de `.remote.md`, code sortie `0`) et invite à pousser via `sync:fiches` (sauf `--force <slug>`) |
| Modifiée uniquement sur mobile (`mobile-newer`) | **Refus**, code sortie `1`, invite à lancer `sync:pull` | Met à jour le fichier local et avance `source_hash` (compare-and-swap optimiste sur `mis_a_jour_le`) |
| Modifiée des deux côtés (`conflict`) | **Refus**, code sortie `1` (sauf `--force <slug>`) | N'écrase pas le fichier local ; écrit `<slug>.remote.md` à côté (sauf `--force <slug>`) |
| Fiche présente sur Supabase mais absente en local | **Aucune suppression** : affiche un avertissement | Télécharge la fiche localement |

### Procédure en cas de conflit

1. Lancez `npx tsx scripts/sync-pull.ts` : le script laisse votre fichier `.md` intact et crée `<fiche-slug>.remote.md` à côté.
2. Comparez les deux fichiers et fusionnez le contenu voulu dans `<fiche-slug>.md`.
3. Supprimez `<fiche-slug>.remote.md`.
4. Poussez la version fusionnée : `npx tsx scripts/sync-fiches.ts --force <matiere-slug>/<fiche-slug>`.
