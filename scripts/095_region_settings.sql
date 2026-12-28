-- 095_region_settings.sql
-- Countries, currencies and languages (Marketplace > Countries) saved in the database.
-- One row (id = 1). `version` goes up by one on every save so two people saving at
-- once can't overwrite each other. Additive only; nothing existing is changed.
-- Apply to an ISOLATED database first, test, then production.
-- Rollback: scripts/095_region_settings_rollback.sql (keeps the data, stops writes).

begin;

create table if not exists public.region_settings (
  id int primary key default 1 check (id = 1),
  config jsonb not null check (jsonb_typeof(config) = 'object'),
  version int not null default 1 check (version >= 1),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text
);

-- Server-only. The app checks the user's permission before using the service role.
alter table public.region_settings enable row level security;
revoke all on public.region_settings from public, anon, authenticated;
grant select, insert, update on public.region_settings to service_role;

commit;
