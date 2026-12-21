-- LDM Portal update 021: employee daily accomplishment logs.
-- Each employee keeps one log per day: the tasks they accomplished (project, task, done or ongoing, hours) and remarks.
-- Employees add and edit their own logs; the owner reads everyone's. Clients never see them.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.

create table if not exists public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  log_date date not null,
  items jsonb not null default '[]'::jsonb,   -- [{ project_id, task, status: 'done'|'ongoing', hours }]
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, log_date)
);
create index if not exists daily_logs_date on public.daily_logs (log_date desc);

alter table public.daily_logs enable row level security;
drop policy if exists "daily: read own or owner" on public.daily_logs;
create policy "daily: read own or owner" on public.daily_logs for select to authenticated using (user_id = auth.uid() or public.is_owner());
drop policy if exists "daily: add own" on public.daily_logs;
create policy "daily: add own" on public.daily_logs for insert to authenticated with check (user_id = auth.uid() and public.my_role() in ('employee', 'owner'));
drop policy if exists "daily: edit own" on public.daily_logs;
create policy "daily: edit own" on public.daily_logs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "daily: delete own or owner" on public.daily_logs;
create policy "daily: delete own or owner" on public.daily_logs for delete to authenticated using (user_id = auth.uid() or public.is_owner());
grant select, insert, update, delete on public.daily_logs to authenticated;
