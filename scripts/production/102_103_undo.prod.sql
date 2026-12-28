-- Undo for 102 + 103 on production. Removes only objects those two scripts created.
-- Nothing from 093-101 or the CRM is touched. Refuses to run once real data exists.

select set_config('swurx.target_env', 'production', true);

do $$ begin
  if coalesce(current_setting('swurx.target_env', true), '') <> 'production' then
    raise exception 'Refusing to undo: production copy only.';
  end if;
  if to_regclass('public.gc_markets') is null then
    raise exception 'Nothing to undo: 102 is not applied.';
  end if;
  if exists (select 1 from public.gc_accounts) or exists (select 1 from public.gc_requests)
     or exists (select 1 from public.gc_cases) or exists (select 1 from public.gc_market_approvals)
     or exists (select 1 from public.gc_markets where phase <> 'disabled') then
    raise exception 'Refusing to undo: global commerce already has real data or an approved market.';
  end if;
  if exists (select 1 from storage.objects where bucket_id = 'gc-documents') then
    raise exception 'Refusing to undo: gc-documents bucket has files.';
  end if;
end $$;

drop function if exists public.gc_owner_set_market(text, text, int, text, text, text, timestamptz);
drop function if exists public.gc_approve_part(uuid, uuid, int);

drop table if exists
  public.gc_fraud_flags, public.gc_cases, public.gc_tracking_events, public.gc_shipments,
  public.gc_part_approvals, public.gc_part_quotes, public.gc_request_parts, public.gc_requests,
  public.gc_accounts, public.gc_shipping_methods, public.gc_fx_rates, public.gc_tax_rules,
  public.gc_market_approvals, public.gc_markets;

drop function if exists public.gc_market_phase_guard();
drop function if exists public.gc_market_approval_guard();
drop function if exists public.gc_account_guard();
drop function if exists public.gc_fitment_guard();
drop function if exists public.gc_quote_guard();
drop function if exists public.gc_case_guard();

delete from storage.buckets where id = 'gc-documents';
