-- Dokitami ClearExit secure backend
-- Run in a Supabase project, then set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
-- The anon key is safe in the frontend only because Row Level Security is enabled below.

create extension if not exists pgcrypto;

create table if not exists public.clearexit_employees (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) >= 2),
  department text not null check (char_length(trim(department)) >= 2),
  exit_type text not null check (exit_type in ('Resignation', 'Termination', 'End of Contract', 'Other')),
  last_working_day date not null,
  clearances jsonb not null default '{}'::jsonb check (jsonb_typeof(clearances) = 'object'),
  gross_pay numeric(14,2) not null default 0 check (gross_pay >= 0),
  deductions numeric(14,2) not null default 0 check (deductions >= 0),
  pay_date date,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (deductions <= gross_pay or gross_pay = 0)
);

create table if not exists public.clearexit_audit_events (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  employee_id uuid not null,
  employee_name text not null,
  action text not null check (char_length(trim(action)) >= 2),
  actor text not null check (char_length(trim(actor)) >= 2),
  detail text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists clearexit_employees_owner_idx
  on public.clearexit_employees(owner_id, created_at desc);
create index if not exists clearexit_audit_owner_idx
  on public.clearexit_audit_events(owner_id, created_at desc);
create index if not exists clearexit_audit_employee_idx
  on public.clearexit_audit_events(employee_id, created_at desc);

alter table public.clearexit_employees enable row level security;
alter table public.clearexit_audit_events enable row level security;

drop policy if exists "clearexit employees select own" on public.clearexit_employees;
drop policy if exists "clearexit employees insert own" on public.clearexit_employees;
drop policy if exists "clearexit employees update own" on public.clearexit_employees;
drop policy if exists "clearexit employees delete own" on public.clearexit_employees;
drop policy if exists "clearexit audit select own" on public.clearexit_audit_events;
drop policy if exists "clearexit audit insert own" on public.clearexit_audit_events;

create policy "clearexit employees select own"
  on public.clearexit_employees for select
  to authenticated
  using (owner_id = auth.uid());

create policy "clearexit employees insert own"
  on public.clearexit_employees for insert
  to authenticated
  with check (owner_id = auth.uid());

create policy "clearexit employees update own"
  on public.clearexit_employees for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy "clearexit employees delete own"
  on public.clearexit_employees for delete
  to authenticated
  using (owner_id = auth.uid());

-- Audit trail is append only for app users: select and insert, no update or delete policy.
create policy "clearexit audit select own"
  on public.clearexit_audit_events for select
  to authenticated
  using (owner_id = auth.uid());

create policy "clearexit audit insert own"
  on public.clearexit_audit_events for insert
  to authenticated
  with check (owner_id = auth.uid());

create or replace function public.clearexit_guard_closed_record()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  -- A closed record may only change by reopening it. The app records the reason in audit.
  if old.closed_at is not null and new.closed_at is not null then
    raise exception 'Closed ClearExit records are locked. Reopen with a reason first.';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists clearexit_guard_closed_record on public.clearexit_employees;
create trigger clearexit_guard_closed_record
  before update on public.clearexit_employees
  for each row execute function public.clearexit_guard_closed_record();
