create table brisk_private.studio_brief_ai_budgets (
  studio_id uuid primary key references brisk.studios(id) on delete cascade,
  limit_nano_usd bigint not null check (limit_nano_usd between 0 and 9007199254740991),
  spent_nano_usd bigint not null default 0 check (spent_nano_usd >= 0),
  reserved_nano_usd bigint not null default 0 check (reserved_nano_usd >= 0),
  expires_at timestamptz not null,
  check (spent_nano_usd + reserved_nano_usd <= limit_nano_usd)
);

create table brisk_private.studio_brief_ai_requests (
  id uuid primary key,
  studio_id uuid not null references brisk_private.studio_brief_ai_budgets(studio_id) on delete cascade,
  actor_id uuid not null,
  project_id text check (length(project_id) between 1 and 240),
  reserved_nano_usd bigint not null check (reserved_nano_usd > 0),
  estimated_nano_usd bigint check (estimated_nano_usd between 0 and reserved_nano_usd),
  created_at timestamptz not null default now()
);
create index on brisk_private.studio_brief_ai_requests(studio_id);

alter table brisk_private.studio_brief_ai_budgets enable row level security;
alter table brisk_private.studio_brief_ai_requests enable row level security;
revoke all on brisk_private.studio_brief_ai_budgets, brisk_private.studio_brief_ai_requests
  from public, anon, authenticated, service_role;

create function brisk_private.studio_brief_ai_budget(
  p_studio uuid, p_project text, p_action text, p_request_id uuid, p_estimate_nano_usd bigint
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid := brisk_private.current_user_id();
  held bigint;
begin
  perform 1 from brisk.studio_memberships where studio_id=p_studio and user_id=actor
    and state='active' and revoked_at is null and access_level in ('studio_admin','studio_staff') for share;
  if not found or (p_project is not null and not exists (
    select from brisk_private.studio_work_records where studio_id=p_studio and kind='project' and id=p_project
      and data->>'status' is distinct from 'Archived'
  )) then
    raise exception 'Studio access required' using errcode='42501';
  end if;

  if p_action='reserve' then
    if p_request_id is null or coalesce(p_estimate_nano_usd, 0)<=0 then
      raise exception 'Invalid reservation' using errcode='22023';
    end if;
    update brisk_private.studio_brief_ai_budgets
      set reserved_nano_usd=reserved_nano_usd+p_estimate_nano_usd
      where studio_id=p_studio and expires_at>clock_timestamp()
        and p_estimate_nano_usd<=limit_nano_usd-spent_nano_usd-reserved_nano_usd;
    if not found then return null; end if;
    insert into brisk_private.studio_brief_ai_requests(id,studio_id,actor_id,project_id,reserved_nano_usd)
      values(p_request_id,p_studio,actor,p_project,p_estimate_nano_usd);
  elsif p_action='settle' then
    -- Lock the budget first, in the same order as reservation.
    perform 1 from brisk_private.studio_brief_ai_budgets where studio_id=p_studio for update;
    update brisk_private.studio_brief_ai_requests
      set estimated_nano_usd=p_estimate_nano_usd
      where id=p_request_id and studio_id=p_studio and actor_id=actor and project_id is not distinct from p_project
        and estimated_nano_usd is null and p_estimate_nano_usd between 0 and reserved_nano_usd
      returning reserved_nano_usd into held;
    if not found then return null; end if;
    update brisk_private.studio_brief_ai_budgets
      set reserved_nano_usd=reserved_nano_usd-held, spent_nano_usd=spent_nano_usd+p_estimate_nano_usd
      where studio_id=p_studio;
  elsif p_action is distinct from 'read' then
    raise exception 'Unknown budget action' using errcode='22023';
  end if;

  return (select jsonb_build_object('remaining_nano_usd',limit_nano_usd-spent_nano_usd-reserved_nano_usd)
    from brisk_private.studio_brief_ai_budgets where studio_id=p_studio and expires_at>clock_timestamp());
end
$$;

create function brisk_test_api.studio_brief_ai_budget(
  p_studio uuid, p_project text, p_action text, p_request_id uuid default null, p_estimate_nano_usd bigint default null
) returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select brisk_private.studio_brief_ai_budget(p_studio,p_project,p_action,p_request_id,p_estimate_nano_usd);
$$;

revoke all on function brisk_private.studio_brief_ai_budget(uuid,text,text,uuid,bigint),
  brisk_test_api.studio_brief_ai_budget(uuid,text,text,uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function brisk_private.studio_brief_ai_budget(uuid,text,text,uuid,bigint),
  brisk_test_api.studio_brief_ai_budget(uuid,text,text,uuid,bigint) to authenticated;
