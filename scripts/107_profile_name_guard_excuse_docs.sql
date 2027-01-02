-- 107: Stop nameless profiles and let excuse requests carry a supporting document.
-- No rows are deleted. The 6 archived pn-test accounts stay archived; they only get a readable name.

-- Signup trigger: fall back to the email's local part instead of an empty name.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  existing_count int;
  assigned_role text;
  meta_role text;
begin
  select count(*) into existing_count from public.profiles;
  meta_role := new.raw_user_meta_data ->> 'role';

  if existing_count = 0 then
    assigned_role := 'owner';
  elsif coalesce(new.raw_user_meta_data ->> 'is_customer', 'false') = 'true' then
    assigned_role := 'customer';
  elsif meta_role is not null and exists (
    select 1 from (values
      ('owner'),('general_manager'),('service_advisor'),('workshop_supervisor'),
      ('technician'),('parts'),('finance'),('washing'),('viewer'),('customer')
    ) as r(role) where r.role = meta_role
  ) then
    assigned_role := meta_role;
  else
    assigned_role := 'viewer';
  end if;

  insert into public.profiles (id, full_name, email, role, phone)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, ''), '@', 1), 'New user'),
    new.email,
    assigned_role,
    coalesce(new.raw_user_meta_data ->> 'phone', null)
  ) on conflict (id) do nothing;
  return new;
end;
$function$;

-- Any write path (app code, scripts, dashboard) that leaves the name blank gets a readable fallback.
create or replace function public.profiles_fill_blank_name()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if coalesce(btrim(new.full_name), '') = '' then
    new.full_name := coalesce(nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'New user');
  else
    new.full_name := btrim(new.full_name);
  end if;
  return new;
end;
$function$;

drop trigger if exists profiles_fill_blank_name on public.profiles;
create trigger profiles_fill_blank_name
  before insert or update of full_name, email on public.profiles
  for each row execute function public.profiles_fill_blank_name();

-- Backfill existing blank names (only the archived pn-test accounts today).
update public.profiles set full_name = full_name where coalesce(btrim(full_name), '') = '';

alter table public.profiles drop constraint if exists profiles_full_name_not_blank;
alter table public.profiles add constraint profiles_full_name_not_blank
  check (full_name is not null and btrim(full_name) <> '');

-- Supporting document for excuse requests (private blob pathname, served with an access check).
alter table public.hr_excuse_requests add column if not exists attachment_path text;
alter table public.hr_excuse_requests add column if not exists attachment_name text;
