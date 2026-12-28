-- 093: SWURX Parts Network — passports, warranty, claims, supplier scoring,
-- counterfeit checks, tamper-evident audit and approvals.
--
-- STAGING ONLY. This script refuses to run unless the session says so.
-- Run it in the Supabase SQL editor of the STAGING project like this:
--
--   select set_config('swurx.target_env', 'staging', false);
--   -- then paste this whole file below and run it in the same session
--
-- Rollback: scripts/093_parts_network_rollback.sql
-- Depends on existing helpers: public.has_perm(text), public.auth_role(),
-- and tables public.jobs, public.customers, public.profiles.
-- No card data is stored anywhere: payments keep provider references only.

begin;

do $$ begin
  if coalesce(current_setting('swurx.target_env', true), '') <> 'staging' then
    raise exception 'Refusing to run 093_parts_network: set swurx.target_env = staging first (see header).';
  end if;
  if to_regprocedure('public.has_perm(text)') is null or to_regprocedure('public.auth_role()') is null then
    raise exception '093 needs public.has_perm(text) and public.auth_role(); run earlier migrations first.';
  end if;
end $$;

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- organizations & membership
create table if not exists public.pn_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 200),
  type text not null check (type in ('workshop','supplier','customer','swurx')),
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.pn_memberships (
  org_id uuid not null references public.pn_organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('swurx_admin','workshop_owner','service_advisor','parts_manager',
                                     'finance','technician','supplier_admin','supplier_staff','customer')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index if not exists pn_memberships_user on public.pn_memberships(user_id);

-- Helpers are SECURITY DEFINER so RLS policies can call them without recursing
-- into pn_memberships' own policies.
create or replace function public.pn_is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.auth_role() = 'owner', false) or coalesce(public.has_perm('parts.manage'), false)
$$;

create or replace function public.pn_is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pn_memberships where org_id = p_org and user_id = auth.uid())
$$;

create or replace function public.pn_has_role(p_org uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pn_memberships
                  where org_id = p_org and user_id = auth.uid() and role = any (p_roles))
$$;

revoke all on function public.pn_is_staff(), public.pn_is_member(uuid), public.pn_has_role(uuid, text[]) from public, anon;
grant execute on function public.pn_is_staff(), public.pn_is_member(uuid), public.pn_has_role(uuid, text[]) to authenticated;

-- ---------------------------------------------------------------- suppliers & onboarding
create table if not exists public.pn_suppliers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null unique references public.pn_organizations(id) on delete restrict,
  name text not null,
  trade_licence_number text not null,
  trade_licence_status text not null default 'pending'
    check (trade_licence_status in ('pending','verified','rejected','expired')),
  trade_licence_expires_at date,
  trade_licence_verified_by uuid references auth.users(id) on delete set null,
  trade_licence_verified_at timestamptz,
  created_at timestamptz not null default now(),
  -- A licence is only "verified" when someone recorded the verification.
  constraint pn_suppliers_verified_has_actor check (
    trade_licence_status <> 'verified' or (trade_licence_verified_by is not null and trade_licence_verified_at is not null))
);

create table if not exists public.pn_supplier_brand_authorizations (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.pn_suppliers(id) on delete cascade,
  brand text not null,
  document_id uuid,
  document_verified boolean not null default false,
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  unique (supplier_id, brand)
);

-- ---------------------------------------------------------------- scoring weights (configurable)
create table if not exists public.pn_scoring_weights (
  org_id uuid primary key references public.pn_organizations(id) on delete cascade,
  price numeric not null default 20 check (price between 0 and 100),
  accuracy numeric not null default 25 check (accuracy between 0 and 100),
  warranty numeric not null default 20 check (warranty between 0 and 100),
  delivery numeric not null default 15 check (delivery between 0 and 100),
  quality numeric not null default 15 check (quality between 0 and 100),
  satisfaction numeric not null default 5 check (satisfaction between 0 and 100),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint pn_scoring_weights_sum check (price + accuracy + warranty + delivery + quality + satisfaction = 100)
);

-- ---------------------------------------------------------------- requests, quotations, transactions
create table if not exists public.pn_parts_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.pn_organizations(id) on delete restrict,
  job_id uuid references public.jobs(id) on delete set null,
  vin text check (vin is null or vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  description text not null check (length(description) <= 2000),
  oem_number text,
  customer_approved_at timestamptz,
  customer_approved_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists pn_parts_requests_org on public.pn_parts_requests(org_id, created_at desc);

create table if not exists public.pn_quotations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.pn_parts_requests(id) on delete cascade,
  supplier_id uuid not null references public.pn_suppliers(id) on delete restrict,
  part_number text not null,
  brand text not null,
  quality text not null check (quality in ('genuine','oem_supplier','aftermarket','used')),
  price numeric not null check (price > 0),
  currency text not null default 'AED' check (currency = 'AED'),
  lead_time_days int not null check (lead_time_days between 0 and 365),
  warranty_months int not null default 0 check (warranty_months between 0 and 120),
  created_at timestamptz not null default now(),
  unique (request_id, supplier_id, part_number, brand)
);
create index if not exists pn_quotations_supplier on public.pn_quotations(supplier_id, created_at desc);

