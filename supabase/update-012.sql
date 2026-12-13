-- LDM Portal update 012: employees see every cost logged on the projects they are assigned to
-- (by anyone: the owner, other employees, client paid items), read only, through a function.
-- Their own Running Cost page and petty cash totals are unchanged.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
create or replace function public.project_cost_log()
returns table (id uuid, project_id text, date date, stage text, category text, description text, amount numeric,
               paid_from text, reimbursed boolean, created_by uuid)
language sql stable security definer set search_path = public as $$
  select k.id, k.project_id, k.date, k.stage::text, k.category, k.description, k.amount, k.paid_from::text, k.reimbursed, k.created_by
  from public.costs k
  where public.is_owner() or (public.my_role() = 'employee' and public.is_member(k.project_id))
  order by k.date desc, k.created_at desc
$$;
grant execute on function public.project_cost_log() to authenticated;
