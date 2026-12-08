-- ═══════════════════════════════════════════════════════════
-- Schéma Supabase — accès aux expériences protégées
-- À exécuter UNE FOIS : Supabase → SQL Editor → New query → Run
-- Sans risque si relancé (idempotent).
-- ═══════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

do $$ begin
  create type public.app_role as enum ('prospect', 'recruiter', 'partner', 'admin');
exception when duplicate_object then null; end $$;

-- ── Contenu confidentiel (une ligne par expérience protégée) ──
-- id      = champ `id` de l'expérience dans Portfolio.jsx (ex. 'cmil')
-- content = {"fr": ["mission 1", ...], "en": ["mission 1", ...]}
create table if not exists public.protected_experiences (
  id            text primary key,
  allowed_roles public.app_role[] not null
                default array['prospect','recruiter','partner','admin']::public.app_role[],
  content       jsonb not null,
  updated_at    timestamptz not null default now()
);

-- ── Demandes d'accès (sert aussi de registre des autorisations) ──
create table if not exists public.access_requests (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  name           text not null,
  company        text not null,
  job_title      text not null,
  email          text not null check (email = lower(email)),
  country        text not null,
  subject        text not null,
  reason         text not null,
  consent        boolean not null check (consent),
  consent_at     timestamptz not null default now(),
  lang           text not null default 'fr',
  user_id        uuid references auth.users(id) on delete set null,
  email_verified boolean not null default false,
  ip_hash        text,
  status         text not null default 'pending'
                 check (status in ('pending','approved','rejected','revoked')),
  role           public.app_role,
  decided_at     timestamptz,
  expires_at     timestamptz
);

create index if not exists access_requests_email_idx   on public.access_requests (email, created_at desc);
create index if not exists access_requests_user_idx    on public.access_requests (user_id, created_at desc);
create index if not exists access_requests_ip_idx      on public.access_requests (ip_hash, created_at desc);

-- ── Journal des consultations ──
create table if not exists public.access_log (
  id             bigint generated always as identity primary key,
  at             timestamptz not null default now(),
  user_id        uuid,
  email          text,
  role           public.app_role,
  experience_ids text[]
);

-- ── Sécurité : RLS activée, AUCUNE policy, aucun droit pour les clients ──
-- Le navigateur (clés anon / authenticated) ne peut ni lire ni écrire ces tables.
-- Seules les fonctions Netlify (clé service_role, côté serveur) y accèdent.
alter table public.protected_experiences enable row level security;
alter table public.access_requests       enable row level security;
alter table public.access_log            enable row level security;

revoke all on public.protected_experiences from anon, authenticated;
revoke all on public.access_requests       from anon, authenticated;
revoke all on public.access_log            from anon, authenticated;

-- ── Actions manuelles utiles (à lancer au besoin) ─────────
-- Révoquer un accès :
--   update public.access_requests set status = 'revoked' where email = 'x@y.com';
-- Restreindre une expérience à certains rôles :
--   update public.protected_experiences set allowed_roles = '{recruiter,partner,admin}' where id = 'cmil';
