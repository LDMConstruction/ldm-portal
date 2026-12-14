-- LDM Portal update 013: receipt number and "sales invoice issued" on every cost, to total the costs covered by a sales invoice.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
alter table public.costs add column if not exists receipt_no text not null default '';
alter table public.costs add column if not exists sales_invoice boolean not null default false;

-- employees' view of every cost on their projects now includes the receipt details
drop function if exists public.project_cost_log();
create function public.project_cost_log()
returns table (id uuid, project_id text, date date, stage text, category text, description text, amount numeric,
               paid_from text, reimbursed boolean, created_by uuid, receipt_no text, sales_invoice boolean)
language sql stable security definer set search_path = public as $$
  select k.id, k.project_id, k.date, k.stage::text, k.category, k.description, k.amount, k.paid_from::text, k.reimbursed, k.created_by, k.receipt_no, k.sales_invoice
  from public.costs k
  where public.is_owner() or (public.my_role() = 'employee' and public.is_member(k.project_id))
  order by k.date desc, k.created_at desc
$$;
grant execute on function public.project_cost_log() to authenticated;
