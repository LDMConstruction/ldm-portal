-- LDM Portal update 019: partial payments on payment requests.
-- Each collection recorded from "Record payment" is linked to its payment request, so the portal can
-- show how much has been paid, the balance still due, and mark the request paid only when it is fully settled.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.

alter table public.collections add column if not exists milestone_id uuid references public.project_milestones(id) on delete set null;
create index if not exists collections_milestone_idx on public.collections (milestone_id);
