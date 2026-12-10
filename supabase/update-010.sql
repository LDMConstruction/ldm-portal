-- LDM Portal update 010: cost plus PM fee billing, monthly or at close out (set per project).
-- Run once in Supabase after update-009: SQL Editor > New query > paste > Run. Safe to run again.
alter table public.project_finance add column if not exists pm_fee_billing text not null default 'closeout';
alter table public.project_finance drop constraint if exists project_finance_pm_fee_billing_check;
alter table public.project_finance add constraint project_finance_pm_fee_billing_check check (pm_fee_billing in ('monthly', 'closeout'));

create or replace function public.cost_plus_ledger()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'project_id', p.id, 'fee_pct', f.pm_fee_pct, 'fee_billing', f.pm_fee_billing, 'budget', f.direct_cost,
    'costs', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'date', k.date, 'category', k.category, 'description', k.description,
                         'amount', k.amount, 'by_client', k.paid_from = 'client' and not k.reimbursed) order by k.date, k.created_at)
                       from public.costs k where k.project_id = p.id and k.stage = 'Construction'), '[]'::jsonb))), '[]'::jsonb)
  from public.projects p join public.project_finance f on f.project_id = p.id
  where f.contract_type = 'cost_plus' and (public.is_owner() or (public.my_role() = 'client' and public.is_member(p.id)))
$$;
grant execute on function public.cost_plus_ledger() to authenticated;
