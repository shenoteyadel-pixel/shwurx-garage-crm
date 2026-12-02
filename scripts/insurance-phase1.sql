-- Insurance Management Module — Phase 1 (foundation)
-- Additive only: new tables, no changes to existing columns or data.

create table if not exists public.insurance_companies (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null,
  short_name text,
  trn text,
  address text,
  phone text,
  email text,
  website text,
  payment_terms_days integer not null default 60,
  status text not null default 'active' check (status in ('active','inactive','prospect')),
  required_documents text[] not null default '{}',
  notes text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.insurance_contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.insurance_companies(id) on delete cascade,
  full_name text not null,
  contact_role text not null default 'other' check (contact_role in ('claims_manager','surveyor','accounts','coordinator','other')),
  phone text,
  email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists insurance_contacts_company_idx on public.insurance_contacts(company_id);

create table if not exists public.insurance_contracts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.insurance_companies(id) on delete cascade,
  version_label text not null,
  effective_from date not null,
  effective_to date,
  labour_rate numeric(12,2) not null default 0,
  paint_rate numeric(12,2) not null default 0,
  parts_markup_pct numeric(6,2) not null default 0,
  discount_pct numeric(6,2) not null default 0,
  payment_terms_days integer,
  notes text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);
create index if not exists insurance_contracts_company_idx on public.insurance_contracts(company_id, effective_from desc);

create sequence if not exists public.insurance_claim_ref_seq start 1001;

