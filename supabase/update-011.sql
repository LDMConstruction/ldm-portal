-- LDM Portal update 011: cost plus agreements.
-- Onboarding an accepted cost plus agreement creates a cost plus project (PM fee %, fee billing, estimated direct cost)
-- and adds the initial project fund as its first payment. Needs update-009 and update-010 first.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.

create or replace function public.onboard_proposal(pid uuid, project_name text)
returns text language plpgsql security definer set search_path = public as $$
declare p public.proposals; b public.proposals; new_id text; pay jsonb; i int := 0; uid uuid; has_ms boolean; bp numeric := 0; bp_no text := '';
begin
  if not public.is_owner() then raise exception 'Only the owner can onboard clients'; end if;
  select * into p from public.proposals where id = pid;
  if p.id is null then raise exception 'Proposal not found'; end if;
  if p.project_id is not null then return p.project_id; end if;
  if p.kind = 'Cost Plus' then
    new_id := 'p-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    insert into public.projects (id, name, client_name, contact, scope, location, status, phase, onboard_date, start_date, notes)
    values (new_id, coalesce(nullif(trim(project_name), ''), p.title), p.client_name, concat_ws(' · ', nullif(p.client_email, ''), nullif(p.client_phone, '')),
            p.title, p.location, 'Onboarded', case when coalesce((p.content ->> 'design_fee')::numeric, 0) > 0 then 'Design' else 'Mobilization' end, current_date,
            coalesce(to_date(nullif(p.content ->> 'start_month', '') || '-01', 'YYYY-MM-DD'), current_date),
            'From cost plus agreement ' || p.proposal_no || '.');
    insert into public.project_finance (project_id, design_contract, construction_contract, direct_cost, contract_type, pm_fee_pct, pm_fee_billing)
    values (new_id, coalesce((p.content ->> 'design_fee')::numeric, 0), p.total - coalesce((p.content ->> 'design_fee')::numeric, 0), coalesce(nullif((p.content ->> 'owner_budget')::numeric, 0), (p.content ->> 'budget')::numeric, 0), 'cost_plus', coalesce((p.content ->> 'fee_pct')::numeric, 0),
            case when p.content ->> 'fee_billing' = 'monthly' then 'monthly' else 'closeout' end);
    if coalesce((p.content ->> 'design_fee')::numeric, 0) > 0 then
      for pay in select * from jsonb_array_elements(coalesce(p.content -> 'design_payments', '[]'::jsonb)) loop
        i := i + 1;
        insert into public.project_milestones (project_id, stage, label, milestone, percent, amount, sort)
        values (new_id, 'Design', coalesce(pay ->> 'label', ''), coalesce(pay ->> 'milestone', ''), coalesce((pay ->> 'pct')::numeric, 0),
                round((p.content ->> 'design_fee')::numeric * coalesce((pay ->> 'pct')::numeric, 0) / 100, 2), i);
      end loop;
    end if;
    if coalesce((p.content ->> 'deposit')::numeric, 0) > 0 then
      insert into public.project_milestones (project_id, stage, label, milestone, percent, amount, sort)
      values (new_id, 'Construction', 'Initial project fund', 'Before mobilization', 0, (p.content ->> 'deposit')::numeric, i + 1);
    end if;
    update public.proposals set status = 'onboarded', project_id = new_id where id = p.id;
    if coalesce(p.client_email, '') <> '' then
      select id into uid from public.profiles where lower(email) = lower(p.client_email) limit 1;
      if uid is not null then
        update public.profiles set role = 'client' where id = uid and role = 'pending';
        insert into public.project_members (project_id, user_id) values (new_id, uid) on conflict do nothing;
      end if;
    end if;
    return new_id;
  end if;
  if p.ballpark_id is not null then select * into b from public.proposals where id = p.ballpark_id; end if;
  has_ms := jsonb_typeof(p.content -> 'milestones') = 'array';
  if p.kind = 'Construction' then
    bp := coalesce((p.content -> 'finance' ->> 'construction')::numeric, 0); bp_no := p.proposal_no;
  elsif b.id is not null then
    bp := coalesce((b.content -> 'finance' ->> 'construction')::numeric, 0); bp_no := b.proposal_no;
  end if;
  new_id := 'p-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  insert into public.projects (id, name, client_name, contact, scope, location, status, phase, onboard_date, start_date, notes)
  values (new_id, coalesce(nullif(trim(project_name), ''), p.title), p.client_name, concat_ws(' · ', nullif(p.client_email, ''), nullif(p.client_phone, '')),
          p.title, p.location, 'Onboarded', 'Design', current_date, current_date,
          'From ' || lower(p.kind) || ' proposal ' || p.proposal_no ||
          case when bp > 0 then '. Construction ball park estimate ' || to_char(bp, 'FM999,999,999,990.00') || ' (' || bp_no || '), to be finalized after the design.' else '' end);
  if has_ms and p.content ? 'finance' then
    insert into public.project_finance (project_id, design_contract, construction_contract)
    values (new_id, coalesce((p.content -> 'finance' ->> 'design')::numeric, 0), 0);
  else
    insert into public.project_finance (project_id, design_contract, construction_contract) values (new_id, p.total, 0);
  end if;
  if has_ms then
    for pay in select * from jsonb_array_elements(p.content -> 'milestones') loop
      continue when pay ->> 'stage' = 'Construction';
      i := i + 1;
      insert into public.project_milestones (project_id, stage, label, milestone, percent, amount, sort)
      values (new_id, 'Design', coalesce(pay ->> 'label', ''), coalesce(pay ->> 'milestone', ''),
              coalesce((pay ->> 'pct')::numeric, 0), coalesce((pay ->> 'amount')::numeric, 0), i);
    end loop;
  else
    for pay in select * from jsonb_array_elements(coalesce(p.content -> 'payments', '[]'::jsonb)) loop
      i := i + 1;
      insert into public.project_milestones (project_id, stage, label, milestone, percent, amount, sort)
      values (new_id, 'Design', coalesce(pay ->> 'label', ''), coalesce(pay ->> 'milestone', ''), coalesce((pay ->> 'pct')::numeric, 0),
              round(p.total * coalesce((pay ->> 'pct')::numeric, 0) / 100, 2), i);
    end loop;
  end if;
  update public.proposals set status = 'onboarded', project_id = new_id where id = p.id;
  if b.id is not null then update public.proposals set status = 'onboarded', project_id = new_id where id = b.id and project_id is null; end if;
  if coalesce(p.client_email, '') <> '' then
    select id into uid from public.profiles where lower(email) = lower(p.client_email) limit 1;
    if uid is not null then
      update public.profiles set role = 'client' where id = uid and role = 'pending';
      insert into public.project_members (project_id, user_id) values (new_id, uid) on conflict do nothing;
    end if;
  end if;
  return new_id;
end $$;

grant execute on function public.onboard_proposal(uuid, text) to authenticated;
