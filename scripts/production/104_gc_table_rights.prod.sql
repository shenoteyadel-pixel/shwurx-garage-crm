-- 104: make gc_* table and function rights identical on staging and production.
-- Each database's default privileges gave new tables different rights:
--   production: signed-in users also got DELETE and TRUNCATE (RLS blocked DELETE, not TRUNCATE).
--   staging:    the server (service_role) key got no SELECT/INSERT/UPDATE/DELETE at all.
-- This sets exact rights, so it is safe to run more than once. No rows are touched.
-- PRODUCTION COPY. Same body as scripts/104_gc_table_rights.sql; only this safety check differs.

select set_config('swurx.target_env', 'production', true);

do $$ begin
  if coalesce(current_setting('swurx.target_env', true), '') <> 'production' then
    raise exception 'Refusing to run 104: production copy only.';
  end if;
  if to_regclass('public.gc_markets') is null
     or to_regprocedure('public.gc_owner_set_market(text,text,integer,text,text,text,timestamp with time zone)') is null then
    raise exception '104 needs 102 and 103 applied first.';
  end if;
  if (select count(*) from auth.users) < 50 then
    raise exception 'Refusing to run 104: this does not look like the production database.';
  end if;
end $$;

do $$
declare
  t text;
  all_tables text[] := array['gc_markets','gc_market_approvals','gc_tax_rules','gc_fx_rates','gc_shipping_methods',
    'gc_accounts','gc_requests','gc_request_parts','gc_part_quotes','gc_part_approvals','gc_shipments',
    'gc_tracking_events','gc_cases','gc_fraud_flags'];
begin
  foreach t in array all_tables loop
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    -- Signed-in users: exactly what 102 intended. Row security still decides which rows.
    if t = 'gc_part_approvals' then
      execute format('grant select on public.%I to authenticated', t);
    else
      execute format('grant select, insert, update on public.%I to authenticated', t);
    end if;
    -- Server key: normal row access, no wipe-table.
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

grant usage on sequence public.gc_tracking_events_id_seq to authenticated, service_role;

-- Trigger functions are never called directly; triggers still fire without EXECUTE.
revoke all on function public.gc_market_phase_guard() from public, anon, authenticated, service_role;
revoke all on function public.gc_market_approval_guard() from public, anon, authenticated, service_role;
revoke all on function public.gc_account_guard() from public, anon, authenticated, service_role;
revoke all on function public.gc_fitment_guard() from public, anon, authenticated, service_role;
revoke all on function public.gc_quote_guard() from public, anon, authenticated, service_role;
revoke all on function public.gc_case_guard() from public, anon, authenticated, service_role;

revoke all on function public.gc_approve_part(uuid, uuid, int) from public, anon, service_role;
grant execute on function public.gc_approve_part(uuid, uuid, int) to authenticated;

revoke all on function public.gc_owner_set_market(text, text, int, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.gc_owner_set_market(text, text, int, text, text, text, timestamptz) to service_role;
