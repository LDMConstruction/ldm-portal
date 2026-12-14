-- LDM Portal update 017: each project's own phase list and checklist items (phase plan).
-- Item progress is kept in phase_progress like phase progress, so employees can update it as before.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
alter table public.projects add column if not exists phase_plan jsonb;
