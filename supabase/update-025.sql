-- LDM Portal update 025: clients see their contract discounts.
-- The client's project page shows "Contract price ₱X, less ₱Y discount" under each contract.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.

-- (from update-024, in case it was skipped)
alter table public.project_finance add column if not exists design_discount numeric not null default 0;
alter table public.project_finance add column if not exists construction_discount numeric not null default 0;

drop function if exists public.client_summary();
create function public.client_summary()
returns table (project_id text, contract numeric, design_contract numeric, construction_contract numeric,
               paid numeric, reimbursed numeric, reimbursement_pending numeric, design_discount numeric, construction_discount numeric)
language sql stable security definer set search_path = public as $$
  select p.id,
         coalesce(f.design_contract, 0) + coalesce(f.construction_contract, 0),
         coalesce(f.design_contract, 0), coalesce(f.construction_contract, 0),
         coalesce((select sum(c.amount) from public.collections c where c.project_id = p.id), 0),
         coalesce((select sum(k.amount) from public.costs k where k.project_id = p.id and k.paid_from = 'client' and k.reimbursed), 0),
         coalesce((select sum(k.amount) from public.costs k where k.project_id = p.id and k.paid_from = 'client' and not k.reimbursed), 0),
         coalesce(f.design_discount, 0), coalesce(f.construction_discount, 0)
  from public.projects p
  left join public.project_finance f on f.project_id = p.id
  where public.is_owner() or (public.my_role() = 'client' and public.is_member(p.id))
$$;
grant execute on function public.client_summary() to authenticated;
