-- Cut a spare-parts order down to what the store already issued, free the rest, and recalculate totals.
create or replace function public.sales_order_trim_to_issued(p_order uuid, p_reason text, p_actor uuid default null)
returns void language plpgsql security definer set search_path to '' as $$
declare v_actor uuid; so record; r record; li record;
  v_issued numeric; v_disc numeric; v_old_sub numeric; v_sub numeric; v_order_disc numeric; v_vat numeric; v_removed text := '';
begin
  v_actor := public._stock_actor(p_actor, 'parts_sales.manage');
  select * into so from public.parts_sales_orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if so.status not in ('confirmed','reserved') then raise exception 'CANNOT_TRIM: %', so.status; end if;
  if not exists (select 1 from public.stock_reservations where sales_order_id = p_order and issued_qty > 0) then
    raise exception 'NOTHING_ISSUED';
  end if;

  for r in select id from public.stock_reservations where sales_order_id = p_order and status = 'active' loop
    perform public.stock_release(r.id, coalesce(nullif(p_reason,''), 'Invoiced issued parts only'), v_actor);
  end loop;

  v_old_sub := so.subtotal;
  for li in select * from public.parts_sales_order_items where order_id = p_order for update loop
    v_issued := coalesce((select sum(issued_qty) from public.stock_reservations where sales_order_item_id = li.id), 0);
    if v_issued <= 0 then
      v_removed := v_removed || li.description || ' x' || li.quantity::text || '; ';
      delete from public.parts_sales_order_items where id = li.id;
    elsif v_issued < li.quantity then
      v_disc := round(li.discount * v_issued / li.quantity, 2);
      v_removed := v_removed || li.description || ' x' || (li.quantity - v_issued)::text || '; ';
      update public.parts_sales_order_items
         set quantity = v_issued, discount = v_disc, line_total = round(v_issued * unit_price - v_disc, 2)
       where id = li.id;
    end if;
  end loop;

  select coalesce(round(sum(line_total), 2), 0) into v_sub from public.parts_sales_order_items where order_id = p_order;
  v_order_disc := case when v_old_sub > 0 then least(round(so.discount * v_sub / v_old_sub, 2), v_sub) else 0 end;
  v_vat := round((v_sub - v_order_disc) * so.vat_rate / 100, 2);

  update public.parts_sales_orders
     set subtotal = v_sub, discount = v_order_disc, vat_amount = v_vat,
         total = round(v_sub - v_order_disc + v_vat, 2), status = 'issued',
         notes = trim(both from coalesce(notes, '') || E'\nNot supplied: ' || v_removed),
         updated_at = now()
   where id = p_order;
end $$;
revoke all on function public.sales_order_trim_to_issued(uuid, text, uuid) from public, anon;
grant execute on function public.sales_order_trim_to_issued(uuid, text, uuid) to authenticated;
