-- Per-user email alert switches. A missing row means every alert is on.
create table if not exists public.pn_market_alert_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  new_requests boolean not null default true,
  quotes boolean not null default true,
  orders boolean not null default true,
  reminders boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.pn_market_alert_prefs enable row level security;
drop policy if exists pn_alert_prefs_select on public.pn_market_alert_prefs;
drop policy if exists pn_alert_prefs_insert on public.pn_market_alert_prefs;
drop policy if exists pn_alert_prefs_update on public.pn_market_alert_prefs;
create policy pn_alert_prefs_select on public.pn_market_alert_prefs for select to authenticated using (user_id = (select auth.uid()));
create policy pn_alert_prefs_insert on public.pn_market_alert_prefs for insert to authenticated with check (user_id = (select auth.uid()));
create policy pn_alert_prefs_update on public.pn_market_alert_prefs for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.pn_market_alert_prefs from anon;
grant select, insert, update on public.pn_market_alert_prefs to authenticated;