create table if not exists public.pn_transactions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.pn_organizations(id) on delete restrict,
  supplier_id uuid not null references public.pn_suppliers(id) on delete restrict,
  quotation_id uuid references public.pn_quotations(id) on delete set null,
  job_id uuid references public.jobs(id) on delete set null,
  purchase_order_number text,
  part_number text not null,
  amount numeric not null check (amount >= 0),
  cost numeric not null check (cost >= 0),
  commission numeric not null default 0 check (commission >= 0),
  supplier_invoice_number text not null,
  supplier_invoice_hash text not null,
  customer_invoice_id uuid references public.invoices(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','paid','settled','refunded','disputed')),
  delivered text not null default 'pending' check (delivered in ('correct','incorrect','pending')),
  -- Licensed payment provider references only (e.g. Stripe Connect). Never card data.
  payment_provider text check (payment_provider is null or payment_provider in ('stripe')),
  payment_intent_ref text,
  transfer_ref text,
  idempotency_key text unique,
  created_at timestamptz not null default now()
);
-- Duplicate supplier invoices are rejected outright, even under concurrent inserts.
create unique index if not exists pn_transactions_invoice_unique on public.pn_transactions(supplier_id, supplier_invoice_hash);
create index if not exists pn_transactions_org on public.pn_transactions(org_id, created_at desc);

-- ---------------------------------------------------------------- documents (malware scan gate)
create table if not exists public.pn_documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.pn_organizations(id) on delete restrict,
  kind text not null check (kind in ('invoice','trade_licence','brand_authorization','warranty_doc',
                                     'photo','video','technician_report','packaging_photo')),
  storage_path text not null unique,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  scan_status text not null default 'pending' check (scan_status in ('pending','clean','infected','error')),
  scanned_at timestamptz,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

do $$ begin
  alter table public.pn_supplier_brand_authorizations
    add constraint pn_sba_document_fk foreign key (document_id) references public.pn_documents(id) on delete set null;
exception when duplicate_object then null; end $$;

-- Private bucket: no storage policies are added, so files are reachable only
-- through short-lived signed URLs created server-side after scan_status = 'clean'.
insert into storage.buckets (id, name, public)
values ('parts-network-docs', 'parts-network-docs', false)
on conflict (id) do update set public = false;

-- ---------------------------------------------------------------- warranty policies
create table if not exists public.pn_warranty_policies (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('manufacturer','supplier','swurx_installation','extended','used_parts')),
  issuer text not null,
  supplier_id uuid references public.pn_suppliers(id) on delete cascade,
  applies_part_number text,
  applies_brand text,
  applies_quality text check (applies_quality is null or applies_quality in ('genuine','oem_supplier','aftermarket','used')),
  months int check (months is null or months between 1 and 120),
  mileage_km int check (mileage_km is null or mileage_km between 1 and 1000000),
  starts_on text not null default 'installation' check (starts_on in ('installation','delivery')),
  exclusions text[] not null default '{}',
  conditions text[] not null default '{}',
  documentation_document_id uuid references public.pn_documents(id) on delete set null,
  documentation_verified boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint pn_wp_has_limit check (months is not null or mileage_km is not null),
  -- A manufacturer warranty can never be active without verified documentation.
  constraint pn_wp_manufacturer_documented check (
    type <> 'manufacturer' or not active or (documentation_verified and documentation_document_id is not null))
);

