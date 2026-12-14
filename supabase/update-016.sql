-- LDM Portal update 016: custom progress weights per project (phase and stage weights).
-- Projects without custom weights use the portal's default weights.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
alter table public.projects add column if not exists phase_weights jsonb;
