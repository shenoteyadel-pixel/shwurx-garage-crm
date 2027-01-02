-- 106: Employee excuse / permission requests (late arrival, early leave, sick, corrections...).
-- Adds new tables only; no existing data is changed.

create table if not exists public.hr_excuse_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in (
    'late_arrival', 'early_departure', 'temporary_absence', 'emergency_leave',
    'sick_leave', 'absence', 'attendance_correction'
  )),
  work_date date not null,
  full_day boolean not null default false,
  start_time time,
  end_time time,
  minutes integer not null default 0 check (minutes between 0 and 1440),
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  status text not null default 'pending' check (status in (
    'pending', 'needs_info', 'approved', 'partially_approved', 'rejected', 'cancelled'
  )),
  pay_treatment text check (pay_treatment in ('paid', 'unpaid', 'leave')),
  approved_minutes integer check (approved_minutes between 0 and 1440),
  decision_note text,
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint hr_excuse_times check (
    full_day or (start_time is not null and end_time is not null)
  ),
  constraint hr_excuse_decision check (
    status not in ('approved', 'partially_approved') or pay_treatment is not null
  )
);

-- One live request per employee, day and type: prevents duplicate requests and duplicate deductions.
create unique index if not exists hr_excuse_requests_one_live
  on public.hr_excuse_requests (user_id, work_date, kind)
  where status in ('pending', 'needs_info', 'approved', 'partially_approved');

create index if not exists hr_excuse_requests_date_idx on public.hr_excuse_requests (work_date, status);
create index if not exists hr_excuse_requests_user_idx on public.hr_excuse_requests (user_id, work_date desc);

create table if not exists public.hr_excuse_audit (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.hr_excuse_requests(id) on delete cascade,
  action text not null check (action in ('submit', 'update', 'cancel', 'decide')),
  before jsonb,
  after jsonb,
  note text,
  actor uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists hr_excuse_audit_request_idx on public.hr_excuse_audit (request_id, created_at desc);

alter table public.hr_excuse_requests enable row level security;
alter table public.hr_excuse_audit enable row level security;
revoke all on public.hr_excuse_requests, public.hr_excuse_audit from anon, authenticated;