-- ---------------------------------------------------------------- passports
create table if not exists public.pn_passports (
  id uuid primary key default gen_random_uuid(),
  swurx_part_id text not null unique,
  public_token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  owner_org_id uuid not null references public.pn_organizations(id) on delete restrict,
  customer_id uuid references public.customers(id) on delete set null,
  job_id uuid references public.jobs(id) on delete set null,
  transaction_id uuid references public.pn_transactions(id) on delete set null,
  supplier_id uuid not null references public.pn_suppliers(id) on delete restrict,
  description text not null,
  -- Each fact keeps its source so manufacturer-verified data never mixes with declarations.
  oem_number text not null,
  oem_number_source text not null check (oem_number_source in ('manufacturer_verified','licensed_catalog','supplier_declared','swurx_inspection')),
  manufacturer text not null,
  manufacturer_source text not null check (manufacturer_source in ('manufacturer_verified','licensed_catalog','supplier_declared','swurx_inspection')),
  serial_or_batch text,
  serial_source text check (serial_source is null or serial_source in ('manufacturer_verified','supplier_declared','swurx_inspection')),
  country_of_origin text,
  country_source text check (country_source is null or country_source in ('manufacturer_verified','supplier_declared')),
  condition text not null check (condition in ('new','used','reconditioned')),
  quality text not null check (quality in ('genuine','oem_supplier','aftermarket','used')),
  vin text not null check (vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  install_mileage_km int check (install_mileage_km is null or install_mileage_km >= 0),
  installed_at timestamptz,
  delivered_at timestamptz,
  workshop text not null,
  authenticity text not null default 'unverified'
    check (authenticity in ('independently_verified','supplier_declared','unverified','flagged_for_investigation')),
  authenticity_set_by uuid references auth.users(id) on delete set null,
  recall_ref text,
  recall_source text,
  created_at timestamptz not null default now(),
  -- "Independently verified" requires a manufacturer-verified serial; AI cannot set it.
  constraint pn_passports_verified_needs_serial check (
    authenticity <> 'independently_verified' or (serial_or_batch is not null and serial_source = 'manufacturer_verified'))
);
-- Not unique on purpose: duplicates must be recorded and flagged, not silently refused.
create index if not exists pn_passports_serial on public.pn_passports(lower(manufacturer), serial_or_batch) where serial_or_batch is not null;
create index if not exists pn_passports_owner on public.pn_passports(owner_org_id, created_at desc);

create table if not exists public.pn_passport_photos (
  passport_id uuid not null references public.pn_passports(id) on delete cascade,
  document_id uuid not null references public.pn_documents(id) on delete restrict,
  primary key (passport_id, document_id)
);

create table if not exists public.pn_passport_events (
  id bigint generated always as identity primary key,
  passport_id uuid not null references public.pn_passports(id) on delete cascade,
  type text not null check (type in ('purchased','delivered','inspected','installed','warranty_issued',
                                     'claim_opened','claim_closed','transferred','removed')),
  actor_org_id uuid references public.pn_organizations(id) on delete set null,
  note text not null default '' check (length(note) <= 1000),
  at timestamptz not null default now()
);
create index if not exists pn_passport_events_passport on public.pn_passport_events(passport_id, at);

create table if not exists public.pn_warranty_certificates (
  id uuid primary key default gen_random_uuid(),
  passport_id uuid not null references public.pn_passports(id) on delete cascade,
  policy_id uuid not null references public.pn_warranty_policies(id) on delete restrict,
  certificate_number text not null unique,
  starts_at timestamptz not null,
  expires_at timestamptz,
  mileage_limit_km int,
  start_mileage_km int,
  status text not null default 'active' check (status in ('active','expired','void','claimed')),
  issued_at timestamptz not null default now(),
  unique (passport_id, policy_id),
  constraint pn_wc_dates check (expires_at is null or expires_at > starts_at)
);

-- Duplicate serials flag every passport involved for human investigation.
create or replace function public.pn_flag_duplicate_serial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.serial_or_batch is not null and exists (
    select 1 from public.pn_passports p
     where p.id <> new.id and lower(p.manufacturer) = lower(new.manufacturer) and p.serial_or_batch = new.serial_or_batch
  ) then
    new.authenticity := 'flagged_for_investigation';
    update public.pn_passports set authenticity = 'flagged_for_investigation'
     where id <> new.id and lower(manufacturer) = lower(new.manufacturer) and serial_or_batch = new.serial_or_batch
       and authenticity <> 'flagged_for_investigation';
  end if;
  return new;
end $$;
drop trigger if exists pn_passports_dup_serial on public.pn_passports;
create trigger pn_passports_dup_serial before insert or update of serial_or_batch, manufacturer on public.pn_passports
  for each row execute function public.pn_flag_duplicate_serial();

-- Public QR view: warranty facts only. No price, supplier cost, customer, or full VIN.
create or replace function public.pn_public_passport(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'swurx_part_id', p.swurx_part_id,
    'description', p.description,
    'oem_number', p.oem_number, 'oem_number_source', p.oem_number_source,
    'manufacturer', p.manufacturer, 'manufacturer_source', p.manufacturer_source,
    'country_of_origin', case when p.country_source = 'manufacturer_verified' then p.country_of_origin end,
    'condition', p.condition,
    'authenticity', p.authenticity,
    'vin_last6', right(p.vin, 6),
    'installed_at', p.installed_at,
    'workshop', p.workshop,
    'recall', p.recall_ref is not null,
    'certificates', coalesce((
      select jsonb_agg(jsonb_build_object(
        'number', c.certificate_number, 'type', w.type, 'issuer', w.issuer,
        'starts_at', c.starts_at, 'expires_at', c.expires_at, 'mileage_limit_km', c.mileage_limit_km,
        'status', c.status, 'exclusions', w.exclusions, 'conditions', w.conditions) order by c.starts_at)
      from public.pn_warranty_certificates c join public.pn_warranty_policies w on w.id = c.policy_id
      where c.passport_id = p.id), '[]'::jsonb))
  from public.pn_passports p
  where p.public_token = p_token and length(p_token) >= 32
$$;
revoke all on function public.pn_public_passport(text) from public;
grant execute on function public.pn_public_passport(text) to anon, authenticated;

-- Suppliers cannot read passports (they hold VINs and resale prices), so claim
-- visibility checks the supplier link here instead of through passport RLS.
create or replace function public.pn_is_passport_supplier(p_passport uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pn_passports p join public.pn_suppliers s on s.id = p.supplier_id
                  where p.id = p_passport and public.pn_has_role(s.org_id, array['supplier_admin','supplier_staff']))
$$;
revoke all on function public.pn_is_passport_supplier(uuid) from public, anon;
grant execute on function public.pn_is_passport_supplier(uuid) to authenticated;

-- ---------------------------------------------------------------- warranty claims
create table if not exists public.pn_claims (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.pn_organizations(id) on delete restrict,
  passport_id uuid not null references public.pn_passports(id) on delete restrict,
  certificate_id uuid not null references public.pn_warranty_certificates(id) on delete restrict,
  stage text not null default 'submitted' check (stage in ('submitted','technical_inspection','supplier_review',
                                                           'approved','rejected','resolution','closed','appealed')),
  resolution text check (resolution is null or resolution in ('replacement','repair','refund')),
  claimed_amount numeric not null default 0 check (claimed_amount >= 0),
  current_mileage_km int check (current_mileage_km is null or current_mileage_km >= 0),
  fault_description text not null check (length(fault_description) between 10 and 4000),
  dtc_codes text[] not null default '{}',
  appeal_count int not null default 0 check (appeal_count between 0 and 2),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  version int not null default 1,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pn_claims_decision_human check (stage not in ('approved','rejected') or decided_by is not null)
);
-- One open claim per certificate, enforced even with concurrent submissions.
create unique index if not exists pn_claims_one_open on public.pn_claims(certificate_id)
  where stage not in ('closed','rejected');
create index if not exists pn_claims_org on public.pn_claims(org_id, created_at desc);

create table if not exists public.pn_claim_evidence (
  id bigint generated always as identity primary key,
  claim_id uuid not null references public.pn_claims(id) on delete cascade,
  kind text not null check (kind in ('original_invoice','serial_number','vin','installation_mileage','current_mileage',
                                     'fault_description','dtc_codes','technician_report','photos','videos')),
  value text,
  document_id uuid references public.pn_documents(id) on delete restrict,
  added_by uuid references auth.users(id) on delete set null,
  added_at timestamptz not null default now(),
  constraint pn_ce_has_content check (value is not null or document_id is not null)
);

create table if not exists public.pn_claim_events (
  id bigint generated always as identity primary key,
  claim_id uuid not null references public.pn_claims(id) on delete cascade,
  actor uuid references auth.users(id) on delete set null,
  actor_kind text not null check (actor_kind in ('human','system','ai')),
  action text not null,
  note text not null default '',
  from_stage text,
  to_stage text,
  at timestamptz not null default now()
);

-- All stage changes go through this function: it checks the workflow, the
-- caller's role, and the expected version (so two reviewers cannot both act).
create or replace function public.pn_claim_transition(
  p_claim uuid, p_to text, p_expected_version int, p_note text, p_resolution text default null
) returns public.pn_claims
language plpgsql security definer set search_path = public as $$
declare
  c public.pn_claims;
  allowed text[];
  is_reviewer boolean;
  old_stage text;
begin
  select * into c from public.pn_claims where id = p_claim for update;
  if not found then raise exception 'Claim not found'; end if;
  if not (public.pn_is_staff() or public.pn_is_member(c.org_id) or exists (
    select 1 from public.pn_passports p join public.pn_suppliers s on s.id = p.supplier_id
     where p.id = c.passport_id and public.pn_has_role(s.org_id, array['supplier_admin','supplier_staff']))) then
    raise exception 'Claim not found';
  end if;
  old_stage := c.stage;
  if c.version <> p_expected_version then
    raise exception 'Claim was changed by someone else (version % vs %). Reload and try again.', c.version, p_expected_version
      using errcode = '40001';
  end if;

  allowed := case c.stage
    when 'submitted' then array['technical_inspection']
    when 'technical_inspection' then array['supplier_review','rejected']
    when 'supplier_review' then array['approved','rejected']
    when 'approved' then array['resolution']
    when 'resolution' then array['closed']
    when 'rejected' then array['appealed','closed']
    when 'appealed' then array['technical_inspection']
    else array[]::text[] end;
  if not (p_to = any (allowed)) then
    raise exception 'Cannot move claim from % to %', c.stage, p_to;
  end if;

  -- Supplier review decisions belong to the supplier; every other step to the workshop or SWURX.
  is_reviewer := public.pn_is_staff()
    or (c.stage <> 'supplier_review' and public.pn_has_role(c.org_id, array['workshop_owner','parts_manager','swurx_admin']))
    or (c.stage = 'supplier_review' and exists (
         select 1 from public.pn_passports p join public.pn_suppliers s on s.id = p.supplier_id
          where p.id = c.passport_id and public.pn_has_role(s.org_id, array['supplier_admin'])));

  if p_to = 'appealed' then
    if not (public.pn_is_member(c.org_id) or public.pn_is_staff()) then raise exception 'Not allowed'; end if;
    if c.appeal_count >= 2 then raise exception 'Appeal limit reached'; end if;
    if coalesce(length(trim(p_note)), 0) < 20 then raise exception 'An appeal needs a written reason (20+ characters)'; end if;
  elsif p_to in ('approved','rejected') then
    if auth.uid() is null or not is_reviewer then raise exception 'Only an authorized human reviewer can decide a claim'; end if;
    if coalesce(length(trim(p_note)), 0) < 10 then raise exception 'A decision needs a written reason'; end if;
  elsif not is_reviewer then
    raise exception 'Not allowed';
  end if;

  if p_to = 'resolution' and (p_resolution is null or p_resolution not in ('replacement','repair','refund')) then
    raise exception 'Choose replacement, repair or refund';
  end if;

  update public.pn_claims set
    stage = p_to,
    resolution = coalesce(p_resolution, resolution),
    appeal_count = appeal_count + case when p_to = 'appealed' then 1 else 0 end,
    decided_by = case when p_to in ('approved','rejected') then auth.uid() else decided_by end,
    decided_at = case when p_to in ('approved','rejected') then now() else decided_at end,
    version = version + 1,
    updated_at = now()
  where id = p_claim returning * into c;

  insert into public.pn_claim_events(claim_id, actor, actor_kind, action, note, from_stage, to_stage)
  values (p_claim, auth.uid(), 'human', 'transition', coalesce(p_note, ''), old_stage, p_to);

  perform public.pn_audit('claim.transition', 'pn_claims', p_claim::text,
    jsonb_build_object('to', p_to, 'version', c.version, 'resolution', c.resolution));
  return c;
end $$;
revoke all on function public.pn_claim_transition(uuid, text, int, text, text) from public, anon;
grant execute on function public.pn_claim_transition(uuid, text, int, text, text) to authenticated;

-- ---------------------------------------------------------------- tamper-evident audit log
create table if not exists public.pn_audit_log (
  seq bigint primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  target_table text not null,
  target_id text not null,
  detail jsonb not null default '{}',
  prev_hash text not null,
  hash text not null unique
);

create or replace function public.pn_audit_chain() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare last public.pn_audit_log;
begin
  -- Serialize writers so the hash chain cannot fork under concurrency.
  perform pg_advisory_xact_lock(hashtext('pn_audit_log'));
  select * into last from public.pn_audit_log order by seq desc limit 1;
  new.seq := coalesce(last.seq, 0) + 1;
  new.prev_hash := coalesce(last.hash, repeat('0', 64));
  new.actor := coalesce(new.actor, auth.uid());
  new.hash := encode(extensions.digest(
    new.prev_hash || '|' || new.seq || '|' || extract(epoch from new.at)::text || '|' || coalesce(new.actor::text, '') || '|' ||
    new.action || '|' || new.target_table || '|' || new.target_id || '|' || new.detail::text, 'sha256'), 'hex');
  return new;
end $$;
drop trigger if exists pn_audit_chain on public.pn_audit_log;
create trigger pn_audit_chain before insert on public.pn_audit_log for each row execute function public.pn_audit_chain();

create or replace function public.pn_audit_immutable() returns trigger
language plpgsql as $$ begin raise exception 'pn_audit_log is append-only'; end $$;
drop trigger if exists pn_audit_no_change on public.pn_audit_log;
create trigger pn_audit_no_change before update or delete on public.pn_audit_log
  for each row execute function public.pn_audit_immutable();
drop trigger if exists pn_audit_no_truncate on public.pn_audit_log;
create trigger pn_audit_no_truncate before truncate on public.pn_audit_log
  for each statement execute function public.pn_audit_immutable();

create or replace function public.pn_audit(p_action text, p_table text, p_target text, p_detail jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.pn_audit_log(seq, action, target_table, target_id, detail, prev_hash, hash)
  values (0, p_action, p_table, p_target, coalesce(p_detail, '{}'), '', '')
$$;
revoke all on function public.pn_audit(text, text, text, jsonb) from public, anon, authenticated;

-- Returns the first broken link, or null when the whole chain verifies.
create or replace function public.pn_audit_verify() returns bigint
language plpgsql stable security definer set search_path = public, extensions as $$
declare r public.pn_audit_log; prev text := repeat('0', 64);
begin
  if not public.pn_is_staff() then raise exception 'Not allowed'; end if;
  for r in select * from public.pn_audit_log order by seq loop
    if r.prev_hash <> prev or r.hash <> encode(extensions.digest(
       r.prev_hash || '|' || r.seq || '|' || extract(epoch from r.at)::text || '|' || coalesce(r.actor::text, '') || '|' ||
       r.action || '|' || r.target_table || '|' || r.target_id || '|' || r.detail::text, 'sha256'), 'hex') then
      return r.seq;
    end if;
    prev := r.hash;
  end loop;
  return null;
end $$;
revoke all on function public.pn_audit_verify() from public, anon;
grant execute on function public.pn_audit_verify() to authenticated;

-- ---------------------------------------------------------------- approvals (two-person rule)
create table if not exists public.pn_approvals (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('supplier.verify','weights.change','refund.issue','payout.release',
                                          'authenticity.override','claim.reopen','data.export')),
  target_id text not null,
  payload jsonb not null default '{}',
  reason text not null check (length(reason) between 10 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired')),
  requested_by uuid not null references auth.users(id) on delete restrict,
  decided_by uuid references auth.users(id) on delete restrict,
  decided_at timestamptz,
  expires_at timestamptz not null default now() + interval '72 hours',
  created_at timestamptz not null default now(),
  constraint pn_approvals_two_person check (decided_by is null or decided_by <> requested_by),
  constraint pn_approvals_decided check (status = 'pending' or status = 'expired' or decided_by is not null)
);

create or replace function public.pn_decide_approval(p_id uuid, p_approve boolean) returns public.pn_approvals
language plpgsql security definer set search_path = public as $$
declare a public.pn_approvals;
begin
  if auth.uid() is null or coalesce(public.auth_role(), '') <> 'owner' then
    raise exception 'Only the Owner can decide sensitive operations';
  end if;
  select * into a from public.pn_approvals where id = p_id for update;
  if not found or a.status <> 'pending' then raise exception 'Approval is not pending'; end if;
  if a.expires_at < now() then
    update public.pn_approvals set status = 'expired' where id = p_id returning * into a;
    return a;
  end if;
  if a.requested_by = auth.uid() then raise exception 'You cannot approve your own request'; end if;
  update public.pn_approvals
     set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now()
   where id = p_id returning * into a;
  perform public.pn_audit('approval.' || a.status, 'pn_approvals', p_id::text, jsonb_build_object('action', a.action));
  return a;
end $$;
revoke all on function public.pn_decide_approval(uuid, boolean) from public, anon;
grant execute on function public.pn_decide_approval(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------- API replay protection
create table if not exists public.pn_api_nonces (
  key_id text not null,
  nonce text not null check (length(nonce) between 16 and 128),
  seen_at timestamptz not null default now(),
  primary key (key_id, nonce)
);
create index if not exists pn_api_nonces_seen on public.pn_api_nonces(seen_at);

-- ---------------------------------------------------------------- CRM notifications
create table if not exists public.pn_notifications (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.pn_organizations(id) on delete cascade,
  audience text not null check (audience in ('service_advisor','parts_manager','finance','workshop_owner')),
  job_id uuid references public.jobs(id) on delete set null,
  subject text not null,
  body text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists pn_notifications_org on public.pn_notifications(org_id, audience, created_at desc);

-- ---------------------------------------------------------------- supplier performance (feeds scoring)
create or replace view public.pn_supplier_performance with (security_invoker = true) as
select s.id as supplier_id,
       (select count(*) from public.pn_transactions t where t.supplier_id = s.id and t.delivered <> 'pending') as orders_delivered,
       (select count(*) from public.pn_transactions t where t.supplier_id = s.id and t.delivered = 'incorrect') as incorrect_parts,
       (select count(*) from public.pn_claims cl join public.pn_passports p on p.id = cl.passport_id
         where p.supplier_id = s.id) as warranty_claims,
       (select count(*) from public.pn_claims cl join public.pn_passports p on p.id = cl.passport_id
         where p.supplier_id = s.id and cl.stage in ('resolution','closed') and cl.resolution is not null) as claims_honoured,
       (select count(*) from public.pn_passports p
         where p.supplier_id = s.id and p.authenticity = 'flagged_for_investigation') as authenticity_flags
  from public.pn_suppliers s;

-- ---------------------------------------------------------------- row level security
alter table public.pn_organizations enable row level security;
alter table public.pn_memberships enable row level security;
alter table public.pn_suppliers enable row level security;
alter table public.pn_supplier_brand_authorizations enable row level security;
alter table public.pn_scoring_weights enable row level security;
alter table public.pn_parts_requests enable row level security;
alter table public.pn_quotations enable row level security;
alter table public.pn_transactions enable row level security;
alter table public.pn_documents enable row level security;
alter table public.pn_warranty_policies enable row level security;
alter table public.pn_passports enable row level security;
alter table public.pn_passport_photos enable row level security;
alter table public.pn_passport_events enable row level security;
alter table public.pn_warranty_certificates enable row level security;
alter table public.pn_claims enable row level security;
alter table public.pn_claim_evidence enable row level security;
alter table public.pn_claim_events enable row level security;
alter table public.pn_audit_log enable row level security;
alter table public.pn_approvals enable row level security;
alter table public.pn_api_nonces enable row level security;
alter table public.pn_notifications enable row level security;

drop policy if exists pn_org_select on public.pn_organizations;
create policy pn_org_select on public.pn_organizations for select using (public.pn_is_staff() or public.pn_is_member(id));
drop policy if exists pn_org_write on public.pn_organizations;
create policy pn_org_write on public.pn_organizations for all using (public.pn_is_staff()) with check (public.pn_is_staff());

drop policy if exists pn_mem_select on public.pn_memberships;
create policy pn_mem_select on public.pn_memberships for select using (public.pn_is_staff() or user_id = auth.uid());
drop policy if exists pn_mem_write on public.pn_memberships;
create policy pn_mem_write on public.pn_memberships for all using (public.pn_is_staff()) with check (public.pn_is_staff());

-- Suppliers: their own org can read; only SWURX staff can write (verification is staff-only).
drop policy if exists pn_sup_select on public.pn_suppliers;
create policy pn_sup_select on public.pn_suppliers for select using (public.pn_is_staff() or public.pn_is_member(org_id)
  or (trade_licence_status = 'verified' and auth.uid() is not null));
drop policy if exists pn_sup_write on public.pn_suppliers;
create policy pn_sup_write on public.pn_suppliers for all using (public.pn_is_staff()) with check (public.pn_is_staff());

drop policy if exists pn_sba_select on public.pn_supplier_brand_authorizations;
create policy pn_sba_select on public.pn_supplier_brand_authorizations for select using (
  public.pn_is_staff() or exists (select 1 from public.pn_suppliers s where s.id = supplier_id and public.pn_is_member(s.org_id)));
drop policy if exists pn_sba_write on public.pn_supplier_brand_authorizations;
create policy pn_sba_write on public.pn_supplier_brand_authorizations for all using (public.pn_is_staff()) with check (public.pn_is_staff());

drop policy if exists pn_w_select on public.pn_scoring_weights;
create policy pn_w_select on public.pn_scoring_weights for select using (public.pn_is_staff() or public.pn_is_member(org_id));
drop policy if exists pn_w_write on public.pn_scoring_weights;
create policy pn_w_write on public.pn_scoring_weights for all using (public.pn_is_staff()) with check (public.pn_is_staff());

drop policy if exists pn_req_select on public.pn_parts_requests;
create policy pn_req_select on public.pn_parts_requests for select using (public.pn_is_staff() or public.pn_is_member(org_id));
drop policy if exists pn_req_insert on public.pn_parts_requests;
create policy pn_req_insert on public.pn_parts_requests for insert with check (
  public.pn_is_staff() or public.pn_has_role(org_id, array['workshop_owner','service_advisor','parts_manager']));

-- Quotations are confidential: the buying org, the quoting supplier, and SWURX staff only.
drop policy if exists pn_q_select on public.pn_quotations;
create policy pn_q_select on public.pn_quotations for select using (
  public.pn_is_staff()
  or exists (select 1 from public.pn_parts_requests r where r.id = request_id and public.pn_is_member(r.org_id))
  or exists (select 1 from public.pn_suppliers s where s.id = supplier_id and public.pn_is_member(s.org_id)));
drop policy if exists pn_q_insert on public.pn_quotations;
create policy pn_q_insert on public.pn_quotations for insert with check (
  exists (select 1 from public.pn_suppliers s
           where s.id = supplier_id and s.trade_licence_status = 'verified'
             and public.pn_has_role(s.org_id, array['supplier_admin','supplier_staff'])));

drop policy if exists pn_tx_select on public.pn_transactions;
create policy pn_tx_select on public.pn_transactions for select using (
  public.pn_is_staff() or public.pn_has_role(org_id, array['workshop_owner','parts_manager','finance']));
drop policy if exists pn_tx_write on public.pn_transactions;
create policy pn_tx_write on public.pn_transactions for all using (public.pn_is_staff()) with check (public.pn_is_staff());

drop policy if exists pn_doc_select on public.pn_documents;
create policy pn_doc_select on public.pn_documents for select using (public.pn_is_staff() or public.pn_is_member(org_id));
drop policy if exists pn_doc_insert on public.pn_documents;
create policy pn_doc_insert on public.pn_documents for insert with check (
  (public.pn_is_staff() or public.pn_is_member(org_id)) and scan_status = 'pending' and uploaded_by = auth.uid());

drop policy if exists pn_wp_select on public.pn_warranty_policies;
create policy pn_wp_select on public.pn_warranty_policies for select using (auth.uid() is not null);
drop policy if exists pn_wp_write on public.pn_warranty_policies;
create policy pn_wp_write on public.pn_warranty_policies for all using (public.pn_is_staff()) with check (public.pn_is_staff());

-- Passports hold VINs and prices: owning org members and staff only. The public
-- QR page goes through pn_public_passport(), never through this table.
drop policy if exists pn_pp_select on public.pn_passports;
create policy pn_pp_select on public.pn_passports for select using (public.pn_is_staff() or public.pn_is_member(owner_org_id));
drop policy if exists pn_pp_write on public.pn_passports;
create policy pn_pp_write on public.pn_passports for all using (public.pn_is_staff()) with check (public.pn_is_staff());

drop policy if exists pn_ppp_select on public.pn_passport_photos;
create policy pn_ppp_select on public.pn_passport_photos for select using (
  exists (select 1 from public.pn_passports p where p.id = passport_id and (public.pn_is_staff() or public.pn_is_member(p.owner_org_id))));
drop policy if exists pn_ppe_select on public.pn_passport_events;
create policy pn_ppe_select on public.pn_passport_events for select using (
  exists (select 1 from public.pn_passports p where p.id = passport_id and (public.pn_is_staff() or public.pn_is_member(p.owner_org_id))));
drop policy if exists pn_wc_select on public.pn_warranty_certificates;
create policy pn_wc_select on public.pn_warranty_certificates for select using (
  exists (select 1 from public.pn_passports p where p.id = passport_id and (public.pn_is_staff() or public.pn_is_member(p.owner_org_id))));

drop policy if exists pn_cl_select on public.pn_claims;
create policy pn_cl_select on public.pn_claims for select using (
  public.pn_is_staff() or public.pn_is_member(org_id)
  or (stage in ('supplier_review','approved','rejected','resolution','closed','appealed')
      and public.pn_is_passport_supplier(passport_id)));
-- Claims start as 'submitted' only; every later change uses pn_claim_transition().
drop policy if exists pn_cl_insert on public.pn_claims;
create policy pn_cl_insert on public.pn_claims for insert with check (
  public.pn_is_member(org_id) and stage = 'submitted' and decided_by is null and appeal_count = 0
  and version = 1 and created_by = auth.uid()
  and exists (select 1 from public.pn_warranty_certificates c join public.pn_passports p on p.id = c.passport_id
               where c.id = certificate_id and p.id = passport_id and p.owner_org_id = org_id and c.status = 'active'));

drop policy if exists pn_ev_select on public.pn_claim_evidence;
create policy pn_ev_select on public.pn_claim_evidence for select using (
  exists (select 1 from public.pn_claims c where c.id = claim_id and (public.pn_is_staff() or public.pn_is_member(c.org_id))));
drop policy if exists pn_ev_insert on public.pn_claim_evidence;
create policy pn_ev_insert on public.pn_claim_evidence for insert with check (
  added_by = auth.uid() and exists (select 1 from public.pn_claims c
    where c.id = claim_id and c.stage not in ('closed') and (public.pn_is_staff() or public.pn_is_member(c.org_id))));

drop policy if exists pn_cev_select on public.pn_claim_events;
create policy pn_cev_select on public.pn_claim_events for select using (
  exists (select 1 from public.pn_claims c where c.id = claim_id and (public.pn_is_staff() or public.pn_is_member(c.org_id))));

drop policy if exists pn_audit_select on public.pn_audit_log;
create policy pn_audit_select on public.pn_audit_log for select using (public.pn_is_staff());

drop policy if exists pn_appr_select on public.pn_approvals;
create policy pn_appr_select on public.pn_approvals for select using (public.pn_is_staff());
drop policy if exists pn_appr_insert on public.pn_approvals;
create policy pn_appr_insert on public.pn_approvals for insert with check (
  public.pn_is_staff() and requested_by = auth.uid() and status = 'pending' and decided_by is null);

drop policy if exists pn_notif_select on public.pn_notifications;
create policy pn_notif_select on public.pn_notifications for select using (
  public.pn_is_staff() or public.pn_has_role(org_id, array['workshop_owner','service_advisor','parts_manager','finance']));
-- pn_api_nonces: no policies on purpose; only the service role touches it.

-- Explicit table privileges instead of relying on Supabase defaults (which grant anon full access,
-- and are missing entirely on fresh branches). RLS still decides which rows each user can touch.
-- anon gets nothing: the public passport page goes through pn_public_passport() only.
revoke all on
  public.pn_organizations, public.pn_memberships, public.pn_suppliers, public.pn_supplier_brand_authorizations,
  public.pn_scoring_weights, public.pn_parts_requests, public.pn_quotations, public.pn_transactions,
  public.pn_documents, public.pn_warranty_policies, public.pn_passports, public.pn_passport_photos,
  public.pn_passport_events, public.pn_warranty_certificates, public.pn_claims, public.pn_claim_evidence,
  public.pn_claim_events, public.pn_audit_log, public.pn_approvals, public.pn_api_nonces,
  public.pn_notifications, public.pn_supplier_performance
from anon, authenticated;

grant select, insert, update, delete on
  public.pn_organizations, public.pn_memberships, public.pn_suppliers, public.pn_supplier_brand_authorizations,
  public.pn_scoring_weights, public.pn_parts_requests, public.pn_quotations, public.pn_transactions,
  public.pn_documents, public.pn_warranty_policies, public.pn_passports, public.pn_passport_photos,
  public.pn_passport_events, public.pn_warranty_certificates, public.pn_claims, public.pn_claim_evidence,
  public.pn_claim_events, public.pn_approvals, public.pn_notifications
to authenticated;
grant select on public.pn_audit_log, public.pn_supplier_performance to authenticated;

select public.pn_audit('migration.applied', 'schema', '093_parts_network', jsonb_build_object('env', 'staging'));

commit;
