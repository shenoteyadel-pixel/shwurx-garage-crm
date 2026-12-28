-- 096: Live marketplace tables (multi-line RFQs, per-line quotes, orders,
-- inventory, supplier coverage, registrations) with RLS on every table.
-- Builds on 093 (pn_organizations, pn_memberships, pn_suppliers, helpers).
-- Purely additive. Rollback: 096_market_live_rollback.sql

begin;

-- Synthetic (staging/test) rows are marked so they can be found and deleted.
alter table public.pn_organizations add column if not exists is_synthetic boolean not null default false;
alter table public.pn_organizations add column if not exists country text check (country is null or country ~ '^[A-Z]{2}$');

-- ---------------------------------------------------------------- tables

create table public.pn_market_requests (
  id uuid primary key default gen_random_uuid(),
  buyer_org_id uuid not null references public.pn_organizations(id) on delete cascade,
  customer_org_id uuid references public.pn_organizations(id) on delete set null,
  created_by uuid not null references auth.users(id),
  job_card_id uuid,
  vin text check (vin is null or vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  make text not null check (length(make) between 1 and 60),
  model text not null check (length(model) between 1 and 80),
  model_year integer check (model_year is null or model_year between 1950 and 2100),
  engine text check (engine is null or length(engine) <= 80),
  country text not null default 'AE' check (country ~ '^[A-Z]{2}$'),
  currency text not null default 'AED' check (currency ~ '^[A-Z]{3}$'),
  delivery_city text check (delivery_city is null or length(delivery_city) <= 80),
  status text not null default 'open' check (status in ('open','partially_awarded','awarded','cancelled')),
  closes_at timestamptz not null,
  idempotency_key text not null check (length(idempotency_key) between 8 and 100),
  created_at timestamptz not null default now(),
  unique (buyer_org_id, idempotency_key)
);
create index on public.pn_market_requests (buyer_org_id, created_at desc);
create index on public.pn_market_requests (customer_org_id);

create table public.pn_market_request_lines (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.pn_market_requests(id) on delete cascade,
  position integer not null check (position between 1 and 50),
  description text not null check (length(description) between 2 and 300),
  oem_number text check (oem_number is null or length(oem_number) <= 60),
  quantity integer not null check (quantity between 1 and 100),
  qualities text[] not null default '{}',
  notes text not null default '' check (length(notes) <= 1000),
  awarded_quote_id uuid,
  unique (request_id, position)
);

create table public.pn_market_matches (
  request_id uuid not null references public.pn_market_requests(id) on delete cascade,
  supplier_id uuid not null references public.pn_suppliers(id) on delete cascade,
  reasons text[] not null default '{}',
  notified_at timestamptz not null default now(),
  declined_at timestamptz,
  primary key (request_id, supplier_id)
);
create index on public.pn_market_matches (supplier_id);

create table public.pn_market_quotes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.pn_market_requests(id) on delete cascade,
  line_id uuid not null references public.pn_market_request_lines(id) on delete cascade,
  supplier_id uuid not null references public.pn_suppliers(id) on delete cascade,
  part_number text not null check (length(part_number) between 1 and 60),
  brand text not null check (length(brand) between 1 and 60),
  quality text not null check (quality in ('genuine','oem_supplier','aftermarket','used','refurbished')),
  unit_price numeric(12,2) not null check (unit_price >= 0 and unit_price <= 10000000),
  quantity integer not null check (quantity between 1 and 100),
  delivery_fee numeric(12,2) not null default 0 check (delivery_fee >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  warranty_months integer not null default 0 check (warranty_months between 0 and 120),
  availability text not null check (availability in ('in_stock','to_order','backorder')),
  lead_time_days integer not null check (lead_time_days between 0 and 365),
  inventory_item_id uuid,
  notes text not null default '' check (length(notes) <= 1000),
  status text not null default 'active' check (status in ('active','withdrawn','accepted','not_selected','expired')),
  valid_until timestamptz not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (line_id, supplier_id)
);
create index on public.pn_market_quotes (request_id);
create index on public.pn_market_quotes (supplier_id);

alter table public.pn_market_request_lines
  add constraint pn_market_request_lines_awarded_fk foreign key (awarded_quote_id) references public.pn_market_quotes(id) on delete set null;

create table public.pn_market_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text not null unique,
  request_id uuid not null references public.pn_market_requests(id) on delete restrict,
  buyer_org_id uuid not null references public.pn_organizations(id) on delete restrict,
  customer_org_id uuid references public.pn_organizations(id) on delete set null,
  supplier_id uuid not null references public.pn_suppliers(id) on delete restrict,
  job_card_id uuid,
  vin text,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  subtotal numeric(12,2) not null check (subtotal >= 0),
  delivery_fee numeric(12,2) not null default 0 check (delivery_fee >= 0),
  vat numeric(12,2) not null default 0 check (vat >= 0),
  total numeric(12,2) not null check (total >= 0),
  commission numeric(12,2) not null default 0 check (commission >= 0),
  commission_pct numeric(5,2) not null default 0 check (commission_pct between 0 and 50),
  status text not null check (status in ('pending_customer_approval','placed','confirmed','shipped','delivered','completed','declined','cancelled')),
  shipment jsonb,
  invoice jsonb,
  receipt jsonb,
  estimated_delivery_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now()
);
create index on public.pn_market_orders (buyer_org_id, created_at desc);
create index on public.pn_market_orders (supplier_id, created_at desc);
create index on public.pn_market_orders (customer_org_id);

