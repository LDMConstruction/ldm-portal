-- LDM Portal update 024: discounts.
--   * project_finance: a discount on the design contract and on the construction contract. The contract amounts
--     stored are after discount; the discount is kept so the edit form can show the price before discount.
--   * project_milestones (payment requests) and progress_billings: a discount on that one request or billing.
--     The amount stored is after discount, so VAT, WTH and the amount due already follow it.
-- Proposal discounts are kept inside the proposal itself and need nothing here.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.

alter table public.project_finance add column if not exists design_discount numeric not null default 0;
alter table public.project_finance add column if not exists construction_discount numeric not null default 0;
alter table public.project_milestones add column if not exists discount numeric not null default 0;
alter table public.progress_billings add column if not exists discount numeric not null default 0;
