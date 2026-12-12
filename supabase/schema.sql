-- ============================================================================
-- Migration SQL strictement additive pour `fiches-revisions`
-- ============================================================================
-- Ce script crée uniquement les tables préfixées `rev_*` (`rev_matieres`,
-- `rev_fiches`), leurs index, leur trigger et leurs politiques RLS.
-- Il est idempotent et ne modifie aucune autre table de la base partagée.
--
-- AVANT EXÉCUTION DANS SUPABASE SQL EDITOR :
--   1. Remplacer chaque occurrence de `<email-autorise>` ci-dessous par votre
--      adresse Gmail en minuscules (ex. 'prenom.nom@gmail.com').
--      Pour plusieurs comptes : array['email1@gmail.com', 'email2@gmail.com']
--   2. Exécuter le script manuellement dans Supabase → SQL Editor.
-- ============================================================================

create table if not exists rev_matieres (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  nom text not null,
  slug text not null,
  couleur text not null default '#6366f1',
  icone text not null default 'book',
  ordre integer not null default 0,
  cree_le timestamptz not null default now(),
  unique (user_id, slug)
);

create table if not exists rev_fiches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  matiere_id uuid not null references rev_matieres(id) on delete restrict,
  titre text not null,
  slug text not null,
  resume text not null default '',
  contenu_md text not null default '',
  tags text[] not null default '{}',
  favori boolean not null default false,
  source_hash text,
  cree_le timestamptz not null default now(),
  mis_a_jour_le timestamptz not null default now(),
  fts tsvector generated always as (
    to_tsvector(
      'french',
      coalesce(titre, '') || ' ' || coalesce(resume, '') || ' ' || coalesce(contenu_md, '')
    )
  ) stored,
  unique (user_id, matiere_id, slug)
);

-- Met à jour `mis_a_jour_le` sur toute modification métier, mais la laisse intacte
-- lorsqu'un `sync:pull` met uniquement à jour `source_hash`.
create or replace function rev_fiches_set_mis_a_jour_le()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is not distinct from old.user_id
     and new.matiere_id is not distinct from old.matiere_id
     and new.titre is not distinct from old.titre
     and new.slug is not distinct from old.slug
     and new.resume is not distinct from old.resume
     and new.contenu_md is not distinct from old.contenu_md
     and new.tags is not distinct from old.tags
     and new.favori is not distinct from old.favori
     and new.source_hash is distinct from old.source_hash
  then
    return new;
  end if;

  new.mis_a_jour_le := now();
  return new;
end;
$$;

drop trigger if exists rev_fiches_set_mis_a_jour_le on rev_fiches;
create trigger rev_fiches_set_mis_a_jour_le
  before update on rev_fiches
  for each row
  execute function rev_fiches_set_mis_a_jour_le();

create index if not exists rev_fiches_user_matiere_idx
  on rev_fiches (user_id, matiere_id);

create index if not exists rev_fiches_user_maj_idx
  on rev_fiches (user_id, mis_a_jour_le desc);

create index if not exists rev_fiches_tags_gin_idx
  on rev_fiches using gin (tags);

create index if not exists rev_fiches_fts_idx
  on rev_fiches using gin (fts);

alter table rev_matieres enable row level security;
alter table rev_fiches enable row level security;

drop policy if exists rev_matieres_owner_policy on rev_matieres;
create policy rev_matieres_owner_policy
  on rev_matieres
  for all
  to authenticated
  using (
    auth.uid() = user_id
    and lower(coalesce(auth.jwt() ->> 'email', '')) = any(array['<email-autorise>'])
  )
  with check (
    auth.uid() = user_id
    and lower(coalesce(auth.jwt() ->> 'email', '')) = any(array['<email-autorise>'])
  );

drop policy if exists rev_fiches_owner_policy on rev_fiches;
create policy rev_fiches_owner_policy
  on rev_fiches
  for all
  to authenticated
  using (
    auth.uid() = user_id
    and lower(coalesce(auth.jwt() ->> 'email', '')) = any(array['<email-autorise>'])
  )
  with check (
    auth.uid() = user_id
    and lower(coalesce(auth.jwt() ->> 'email', '')) = any(array['<email-autorise>'])
  );
