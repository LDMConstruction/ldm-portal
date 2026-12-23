-- LDM Portal update 026: construction schedules (Gantt) and email notification settings.
--   * schedules: one row per revision. The team prepares it, the owner approves it, the client signs it.
--     Lines (tasks, links, durations and the actual started / finished / % done) are kept in `lines`.
--   * Employees work on schedules of the projects they are assigned to. Once a schedule is approved they can
--     only fill in the actual progress; the planned dates the client signed stay fixed.
--   * respond_schedule: the client approves (with the acknowledgement and a drawn signature) or asks for changes.
--   * notify_prefs: which emails the portal sends. profiles.email_off: a person who unsubscribed.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.

create table if not exists public.schedules (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects (id) on delete cascade,
  rev int not null default 0,
  status text not null default 'draft' check (status in ('draft', 'review', 'returned', 'client', 'changes', 'approved', 'superseded')),
  criteria jsonb not null default '{}'::jsonb,
  stages jsonb not null default '[]'::jsonb,
  lines jsonb not null default '[]'::jsonb,
  prepared_by uuid references auth.users (id) on delete set null default auth.uid(),
  owner_note text not null default '',
  client_note text not null default '',
  sent_at timestamptz,
  owner_approved_at timestamptz,
  client_name text not null default '',
  client_sig text,
  client_sig_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists schedules_project on public.schedules (project_id);
alter table public.schedules enable row level security;

drop policy if exists "sched: owner" on public.schedules;
create policy "sched: owner" on public.schedules for all to authenticated using (public.is_owner()) with check (public.is_owner());
drop policy if exists "sched: employee read" on public.schedules;
create policy "sched: employee read" on public.schedules for select to authenticated
  using (public.my_role() = 'employee' and public.is_member(project_id));
drop policy if exists "sched: employee add" on public.schedules;
create policy "sched: employee add" on public.schedules for insert to authenticated
  with check (public.my_role() = 'employee' and public.is_member(project_id) and status in ('draft', 'review'));
drop policy if exists "sched: employee edit" on public.schedules;
create policy "sched: employee edit" on public.schedules for update to authenticated
  using (public.my_role() = 'employee' and public.is_member(project_id))
  with check (public.my_role() = 'employee' and public.is_member(project_id));
drop policy if exists "sched: employee delete draft" on public.schedules;
create policy "sched: employee delete draft" on public.schedules for delete to authenticated
  using (public.my_role() = 'employee' and public.is_member(project_id) and status in ('draft', 'returned', 'changes'));
drop policy if exists "sched: client read" on public.schedules;
create policy "sched: client read" on public.schedules for select to authenticated
  using (public.my_role() = 'client' and public.is_member(project_id) and status in ('client', 'approved'));
grant select, insert, update, delete on public.schedules to authenticated;

-- What an employee may change: their drafts freely; send a draft for approval; on an approved schedule only the actual progress.
create or replace function public.guard_schedule()
returns trigger language plpgsql security definer set search_path = public as $$
declare strip_old jsonb; strip_new jsonb;
begin
  new.updated_at := now();
  if public.is_owner() or current_setting('ldm.sched_rpc', true) = '1' then return new; end if;
  if old.status in ('draft', 'returned', 'changes') then
    if new.status not in ('draft', 'review', 'returned', 'changes') then raise exception 'Only Engr. Lester can approve a schedule'; end if;
    return new;
  end if;
  -- review, client, approved, superseded: only the actual progress can change
  select coalesce(jsonb_agg(l - 'act' order by o), '[]'::jsonb) into strip_old from jsonb_array_elements(old.lines) with ordinality as t(l, o);
  select coalesce(jsonb_agg(l - 'act' order by o), '[]'::jsonb) into strip_new from jsonb_array_elements(new.lines) with ordinality as t(l, o);
  if new.status is distinct from old.status or strip_new is distinct from strip_old or new.criteria is distinct from old.criteria
     or new.stages is distinct from old.stages or new.client_sig is distinct from old.client_sig then
    raise exception 'This schedule is already sent or approved. Only the actual progress can be updated; start a revision to change the plan.';
  end if;
  return new;
end $$;
drop trigger if exists schedules_guard on public.schedules;
create trigger schedules_guard before update on public.schedules for each row execute function public.guard_schedule();

-- The client approves (acknowledgement + drawn signature) or asks for changes
create or replace function public.respond_schedule(sid uuid, accept boolean, note text, sig text, ack boolean)
returns text language plpgsql security definer set search_path = public as $$
declare s public.schedules; nm text;
begin
  select * into s from public.schedules where id = sid;
  if s.id is null or public.my_role() <> 'client' or not public.is_member(s.project_id) then raise exception 'Schedule not found'; end if;
  if s.status <> 'client' then raise exception 'This schedule is no longer waiting for your approval'; end if;
  perform set_config('ldm.sched_rpc', '1', true); -- lets this function past the schedule guard
  if accept then
    if not coalesce(ack, false) then raise exception 'Please tick the acknowledgement first'; end if;
    if coalesce(sig, '') = '' then raise exception 'Please sign to approve'; end if;
    select coalesce(nullif(full_name, ''), email) into nm from public.profiles where id = auth.uid();
    update public.schedules set status = 'superseded', updated_at = now() where project_id = s.project_id and status = 'approved' and id <> s.id;
    update public.schedules set status = 'approved', client_sig = left(sig, 400000), client_sig_at = now(), client_name = coalesce(nm, ''), client_note = left(coalesce(note, ''), 2000), updated_at = now() where id = s.id;
    return 'approved';
  end if;
  if coalesce(trim(note), '') = '' then raise exception 'Please tell us what you would like changed'; end if;
  update public.schedules set status = 'changes', client_note = left(note, 2000), updated_at = now() where id = s.id;
  return 'changes';
end $$;
grant execute on function public.respond_schedule(uuid, boolean, text, text, boolean) to authenticated;

-- Email notifications
alter table public.profiles add column if not exists email_off boolean not null default false;
create table if not exists public.notify_prefs (
  id int primary key default 1 check (id = 1),
  prefs jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.notify_prefs (id) values (1) on conflict (id) do nothing;
alter table public.notify_prefs enable row level security;
drop policy if exists "notify: owner" on public.notify_prefs;
create policy "notify: owner" on public.notify_prefs for all to authenticated using (public.is_owner()) with check (public.is_owner());
grant select, insert, update on public.notify_prefs to authenticated;

-- ---------------------------------------------------------------- email triggers
-- When something reaches a person's portal, the database asks the "notify" function (supabase/functions/notify) to email them.
-- The function's address is saved by the portal the first time you open Team & Access > Email notifications.
create extension if not exists pg_net with schema extensions;
alter table public.notify_prefs add column if not exists fn_url text not null default '';
alter table public.notify_prefs add column if not exists hook_secret text not null default replace(gen_random_uuid()::text, '-', '');

create or replace function public.ldm_notify(ev text, rid text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare u text; s text;
begin
  select fn_url, hook_secret into u, s from public.notify_prefs where id = 1;
  if coalesce(u, '') = '' then return; end if;
  perform net.http_post(url := u, body := jsonb_build_object('event', ev, 'id', rid),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-ldm-hook', s));
exception when others then null; -- an email problem must never stop the portal from saving
end $$;
revoke execute on function public.ldm_notify(text, text) from public, anon, authenticated;

create or replace function public.ldm_notify_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare ev text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  ev := case tg_table_name
    when 'reports' then case when new.status = 'approved' then 'report_approved' end
    when 'progress_billings' then case when new.status = 'sent' then 'billing_sent' when new.status in ('accepted', 'disputed') then 'billing_reply' end
    when 'project_milestones' then case when new.status = 'requested' then 'payreq_sent' end
    when 'schedules' then case when new.status in ('review', 'returned', 'client', 'changes', 'approved') then 'schedule_' || new.status end
  end;
  if ev is not null then perform public.ldm_notify(ev, new.id::text); end if;
  return new;
end $$;
drop trigger if exists ldm_notify on public.reports;
create trigger ldm_notify after insert or update of status on public.reports for each row execute function public.ldm_notify_trigger();
drop trigger if exists ldm_notify on public.progress_billings;
create trigger ldm_notify after insert or update of status on public.progress_billings for each row execute function public.ldm_notify_trigger();
drop trigger if exists ldm_notify on public.project_milestones;
create trigger ldm_notify after insert or update of status on public.project_milestones for each row execute function public.ldm_notify_trigger();
drop trigger if exists ldm_notify on public.schedules;
create trigger ldm_notify after insert or update of status on public.schedules for each row execute function public.ldm_notify_trigger();
