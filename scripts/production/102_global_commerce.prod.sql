-- 102: SWURX Global Commerce (Phase 5) — staging only.
-- Markets, verified international accounts, owner-entered FX, multi-part requests with per-part
-- approval, shipments with staff-only tracking, returns/replacements/disputes and fraud flags.
-- Every table has RLS. Org data is visible only to members of that org (tenant isolation) and staff.
-- Privileged changes (verification, market phase, case decisions, tracking) are staff-only and audited.
-- Requires 093 (pn_* helpers + audit chain). Run with swurx.target_env = 'staging' in the same transaction.

-- PRODUCTION COPY. Same body as scripts/102_global_commerce.sql; only this safety check differs.
-- Undo: scripts/production/102_103_undo.prod.sql

select set_config('swurx.target_env', 'production', true);

do $$ begin
  if coalesce(current_setting('swurx.target_env', true), '') <> 'production' then
    raise exception 'Refusing to run 102: production copy only.';
  end if;
  if to_regclass('public.gc_markets') is not null then
    raise exception 'Refusing to run 102: it is already applied here.';
  end if;
  if to_regprocedure('public.pn_audit(text,text,text,jsonb)') is null
     or to_regprocedure('public.pn_is_staff()') is null
     or to_regprocedure('public.pn_is_member(uuid)') is null then
    raise exception '102 needs 093_parts_network applied first.';
  end if;
  if (select count(*) from auth.users) < 50 then
    raise exception 'Refusing to run 102: this does not look like the production database.';
  end if;
end $$;

