-- 105: Holiday and day-off calendar for HR / attendance / payroll.
-- Adds new tables only; no existing data is changed.

create table if not exists public.hr_holidays (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  kind text not null check (kind in ('public', 'company', 'personal')),
  start_date date not null,
  end_date date not null,
  scope text not null default 'company' check (scope in ('company', 'department', 'employees')),
  departments text[] not null default '{}',
  user_ids uuid[] not null default '{}',
  paid boolean not null default true,
  note text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  archived_by uuid references public.profiles(id),
  constraint hr_holidays_range check (end_date >= start_date and end_date - start_date <= 366),
  constraint hr_holidays_scope_targets check (
    (scope = 'company')
    or (scope = 'department' and cardinality(departments) > 0)
    or (scope = 'employees' and cardinality(user_ids) > 0)
  )
);

create index if not exists hr_holidays_range_idx on public.hr_holidays (start_date, end_date) where archived_at is null;

create table if not exists public.hr_holiday_audit (
  id uuid primary key default gen_random_uuid(),
  holiday_id uuid references public.hr_holidays(id),
  action text not null check (action in ('create', 'update', 'archive', 'schedule')),
  before jsonb,
  after jsonb,
  reason text,
  actor uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists hr_holiday_audit_holiday_idx on public.hr_holiday_audit (holiday_id, created_at desc);

-- Per-employee weekly days off. No row = use the company default (settings.attendance_off_days).
create table if not exists public.employee_work_schedules (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  off_days smallint[] not null default '{}' check (off_days <@ array[0,1,2,3,4,5,6]::smallint[]),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

-- Server code reads and writes these with the service role after its own permission checks.
alter table public.hr_holidays enable row level security;
alter table public.hr_holiday_audit enable row level security;
alter table public.employee_work_schedules enable row level security;
revoke all on public.hr_holidays, public.hr_holiday_audit, public.employee_work_schedules from anon, authenticated;
