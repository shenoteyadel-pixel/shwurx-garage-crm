-- Technician sign-off for public model and fault guides.
-- Additive only: creates one new table. No existing table or row is changed.
-- Rows are history: revoking sets revoked_at, nothing is deleted.

create table if not exists public.guide_reviews (
  id uuid primary key default gen_random_uuid(),
  guide_key text not null
    check (guide_key ~ '^(fault:[a-z0-9-]{1,80}|model:[a-z0-9-]{1,40}/[a-z0-9-]{1,80})$'),
  reviewer_name text not null
    check (char_length(btrim(reviewer_name)) between 2 and 80),
  reviewed_on date not null,
  approved_by uuid not null references auth.users(id),
  approved_role text not null check (approved_role in ('owner', 'general_manager')),
  approved_at timestamptz not null default now(),
  revoked_by uuid references auth.users(id),
  revoked_at timestamptz,
  check ((revoked_at is null) = (revoked_by is null))
);

-- At most one live approval per guide.
create unique index if not exists guide_reviews_one_active
  on public.guide_reviews (guide_key) where revoked_at is null;

-- Browser clients get nothing; the server checks the role, then uses the service key.
alter table public.guide_reviews enable row level security;
revoke all on public.guide_reviews from public, anon, authenticated;
grant select, insert, update on public.guide_reviews to service_role;
