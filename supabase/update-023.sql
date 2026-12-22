-- LDM Portal update 023: e-signatures and 13th month pay.
--   * signatures: each person's saved e-signature (an image). Only the person can change their own.
--     Everyone can see the owner's signature (it is printed on approved documents); the owner can see all.
--   * signed acceptances: the signature drawn when a client accepts a progress billing or a proposal,
--     and when an employee accepts a payslip, is kept on that document with the date and time.
--   * 13th month: payroll runs have a kind ('regular' or '13th'); the owner can waive their own 13th month.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again. Needs update-022 first.

create table if not exists public.signatures (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  image text not null,
  updated_at timestamptz not null default now()
);
alter table public.signatures enable row level security;
drop policy if exists "sig: own" on public.signatures;
create policy "sig: own" on public.signatures for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and length(image) < 400000);
drop policy if exists "sig: owner reads" on public.signatures;
create policy "sig: owner reads" on public.signatures for select to authenticated using (public.is_owner());
grant select, insert, update, delete on public.signatures to authenticated;

-- The owner's signature for documents, also on the client's proposal link (no account needed)
create or replace function public.owner_signature()
returns text language sql stable security definer set search_path = public as $$
  select s.image from public.signatures s join public.profiles p on p.id = s.user_id where p.role = 'owner' order by s.updated_at desc limit 1
$$;
grant execute on function public.owner_signature() to anon, authenticated;

-- A proposal can carry a construction ball park estimate (first added in update-007; added here too in case that step was skipped)
alter table public.proposals add column if not exists ballpark_id uuid references public.proposals (id) on delete set null;

-- signatures kept on documents
alter table public.payslips add column if not exists sig_image text;
alter table public.progress_billings add column if not exists client_sig text;
alter table public.progress_billings add column if not exists client_sig_at timestamptz;
alter table public.proposals add column if not exists accepted_sig text;
alter table public.proposals add column if not exists accepted_sig_at timestamptz;

-- 13th month
alter table public.payroll_runs add column if not exists kind text not null default 'regular';
alter table public.pay_setup add column if not exists waive_13th boolean not null default false;

-- Employee accepts a payslip with a signature
create or replace function public.respond_payslip(slip uuid, accept boolean, note text, sig text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if accept and coalesce(sig, '') = '' then raise exception 'Please sign to accept'; end if;
  update public.payslips
     set status = case when accept then 'accepted' else 'questioned' end,
         employee_note = coalesce(note, ''), responded_at = now(),
         sig_image = case when accept then left(sig, 400000) else sig_image end
   where id = slip and user_id = auth.uid() and status <> 'draft';
  if not found then raise exception 'Payslip not found'; end if;
end $$;
grant execute on function public.respond_payslip(uuid, boolean, text, text) to authenticated;

-- Client accepts a progress billing with a freshly drawn signature
create or replace function public.respond_billing(bid uuid, accept boolean, note text, sig text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.progress_billings;
begin
  select * into b from public.progress_billings where id = bid;
  if b.id is null or public.my_role() <> 'client' or not public.is_member(b.project_id) then raise exception 'Billing not found'; end if;
  if b.status <> 'sent' then raise exception 'This billing is no longer waiting for a response'; end if;
  if accept and coalesce(sig, '') = '' then raise exception 'Please sign to accept'; end if;
  update public.progress_billings
     set status = case when accept then 'accepted' else 'disputed' end,
         client_note = coalesce(note, ''), responded_at = now(), responded_by = auth.uid(), updated_at = now(),
         client_sig = case when accept then left(sig, 400000) else null end, client_sig_at = case when accept then now() else null end
   where id = bid;
end $$;
grant execute on function public.respond_billing(uuid, boolean, text, text) to authenticated;

-- Client accepts a proposal (link or portal) with a freshly drawn signature
create or replace function public.respond_proposal(t uuid, accept boolean, signer text, note text, sig text)
returns text language plpgsql security definer set search_path = public as $$
declare p public.proposals;
begin
  select * into p from public.proposals where token = t;
  if p.id is null or p.status = 'draft' then raise exception 'Proposal not found'; end if;
  if p.status <> 'sent' then raise exception 'This proposal has already been answered'; end if;
  if current_date > p.proposal_date + p.valid_days then raise exception 'This proposal has expired. Please contact LDM for an updated proposal.'; end if;
  if accept and coalesce(trim(signer), '') = '' then raise exception 'Please type your full name to accept'; end if;
  if accept and coalesce(sig, '') = '' then raise exception 'Please sign to accept'; end if;
  update public.proposals
     set status = case when accept then 'accepted' else 'declined' end, responded_at = now(),
         accepted_name = case when accept then left(trim(signer), 120) else '' end, client_note = left(coalesce(note, ''), 2000),
         accepted_sig = case when accept then left(sig, 400000) else null end, accepted_sig_at = case when accept then now() else null end
   where id = p.id or (p.ballpark_id is not null and id = p.ballpark_id and project_id is null);
  return case when accept then 'accepted' else 'declined' end;
end $$;
grant execute on function public.respond_proposal(uuid, boolean, text, text, text) to anon, authenticated;

-- The client's proposal link also returns the signatures
create or replace function public.proposal_by_token(t uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('proposal_no', p.proposal_no, 'kind', p.kind, 'title', p.title, 'location', p.location, 'client_name', p.client_name,
    'proposal_date', p.proposal_date, 'valid_days', p.valid_days, 'total', p.total, 'content', p.content, 'status', p.status,
    'responded_at', p.responded_at, 'accepted_name', p.accepted_name, 'client_note', p.client_note,
    'accepted_sig', p.accepted_sig, 'accepted_sig_at', p.accepted_sig_at, 'owner_sig', public.owner_signature(),
    'ballpark', (select jsonb_build_object('proposal_no', b.proposal_no, 'kind', b.kind, 'title', b.title, 'location', b.location, 'client_name', b.client_name,
        'proposal_date', b.proposal_date, 'valid_days', b.valid_days, 'total', b.total, 'content', b.content, 'status', b.status,
        'responded_at', b.responded_at, 'accepted_name', b.accepted_name, 'accepted_sig', b.accepted_sig, 'accepted_sig_at', b.accepted_sig_at)
      from public.proposals b where b.id = p.ballpark_id))
  from public.proposals p where p.token = t and p.status <> 'draft'
$$;
grant execute on function public.proposal_by_token(uuid) to anon, authenticated;

-- Clients' own copies of their proposals also show the signature
drop function if exists public.client_proposals();
create function public.client_proposals()
returns table (id uuid, project_id text, proposal_no text, kind text, title text, location text, client_name text, proposal_date date,
               valid_days int, total numeric, content jsonb, status text, responded_at timestamptz, accepted_name text,
               accepted_sig text, accepted_sig_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.project_id, p.proposal_no, p.kind, p.title, p.location, p.client_name, p.proposal_date, p.valid_days, p.total, p.content, p.status,
         p.responded_at, p.accepted_name, p.accepted_sig, p.accepted_sig_at
  from public.proposals p
  where p.project_id is not null and public.my_role() = 'client' and public.is_member(p.project_id)
$$;
grant execute on function public.client_proposals() to authenticated;
