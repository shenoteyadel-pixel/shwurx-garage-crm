-- Non-destructive rollback for 095_region_settings.sql.
-- Keeps the saved row and stops new saves; the app keeps reading the last saved settings.
-- No DROP/TRUNCATE/DELETE. Reapply 095 to allow saving again.

begin;

do $$
begin
  if to_regclass('public.region_settings') is not null then
    alter table public.region_settings enable row level security;
    revoke all on public.region_settings from public, anon, authenticated, service_role;
    grant select on public.region_settings to service_role;
  end if;
end; $$;

commit;
