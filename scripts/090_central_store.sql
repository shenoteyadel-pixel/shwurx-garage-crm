-- 090: Central store, reservations, store requests, Spare Parts Sales.
-- All stock changes go through the security-definer functions below, which lock
-- the inventory row (FOR UPDATE) so stock cannot be oversold or issued twice.

-- ---------------------------------------------------------------- columns
alter table public.inventory_items
  add column if not exists damaged_qty numeric not null default 0;
do $$ begin
  alter table public.inventory_items add constraint inventory_items_qty_nonneg check (quantity >= 0);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.inventory_items add constraint inventory_items_damaged_nonneg check (damaged_qty >= 0);
exception when duplicate_object then null; end $$;

alter table public.stock_movements
  add column if not exists balance_before numeric,
  add column if not exists balance_after numeric,
  add column if not exists source_department text,
  add column if not exists sales_order_id uuid,
  add column if not exists customer_id uuid references public.customers(id) on delete set null,
  add column if not exists customer_name text,
  add column if not exists store_request_id uuid,
  add column if not exists idempotency_key text;

alter table public.stock_movements drop constraint if exists stock_movements_kind_check;
alter table public.stock_movements add constraint stock_movements_kind_check
  check (kind = any (array['in','out','adjust','return_in','return_out','damage','transfer']));
do $$ begin
  alter table public.stock_movements add constraint stock_movements_dept_check
    check (source_department is null or source_department = any (array['workshop','parts_sales','purchasing','store']));
exception when duplicate_object then null; end $$;
create unique index if not exists stock_movements_idem_key on public.stock_movements(idempotency_key) where idempotency_key is not null;
create index if not exists stock_movements_item_created on public.stock_movements(item_id, created_at desc);

update public.stock_movements
   set source_department = case when job_id is not null then 'workshop' when kind = 'in' then 'purchasing' else 'store' end
 where source_department is null;

-- ---------------------------------------------------------------- sales orders
create table if not exists public.parts_sales_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null,
  customer_mobile text,
  salesperson_id uuid references auth.users(id) on delete set null,
  status text not null default 'draft'
    check (status in ('draft','confirmed','reserved','issued','invoiced','cancelled','returned')),
  subtotal numeric not null default 0,
  discount numeric not null default 0,
  vat_rate numeric not null default 5,
  vat_amount numeric not null default 0,
  total numeric not null default 0,
  invoice_id uuid references public.invoices(id) on delete set null,
  notes text,
  cancelled_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.parts_sales_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.parts_sales_orders(id) on delete cascade,
  item_id uuid not null references public.inventory_items(id),
  description text not null,
  quantity numeric not null check (quantity > 0),
  unit_price numeric not null check (unit_price >= 0),
  unit_cost numeric not null default 0,
  discount numeric not null default 0 check (discount >= 0),
  line_total numeric not null default 0,
  returned_qty numeric not null default 0,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists psoi_order on public.parts_sales_order_items(order_id);