create table public.pn_market_order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.pn_market_orders(id) on delete cascade,
  quote_id uuid not null references public.pn_market_quotes(id) on delete restrict,
  line_id uuid not null references public.pn_market_request_lines(id) on delete restrict,
  description text not null,
  part_number text not null,
  brand text not null,
  quality text not null,
  quantity integer not null check (quantity between 1 and 100),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  warranty_months integer not null default 0,
  inventory_item_id uuid,
  passport_id uuid references public.pn_passports(id) on delete set null
);
create index on public.pn_market_order_lines (order_id);

create table public.pn_market_order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.pn_market_orders(id) on delete cascade,
  actor uuid,
  kind text not null,
  note text not null default '' check (length(note) <= 2000),
  at timestamptz not null default now()
);
create index on public.pn_market_order_events (order_id, at);

create table public.pn_market_inventory (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.pn_suppliers(id) on delete cascade,
  part_number text not null check (length(part_number) between 1 and 60),
  brand text not null check (length(brand) between 1 and 60),
  description text not null check (length(description) between 2 and 300),
  quality text not null check (quality in ('genuine','oem_supplier','aftermarket','used','refurbished')),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  currency text not null default 'AED' check (currency ~ '^[A-Z]{3}$'),
  quantity integer not null default 0 check (quantity >= 0),
  reserved integer not null default 0 check (reserved >= 0 and reserved <= quantity),
  warranty_months integer not null default 0 check (warranty_months between 0 and 120),
  lead_time_days integer not null default 0 check (lead_time_days between 0 and 365),
  makes text[] not null default '{}',
  updated_at timestamptz not null default now(),
  unique (supplier_id, part_number, brand, quality)
);

-- Where a supplier delivers and how long it takes. Basis for delivery estimates.
create table public.pn_supplier_coverage (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.pn_suppliers(id) on delete cascade,
  country text not null check (country ~ '^[A-Z]{2}$'),
  city text check (city is null or length(city) <= 80),
  min_days integer not null check (min_days between 0 and 120),
  max_days integer not null check (max_days between 0 and 120 and max_days >= min_days),
  delivery_fee numeric(12,2) check (delivery_fee is null or delivery_fee >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  unique nulls not distinct (supplier_id, country, city)
);
create index on public.pn_supplier_coverage (country, city);

create table public.pn_market_registrations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('customer','garage','supplier','distributor')),
  business_name text not null check (length(business_name) between 2 and 200),
  contact_name text not null check (length(contact_name) between 2 and 120),
  email text not null check (length(email) between 5 and 254),
  phone text not null check (length(phone) between 6 and 30),
  country text not null default 'AE' check (country ~ '^[A-Z]{2}$'),
  city text not null check (length(city) between 2 and 80),
  trade_licence text check (trade_licence is null or length(trade_licence) <= 60),
  licence_expiry date,
  brands text[] not null default '{}',
  licence_document jsonb,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  submitted_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  decision_note text,
  org_id uuid references public.pn_organizations(id) on delete set null,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.pn_market_registrations (status, created_at desc);

