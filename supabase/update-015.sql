-- LDM Portal update 015: weekly reports keep the progress of the current stage (e.g. Construction Phase 45%)
-- as of the week they were written, so clients see stage progress instead of the overall project figure.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
alter table public.reports add column if not exists stage_progress_snapshot int;
