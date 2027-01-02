-- Workshop Engineer role: everything a Master Technician and a Technician can do,
-- on any job card, plus the final technical say (assign / override masters, assign tasks, QC).
-- Additive only: inserts role_permissions rows. No prices, invoices, costs or purchasing.

insert into public.role_permissions (role, permission, allowed)
select 'workshop_engineer', permission, true
from public.role_permissions
where role in ('technician', 'master_technician') and allowed = true
on conflict (role, permission) do nothing;

insert into public.role_permissions (role, permission, allowed)
select 'workshop_engineer', p.permission, true
from (values
  ('jobs.view_all'),
  ('jobs.update_status'),
  ('jobs.assign'),
  ('jobs.assign_master'),
  ('jobs.override_master'),
  ('jobs.qc_approve'),
  ('tasks.assign'),
  ('flow.view'),
  ('labour.advise'),
  ('inspection.manage'),
  ('diagnostics.manage'),
  ('parts.request'),
  ('parts.view'),
  ('vehicles.view')
) as p(permission)
on conflict (role, permission) do nothing;

-- Optional (run only after approval): move Ahmed to the new role.
-- update public.profiles set role = 'workshop_engineer' where lower(email) = 'elgharib911@gmail.com';