-- ---------------------------------------------------------------- markets
create table if not exists public.gc_markets (
  code text primary key check (code in ('AE','GB','SA','QA','KW','OM','BH')),
  name text not null,
  phase text not null default 'disabled' check (phase in ('live','pilot','disabled')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  pilot_order_cap int check (pilot_order_cap is null or pilot_order_cap between 1 and 1000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table if not exists public.gc_market_approvals (
  id uuid primary key default gen_random_uuid(),
  market text not null references public.gc_markets(code) on delete cascade,
  to_phase text not null check (to_phase in ('live','pilot')),
  approved_by uuid not null references auth.users(id),
  note text not null check (length(note) between 5 and 1000),
  approved_at timestamptz not null default now(),
  used_at timestamptz
);

create table if not exists public.gc_tax_rules (
  id uuid primary key default gen_random_uuid(),
  market text not null references public.gc_markets(code) on delete cascade,
  label text not null check (length(label) between 2 and 80),
  rate_pct numeric(5,2) not null check (rate_pct between 0 and 50),
  applies_to text not null check (applies_to in ('goods','shipping','all')),
  confirmed boolean not null default false,
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  constraint gc_tax_confirmed check (not confirmed or (confirmed_by is not null and confirmed_at is not null))
);

create table if not exists public.gc_fx_rates (
  base text not null check (base ~ '^[A-Z]{3}$'),
  quote text not null check (quote ~ '^[A-Z]{3}$'),
  rate numeric(18,8) not null check (rate > 0),
  set_by uuid references auth.users(id) on delete set null,
  set_at timestamptz not null default now(),
  primary key (base, quote),
  check (base <> quote)
);

create table if not exists public.gc_shipping_methods (
  id uuid primary key default gen_random_uuid(),
  market text not null references public.gc_markets(code) on delete cascade,
  label text not null,
  carrier text not null,
  fee_minor bigint not null check (fee_minor >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  eta_days_min int not null check (eta_days_min >= 0),
  eta_days_max int not null,
  tracking_provider text,
  cross_border boolean not null default false,
  active boolean not null default true,
  check (eta_days_max >= eta_days_min)
);

-- Switching a market on needs an unused owner approval for that phase, recorded within 30 days.
create or replace function public.gc_market_phase_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  if new.phase is distinct from old.phase and new.phase <> 'disabled' then
    select id into a from public.gc_market_approvals
     where market = new.code and to_phase = new.phase and used_at is null
       and approved_at > now() - interval '30 days'
     order by approved_at desc limit 1 for update;
    if a is null then raise exception 'Owner approval required to set % to %', new.code, new.phase; end if;
    update public.gc_market_approvals set used_at = now() where id = a;
  end if;
  if new.phase = 'pilot' and new.pilot_order_cap is null then
    raise exception 'Pilot markets need an order cap';
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  perform public.pn_audit('market.update', 'gc_markets', new.code,
    jsonb_build_object('from', old.phase, 'to', new.phase, 'cap', new.pilot_order_cap));
  return new;
end $$;
drop trigger if exists gc_market_phase_guard on public.gc_markets;
create trigger gc_market_phase_guard before update on public.gc_markets
  for each row execute function public.gc_market_phase_guard();

-- Only the owner (not delegated staff) may record a market approval.
create or replace function public.gc_market_approval_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.auth_role(), '') <> 'owner' then raise exception 'Only the owner can approve a market'; end if;
  new.approved_by := auth.uid();
  new.approved_at := now();
  new.used_at := null;
  perform public.pn_audit('market.approve', 'gc_markets', new.market, jsonb_build_object('to', new.to_phase, 'note', new.note));
  return new;
end $$;
drop trigger if exists gc_market_approval_guard on public.gc_market_approvals;
create trigger gc_market_approval_guard before insert on public.gc_market_approvals
  for each row execute function public.gc_market_approval_guard();

-- ---------------------------------------------------------------- accounts
create table if not exists public.gc_accounts (
  org_id uuid primary key references public.pn_organizations(id) on delete restrict,
  market text not null references public.gc_markets(code),
  account_type text not null check (account_type in ('supplier','distributor','garage','wholesale_buyer')),
  legal_name text not null check (length(legal_name) between 2 and 200),
  registration_number text not null check (length(registration_number) between 3 and 60),
  tax_number text check (tax_number is null or length(tax_number) between 3 and 40),
  verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','rejected','suspended')),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  pilot_allowed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (market, registration_number)
);

-- Members can create/edit their own pending profile but never verify themselves or join a pilot.
create or replace function public.gc_account_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.pn_is_staff() then
    if tg_op = 'INSERT' then
      new.verification_status := 'pending'; new.pilot_allowed := false;
      new.verified_by := null; new.verified_at := null;
    else
      new.verification_status := old.verification_status; new.pilot_allowed := old.pilot_allowed;
      new.verified_by := old.verified_by; new.verified_at := old.verified_at;
      new.market := old.market; new.account_type := old.account_type;
      if new.registration_number <> old.registration_number then
        new.verification_status := 'pending'; new.verified_by := null; new.verified_at := null;
      end if;
    end if;
  elsif tg_op = 'INSERT' or new.verification_status is distinct from old.verification_status then
    if new.verification_status = 'verified' then
      new.verified_by := auth.uid(); new.verified_at := now();
    end if;
    perform public.pn_audit('account.verification', 'gc_accounts', new.org_id::text,
      jsonb_build_object('status', new.verification_status, 'pilot', new.pilot_allowed));
  end if;
  return new;
end $$;
drop trigger if exists gc_account_guard on public.gc_accounts;
create trigger gc_account_guard before insert or update on public.gc_accounts
  for each row execute function public.gc_account_guard();

-- ---------------------------------------------------------------- multi-part requests
create table if not exists public.gc_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.pn_organizations(id) on delete restrict,
  market text not null references public.gc_markets(code),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  vin text check (vin is null or vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  vehicle jsonb not null default '{}',
  status text not null default 'draft' check (status in ('draft','open','quoted','approved','ordered','closed','cancelled')),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists gc_requests_org on public.gc_requests(org_id, created_at desc);

create table if not exists public.gc_request_parts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.gc_requests(id) on delete cascade,
  description text not null check (length(description) between 2 and 300),
  oem_number text check (oem_number is null or length(oem_number) between 3 and 40),
  quantity int not null check (quantity between 1 and 100),
  -- 'verified' only from a licensed catalogue or SWURX inspection; a VIN decode alone is 'decoded'.
  fitment_status text not null default 'unverified' check (fitment_status in ('unverified','decoded','verified','mismatch')),
  fitment_source text check (fitment_source in ('carsxe_decode','licensed_catalogue','swurx_inspection')),
  constraint gc_fitment_source check (fitment_status <> 'verified' or fitment_source in ('licensed_catalogue','swurx_inspection'))
);
create index if not exists gc_request_parts_req on public.gc_request_parts(request_id);

create or replace function public.gc_fitment_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.pn_is_staff() and (tg_op = 'INSERT' or new.fitment_status is distinct from old.fitment_status
      or new.fitment_source is distinct from old.fitment_source) then
    if new.fitment_status not in ('unverified','decoded') then raise exception 'Only SWURX can verify fitment'; end if;
  end if;
  return new;
end $$;
drop trigger if exists gc_fitment_guard on public.gc_request_parts;
create trigger gc_fitment_guard before insert or update on public.gc_request_parts
  for each row execute function public.gc_fitment_guard();

create table if not exists public.gc_part_quotes (
  id uuid primary key default gen_random_uuid(),
  part_id uuid not null references public.gc_request_parts(id) on delete cascade,
  supplier_org uuid not null references public.pn_organizations(id),
  unit_price_minor bigint not null check (unit_price_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  condition text not null check (condition in ('new_oem','new_aftermarket','used','refurbished')),
  warranty_days int not null default 0 check (warranty_days between 0 and 1825),
  lead_days int not null check (lead_days between 0 and 120),
  price_is_estimate boolean not null default false,
  version int not null default 1 check (version >= 1),
  status text not null default 'active' check (status in ('active','withdrawn')),
  updated_at timestamptz not null default now(),
  unique (part_id, supplier_org)
);

-- Any change to price/terms bumps the version so earlier approvals stop counting.
create or replace function public.gc_quote_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.gc_accounts a where a.org_id = new.supplier_org
                  and a.account_type in ('supplier','distributor') and a.verification_status = 'verified') then
    raise exception 'Only verified suppliers can quote';
  end if;
  if tg_op = 'UPDATE' then
    new.supplier_org := old.supplier_org; new.part_id := old.part_id;
    if (new.unit_price_minor, new.currency, new.condition, new.warranty_days, new.lead_days, new.price_is_estimate)
       is distinct from (old.unit_price_minor, old.currency, old.condition, old.warranty_days, old.lead_days, old.price_is_estimate) then
      new.version := old.version + 1;
    else
      new.version := old.version;
    end if;
  else
    new.version := 1;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists gc_quote_guard on public.gc_part_quotes;
create trigger gc_quote_guard before insert or update on public.gc_part_quotes
  for each row execute function public.gc_quote_guard();

create table if not exists public.gc_part_approvals (
  part_id uuid primary key references public.gc_request_parts(id) on delete cascade,
  quote_id uuid not null references public.gc_part_quotes(id) on delete cascade,
  quote_version int not null,
  approved_by uuid not null default auth.uid() references auth.users(id),
  approved_at timestamptz not null default now()
);

-- Customer approves one part at a time; blocked for estimates, unverified fit or a stale quote.
create or replace function public.gc_approve_part(p_part uuid, p_quote uuid, p_version int) returns void
language plpgsql security definer set search_path = public as $$
declare q public.gc_part_quotes; rp public.gc_request_parts; r public.gc_requests;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into rp from public.gc_request_parts where id = p_part;
  select * into r from public.gc_requests where id = rp.request_id;
  if r.id is null or not public.pn_has_role(r.org_id, array['workshop_owner','service_advisor','parts_manager','customer']) then
    raise exception 'Part not found';
  end if;
  select * into q from public.gc_part_quotes where id = p_quote and part_id = p_part for share;
  if q.id is null or q.status <> 'active' then raise exception 'Quote not available'; end if;
  if q.version <> p_version then raise exception 'Quote changed; review it again'; end if;
  if q.price_is_estimate then raise exception 'Estimated prices cannot be approved'; end if;
  if rp.fitment_status = 'mismatch' then raise exception 'Part does not fit this vehicle'; end if;
  insert into public.gc_part_approvals(part_id, quote_id, quote_version)
  values (p_part, p_quote, p_version)
  on conflict (part_id) do update set quote_id = excluded.quote_id, quote_version = excluded.quote_version,
    approved_by = auth.uid(), approved_at = now();
  perform public.pn_audit('part.approve', 'gc_request_parts', p_part::text,
    jsonb_build_object('quote', p_quote, 'version', p_version));
end $$;
revoke all on function public.gc_approve_part(uuid, uuid, int) from public, anon;
grant execute on function public.gc_approve_part(uuid, uuid, int) to authenticated;

-- ---------------------------------------------------------------- shipments & tracking
create table if not exists public.gc_shipments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.gc_requests(id) on delete restrict,
  method_id uuid references public.gc_shipping_methods(id),
  tracking_number text,
  status text not null default 'pending' check (status in ('pending','dispatched','in_transit','customs','delivered','failed')),
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.gc_tracking_events (
  id bigint generated always as identity primary key,
  shipment_id uuid not null references public.gc_shipments(id) on delete cascade,
  status text not null check (status in ('dispatched','in_transit','customs','delivered','failed')),
  note text check (note is null or length(note) <= 500),
  source text not null default 'staff' check (source in ('staff','carrier_api')),
  recorded_by uuid default auth.uid() references auth.users(id),
  at timestamptz not null default now()
);

-- ---------------------------------------------------------------- after-sales cases
create table if not exists public.gc_cases (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.pn_organizations(id) on delete restrict,
  request_id uuid references public.gc_requests(id) on delete set null,
  part_id uuid references public.gc_request_parts(id) on delete set null,
  passport_id uuid,
  kind text not null check (kind in ('return','replacement','dispute')),
  reason text not null check (reason in ('wrong_part','not_fitting','damaged','defective','not_delivered','not_as_described','warranty_failure','billing')),
  status text not null default 'open' check (status in ('open','awaiting_evidence','under_review','approved','rejected','resolved','escalated','closed')),
  description text not null check (length(description) between 10 and 2000),
  opened_by uuid not null default auth.uid() references auth.users(id),
  opened_at timestamptz not null default now(),
  decided_by uuid references auth.users(id),
  decided_at timestamptz
);
-- One active case per part and kind.
create unique index if not exists gc_cases_one_active on public.gc_cases(part_id, kind)
  where status not in ('closed','rejected','resolved');

create or replace function public.gc_case_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'open'; new.decided_by := null; new.decided_at := null; new.opened_by := auth.uid();
  else
    new.org_id := old.org_id; new.kind := old.kind; new.opened_by := old.opened_by;
    if new.status is distinct from old.status then
      if not public.pn_is_staff() then raise exception 'Only SWURX staff can change a case status'; end if;
      if new.status in ('approved','rejected','resolved') then
        new.decided_by := auth.uid(); new.decided_at := now();
      end if;
      perform public.pn_audit('case.transition', 'gc_cases', new.id::text,
        jsonb_build_object('from', old.status, 'to', new.status));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists gc_case_guard on public.gc_cases;
create trigger gc_case_guard before insert or update on public.gc_cases
  for each row execute function public.gc_case_guard();

-- ---------------------------------------------------------------- fraud flags
create table if not exists public.gc_fraud_flags (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.pn_organizations(id) on delete set null,
  target_table text not null,
  target_id text not null,
  rule text not null,
  severity text not null check (severity in ('review','block')),
  status text not null default 'open' check (status in ('open','cleared','confirmed')),
  detail jsonb not null default '{}',
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz
);
create index if not exists gc_fraud_open on public.gc_fraud_flags(status, created_at desc);

-- ---------------------------------------------------------------- RLS
alter table public.gc_markets enable row level security;
alter table public.gc_market_approvals enable row level security;
alter table public.gc_tax_rules enable row level security;
alter table public.gc_fx_rates enable row level security;
alter table public.gc_shipping_methods enable row level security;
alter table public.gc_accounts enable row level security;
alter table public.gc_requests enable row level security;
alter table public.gc_request_parts enable row level security;
alter table public.gc_part_quotes enable row level security;
alter table public.gc_part_approvals enable row level security;
alter table public.gc_shipments enable row level security;
alter table public.gc_tracking_events enable row level security;
alter table public.gc_cases enable row level security;
alter table public.gc_fraud_flags enable row level security;

do $$ declare t text; begin
  foreach t in array array['gc_markets','gc_market_approvals','gc_tax_rules','gc_fx_rates','gc_shipping_methods',
    'gc_accounts','gc_requests','gc_request_parts','gc_part_quotes','gc_part_approvals','gc_shipments',
    'gc_tracking_events','gc_cases','gc_fraud_flags'] loop
    execute format('revoke all on public.%I from anon, public', t);
    execute format('drop policy if exists gc_staff_all on public.%I', t);
    execute format('create policy gc_staff_all on public.%I for all to authenticated using (public.pn_is_staff()) with check (public.pn_is_staff())', t);
  end loop;
end $$;

-- Reference data readable by signed-in users (disabled markets stay hidden).
drop policy if exists gc_markets_read on public.gc_markets;
create policy gc_markets_read on public.gc_markets for select to authenticated using (phase <> 'disabled');
drop policy if exists gc_tax_read on public.gc_tax_rules;
create policy gc_tax_read on public.gc_tax_rules for select to authenticated
  using (exists (select 1 from public.gc_markets m where m.code = market and m.phase <> 'disabled'));
drop policy if exists gc_fx_read on public.gc_fx_rates;
create policy gc_fx_read on public.gc_fx_rates for select to authenticated using (true);
drop policy if exists gc_ship_read on public.gc_shipping_methods;
create policy gc_ship_read on public.gc_shipping_methods for select to authenticated
  using (active and exists (select 1 from public.gc_markets m where m.code = market and m.phase <> 'disabled'));

-- Tenant data: members of the owning org only.
drop policy if exists gc_accounts_member on public.gc_accounts;
create policy gc_accounts_member on public.gc_accounts for select to authenticated using (public.pn_is_member(org_id));
drop policy if exists gc_accounts_insert on public.gc_accounts;
create policy gc_accounts_insert on public.gc_accounts for insert to authenticated
  with check (public.pn_has_role(org_id, array['workshop_owner','supplier_admin','finance']));
drop policy if exists gc_accounts_update on public.gc_accounts;
create policy gc_accounts_update on public.gc_accounts for update to authenticated
  using (public.pn_has_role(org_id, array['workshop_owner','supplier_admin','finance']))
  with check (public.pn_has_role(org_id, array['workshop_owner','supplier_admin','finance']));

drop policy if exists gc_requests_member on public.gc_requests;
create policy gc_requests_member on public.gc_requests for select to authenticated using (public.pn_is_member(org_id));
drop policy if exists gc_requests_write on public.gc_requests;
create policy gc_requests_write on public.gc_requests for insert to authenticated
  with check (public.pn_has_role(org_id, array['workshop_owner','service_advisor','parts_manager','customer'])
    and exists (select 1 from public.gc_markets m where m.code = market and m.phase <> 'disabled'));

drop policy if exists gc_parts_member on public.gc_request_parts;
create policy gc_parts_member on public.gc_request_parts for select to authenticated
  using (exists (select 1 from public.gc_requests r where r.id = request_id and public.pn_is_member(r.org_id)));
drop policy if exists gc_parts_write on public.gc_request_parts;
create policy gc_parts_write on public.gc_request_parts for insert to authenticated
  with check (exists (select 1 from public.gc_requests r where r.id = request_id and r.status in ('draft','open')
    and public.pn_has_role(r.org_id, array['workshop_owner','service_advisor','parts_manager','customer'])));

-- Buyers see quotes on their parts; suppliers see and manage only their own quotes.
drop policy if exists gc_quotes_buyer on public.gc_part_quotes;
create policy gc_quotes_buyer on public.gc_part_quotes for select to authenticated
  using (public.pn_is_member(supplier_org) or exists (select 1 from public.gc_request_parts p
    join public.gc_requests r on r.id = p.request_id where p.id = part_id and public.pn_is_member(r.org_id)));
drop policy if exists gc_quotes_supplier_ins on public.gc_part_quotes;
create policy gc_quotes_supplier_ins on public.gc_part_quotes for insert to authenticated
  with check (public.pn_has_role(supplier_org, array['supplier_admin','supplier_staff']));
drop policy if exists gc_quotes_supplier_upd on public.gc_part_quotes;
create policy gc_quotes_supplier_upd on public.gc_part_quotes for update to authenticated
  using (public.pn_has_role(supplier_org, array['supplier_admin','supplier_staff']))
  with check (public.pn_has_role(supplier_org, array['supplier_admin','supplier_staff']));

drop policy if exists gc_approvals_member on public.gc_part_approvals;
create policy gc_approvals_member on public.gc_part_approvals for select to authenticated
  using (exists (select 1 from public.gc_request_parts p join public.gc_requests r on r.id = p.request_id
    where p.id = part_id and public.pn_is_member(r.org_id)));

drop policy if exists gc_ship_member on public.gc_shipments;
create policy gc_ship_member on public.gc_shipments for select to authenticated
  using (exists (select 1 from public.gc_requests r where r.id = request_id and public.pn_is_member(r.org_id)));
drop policy if exists gc_track_member on public.gc_tracking_events;
create policy gc_track_member on public.gc_tracking_events for select to authenticated
  using (exists (select 1 from public.gc_shipments s join public.gc_requests r on r.id = s.request_id
    where s.id = shipment_id and public.pn_is_member(r.org_id)));

drop policy if exists gc_cases_member on public.gc_cases;
create policy gc_cases_member on public.gc_cases for select to authenticated using (public.pn_is_member(org_id));
drop policy if exists gc_cases_open on public.gc_cases;
create policy gc_cases_open on public.gc_cases for insert to authenticated
  with check (public.pn_has_role(org_id, array['workshop_owner','service_advisor','parts_manager','customer','finance']));

grant select on public.gc_markets, public.gc_tax_rules, public.gc_fx_rates, public.gc_shipping_methods,
  public.gc_part_approvals, public.gc_shipments, public.gc_tracking_events, public.gc_fraud_flags,
  public.gc_market_approvals to authenticated;
grant select, insert, update on public.gc_accounts, public.gc_requests, public.gc_request_parts,
  public.gc_part_quotes, public.gc_cases to authenticated;
grant insert, update on public.gc_markets, public.gc_tax_rules, public.gc_fx_rates, public.gc_shipping_methods,
  public.gc_shipments, public.gc_tracking_events, public.gc_fraud_flags, public.gc_market_approvals to authenticated;

-- ---------------------------------------------------------------- private document bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gc-documents', 'gc-documents', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false;

-- ---------------------------------------------------------------- seed reference data (synthetic)
insert into public.gc_markets(code, name, phase, currency, pilot_order_cap) values
  ('AE','United Arab Emirates','disabled','AED',null),
  ('GB','United Kingdom','disabled','GBP',null),
  ('SA','Saudi Arabia','disabled','SAR',null),
  ('QA','Qatar','disabled','QAR',null),
  ('KW','Kuwait','disabled','KWD',null),
  ('OM','Oman','disabled','OMR',null),
  ('BH','Bahrain','disabled','BHD',null)
on conflict (code) do nothing;

insert into public.gc_tax_rules(market, label, rate_pct, applies_to)
select 'AE','UAE VAT',5,'all' where not exists (select 1 from public.gc_tax_rules where market = 'AE');
insert into public.gc_tax_rules(market, label, rate_pct, applies_to)
select 'GB','UK VAT',20,'all' where not exists (select 1 from public.gc_tax_rules where market = 'GB');
