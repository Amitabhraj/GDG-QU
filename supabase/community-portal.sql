-- Run after certificate-management.sql in the Supabase SQL Editor.
-- Community data is accessed through authenticated server endpoints only.
create table if not exists public.community_members (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email))),
  name text not null check (length(btrim(name)) between 2 and 160),
  bio text not null default '',
  skills text not null default '',
  github_url text not null default '',
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.community_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 2 and 180),
  gdg_url text not null,
  event_date date,
  description text not null default '',
  highlight_url text not null default '',
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.community_participations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.community_members(id),
  event_id uuid not null references public.community_events(id),
  status text not null default 'attended' check (status in ('registered','attended','verified')),
  created_at timestamptz not null default now(),
  unique(member_id,event_id)
);
create table if not exists public.community_badges (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 2 and 120),
  description text not null default '',
  rule text not null default 'manual' check (rule in ('manual','verified_events','approved_projects')),
  min_count integer not null default 1 check (min_count between 1 and 1000),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.community_projects (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.community_members(id),
  title text not null check (length(btrim(title)) between 2 and 160),
  description text not null default '',
  project_url text not null,
  status text not null default 'pending' check (status in ('pending','approved','featured','rejected')),
  created_at timestamptz not null default now()
);
create table if not exists public.community_awards (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.community_members(id),
  badge_id uuid not null references public.community_badges(id),
  created_at timestamptz not null default now(),
  unique(member_id,badge_id)
);
create table if not exists public.community_resources (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 2 and 160),
  description text not null default '',
  kind text not null default 'tutorial' check (kind in ('roadmap','tutorial','workshop')),
  resource_url text not null,
  steps text not null default '',
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.community_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 2 and 160),
  body text not null,
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists community_participations_event_idx on public.community_participations(event_id);
create index if not exists community_projects_member_idx on public.community_projects(member_id);
create index if not exists community_awards_badge_idx on public.community_awards(badge_id);
do $$
declare t text;
begin
  foreach t in array array['community_members','community_events','community_participations','community_badges','community_projects','community_awards','community_resources','community_announcements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
  end loop;
end $$;

create table if not exists public.community_progress (
  member_id uuid not null references public.community_members(id),
  resource_id uuid not null references public.community_resources(id),
  step integer not null check (step >= 0),
  primary key(member_id,resource_id,step)
);
alter table public.community_progress enable row level security;
revoke all on public.community_progress from public, anon, authenticated;
grant select, insert, update, delete on public.community_progress to service_role;

create table if not exists public.community_saved_resources (
  member_id uuid not null references public.community_members(id) on delete cascade,
  resource_id uuid not null references public.community_resources(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(member_id, resource_id)
);
alter table public.community_saved_resources enable row level security;
revoke all on public.community_saved_resources from public, anon, authenticated;
grant select, insert, update, delete on public.community_saved_resources to service_role;

-- Certificate settings can reference an existing GDG event record.
alter table public.certificate_events
  add column if not exists community_event_id uuid references public.community_events(id);
create unique index if not exists certificate_events_community_event_unique
  on public.certificate_events(community_event_id) where community_event_id is not null;
