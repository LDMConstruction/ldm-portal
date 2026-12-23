-- LDM Portal update 027: a cost for each scope line.
-- The owner enters a cost for each line of the construction schedule (or splits the construction contract).
-- Costs stay owner-only here; the weights worked out from them are saved with the project's phases,
-- so employees and clients see the same progress % without seeing any amounts.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
alter table public.project_finance add column if not exists scope_costs jsonb not null default '{}'::jsonb;
