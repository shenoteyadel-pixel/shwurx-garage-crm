-- 094: send parts requests to suppliers through the server.
-- Workshops never pick supplier rows directly: pn_dispatch_request() chooses eligible, verified
-- suppliers and records an invitation for each. Suppliers only see requests sent to them (through
-- pn_supplier_inbox(), which hides internal fields) and can only quote on an open invitation.
-- Requires 093. Staging first: set swurx.target_env = 'staging' in the same transaction.

do $$ begin
  if coalesce(current_setting('swurx.target_env', true), '') <> 'staging' then
    raise exception 'Refusing to run 094: set swurx.target_env = staging first.';
  end if;
  if to_regclass('public.pn_parts_requests') is null then
    raise exception '094 needs 093_parts_network applied first.';
  end if;
end $$;

create table if not exists public.pn_request_invitations (
  request_id uuid not null references public.pn_parts_requests(id) on delete cascade,
  supplier_id uuid not null references public.pn_suppliers(id) on delete cascade,
  status text not null default 'sent' check (status in ('sent','quoted','declined')),
  invited_by uuid references auth.users(id) on delete set null,
  invited_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  responded_at timestamptz,
  primary key (request_id, supplier_id),
  constraint pn_ri_expiry check (expires_at > invited_at)
);
create index if not exists pn_ri_supplier on public.pn_request_invitations(supplier_id, invited_at desc);

create or replace function public.pn_is_supplier_member(p_supplier uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pn_suppliers s
                  where s.id = p_supplier and public.pn_has_role(s.org_id, array['supplier_admin','supplier_staff']))
$$;
revoke all on function public.pn_is_supplier_member(uuid) from public, anon;
grant execute on function public.pn_is_supplier_member(uuid) to authenticated;

-- Eligible = trade licence verified and not expired, not the requesting org itself, and (when brands
-- are given) holding a verified authorization for at least one of them. Returns how many were invited.
create or replace function public.pn_dispatch_request(
  p_request uuid, p_brands text[] default null, p_max_suppliers int default 20
) returns int
language plpgsql security definer set search_path = public as $$
declare
  r public.pn_parts_requests;
  brands text[];
  invited int;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into r from public.pn_parts_requests where id = p_request for update;
  if not found or not (public.pn_is_staff()
       or public.pn_has_role(r.org_id, array['workshop_owner','service_advisor','parts_manager'])) then
    raise exception 'Request not found';
  end if;
  if p_max_suppliers is null or p_max_suppliers not between 1 and 50 then
    raise exception 'Choose between 1 and 50 suppliers';
  end if;
  if p_brands is not null and cardinality(p_brands) > 20 then
    raise exception 'Too many brands (max 20)';
  end if;
  select array_agg(distinct lower(trim(b))) into brands
    from unnest(coalesce(p_brands, '{}')) b where length(trim(b)) between 1 and 60;

  with eligible as (
    select s.id
      from public.pn_suppliers s
     where s.trade_licence_status = 'verified'
       and (s.trade_licence_expires_at is null or s.trade_licence_expires_at >= current_date)
       and s.org_id <> r.org_id
       and (brands is null or exists (
             select 1 from public.pn_supplier_brand_authorizations a
              where a.supplier_id = s.id and a.document_verified and a.verified_by is not null
                and lower(a.brand) = any (brands)))
       and not exists (select 1 from public.pn_request_invitations i
                        where i.request_id = r.id and i.supplier_id = s.id)
     order by (select count(*) from public.pn_passports p
                where p.supplier_id = s.id and p.authenticity = 'flagged_for_investigation'), s.created_at
     limit p_max_suppliers
  ), ins as (
    insert into public.pn_request_invitations(request_id, supplier_id, invited_by)
    select r.id, e.id, auth.uid() from eligible e
    on conflict do nothing
    returning 1
  )
  select count(*) into invited from ins;

  perform public.pn_audit('request.dispatched', 'pn_parts_requests', r.id::text,
    jsonb_build_object('invited', invited, 'brands', coalesce(to_jsonb(brands), 'null'::jsonb)));
  return invited;
end $$;
revoke all on function public.pn_dispatch_request(uuid, text[], int) from public, anon;
grant execute on function public.pn_dispatch_request(uuid, text[], int) to authenticated;

-- Supplier view of open requests: only what is needed to quote (no job, customer or staff fields).
create or replace function public.pn_supplier_inbox()
returns table (request_id uuid, supplier_id uuid, description text, oem_number text, vin text,
               requested_at timestamptz, invited_at timestamptz, expires_at timestamptz, status text)
language sql stable security definer set search_path = public as $$
  select r.id, i.supplier_id, r.description, r.oem_number, r.vin, r.created_at, i.invited_at, i.expires_at, i.status
    from public.pn_request_invitations i
    join public.pn_parts_requests r on r.id = i.request_id
   where public.pn_is_supplier_member(i.supplier_id)
     and i.status <> 'declined' and i.expires_at > now()
   order by i.invited_at desc
   limit 200
$$;
revoke all on function public.pn_supplier_inbox() from public, anon;
grant execute on function public.pn_supplier_inbox() to authenticated;

create or replace function public.pn_decline_invitation(p_request uuid, p_supplier uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pn_is_supplier_member(p_supplier) then raise exception 'Invitation not found'; end if;
  update public.pn_request_invitations set status = 'declined', responded_at = now()
   where request_id = p_request and supplier_id = p_supplier and status = 'sent';
  if not found then raise exception 'Invitation not found'; end if;
  perform public.pn_audit('request.declined', 'pn_request_invitations', p_request::text,
    jsonb_build_object('supplier', p_supplier));
end $$;
revoke all on function public.pn_decline_invitation(uuid, uuid) from public, anon;
grant execute on function public.pn_decline_invitation(uuid, uuid) to authenticated;

create or replace function public.pn_mark_invitation_quoted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.pn_request_invitations set status = 'quoted', responded_at = coalesce(responded_at, now())
   where request_id = new.request_id and supplier_id = new.supplier_id and status = 'sent';
  return new;
end $$;
drop trigger if exists pn_quotations_mark_invited on public.pn_quotations;
create trigger pn_quotations_mark_invited after insert on public.pn_quotations
  for each row execute function public.pn_mark_invitation_quoted();

alter table public.pn_request_invitations enable row level security;
revoke all on public.pn_request_invitations from anon, authenticated;
grant select on public.pn_request_invitations to authenticated;

drop policy if exists pn_ri_select on public.pn_request_invitations;
create policy pn_ri_select on public.pn_request_invitations for select using (
  public.pn_is_staff()
  or public.pn_is_supplier_member(supplier_id)
  or exists (select 1 from public.pn_parts_requests r where r.id = request_id and public.pn_is_member(r.org_id)));

-- Quotes now require an open invitation for that supplier.
drop policy if exists pn_q_insert on public.pn_quotations;
create policy pn_q_insert on public.pn_quotations for insert with check (
  exists (select 1 from public.pn_suppliers s
           where s.id = supplier_id and s.trade_licence_status = 'verified'
             and (s.trade_licence_expires_at is null or s.trade_licence_expires_at >= current_date)
             and public.pn_has_role(s.org_id, array['supplier_admin','supplier_staff']))
  and exists (select 1 from public.pn_request_invitations i
               where i.request_id = pn_quotations.request_id and i.supplier_id = pn_quotations.supplier_id
                 and i.status in ('sent','quoted') and i.expires_at > now()));

select public.pn_audit('migration.applied', 'schema', '094_pn_request_dispatch', jsonb_build_object('env', 'staging'));
