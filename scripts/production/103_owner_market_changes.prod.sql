-- 103: let the CRM server record owner market changes in staging.
-- Staging has no CRM logins, so auth.uid() is empty for server calls. The CRM
-- checks the owner role, then calls gc_owner_set_market with the service key.
-- The approval row and the phase change are written in one transaction.

-- PRODUCTION COPY. Same body as scripts/103_owner_market_changes.sql; only this safety check differs.
-- On production the CRM checks the signed-in owner role before calling gc_owner_set_market.

select set_config('swurx.target_env', 'production', true);

do $$ begin
  if coalesce(current_setting('swurx.target_env', true), '') <> 'production' then
    raise exception 'Refusing to run 103: production copy only.';
  end if;
  if to_regclass('public.gc_markets') is null then
    raise exception '103 needs 102_global_commerce applied first.';
  end if;
  if to_regprocedure('public.gc_owner_set_market(text,text,integer,text,text,text,timestamp with time zone)') is not null then
    raise exception 'Refusing to run 103: it is already applied here.';
  end if;
  if to_regprocedure('public.auth_role()') is null then
    raise exception '103 needs public.auth_role().';
  end if;
  if (select count(*) from auth.users) < 50 then
    raise exception 'Refusing to run 103: this does not look like the production database.';
  end if;
end $$;

alter table public.gc_market_approvals alter column approved_by drop not null;
alter table public.gc_market_approvals add column if not exists approved_by_ref text
  check (approved_by_ref is null or length(approved_by_ref) between 3 and 80);
alter table public.gc_market_approvals add column if not exists approved_by_name text
  check (approved_by_name is null or length(approved_by_name) between 2 and 120);
alter table public.gc_markets add column if not exists updated_by_name text
  check (updated_by_name is null or length(updated_by_name) <= 120);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'gc_approval_who') then
    alter table public.gc_market_approvals add constraint gc_approval_who
      check (approved_by is not null or (approved_by_ref is not null and approved_by_name is not null));
  end if;
end $$;

create or replace function public.gc_market_approval_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then
    if new.approved_by_ref is null or new.approved_by_name is null then
      raise exception 'Server approvals must name the CRM owner';
    end if;
    new.approved_by := null;
  else
    if coalesce(public.auth_role(), '') <> 'owner' then raise exception 'Only the owner can approve a market'; end if;
    new.approved_by := auth.uid();
    new.approved_by_ref := null;
    new.approved_by_name := null;
  end if;
  new.approved_at := now();
  new.used_at := null;
  perform public.pn_audit('market.approve', 'gc_markets', new.market,
    jsonb_build_object('to', new.to_phase, 'note', new.note, 'by', coalesce(new.approved_by::text, new.approved_by_ref)));
  return new;
end $$;

create or replace function public.gc_owner_set_market(
  p_code text, p_phase text, p_cap int, p_note text,
  p_actor_ref text, p_actor_name text, p_expected timestamptz
) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare m public.gc_markets; v timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Server only'; end if;
  if p_actor_ref is null or length(p_actor_ref) not between 3 and 80
     or p_actor_name is null or length(p_actor_name) not between 2 and 120 then
    raise exception 'Owner identity required';
  end if;
  if p_note is null or length(trim(p_note)) not between 5 and 1000 then
    raise exception 'Give a reason of 5 to 1000 characters';
  end if;
  if p_phase not in ('live', 'pilot', 'disabled') then raise exception 'Unknown phase'; end if;

  select * into m from public.gc_markets where code = p_code for update;
  if m.code is null then raise exception 'Unknown market'; end if;
  if m.updated_at <> p_expected then
    raise exception 'Someone else changed this market. Reload and try again.';
  end if;

  if p_phase is distinct from m.phase and p_phase <> 'disabled' then
    insert into public.gc_market_approvals(market, to_phase, note, approved_by_ref, approved_by_name)
    values (p_code, p_phase, trim(p_note), p_actor_ref, p_actor_name);
  end if;

  update public.gc_markets
     set phase = p_phase,
         pilot_order_cap = case when p_phase = 'pilot' then p_cap else null end,
         updated_by_name = p_actor_name
   where code = p_code
  returning updated_at into v;

  perform public.pn_audit('market.owner_change', 'gc_markets', p_code, jsonb_build_object(
    'by', p_actor_ref, 'name', p_actor_name, 'note', trim(p_note),
    'from', m.phase, 'to', p_phase, 'cap', case when p_phase = 'pilot' then p_cap end));
  return v;
end $$;

revoke all on function public.gc_owner_set_market(text, text, int, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.gc_owner_set_market(text, text, int, text, text, text, timestamptz) to service_role;