create table if not exists public.insurance_claims (
  id uuid primary key default gen_random_uuid(),
  claim_ref text not null unique default ('INS-' || nextval('public.insurance_claim_ref_seq')),
  company_id uuid not null references public.insurance_companies(id),
  contract_id uuid references public.insurance_contracts(id),
  job_id uuid not null references public.jobs(id),
  customer_id uuid references public.customers(id),
  vehicle_id uuid references public.vehicles(id),
  claim_type text not null default 'comprehensive' check (claim_type in ('comprehensive','third_party')),
  claim_number text,
  policy_number text,
  police_report_number text,
  accident_date date,
  surveyor_contact_id uuid references public.insurance_contacts(id),
  coordinator_id uuid references public.profiles(id),
  customer_excess numeric(12,2) not null default 0 check (customer_excess >= 0),
  betterment numeric(12,2) not null default 0 check (betterment >= 0),
  coverage_notes text,
  approval_reference text,
  towing boolean not null default false,
  status text not null default 'vehicle_received' check (status in (
    'vehicle_received','damage_inspection','estimate_prepared','surveyor_inspection','awaiting_approval',
    'approved','parts_ordered','repair_in_progress','supplementary_approval','quality_control',
    'ready_for_delivery','delivered','invoiced','payment_pending','settled','closed',
    'rejected','cancelled','total_loss')),
  status_changed_at timestamptz not null default now(),
  status_reason text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists insurance_claims_company_idx on public.insurance_claims(company_id);
create index if not exists insurance_claims_job_idx on public.insurance_claims(job_id);
create index if not exists insurance_claims_status_idx on public.insurance_claims(status);
create unique index if not exists insurance_claims_company_claimno_uq
  on public.insurance_claims(company_id, claim_number) where claim_number is not null and claim_number <> '';

create table if not exists public.insurance_claim_events (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.insurance_claims(id) on delete cascade,
  event text not null,
  from_status text,
  to_status text,
  note text,
  actor_id uuid references public.profiles(id),
  actor_name text,
  created_at timestamptz not null default now()
);
create index if not exists insurance_claim_events_claim_idx on public.insurance_claim_events(claim_id, created_at);

create table if not exists public.insurance_estimates (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.insurance_claims(id) on delete cascade,
  version integer not null,
  kind text not null default 'original' check (kind in ('original','supplementary')),
  parent_id uuid references public.insurance_estimates(id),
  status text not null default 'draft' check (status in ('draft','submitted','approved','partially_approved','rejected','changes_requested')),
  notes text,
  submitted_at timestamptz,
  decided_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (claim_id, version)
);

create table if not exists public.insurance_estimate_items (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.insurance_estimates(id) on delete cascade,
  category text not null check (category in ('mechanical_labour','electrical_labour','body_repair','painting','diagnostics','programming','calibration','parts','external_service')),
  description text not null,
  part_type text check (part_type in ('oem','aftermarket','used','reconditioned')),
  quantity numeric(10,2) not null default 1 check (quantity > 0),
  labour_hours numeric(8,2) not null default 0 check (labour_hours >= 0),
  unit_price numeric(12,2) not null default 0 check (unit_price >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0),
  requested_amount numeric(12,2) not null default 0,
  approved_amount numeric(12,2) not null default 0,
  rejected_amount numeric(12,2) not null default 0,
  decision text not null default 'pending' check (decision in ('pending','approved','partial','rejected','changes_requested')),
  decision_note text,
  sort_order integer not null default 0
);
create index if not exists insurance_estimate_items_est_idx on public.insurance_estimate_items(estimate_id, sort_order);

-- Append-only approval record: who decided what, on which line, for how much.
create table if not exists public.insurance_approvals (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.insurance_estimates(id) on delete cascade,
  item_id uuid references public.insurance_estimate_items(id) on delete cascade,
  decision text not null check (decision in ('approved','partial','rejected','changes_requested')),
  requested_amount numeric(12,2),
  approved_amount numeric(12,2),
  note text,
  approval_reference text,
  surveyor_contact_id uuid references public.insurance_contacts(id),
  recorded_by uuid references public.profiles(id),
  recorded_name text,
  created_at timestamptz not null default now()
);
create index if not exists insurance_approvals_est_idx on public.insurance_approvals(estimate_id, created_at);

-- Immutability: approval log and event history can never be edited or deleted.
create or replace function public.insurance_block_mutation() returns trigger
language plpgsql as $$
begin
  raise exception 'Insurance approval and history records are immutable';
end $$;

drop trigger if exists insurance_approvals_immutable on public.insurance_approvals;
create trigger insurance_approvals_immutable before update or delete on public.insurance_approvals
  for each row execute function public.insurance_block_mutation();

drop trigger if exists insurance_claim_events_immutable on public.insurance_claim_events;
create trigger insurance_claim_events_immutable before update or delete on public.insurance_claim_events
  for each row execute function public.insurance_block_mutation();

-- Estimate lines are frozen once the estimate leaves draft, except for recording
-- the surveyor decision columns.
create or replace function public.insurance_guard_estimate_items() returns trigger
language plpgsql as $$
declare st text;
begin
  select status into st from public.insurance_estimates
   where id = coalesce(new.estimate_id, old.estimate_id);
  if st is null or st = 'draft' then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE'
     and new.category = old.category and new.description = old.description
     and new.quantity = old.quantity and new.unit_price = old.unit_price
     and new.labour_hours = old.labour_hours and new.discount = old.discount
     and new.requested_amount = old.requested_amount
     and coalesce(new.part_type,'') = coalesce(old.part_type,'') then
    return new;
  end if;
  raise exception 'Estimate % is %; lines can no longer be changed. Create a supplementary estimate.', coalesce(new.estimate_id, old.estimate_id), st;
end $$;

drop trigger if exists insurance_estimate_items_guard on public.insurance_estimate_items;
create trigger insurance_estimate_items_guard before insert or update or delete on public.insurance_estimate_items
  for each row execute function public.insurance_guard_estimate_items();

-- Row level security: staff with insurance permissions only.
alter table public.insurance_companies enable row level security;
alter table public.insurance_contacts enable row level security;
alter table public.insurance_contracts enable row level security;
alter table public.insurance_claims enable row level security;
alter table public.insurance_claim_events enable row level security;
alter table public.insurance_estimates enable row level security;
alter table public.insurance_estimate_items enable row level security;
alter table public.insurance_approvals enable row level security;

do $$
declare t text;
begin
  foreach t in array array['insurance_companies','insurance_contacts','insurance_contracts','insurance_claims',
                           'insurance_claim_events','insurance_estimates','insurance_estimate_items','insurance_approvals']
  loop
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('create policy %1$s_select on public.%1$s for select using (public.has_perm(''insurance.view''))', t);
    execute format('drop policy if exists %1$s_write on public.%1$s', t);
    execute format('create policy %1$s_write on public.%1$s for insert with check (public.has_perm(''insurance.manage'') or public.has_perm(''insurance.approve''))', t);
  end loop;
  foreach t in array array['insurance_companies','insurance_contacts','insurance_contracts','insurance_claims',
                           'insurance_estimates','insurance_estimate_items']
  loop
    execute format('drop policy if exists %1$s_update on public.%1$s', t);
    execute format('create policy %1$s_update on public.%1$s for update using (public.has_perm(''insurance.manage'') or public.has_perm(''insurance.approve''))', t);
  end loop;
  execute 'drop policy if exists insurance_estimate_items_delete on public.insurance_estimate_items';
  execute 'create policy insurance_estimate_items_delete on public.insurance_estimate_items for delete using (public.has_perm(''insurance.manage''))';
  execute 'drop policy if exists insurance_contacts_delete on public.insurance_contacts';
  execute 'create policy insurance_contacts_delete on public.insurance_contacts for delete using (public.has_perm(''insurance.manage''))';
end $$;

-- Default permissions (owner always has everything).
insert into public.role_permissions (role, permission, allowed)
select v.role, v.permission, true
from (values
  ('general_manager','insurance.view'),('general_manager','insurance.manage'),('general_manager','insurance.approve'),
  ('workshop_manager','insurance.view'),
  ('service_advisor','insurance.view'),('service_advisor','insurance.manage'),
  ('finance','insurance.view')
) as v(role, permission)
where not exists (
  select 1 from public.role_permissions rp where rp.role = v.role and rp.permission = v.permission
);