-- ---------------------------------------------------------------- store requests
create table if not exists public.store_requests (
  id uuid primary key default gen_random_uuid(),
  request_number text not null unique,
  department text not null check (department in ('workshop','parts_sales','purchasing','store')),
  kind text not null check (kind in ('job_card','direct_sale','customer_order','transfer','return')),
  reference text,
  job_id uuid references public.jobs(id) on delete set null,
  sales_order_id uuid references public.parts_sales_orders(id) on delete set null,
  requested_by uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','preparing','issued','rejected','cancelled')),
  prepared_by uuid references auth.users(id) on delete set null,
  issued_by uuid references auth.users(id) on delete set null,
  issued_at timestamptz,
  reject_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists store_requests_status on public.store_requests(status, created_at desc);

create table if not exists public.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.inventory_items(id) on delete cascade,
  quantity numeric not null check (quantity > 0),
  issued_qty numeric not null default 0,
  source text not null check (source in ('job','sales_order','transfer')),
  job_id uuid references public.jobs(id) on delete set null,
  parts_request_id uuid references public.parts_requests(id) on delete set null,
  sales_order_id uuid references public.parts_sales_orders(id) on delete cascade,
  sales_order_item_id uuid references public.parts_sales_order_items(id) on delete cascade,
  store_request_id uuid references public.store_requests(id) on delete set null,
  status text not null default 'active' check (status in ('active','issued','released','expired')),
  expires_at timestamptz,
  reserved_by uuid references auth.users(id) on delete set null,
  release_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists stock_res_item_active on public.stock_reservations(item_id) where status = 'active';
create index if not exists stock_res_so on public.stock_reservations(sales_order_id);
create index if not exists stock_res_pr on public.stock_reservations(parts_request_id);

create table if not exists public.store_request_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.store_requests(id) on delete cascade,
  item_id uuid not null references public.inventory_items(id),
  reservation_id uuid references public.stock_reservations(id) on delete set null,
  parts_request_id uuid references public.parts_requests(id) on delete set null,
  sales_order_item_id uuid references public.parts_sales_order_items(id) on delete set null,
  quantity numeric not null check (quantity > 0),
  issued_qty numeric not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists sri_request on public.store_request_items(request_id);

do $$ begin
  alter table public.stock_movements add constraint stock_movements_so_fk
    foreign key (sales_order_id) references public.parts_sales_orders(id) on delete set null;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.stock_movements add constraint stock_movements_sr_fk
    foreign key (store_request_id) references public.store_requests(id) on delete set null;
exception when duplicate_object then null; end $$;

alter table public.purchase_orders
  add column if not exists sales_order_id uuid references public.parts_sales_orders(id) on delete set null;
alter table public.invoices
  add column if not exists department text not null default 'workshop',
  add column if not exists sales_order_id uuid references public.parts_sales_orders(id) on delete set null;
do $$ begin
  alter table public.invoices add constraint invoices_department_check check (department in ('workshop','parts_sales'));
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- RLS
alter table public.parts_sales_orders enable row level security;
alter table public.parts_sales_order_items enable row level security;
alter table public.store_requests enable row level security;
alter table public.store_request_items enable row level security;
alter table public.stock_reservations enable row level security;

drop policy if exists pso_select on public.parts_sales_orders;
create policy pso_select on public.parts_sales_orders for select using (public.has_perm('parts_sales.view') or public.has_perm('parts.manage'));
drop policy if exists pso_write on public.parts_sales_orders;
create policy pso_write on public.parts_sales_orders for all using (public.has_perm('parts_sales.manage')) with check (public.has_perm('parts_sales.manage'));

drop policy if exists psoi_select on public.parts_sales_order_items;
create policy psoi_select on public.parts_sales_order_items for select using (public.has_perm('parts_sales.view') or public.has_perm('parts.manage'));
drop policy if exists psoi_write on public.parts_sales_order_items;
create policy psoi_write on public.parts_sales_order_items for all using (public.has_perm('parts_sales.manage')) with check (public.has_perm('parts_sales.manage'));

-- Store requests and reservations are written only by the functions below.
drop policy if exists sr_select on public.store_requests;
create policy sr_select on public.store_requests for select using (public.has_perm('parts.view') or public.has_perm('parts_sales.view'));
drop policy if exists sri_select on public.store_request_items;
create policy sri_select on public.store_request_items for select using (public.has_perm('parts.view') or public.has_perm('parts_sales.view'));
drop policy if exists res_select on public.stock_reservations;
create policy res_select on public.stock_reservations for select using (public.has_perm('parts.view') or public.has_perm('parts_sales.view'));

-- Sales staff can read stock so they can sell it.
drop policy if exists inventory_select_sales on public.inventory_items;
create policy inventory_select_sales on public.inventory_items for select using (public.has_perm('parts_sales.view'));
drop policy if exists stock_select_sales on public.stock_movements;
create policy stock_select_sales on public.stock_movements for select using (public.has_perm('parts_sales.view'));

-- ---------------------------------------------------------------- role
insert into public.role_permissions(role, permission, allowed) values
  ('parts_sales','parts_sales.view',true),('parts_sales','parts_sales.manage',true),
  ('parts_sales','invoices.view',true),('parts_sales','invoices.create',true),
  ('parts_sales','customers.view',true),('parts_sales','customers.create',true),
  ('owner','parts_sales.view',true),('owner','parts_sales.manage',true),
  ('general_manager','parts_sales.view',true),('general_manager','parts_sales.manage',true),
  ('parts_manager','parts_sales.view',true),('parts_manager','parts_sales.manage',true),
  ('parts','parts_sales.view',true),('finance','parts_sales.view',true)
on conflict do nothing;

-- ---------------------------------------------------------------- view
create or replace view public.stock_levels with (security_invoker = true) as
select i.id, i.sku, i.crm_part_id, i.oem_part_number, i.supplier_part_number, i.name, i.brand,
       i.category, i.unit, i.location, i.cost_price, i.sale_price, i.reorder_level,
       i.quantity as physical,
       coalesce(r.reserved, 0) as reserved,
       greatest(i.quantity - coalesce(r.reserved, 0), 0) as available,
       coalesce(p.incoming, 0) as incoming,
       i.damaged_qty as damaged,
       round(i.quantity * coalesce(i.cost_price, 0), 2) as stock_value
  from public.inventory_items i
  left join (select item_id, sum(quantity - issued_qty) reserved from public.stock_reservations
              where status = 'active' group by item_id) r on r.item_id = i.id
  left join (select poi.item_id, sum(greatest(poi.quantity - coalesce(poi.received_qty,0), 0)) incoming
               from public.purchase_order_items poi join public.purchase_orders po on po.id = poi.po_id
              where po.status = 'ordered' and poi.item_id is not null group by poi.item_id) p on p.item_id = i.id
 where i.deleted_at is null;

-- ---------------------------------------------------------------- helpers
create or replace function public._stock_actor(p_actor uuid, p_perm text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  -- Signed-in callers must hold the permission. A null auth.uid() only happens
  -- through the service role (execute is revoked from anon below).
  if auth.uid() is not null then
    if not public.has_perm(p_perm) then raise exception 'FORBIDDEN: % required', p_perm using errcode = '42501'; end if;
    return auth.uid();
  end if;
  return p_actor;
end $$;

create or replace function public._stock_reserved(p_item uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(quantity - issued_qty), 0) from public.stock_reservations where item_id = p_item and status = 'active'
$$;

-- ---------------------------------------------------------------- reserve + request
-- p_lines: [{item_id, qty, parts_request_id?, sales_order_item_id?}]
create or replace function public.stock_reserve_request(
  p_department text, p_kind text, p_reference text, p_job uuid, p_sales_order uuid,
  p_lines jsonb, p_expires timestamptz, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_req uuid; l jsonb; v_item record; v_res uuid; v_qty numeric; v_avail numeric;
begin
  v_actor := public._stock_actor(p_actor, case when p_department = 'parts_sales' then 'parts_sales.manage' else 'parts.request' end);
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then raise exception 'NO_LINES'; end if;

  insert into public.store_requests(request_number, department, kind, reference, job_id, sales_order_id, requested_by)
  values (public.next_doc_number('SR','SR'), p_department, p_kind, p_reference, p_job, p_sales_order, v_actor)
  returning id into v_req;

  for l in select * from jsonb_array_elements(p_lines) order by value->>'item_id' loop
    v_qty := (l->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 then raise exception 'BAD_QTY'; end if;
    select id, name, quantity into v_item from public.inventory_items
      where id = (l->>'item_id')::uuid and deleted_at is null for update;
    if not found then raise exception 'ITEM_NOT_FOUND'; end if;
    v_avail := v_item.quantity - public._stock_reserved(v_item.id);
    if v_avail < v_qty then
      raise exception 'INSUFFICIENT_STOCK: % has % available, % requested', v_item.name, greatest(v_avail,0), v_qty;
    end if;
    insert into public.stock_reservations(item_id, quantity, source, job_id, parts_request_id, sales_order_id,
      sales_order_item_id, store_request_id, expires_at, reserved_by)
    values (v_item.id, v_qty, case when p_sales_order is not null then 'sales_order' when p_job is not null then 'job' else 'transfer' end,
      p_job, nullif(l->>'parts_request_id','')::uuid, p_sales_order, nullif(l->>'sales_order_item_id','')::uuid,
      v_req, p_expires, v_actor)
    returning id into v_res;
    insert into public.store_request_items(request_id, item_id, reservation_id, parts_request_id, sales_order_item_id, quantity)
    values (v_req, v_item.id, v_res, nullif(l->>'parts_request_id','')::uuid, nullif(l->>'sales_order_item_id','')::uuid, v_qty);
  end loop;
  return v_req;
end $$;

create or replace function public.stock_release(p_reservation uuid, p_reason text, p_actor uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; r record;
begin
  select * into r from public.stock_reservations where id = p_reservation for update;
  if not found then return; end if;
  v_actor := public._stock_actor(p_actor, case when r.source = 'sales_order' then 'parts_sales.manage' else 'parts.request' end);
  if r.status <> 'active' then return; end if;
  update public.stock_reservations
     set status = case when issued_qty > 0 then 'issued' else 'released' end,
         quantity = case when issued_qty > 0 then issued_qty else quantity end,
         release_reason = p_reason, updated_at = now()
   where id = p_reservation;
  update public.store_request_items set quantity = greatest(issued_qty, 0.0001)
   where reservation_id = p_reservation and issued_qty > 0;
  delete from public.store_request_items where reservation_id = p_reservation and issued_qty = 0;
  update public.store_requests sr set status = 'cancelled', updated_at = now()
   where sr.id = r.store_request_id and sr.status in ('pending','preparing')
     and not exists (select 1 from public.store_request_items i where i.request_id = sr.id);
  update public.store_requests sr set status = 'issued', updated_at = now()
   where sr.id = r.store_request_id and sr.status in ('pending','preparing')
     and exists (select 1 from public.store_request_items i where i.request_id = sr.id)
     and not exists (select 1 from public.store_request_items i where i.request_id = sr.id and i.issued_qty < i.quantity);
end $$;

-- ---------------------------------------------------------------- issue (scan)
create or replace function public.stock_issue(
  p_request_item uuid, p_qty numeric, p_code text, p_key text, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_existing uuid; ri record; rq record; it record; res record; v_mv uuid; v_code text;
begin
  v_actor := public._stock_actor(p_actor, 'parts.manage');
  if p_key is not null then
    select id into v_existing from public.stock_movements where idempotency_key = p_key;
    if found then return v_existing; end if;
  end if;
  if p_qty is null or p_qty <= 0 then raise exception 'BAD_QTY'; end if;

  select * into ri from public.store_request_items where id = p_request_item for update;
  if not found then raise exception 'REQUEST_LINE_NOT_FOUND'; end if;
  select * into rq from public.store_requests where id = ri.request_id for update;
  if rq.status not in ('pending','preparing') then raise exception 'REQUEST_CLOSED: %', rq.status; end if;
  if ri.issued_qty + p_qty > ri.quantity then
    raise exception 'TOO_MANY: % of % already issued', ri.issued_qty, ri.quantity;
  end if;

  select * into it from public.inventory_items where id = ri.item_id for update;
  if p_code is not null then
    v_code := upper(btrim(p_code));
    if v_code not in (upper(coalesce(it.sku,'')), upper(coalesce(it.oem_part_number,'')),
                      upper(coalesce(it.crm_part_id,'')), upper(coalesce(it.supplier_part_number,''))) or v_code = '' then
      raise exception 'WRONG_PART: scanned % does not match %', p_code, it.name;
    end if;
  end if;
  if it.quantity < p_qty then raise exception 'INSUFFICIENT_STOCK: % on hand', it.quantity; end if;

  if ri.reservation_id is not null then
    select * into res from public.stock_reservations where id = ri.reservation_id for update;
    if res.status <> 'active' then raise exception 'RESERVATION_%', upper(res.status); end if;
    update public.stock_reservations
       set issued_qty = issued_qty + p_qty,
           status = case when issued_qty + p_qty >= quantity then 'issued' else 'active' end,
           updated_at = now()
     where id = res.id;
  end if;

  update public.inventory_items set quantity = quantity - p_qty, updated_at = now() where id = it.id;
  insert into public.stock_movements(item_id, kind, quantity, unit_cost, reference, job_id, note, created_by,
    usage_type, balance_before, balance_after, source_department, sales_order_id, customer_id, customer_name,
    store_request_id, idempotency_key)
  select it.id, 'out', p_qty, it.cost_price, rq.request_number, rq.job_id, 'Issued by store', v_actor,
    case when rq.job_id is not null then 'car' else null end, it.quantity, it.quantity - p_qty, rq.department,
    rq.sales_order_id, so.customer_id, so.customer_name, rq.id, p_key
    from (select 1) x left join public.parts_sales_orders so on so.id = rq.sales_order_id
  returning id into v_mv;

  update public.store_request_items set issued_qty = issued_qty + p_qty where id = ri.id;
  if ri.parts_request_id is not null and ri.issued_qty + p_qty >= ri.quantity then
    update public.parts_requests set status = 'received', updated_at = now() where id = ri.parts_request_id;
  end if;

  if not exists (select 1 from public.store_request_items where request_id = rq.id and issued_qty < quantity) then
    update public.store_requests set status = 'issued', issued_by = v_actor, issued_at = now(), updated_at = now() where id = rq.id;
    if rq.sales_order_id is not null and not exists (
      select 1 from public.parts_sales_order_items li where li.order_id = rq.sales_order_id
         and li.quantity > coalesce((select sum(r2.issued_qty) from public.stock_reservations r2
                                      where r2.sales_order_item_id = li.id and r2.status in ('active','issued')), 0)) then
      update public.parts_sales_orders set status = 'issued', updated_at = now()
       where id = rq.sales_order_id and status in ('confirmed','reserved');
    end if;
  else
    update public.store_requests set status = 'preparing', prepared_by = coalesce(prepared_by, v_actor), updated_at = now() where id = rq.id;
  end if;
  return v_mv;
end $$;

create or replace function public.store_request_reject(p_request uuid, p_reason text, p_actor uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; r record;
begin
  v_actor := public._stock_actor(p_actor, 'parts.manage');
  update public.store_requests set status = 'rejected', reject_reason = p_reason, updated_at = now()
   where id = p_request and status in ('pending','preparing') and not exists
     (select 1 from public.store_request_items where request_id = p_request and issued_qty > 0);
  if not found then raise exception 'CANNOT_REJECT: already issued or closed'; end if;
  for r in select reservation_id from public.store_request_items where request_id = p_request and reservation_id is not null loop
    update public.stock_reservations set status = 'released', release_reason = 'Rejected by store: ' || coalesce(p_reason,''), updated_at = now()
     where id = r.reservation_id and status = 'active';
  end loop;
end $$;

-- ---------------------------------------------------------------- sales order reserve (confirm / after receive)
create or replace function public.sales_order_reserve(p_order uuid, p_expires timestamptz, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; so record; li record; it record; v_short numeric; v_take numeric; v_req uuid; v_res uuid; v_left boolean := false;
begin
  v_actor := public._stock_actor(p_actor, 'parts_sales.manage');
  select * into so from public.parts_sales_orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if so.status not in ('draft','confirmed','reserved') then raise exception 'ORDER_CLOSED: %', so.status; end if;

  for li in select * from public.parts_sales_order_items where order_id = p_order order by item_id loop
    select * into it from public.inventory_items where id = li.item_id for update;
    v_short := li.quantity - coalesce((select sum(case when status = 'active' then quantity else issued_qty end)
                 from public.stock_reservations where sales_order_item_id = li.id and status in ('active','issued')), 0);
    if v_short <= 0 then continue; end if;
    v_take := least(v_short, greatest(it.quantity - public._stock_reserved(it.id), 0));
    if v_take < v_short then v_left := true; end if;
    if v_take <= 0 then continue; end if;
    if v_req is null then
      insert into public.store_requests(request_number, department, kind, reference, sales_order_id, requested_by)
      values (public.next_doc_number('SR','SR'), 'parts_sales',
              case when so.status = 'draft' then 'direct_sale' else 'customer_order' end, so.order_number, p_order, v_actor)
      returning id into v_req;
    end if;
    insert into public.stock_reservations(item_id, quantity, source, sales_order_id, sales_order_item_id, store_request_id, expires_at, reserved_by)
    values (it.id, v_take, 'sales_order', p_order, li.id, v_req, p_expires, v_actor) returning id into v_res;
    insert into public.store_request_items(request_id, item_id, reservation_id, sales_order_item_id, quantity)
    values (v_req, it.id, v_res, li.id, v_take);
  end loop;

  update public.parts_sales_orders set status = case when v_left then 'confirmed' else 'reserved' end, updated_at = now()
   where id = p_order and status in ('draft','confirmed','reserved');
  return v_req;
end $$;

create or replace function public.sales_order_cancel(p_order uuid, p_reason text, p_actor uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; so record; r record;
begin
  v_actor := public._stock_actor(p_actor, 'parts_sales.manage');
  select * into so from public.parts_sales_orders where id = p_order for update;
  if so.status not in ('draft','confirmed','reserved') then raise exception 'CANNOT_CANCEL: %', so.status; end if;
  if exists (select 1 from public.stock_reservations where sales_order_id = p_order and issued_qty > 0) then
    raise exception 'CANNOT_CANCEL: parts already issued, use a return instead';
  end if;
  for r in select id from public.stock_reservations where sales_order_id = p_order and status = 'active' loop
    perform public.stock_release(r.id, 'Order cancelled', v_actor);
  end loop;
  update public.parts_sales_orders set status = 'cancelled', cancelled_reason = p_reason, updated_at = now() where id = p_order;
end $$;

-- ---------------------------------------------------------------- receive
create or replace function public.stock_receive(
  p_item uuid, p_qty numeric, p_unit_cost numeric, p_supplier uuid, p_po_item uuid,
  p_reference text, p_note text, p_key text, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_existing uuid; it record; poi record; v_mv uuid; v_so uuid; v_po uuid;
begin
  v_actor := public._stock_actor(p_actor, 'parts.manage');
  if p_key is not null then
    select id into v_existing from public.stock_movements where idempotency_key = p_key;
    if found then return v_existing; end if;
  end if;
  if p_qty is null or p_qty <= 0 then raise exception 'BAD_QTY'; end if;

  if p_po_item is not null then
    select * into poi from public.purchase_order_items where id = p_po_item for update;
    if coalesce(poi.received_qty,0) + p_qty > poi.quantity then
      raise exception 'OVER_RECEIVE: % of % already received', coalesce(poi.received_qty,0), poi.quantity;
    end if;
    update public.purchase_order_items set received_qty = coalesce(received_qty,0) + p_qty where id = p_po_item;
    v_po := poi.po_id;
    select sales_order_id, coalesce(p_supplier, supplier_id) into v_so, p_supplier from public.purchase_orders where id = v_po;
    if not exists (select 1 from public.purchase_order_items where po_id = v_po and coalesce(received_qty,0) < quantity) then
      update public.purchase_orders set status = 'received', updated_at = now() where id = v_po and status <> 'cancelled';
    end if;
  end if;

  select * into it from public.inventory_items where id = p_item for update;
  if not found then raise exception 'ITEM_NOT_FOUND'; end if;
  update public.inventory_items
     set quantity = quantity + p_qty,
         cost_price = case when coalesce(p_unit_cost,0) > 0 then p_unit_cost else cost_price end,
         updated_at = now()
   where id = it.id;
  insert into public.stock_movements(item_id, kind, quantity, unit_cost, reference, supplier_id, note, created_by,
    balance_before, balance_after, source_department, sales_order_id, idempotency_key)
  values (it.id, 'in', p_qty, coalesce(nullif(p_unit_cost,0), it.cost_price), p_reference, p_supplier, p_note, v_actor,
    it.quantity, it.quantity + p_qty, 'purchasing', v_so, p_key)
  returning id into v_mv;

  -- A closed sales order must not block receiving the goods.
  if v_so is not null and exists (select 1 from public.parts_sales_orders
                                   where id = v_so and status in ('draft','confirmed','reserved')) then
    perform public.sales_order_reserve(v_so, now() + interval '48 hours', v_actor);
  end if;
  return v_mv;
end $$;

-- ---------------------------------------------------------------- direct consume (non-store flows)
create or replace function public.stock_consume(
  p_item uuid, p_qty numeric, p_department text, p_job uuid, p_reference text,
  p_usage_type text, p_note text, p_key text, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_existing uuid; it record; v_avail numeric; v_mv uuid;
begin
  v_actor := public._stock_actor(p_actor, 'parts.manage');
  if p_key is not null then
    select id into v_existing from public.stock_movements where idempotency_key = p_key;
    if found then return v_existing; end if;
  end if;
  if p_qty is null or p_qty <= 0 then raise exception 'BAD_QTY'; end if;
  select * into it from public.inventory_items where id = p_item for update;
  if not found then raise exception 'ITEM_NOT_FOUND'; end if;
  v_avail := it.quantity - public._stock_reserved(it.id);
  if v_avail < p_qty then raise exception 'INSUFFICIENT_STOCK: % available', greatest(v_avail,0); end if;
  update public.inventory_items set quantity = quantity - p_qty, updated_at = now() where id = it.id;
  insert into public.stock_movements(item_id, kind, quantity, unit_cost, reference, job_id, note, created_by, usage_type,
    balance_before, balance_after, source_department, idempotency_key)
  values (it.id, 'out', p_qty, it.cost_price, p_reference, p_job, p_note, v_actor, p_usage_type,
    it.quantity, it.quantity - p_qty, coalesce(p_department, 'store'), p_key)
  returning id into v_mv;
  return v_mv;
end $$;

-- ---------------------------------------------------------------- returns
-- p_direction 'in' = customer/job returns part to store; 'out' = store returns to supplier.
create or replace function public.stock_return(
  p_item uuid, p_qty numeric, p_direction text, p_department text, p_sales_order uuid,
  p_sales_order_item uuid, p_job uuid, p_supplier uuid, p_to_damaged boolean, p_reason text,
  p_key text, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_existing uuid; it record; v_mv uuid; li record; so record; v_issued numeric;
begin
  v_actor := public._stock_actor(p_actor, case when p_department = 'parts_sales' then 'parts_sales.manage' else 'parts.manage' end);
  if p_key is not null then
    select id into v_existing from public.stock_movements where idempotency_key = p_key;
    if found then return v_existing; end if;
  end if;
  if p_qty is null or p_qty <= 0 then raise exception 'BAD_QTY'; end if;
  if p_direction not in ('in','out') then raise exception 'BAD_DIRECTION'; end if;

  if p_sales_order_item is not null then
    select * into li from public.parts_sales_order_items where id = p_sales_order_item for update;
    v_issued := coalesce((select sum(issued_qty) from public.stock_reservations where sales_order_item_id = li.id), 0);
    if li.returned_qty + p_qty > v_issued then
      raise exception 'OVER_RETURN: % issued, % already returned', v_issued, li.returned_qty;
    end if;
    update public.parts_sales_order_items set returned_qty = returned_qty + p_qty where id = li.id;
    select * into so from public.parts_sales_orders where id = li.order_id;
    p_sales_order := li.order_id;
  end if;

  select * into it from public.inventory_items where id = p_item for update;
  if not found then raise exception 'ITEM_NOT_FOUND'; end if;
  if p_direction = 'out' then
    if it.quantity - public._stock_reserved(it.id) < p_qty then raise exception 'INSUFFICIENT_STOCK'; end if;
    update public.inventory_items set quantity = quantity - p_qty, updated_at = now() where id = it.id;
  elsif coalesce(p_to_damaged, false) then
    update public.inventory_items set damaged_qty = damaged_qty + p_qty, updated_at = now() where id = it.id;
  else
    update public.inventory_items set quantity = quantity + p_qty, updated_at = now() where id = it.id;
  end if;

  insert into public.stock_movements(item_id, kind, quantity, unit_cost, reference, job_id, supplier_id, note, created_by,
    usage_type, balance_before, balance_after, source_department, sales_order_id, customer_id, customer_name, idempotency_key)
  values (it.id, case when p_direction = 'in' then 'return_in' else 'return_out' end, p_qty, it.cost_price,
    so.order_number, p_job, p_supplier, p_reason, v_actor, case when p_to_damaged then 'damaged' else 'returned' end,
    it.quantity,
    case when p_direction = 'out' then it.quantity - p_qty when coalesce(p_to_damaged,false) then it.quantity else it.quantity + p_qty end,
    coalesce(p_department,'store'), p_sales_order, so.customer_id, so.customer_name, p_key)
  returning id into v_mv;
  return v_mv;
end $$;

-- ---------------------------------------------------------------- damage / adjust / transfer
create or replace function public.stock_mark_damaged(p_item uuid, p_qty numeric, p_note text, p_key text, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_existing uuid; it record; v_mv uuid;
begin
  v_actor := public._stock_actor(p_actor, 'parts.manage');
  if p_key is not null then
    select id into v_existing from public.stock_movements where idempotency_key = p_key;
    if found then return v_existing; end if;
  end if;
  if p_qty is null or p_qty <= 0 then raise exception 'BAD_QTY'; end if;
  select * into it from public.inventory_items where id = p_item for update;
  if it.quantity - public._stock_reserved(it.id) < p_qty then raise exception 'INSUFFICIENT_STOCK: reserved parts cannot be marked damaged'; end if;
  update public.inventory_items set quantity = quantity - p_qty, damaged_qty = damaged_qty + p_qty, updated_at = now() where id = it.id;
  insert into public.stock_movements(item_id, kind, quantity, unit_cost, note, created_by, usage_type, balance_before, balance_after, source_department, idempotency_key)
  values (it.id, 'damage', p_qty, it.cost_price, p_note, v_actor, 'damaged', it.quantity, it.quantity - p_qty, 'store', p_key)
  returning id into v_mv;
  return v_mv;
end $$;

create or replace function public.stock_adjust(p_item uuid, p_new_qty numeric, p_note text, p_key text, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_existing uuid; it record; v_mv uuid; v_res numeric;
begin
  v_actor := public._stock_actor(p_actor, 'parts.manage');
  if p_key is not null then
    select id into v_existing from public.stock_movements where idempotency_key = p_key;
    if found then return v_existing; end if;
  end if;
  if p_new_qty is null or p_new_qty < 0 then raise exception 'BAD_QTY'; end if;
  select * into it from public.inventory_items where id = p_item for update;
  v_res := public._stock_reserved(it.id);
  if p_new_qty < v_res then raise exception 'BELOW_RESERVED: % reserved', v_res; end if;
  if p_new_qty = it.quantity then return null; end if;
  update public.inventory_items set quantity = p_new_qty, updated_at = now() where id = it.id;
  insert into public.stock_movements(item_id, kind, quantity, unit_cost, note, created_by, balance_before, balance_after, source_department, idempotency_key)
  values (it.id, 'adjust', p_new_qty - it.quantity, it.cost_price, p_note, v_actor, it.quantity, p_new_qty, 'store', p_key)
  returning id into v_mv;
  return v_mv;
end $$;

create or replace function public.stock_transfer(p_from uuid, p_to uuid, p_qty numeric, p_note text, p_key text, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_existing uuid; a record; b record; v_mv uuid;
begin
  v_actor := public._stock_actor(p_actor, 'parts.manage');
  if p_key is not null then
    select id into v_existing from public.stock_movements where idempotency_key = p_key;
    if found then return v_existing; end if;
  end if;
  if p_from = p_to then raise exception 'SAME_ITEM'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'BAD_QTY'; end if;
  perform 1 from public.inventory_items where id in (p_from, p_to) order by id for update;
  select * into a from public.inventory_items where id = p_from;
  select * into b from public.inventory_items where id = p_to;
  if a.id is null or b.id is null then raise exception 'ITEM_NOT_FOUND'; end if;
  if a.quantity - public._stock_reserved(a.id) < p_qty then raise exception 'INSUFFICIENT_STOCK'; end if;
  update public.inventory_items set quantity = quantity - p_qty, updated_at = now() where id = a.id;
  update public.inventory_items set quantity = quantity + p_qty, updated_at = now() where id = b.id;
  insert into public.stock_movements(item_id, kind, quantity, unit_cost, note, created_by, balance_before, balance_after, source_department, reference, idempotency_key)
  values (a.id, 'transfer', -p_qty, a.cost_price, p_note, v_actor, a.quantity, a.quantity - p_qty, 'store', 'To ' || coalesce(b.sku, b.name), p_key)
  returning id into v_mv;
  insert into public.stock_movements(item_id, kind, quantity, unit_cost, note, created_by, balance_before, balance_after, source_department, reference)
  values (b.id, 'transfer', p_qty, a.cost_price, p_note, v_actor, b.quantity, b.quantity + p_qty, 'store', 'From ' || coalesce(a.sku, a.name));
  return v_mv;
end $$;

-- ---------------------------------------------------------------- expiry (cron)
create or replace function public.stock_expire_reservations()
returns table(sales_order_id uuid, salesperson_id uuid, order_number text, expired_count int)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then raise exception 'FORBIDDEN'; end if;
  create temp table if not exists _expired(id uuid, sales_order_id uuid, store_request_id uuid) on commit drop;
  delete from _expired;
  with ex as (
    update public.stock_reservations r set status = 'expired', release_reason = 'Reservation expired', updated_at = now()
     where r.status = 'active' and r.source = 'sales_order' and r.expires_at is not null and r.expires_at < now()
       and r.issued_qty = 0
    returning r.id, r.sales_order_id, r.store_request_id)
  insert into _expired select * from ex;

  delete from public.store_request_items i using _expired e where i.reservation_id = e.id and i.issued_qty = 0;
  update public.store_requests s set status = 'cancelled', updated_at = now()
   where s.id in (select store_request_id from _expired) and s.status in ('pending','preparing')
     and not exists (select 1 from public.store_request_items x where x.request_id = s.id);

  return query
  select so.id, so.salesperson_id, so.order_number, count(*)::int
    from _expired e join public.parts_sales_orders so on so.id = e.sales_order_id
   group by so.id, so.salesperson_id, so.order_number;

  update public.parts_sales_orders o set status = 'confirmed', updated_at = now()
   where o.status = 'reserved' and exists (select 1 from public.stock_reservations r where r.sales_order_id = o.id and r.status = 'expired')
     and not exists (select 1 from public.stock_reservations r where r.sales_order_id = o.id and r.status = 'active');
end $$;

-- ---------------------------------------------------------------- grants
do $$ declare f text; begin
  foreach f in array array[
    'public._stock_actor(uuid,text)','public._stock_reserved(uuid)',
    'public.stock_reserve_request(text,text,text,uuid,uuid,jsonb,timestamptz,uuid)',
    'public.stock_release(uuid,text,uuid)','public.stock_issue(uuid,numeric,text,text,uuid)',
    'public.store_request_reject(uuid,text,uuid)','public.sales_order_reserve(uuid,timestamptz,uuid)',
    'public.sales_order_cancel(uuid,text,uuid)',
    'public.stock_receive(uuid,numeric,numeric,uuid,uuid,text,text,text,uuid)',
    'public.stock_consume(uuid,numeric,text,uuid,text,text,text,text,uuid)',
    'public.stock_return(uuid,numeric,text,text,uuid,uuid,uuid,uuid,boolean,text,text,uuid)',
    'public.stock_mark_damaged(uuid,numeric,text,text,uuid)','public.stock_adjust(uuid,numeric,text,text,uuid)',
    'public.stock_transfer(uuid,uuid,numeric,text,text,uuid)','public.stock_expire_reservations()']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
revoke execute on function public.stock_expire_reservations() from authenticated;
