-- LDM Portal update 020: activity log.
-- Records when clients and employees open the portal and which pages and documents they view,
-- so the owner can see each person's visit history (Settings > Activity Log).
-- Everyone can only add their own entries; only the owner can read them.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.

create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null,              -- 'visit' (opened the portal) or 'view' (opened a page or document)
  page text,
  ref_id text,
  detail text,
  device text
);
create index if not exists activity_log_user_at on public.activity_log (user_id, at desc);
create index if not exists activity_log_at on public.activity_log (at desc);

alter table public.activity_log enable row level security;
drop policy if exists "activity: add own" on public.activity_log;
create policy "activity: add own" on public.activity_log for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "activity: owner reads" on public.activity_log;
create policy "activity: owner reads" on public.activity_log for select to authenticated using (public.is_owner());
drop policy if exists "activity: owner deletes" on public.activity_log;
create policy "activity: owner deletes" on public.activity_log for delete to authenticated using (public.is_owner());
grant select, insert, delete on public.activity_log to authenticated;
