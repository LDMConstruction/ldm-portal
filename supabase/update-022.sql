-- LDM Portal update 022: Accounting (payroll, payslips, BIR Form 2307 tracking).
--   * pay_setup     : each person's pay (monthly basic, 15th and 30th or 30th only, allowance, contributions, withholding tax)
--   * payroll_runs  : one per cutoff (draft, approved, paid)
--   * payslips      : one per person per run; employees see their own once approved and accept or question them
--   * collections.f2307_at : date BIR Form 2307 was received for a payment with 2% withheld
-- Only the owner sees pay setup and all payslips. Each person sees only their own approved payslips.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.

alter table public.collections add column if not exists f2307_at date;

create table if not exists public.pay_setup (
  user_id uuid primary key references auth.users(id) on delete cascade,
  position text not null default '',
  monthly_basic numeric(14, 2) not null default 0,
  schedule text not null default 'semi' check (schedule in ('semi', 'monthly')),   -- semi: 15th and 30th; monthly: 30th only
  allowance numeric(14, 2) not null default 0,                                       -- per month; split tax free and taxable by the portal
  contrib_mode text not null default 'standard' check (contrib_mode in ('standard', 'company', 'custom', 'none')),
  contrib_ee_pct numeric(5, 2) not null default 100,                                -- custom: % of the employee share deducted from pay
  wht_mode text not null default 'auto' check (wht_mode in ('auto', 'fixed')),
  wht_fixed numeric(14, 2) not null default 0,                                       -- per payslip when wht_mode = fixed
  start_date date not null default current_date,
  active boolean not null default true,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  period_start date not null,
  period_end date not null,
  pay_date date not null,
  status text not null default 'draft' check (status in ('draft', 'approved', 'paid')),
  approved_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (period_start, period_end)
);

create table if not exists public.payslips (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.payroll_runs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,      -- { adj: {...this period's changes}, calc: {...every line of the payslip} }
  net numeric(14, 2) not null default 0,
  status text not null default 'draft' check (status in ('draft', 'issued', 'accepted', 'questioned')),
  employee_note text not null default '',
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (run_id, user_id)
);
create index if not exists payslips_user on public.payslips (user_id);

alter table public.pay_setup enable row level security;
alter table public.payroll_runs enable row level security;
alter table public.payslips enable row level security;

drop policy if exists "pay_setup: owner" on public.pay_setup;
create policy "pay_setup: owner" on public.pay_setup for all to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists "runs: owner" on public.payroll_runs;
create policy "runs: owner" on public.payroll_runs for all to authenticated using (public.is_owner()) with check (public.is_owner());
drop policy if exists "runs: own approved" on public.payroll_runs;
create policy "runs: own approved" on public.payroll_runs for select to authenticated
  using (status <> 'draft' and exists (select 1 from public.payslips s where s.run_id = payroll_runs.id and s.user_id = auth.uid()));

drop policy if exists "payslips: owner" on public.payslips;
create policy "payslips: owner" on public.payslips for all to authenticated using (public.is_owner()) with check (public.is_owner());
drop policy if exists "payslips: own approved" on public.payslips;
create policy "payslips: own approved" on public.payslips for select to authenticated
  using (user_id = auth.uid() and status <> 'draft');

grant select, insert, update, delete on public.pay_setup, public.payroll_runs, public.payslips to authenticated;

-- An employee accepts or questions their own payslip. Nothing else on the payslip can be changed by them.
create or replace function public.respond_payslip(slip uuid, accept boolean, note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.payslips
     set status = case when accept then 'accepted' else 'questioned' end,
         employee_note = coalesce(note, ''),
         responded_at = now()
   where id = slip and user_id = auth.uid() and status <> 'draft';
  if not found then raise exception 'Payslip not found'; end if;
end $$;
grant execute on function public.respond_payslip(uuid, boolean, text) to authenticated;