-- ---------------------------------------------------------------- helpers

create or replace function public.pn_is_supplier_member(p_supplier uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pn_suppliers s
    join public.pn_memberships m on m.org_id = s.org_id and m.user_id = auth.uid()
    where s.id = p_supplier)
$$;

create or replace function public.pn_can_see_request(p_request uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.pn_is_staff() or exists (
    select 1 from public.pn_market_requests r
    where r.id = p_request and (
      public.pn_is_member(r.buyer_org_id)
      or (r.customer_org_id is not null and public.pn_is_member(r.customer_org_id))
      or exists (select 1 from public.pn_market_matches mm
                 where mm.request_id = r.id and mm.declined_at is null
                   and public.pn_is_supplier_member(mm.supplier_id))))
$$;

create or replace function public.pn_is_request_buyer(p_request uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.pn_market_requests r
                 where r.id = p_request and (public.pn_is_member(r.buyer_org_id)
                   or (r.customer_org_id is not null and public.pn_is_member(r.customer_org_id))))
$$;

create or replace function public.pn_can_see_order(p_order uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.pn_is_staff() or exists (
    select 1 from public.pn_market_orders o
    where o.id = p_order and (
      public.pn_is_member(o.buyer_org_id)
      or (o.customer_org_id is not null and public.pn_is_member(o.customer_org_id))
      or public.pn_is_supplier_member(o.supplier_id)))
$$;

revoke all on function public.pn_is_supplier_member(uuid), public.pn_can_see_request(uuid),
  public.pn_is_request_buyer(uuid), public.pn_can_see_order(uuid) from public, anon;
grant execute on function public.pn_is_supplier_member(uuid), public.pn_can_see_request(uuid),
  public.pn_is_request_buyer(uuid), public.pn_can_see_order(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------- RLS

alter table public.pn_market_requests enable row level security;
alter table public.pn_market_request_lines enable row level security;
alter table public.pn_market_matches enable row level security;
alter table public.pn_market_quotes enable row level security;
alter table public.pn_market_orders enable row level security;
alter table public.pn_market_order_lines enable row level security;
alter table public.pn_market_order_events enable row level security;
alter table public.pn_market_inventory enable row level security;
alter table public.pn_supplier_coverage enable row level security;
alter table public.pn_market_registrations enable row level security;

revoke all on public.pn_market_requests, public.pn_market_request_lines, public.pn_market_matches,
  public.pn_market_quotes, public.pn_market_orders, public.pn_market_order_lines,
  public.pn_market_order_events, public.pn_market_inventory, public.pn_supplier_coverage,
  public.pn_market_registrations from anon, authenticated;

-- Signed-in users can read what RLS allows. Multi-table state changes
-- (awarding quotes, order transitions) run on the server after the app's
-- authorisation check, so clients get no direct UPDATE on those tables.
grant select on public.pn_market_requests, public.pn_market_request_lines, public.pn_market_matches,
  public.pn_market_quotes, public.pn_market_orders, public.pn_market_order_lines,
  public.pn_market_order_events, public.pn_market_inventory, public.pn_supplier_coverage
  to authenticated;
grant insert on public.pn_market_requests, public.pn_market_request_lines, public.pn_market_quotes,
  public.pn_market_inventory, public.pn_supplier_coverage to authenticated;
grant update (status, updated_at) on public.pn_market_quotes to authenticated;
grant update (part_number, brand, description, quality, unit_price, currency, quantity,
  warranty_months, lead_time_days, makes, updated_at) on public.pn_market_inventory to authenticated;
grant update (min_days, max_days, delivery_fee, currency) on public.pn_supplier_coverage to authenticated;
grant delete on public.pn_market_inventory, public.pn_supplier_coverage to authenticated;

grant all on public.pn_market_requests, public.pn_market_request_lines, public.pn_market_matches,
  public.pn_market_quotes, public.pn_market_orders, public.pn_market_order_lines,
  public.pn_market_order_events, public.pn_market_inventory, public.pn_supplier_coverage,
  public.pn_market_registrations to service_role;

-- requests
create policy pn_mr_select on public.pn_market_requests for select to authenticated
  using (public.pn_can_see_request(id));
create policy pn_mr_insert on public.pn_market_requests for insert to authenticated
  with check (created_by = auth.uid() and status = 'open' and (
    public.pn_has_role(buyer_org_id, array['workshop_owner','service_advisor','parts_manager','customer'])));

-- lines
create policy pn_mrl_select on public.pn_market_request_lines for select to authenticated
  using (public.pn_can_see_request(request_id));
create policy pn_mrl_insert on public.pn_market_request_lines for insert to authenticated
  with check (awarded_quote_id is null and exists (
    select 1 from public.pn_market_requests r
    where r.id = request_id and r.created_by = auth.uid() and r.status = 'open'));

-- matches: buyer and staff see all; a supplier sees only its own row
create policy pn_mm_select on public.pn_market_matches for select to authenticated
  using (public.pn_is_staff() or public.pn_is_request_buyer(request_id) or public.pn_is_supplier_member(supplier_id));

-- quotes: a supplier never sees a competitor's quote
create policy pn_mq_select on public.pn_market_quotes for select to authenticated
  using (public.pn_is_staff() or public.pn_is_request_buyer(request_id) or public.pn_is_supplier_member(supplier_id));
create policy pn_mq_insert on public.pn_market_quotes for insert to authenticated
  with check (status = 'active' and version = 1 and exists (
    select 1 from public.pn_suppliers s
    join public.pn_market_matches mm on mm.supplier_id = s.id and mm.request_id = pn_market_quotes.request_id and mm.declined_at is null
    join public.pn_market_requests r on r.id = mm.request_id and r.status in ('open','partially_awarded') and r.closes_at > now()
    join public.pn_market_request_lines l on l.id = pn_market_quotes.line_id and l.request_id = r.id
    where s.id = pn_market_quotes.supplier_id and s.trade_licence_status = 'verified'
      and public.pn_has_role(s.org_id, array['supplier_admin','supplier_staff'])));
create policy pn_mq_withdraw on public.pn_market_quotes for update to authenticated
  using (status = 'active' and exists (select 1 from public.pn_suppliers s
    where s.id = supplier_id and public.pn_has_role(s.org_id, array['supplier_admin','supplier_staff'])))
  with check (status = 'withdrawn');

-- orders, lines, events: read-only for parties
create policy pn_mo_select on public.pn_market_orders for select to authenticated
  using (public.pn_can_see_order(id));
create policy pn_mol_select on public.pn_market_order_lines for select to authenticated
  using (public.pn_can_see_order(order_id));
create policy pn_moe_select on public.pn_market_order_events for select to authenticated
  using (public.pn_can_see_order(order_id));

-- inventory: private to the supplier and staff
create policy pn_mi_select on public.pn_market_inventory for select to authenticated
  using (public.pn_is_staff() or public.pn_is_supplier_member(supplier_id));
create policy pn_mi_write on public.pn_market_inventory for all to authenticated
  using (exists (select 1 from public.pn_suppliers s where s.id = supplier_id
    and public.pn_has_role(s.org_id, array['supplier_admin','supplier_staff'])))
  with check (exists (select 1 from public.pn_suppliers s where s.id = supplier_id
    and public.pn_has_role(s.org_id, array['supplier_admin','supplier_staff'])));
-- `reserved` has no client column grant: only the server changes it when orders are placed.

-- coverage: any signed-in user may read coverage of verified suppliers
create policy pn_sc_select on public.pn_supplier_coverage for select to authenticated
  using (public.pn_is_staff() or public.pn_is_supplier_member(supplier_id) or exists (
    select 1 from public.pn_suppliers s where s.id = supplier_id and s.trade_licence_status = 'verified'));
create policy pn_sc_write on public.pn_supplier_coverage for all to authenticated
  using (public.pn_is_staff() or exists (select 1 from public.pn_suppliers s where s.id = supplier_id
    and public.pn_has_role(s.org_id, array['supplier_admin'])))
  with check (public.pn_is_staff() or exists (select 1 from public.pn_suppliers s where s.id = supplier_id
    and public.pn_has_role(s.org_id, array['supplier_admin'])));

-- registrations: submitted through the server; only staff can read them.
create policy pn_reg_select on public.pn_market_registrations for select to authenticated
  using (public.pn_is_staff());

commit;
