-- LDM Portal update 018: 12% VAT and 2% withholding tax (WTH) on payment requests and collections.
-- Payment requests: tick "Add 12% VAT" and/or "Less 2% WTH"; the client sees the net amount due.
-- Collections: the amount is what counts against the contract; VAT and WTH are stored separately,
-- so cash received = amount + VAT - WTH.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.

alter table public.project_milestones add column if not exists vat boolean not null default false;
alter table public.project_milestones add column if not exists wht boolean not null default false;
alter table public.collections add column if not exists vat numeric(14, 2) not null default 0;
alter table public.collections add column if not exists wht numeric(14, 2) not null default 0;
