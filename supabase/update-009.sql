-- LDM Portal update 009: cost plus contracts (direct cost + project management fee)
-- 1. Each project gets a contract type: lump sum (as before) or cost plus with a PM fee %.
-- 2. Clients on a cost plus project can see every construction cost incurred, through a
--    read only function. Lump sum clients still see no costs.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.

alter table public.project_finance add column if not exists contract_type text not null default 'lump_sum';
alter table public.project_finance add column if not exists pm_fee_pct numeric(6, 2) not null default 0;
alter table public.project_finance drop constraint if exists project_finance_contract_type_check;
alter table public.project_finance add constraint project_finance_contract_type_check check (contract_type in ('lump_sum', 'cost_plus'));

-- Every construction cost of the cost plus projects the caller may see
create or replace function public.cost_plus_ledger()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'project_id', p.id, 'fee_pct', f.pm_fee_pct, 'budget', f.direct_cost,
    'costs', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'date', k.date, 'category', k.category, 'description', k.description,
                         'amount', k.amount, 'by_client', k.paid_from = 'client' and not k.reimbursed) order by k.date, k.created_at)
                       from public.costs k where k.project_id = p.id and k.stage = 'Construction'), '[]'::jsonb))), '[]'::jsonb)
  from public.projects p join public.project_finance f on f.project_id = p.id
  where f.contract_type = 'cost_plus' and (public.is_owner() or (public.my_role() = 'client' and public.is_member(p.id)))
$$;

grant execute on function public.cost_plus_ledger() to authenticated;
