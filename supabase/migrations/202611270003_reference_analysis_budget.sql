-- Share the existing Studio allowance for reference analysis. Other AI surfaces
-- retain their original caller checks. Each analysis hold belongs to its caller.
alter table brisk_private.ask_brisk_preview_requests add column reference_actor_id uuid;

create function brisk_test_api.reference_analysis_budget(
  p_studio uuid, p_budget_id uuid, p_action text, p_request_id uuid default null, p_estimate_nano_usd bigint default null
) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog as $$
declare
  actor uuid := brisk_private.current_user_id();
  held bigint;
begin
  if not brisk_private.is_studio_staff(p_studio) then
    raise exception 'Studio membership required' using errcode='42501';
  end if;
  if p_action='reserve' then
    if p_request_id is null or coalesce(p_estimate_nano_usd,0)<=0 then
      raise exception 'Invalid reservation' using errcode='22023';
    end if;
    update brisk_private.ask_brisk_preview_budgets
      set reserved_nano_usd=reserved_nano_usd+p_estimate_nano_usd, request_count=request_count+1
      where id=p_budget_id and studio_id=p_studio and expires_at>clock_timestamp()
        and p_estimate_nano_usd<=limit_nano_usd-spent_nano_usd-reserved_nano_usd;
    if not found then return null; end if;
    insert into brisk_private.ask_brisk_preview_requests(id,budget_id,reserved_nano_usd,reference_actor_id)
      values (p_request_id,p_budget_id,p_estimate_nano_usd,actor);
    perform brisk_private.write_audit(p_studio,null,actor,'reference.analysis.requested','studio',p_studio);
  elsif p_action='settle' then
    update brisk_private.ask_brisk_preview_requests r set estimated_nano_usd=p_estimate_nano_usd
      from brisk_private.ask_brisk_preview_budgets b
      where r.id=p_request_id and r.budget_id=p_budget_id and r.reference_actor_id=actor
        and b.id=p_budget_id and b.studio_id=p_studio and r.estimated_nano_usd is null
        and p_estimate_nano_usd between 0 and r.reserved_nano_usd
      returning r.reserved_nano_usd into held;
    if not found then return null; end if;
    update brisk_private.ask_brisk_preview_budgets
      set reserved_nano_usd=reserved_nano_usd-held,spent_nano_usd=spent_nano_usd+p_estimate_nano_usd
      where id=p_budget_id;
  elsif p_action is distinct from 'read' then
    raise exception 'Unknown budget action' using errcode='22023';
  end if;
  return (select jsonb_build_object('remaining_nano_usd',limit_nano_usd-spent_nano_usd-reserved_nano_usd)
    from brisk_private.ask_brisk_preview_budgets where id=p_budget_id and studio_id=p_studio and expires_at>now());
end
$$;
revoke all on function brisk_test_api.reference_analysis_budget(uuid,uuid,text,uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.reference_analysis_budget(uuid,uuid,text,uuid,bigint) to authenticated;
