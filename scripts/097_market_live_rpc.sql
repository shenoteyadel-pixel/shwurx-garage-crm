-- 097: Live marketplace core flow (request -> quote -> accept -> order).
-- Every multi-row write runs inside one SECURITY DEFINER function that checks
-- the caller's membership with auth.uid(), so the app never needs the service key.

create or replace function public.pn_vat_pct(p_country text) returns numeric
language sql immutable set search_path = '' as $$
  select case p_country when 'AE' then 5 when 'SA' then 15 when 'OM' then 5 when 'BH' then 10 else 0 end::numeric
$$;

-- ── Create request + match suppliers ─────────────────────────────────────────
create or replace function public.pn_market_create_request(
  p_buyer_org uuid, p_customer_org uuid, p_vin text, p_make text, p_model text, p_year int,
  p_engine text, p_country text, p_city text, p_lines jsonb, p_idem text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; v_reused boolean := false; v_line jsonb; v_pos int := 0; v_currency text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not public.pn_has_role(p_buyer_org, array['workshop_owner','service_advisor','parts_manager','customer']) then
    raise exception 'not_allowed';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 20 then
    raise exception 'invalid_lines';
  end if;
  if p_customer_org is not null and not exists (select 1 from public.pn_organizations where id = p_customer_org and type = 'customer') then
    raise exception 'invalid_customer';
  end if;

  select id into v_id from public.pn_market_requests where buyer_org_id = p_buyer_org and idempotency_key = p_idem;
  if v_id is not null then return jsonb_build_object('id', v_id, 'reused', true); end if;

  v_currency := case coalesce(p_country,'AE') when 'SA' then 'SAR' when 'OM' then 'OMR' when 'BH' then 'BHD' when 'QA' then 'QAR' when 'KW' then 'KWD' else 'AED' end;

  insert into public.pn_market_requests (buyer_org_id, customer_org_id, created_by, vin, make, model, model_year, engine, country, currency, delivery_city, closes_at, idempotency_key)
  values (p_buyer_org, p_customer_org, auth.uid(), nullif(upper(p_vin),''), p_make, p_model, p_year, nullif(p_engine,''), coalesce(p_country,'AE'), v_currency, nullif(p_city,''), now() + interval '48 hours', p_idem)
  returning id into v_id;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_pos := v_pos + 1;
    insert into public.pn_market_request_lines (request_id, position, description, oem_number, quantity, qualities, notes)
    values (v_id, v_pos, v_line->>'description', nullif(upper(replace(v_line->>'oemNumber',' ','')),''),
            (v_line->>'quantity')::int,
            coalesce(array(select jsonb_array_elements_text(v_line->'qualities')), '{}'),
            coalesce(v_line->>'notes',''));
  end loop;

  -- Match verified suppliers that deliver to the request country.
  insert into public.pn_market_matches (request_id, supplier_id, reasons)
  select v_id, s.id,
    array_remove(array[
      'Delivers to ' || coalesce(p_country,'AE'),
      case when exists (select 1 from public.pn_market_inventory i where i.supplier_id = s.id and lower(p_make) = any (select lower(m) from unnest(i.makes) m)) then 'Stocks ' || p_make end,
      case when exists (select 1 from public.pn_market_inventory i join public.pn_market_request_lines l on l.request_id = v_id and l.oem_number = upper(i.part_number) where i.supplier_id = s.id and i.quantity > i.reserved) then 'Has a requested part number in stock' end
    ], null)
  from public.pn_suppliers s
  where s.trade_licence_status = 'verified'
    and s.org_id <> p_buyer_org
    and exists (select 1 from public.pn_supplier_coverage c where c.supplier_id = s.id and c.country = coalesce(p_country,'AE'));

  return jsonb_build_object('id', v_id, 'reused', v_reused);
end $$;

-- ── Cancel request (buyer, before any order) ────────────────────────────────
create or replace function public.pn_market_cancel_request(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.pn_market_requests;
begin
  select * into r from public.pn_market_requests where id = p_request for update;
  if r.id is null or not public.pn_has_role(r.buyer_org_id, array['workshop_owner','service_advisor','parts_manager','customer']) then raise exception 'not_found'; end if;
  if r.status <> 'open' then raise exception 'not_open'; end if;
  update public.pn_market_requests set status = 'cancelled' where id = p_request;
  update public.pn_market_quotes set status = 'expired', updated_at = now() where request_id = p_request and status = 'active';
end $$;

-- ── Supplier declines a match ───────────────────────────────────────────────
create or replace function public.pn_market_decline_match(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_sup uuid;
begin
  select m.supplier_id into v_sup from public.pn_market_matches m join public.pn_suppliers s on s.id = m.supplier_id
  where m.request_id = p_request and public.pn_has_role(s.org_id, array['supplier_admin','supplier_staff']) limit 1;
  if v_sup is null then raise exception 'not_found'; end if;
  update public.pn_market_matches set declined_at = now() where request_id = p_request and supplier_id = v_sup;
  update public.pn_market_quotes set status = 'withdrawn', updated_at = now() where request_id = p_request and supplier_id = v_sup and status = 'active';
end $$;

-- ── Submit or revise a quote (supplier) ─────────────────────────────────────
create or replace function public.pn_market_submit_quote(p_line uuid, p_q jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.pn_market_request_lines; r public.pn_market_requests; v_sup uuid; v_existing public.pn_market_quotes; v_id uuid; v_inv uuid;
begin
  select * into l from public.pn_market_request_lines where id = p_line;
  if l.id is null then raise exception 'not_found'; end if;
  select * into r from public.pn_market_requests where id = l.request_id for update;
  select m.supplier_id into v_sup from public.pn_market_matches m join public.pn_suppliers s on s.id = m.supplier_id
  where m.request_id = r.id and m.declined_at is null and s.trade_licence_status = 'verified'
    and public.pn_has_role(s.org_id, array['supplier_admin','supplier_staff']) limit 1;
  if v_sup is null then raise exception 'not_found'; end if;
  if r.status not in ('open','partially_awarded') or r.closes_at < now() then raise exception 'closed'; end if;
  if l.awarded_quote_id is not null then raise exception 'line_awarded'; end if;
  if (p_q->>'quality') <> all (array['genuine','oem_supplier','aftermarket','used','refurbished']) then raise exception 'invalid_quality'; end if;
  if cardinality(l.qualities) > 0 and not ((p_q->>'quality') = any (l.qualities)) then raise exception 'quality_not_accepted'; end if;

  v_inv := nullif(p_q->>'inventoryItemId','')::uuid;
  if v_inv is not null and not exists (select 1 from public.pn_market_inventory where id = v_inv and supplier_id = v_sup) then raise exception 'invalid_stock'; end if;

  select * into v_existing from public.pn_market_quotes where line_id = p_line and supplier_id = v_sup for update;
  if v_existing.id is not null then
    if v_existing.status = 'accepted' then raise exception 'already_accepted'; end if;
    update public.pn_market_quotes set
      part_number = p_q->>'partNumber', brand = p_q->>'brand', quality = p_q->>'quality',
      unit_price = (p_q->>'unitPrice')::numeric, delivery_fee = coalesce((p_q->>'deliveryFee')::numeric,0),
      warranty_months = coalesce((p_q->>'warrantyMonths')::int,0), availability = p_q->>'availability',
      lead_time_days = coalesce((p_q->>'leadTimeDays')::int,0), inventory_item_id = v_inv, notes = coalesce(p_q->>'notes',''),
      status = 'active', valid_until = now() + interval '7 days', version = version + 1, updated_at = now()
    where id = v_existing.id returning id into v_id;
    return jsonb_build_object('id', v_id, 'revised', true);
  end if;

  insert into public.pn_market_quotes (request_id, line_id, supplier_id, part_number, brand, quality, unit_price, quantity, delivery_fee, currency, warranty_months, availability, lead_time_days, inventory_item_id, notes, valid_until)
  values (r.id, p_line, v_sup, p_q->>'partNumber', p_q->>'brand', p_q->>'quality', (p_q->>'unitPrice')::numeric, l.quantity,
          coalesce((p_q->>'deliveryFee')::numeric,0), r.currency, coalesce((p_q->>'warrantyMonths')::int,0), p_q->>'availability',
          coalesce((p_q->>'leadTimeDays')::int,0), v_inv, coalesce(p_q->>'notes',''), now() + interval '7 days')
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'revised', false);
end $$;

create or replace function public.pn_market_withdraw_quote(p_quote uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.pn_market_quotes q set status = 'withdrawn', updated_at = now()
  from public.pn_suppliers s
  where q.id = p_quote and s.id = q.supplier_id and q.status = 'active'
    and public.pn_has_role(s.org_id, array['supplier_admin','supplier_staff']);
  if not found then raise exception 'not_found'; end if;
end $$;

-- ── Accept quotes -> purchase orders (buyer) ────────────────────────────────
create or replace function public.pn_market_accept_quotes(p_request uuid, p_quotes uuid[]) returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare
  r public.pn_market_requests; v_sup uuid; v_order uuid; v_orders uuid[] := '{}'; v_sub numeric; v_fee numeric; v_vat numeric; v_eta int;
begin
  select * into r from public.pn_market_requests where id = p_request for update;
  if r.id is null or not public.pn_has_role(r.buyer_org_id, array['workshop_owner','parts_manager','customer']) then raise exception 'not_found'; end if;
  if r.status not in ('open','partially_awarded') then raise exception 'closed'; end if;
  if cardinality(p_quotes) = 0 or cardinality(p_quotes) > 20 then raise exception 'invalid_selection'; end if;

  if (select count(*) from public.pn_market_quotes q join public.pn_market_request_lines l on l.id = q.line_id
      where q.id = any (p_quotes) and q.request_id = p_request and q.status = 'active' and q.valid_until > now() and l.awarded_quote_id is null) <> cardinality(p_quotes)
  then raise exception 'quote_unavailable'; end if;
  if (select count(distinct line_id) from public.pn_market_quotes where id = any (p_quotes)) <> cardinality(p_quotes) then raise exception 'one_per_line'; end if;

  for v_sup in select distinct supplier_id from public.pn_market_quotes where id = any (p_quotes) loop
    select sum(q.unit_price * q.quantity), max(q.delivery_fee), max(q.lead_time_days) into v_sub, v_fee, v_eta
    from public.pn_market_quotes q where q.id = any (p_quotes) and q.supplier_id = v_sup;
    v_vat := round((v_sub + v_fee) * public.pn_vat_pct(r.country) / 100, 2);

    v_order := gen_random_uuid();
    insert into public.pn_market_orders (id, po_number, request_id, buyer_org_id, customer_org_id, supplier_id, job_card_id, vin, currency, subtotal, delivery_fee, vat, total, status, estimated_delivery_at)
    values (v_order, 'PO-' || to_char(now(),'YYMMDD') || '-' || upper(substr(replace(v_order::text,'-',''),1,6)), r.id, r.buyer_org_id, r.customer_org_id, v_sup,
            r.job_card_id, r.vin, r.currency, v_sub, v_fee, v_vat, v_sub + v_fee + v_vat,
            case when r.customer_org_id is null then 'placed' else 'pending_customer_approval' end, now() + make_interval(days => v_eta));

    insert into public.pn_market_order_lines (order_id, quote_id, line_id, description, part_number, brand, quality, quantity, unit_price, warranty_months, inventory_item_id)
    select v_order, q.id, q.line_id, l.description, q.part_number, q.brand, q.quality, q.quantity, q.unit_price, q.warranty_months, q.inventory_item_id
    from public.pn_market_quotes q join public.pn_market_request_lines l on l.id = q.line_id
    where q.id = any (p_quotes) and q.supplier_id = v_sup;

    insert into public.pn_market_order_events (order_id, actor, kind, note) values (v_order, auth.uid(), 'created', 'Created from accepted quotation');
    v_orders := v_orders || v_order;
  end loop;

  update public.pn_market_request_lines l set awarded_quote_id = q.id from public.pn_market_quotes q where q.id = any (p_quotes) and l.id = q.line_id;
  update public.pn_market_quotes set status = 'accepted', updated_at = now() where id = any (p_quotes);
  update public.pn_market_quotes set status = 'not_selected', updated_at = now()
  where request_id = p_request and status = 'active' and line_id in (select line_id from public.pn_market_quotes where id = any (p_quotes));
  update public.pn_market_requests set status = case when exists (select 1 from public.pn_market_request_lines where request_id = p_request and awarded_quote_id is null) then 'partially_awarded' else 'awarded' end
  where id = p_request;
  return v_orders;
end $$;

-- ── Order status changes ───────────────────────────────────────────────────
create or replace function public.pn_market_order_action(p_order uuid, p_action text, p_version int, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.pn_market_orders; v_sup_org uuid; is_buyer boolean; is_supplier boolean; is_customer boolean; v_next text; v_note text;
begin
  select * into o from public.pn_market_orders where id = p_order for update;
  if o.id is null then raise exception 'not_found'; end if;
  select org_id into v_sup_org from public.pn_suppliers where id = o.supplier_id;
  is_buyer := public.pn_has_role(o.buyer_org_id, array['workshop_owner','parts_manager','service_advisor','technician']);
  is_supplier := public.pn_has_role(v_sup_org, array['supplier_admin','supplier_staff']);
  is_customer := o.customer_org_id is not null and public.pn_has_role(o.customer_org_id, array['customer']);
  if not (is_buyer or is_supplier or is_customer) then raise exception 'not_found'; end if;
  if o.version <> p_version then raise exception 'stale'; end if;
  v_note := left(coalesce(p_payload->>'note', p_payload->>'reason', ''), 300);

  v_next := case
    when p_action = 'customer_approve' and is_customer and o.status = 'pending_customer_approval' then 'placed'
    when p_action = 'customer_decline' and is_customer and o.status = 'pending_customer_approval' then 'declined'
    when p_action = 'confirm'  and is_supplier and o.status = 'placed' then 'confirmed'
    when p_action = 'ship'     and is_supplier and o.status = 'confirmed' then 'shipped'
    when p_action = 'receive'  and is_buyer and o.status = 'shipped' then 'delivered'
    when p_action = 'complete' and is_buyer and o.status = 'delivered' then 'completed'
    when p_action = 'cancel'   and (is_buyer or is_supplier) and o.status in ('pending_customer_approval','placed') then 'cancelled'
    when p_action = 'cancel'   and is_buyer and o.status = 'confirmed' then 'cancelled'
  end;
  if v_next is null then raise exception 'not_allowed'; end if;

  update public.pn_market_orders set
    status = v_next, version = version + 1,
    shipment = case when p_action = 'ship' then jsonb_build_object('carrier', left(p_payload->>'carrier',60), 'trackingRef', left(p_payload->>'trackingRef',60), 'eta', p_payload->>'eta', 'at', now()) else shipment end,
    estimated_delivery_at = case when p_action = 'ship' and nullif(p_payload->>'eta','') is not null then (p_payload->>'eta')::timestamptz else estimated_delivery_at end,
    receipt = case when p_action = 'receive' then jsonb_build_object('result', p_payload->>'result', 'note', v_note, 'serials', coalesce(p_payload->'serials','{}'::jsonb), 'at', now()) else receipt end
  where id = p_order;

  insert into public.pn_market_order_events (order_id, actor, kind, note) values (p_order, auth.uid(), p_action, v_note);

  -- Release the request lines so the buyer can pick another supplier.
  if v_next in ('cancelled','declined') then
    update public.pn_market_request_lines set awarded_quote_id = null where id in (select line_id from public.pn_market_order_lines where order_id = p_order);
    update public.pn_market_quotes set status = 'not_selected', updated_at = now() where id in (select quote_id from public.pn_market_order_lines where order_id = p_order);
    update public.pn_market_requests set status = case when exists (select 1 from public.pn_market_request_lines where request_id = o.request_id and awarded_quote_id is not null) then 'partially_awarded' else 'open' end
    where id = o.request_id and status <> 'cancelled';
  end if;
end $$;

revoke all on function public.pn_market_create_request(uuid,uuid,text,text,text,int,text,text,text,jsonb,text) from public, anon;
revoke all on function public.pn_market_cancel_request(uuid) from public, anon;
revoke all on function public.pn_market_decline_match(uuid) from public, anon;
revoke all on function public.pn_market_submit_quote(uuid,jsonb) from public, anon;
revoke all on function public.pn_market_withdraw_quote(uuid) from public, anon;
revoke all on function public.pn_market_accept_quotes(uuid,uuid[]) from public, anon;
revoke all on function public.pn_market_order_action(uuid,text,int,jsonb) from public, anon;
grant execute on function public.pn_market_create_request(uuid,uuid,text,text,text,int,text,text,text,jsonb,text) to authenticated;
grant execute on function public.pn_market_cancel_request(uuid) to authenticated;
grant execute on function public.pn_market_decline_match(uuid) to authenticated;
grant execute on function public.pn_market_submit_quote(uuid,jsonb) to authenticated;
grant execute on function public.pn_market_withdraw_quote(uuid) to authenticated;
grant execute on function public.pn_market_accept_quotes(uuid,uuid[]) to authenticated;
grant execute on function public.pn_market_order_action(uuid,text,int,jsonb) to authenticated;
