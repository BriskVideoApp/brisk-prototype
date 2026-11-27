-- Preview budgets are provisioned by the operator for one signed-in Studio
-- Admin. Amounts are integer billionths of a US dollar.
create table brisk_private.ask_brisk_preview_budgets (
  id uuid primary key,
  studio_id uuid not null references brisk.studios(id),
  actor_id uuid not null references brisk.profiles(user_id),
  expires_at timestamptz not null,
  limit_nano_usd bigint not null check (limit_nano_usd > 0),
  reserved_nano_usd bigint not null default 0 check (reserved_nano_usd >= 0),
  spent_nano_usd bigint not null default 0 check (spent_nano_usd >= 0),
  request_count integer not null default 0,
  check (spent_nano_usd + reserved_nano_usd <= limit_nano_usd)
);
create table brisk_private.ask_brisk_preview_requests (
  id uuid primary key,
  budget_id uuid not null references brisk_private.ask_brisk_preview_budgets(id),
  reserved_nano_usd bigint not null check (reserved_nano_usd > 0),
  estimated_nano_usd bigint check (estimated_nano_usd between 0 and reserved_nano_usd)
);
alter table brisk_private.ask_brisk_preview_budgets enable row level security;
alter table brisk_private.ask_brisk_preview_requests enable row level security;
revoke all on brisk_private.ask_brisk_preview_budgets, brisk_private.ask_brisk_preview_requests from public, anon, authenticated, service_role;

create function brisk_test_api.read_ask_brisk_budget(p_budget_id uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  actor uuid := brisk_private.studio_owner_name_actor();
  studio uuid := (brisk_api.read_first_studio()->>'studio_id')::uuid;
begin
  return (select jsonb_build_object('limit_nano_usd', limit_nano_usd, 'spent_nano_usd', spent_nano_usd,
      'remaining_nano_usd', limit_nano_usd - spent_nano_usd - reserved_nano_usd, 'request_count', request_count)
    from brisk_private.ask_brisk_preview_budgets
    where id = p_budget_id and actor_id = actor and studio_id = studio and expires_at > now());
end
$$;

create function brisk_test_api.reserve_ask_brisk_budget(p_budget_id uuid, p_request_id uuid, p_estimate_nano_usd bigint)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  actor uuid := brisk_private.studio_owner_name_actor();
  studio uuid := (brisk_api.read_first_studio()->>'studio_id')::uuid;
begin
  perform brisk_private.lock_studio_onboarding(studio, actor);
  if p_estimate_nano_usd is null or p_estimate_nano_usd <= 0 then
    raise exception 'Invalid AI budget reservation' using errcode = '22023';
  end if;
  update brisk_private.ask_brisk_preview_budgets
    set reserved_nano_usd = reserved_nano_usd + p_estimate_nano_usd, request_count = request_count + 1
    where id = p_budget_id and actor_id = actor and studio_id = studio and expires_at > clock_timestamp()
      and p_estimate_nano_usd <= limit_nano_usd - reserved_nano_usd - spent_nano_usd;
  if not found then return null; end if;
  insert into brisk_private.ask_brisk_preview_requests(id, budget_id, reserved_nano_usd)
    values (p_request_id, p_budget_id, p_estimate_nano_usd);
  perform brisk_private.write_audit(studio, null, actor, 'brief.ai_draft.requested', 'studio', studio);
  return brisk_test_api.read_ask_brisk_budget(p_budget_id);
end
$$;

create function brisk_test_api.settle_ask_brisk_budget(p_budget_id uuid, p_request_id uuid, p_estimate_nano_usd bigint)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  actor uuid := brisk_private.studio_owner_name_actor();
  studio uuid := (brisk_api.read_first_studio()->>'studio_id')::uuid;
  held bigint;
begin
  -- The request identifier is generated and retained on the server only.
  -- A browser or MCP caller never receives it and cannot release another hold.
  update brisk_private.ask_brisk_preview_requests r
    set estimated_nano_usd = p_estimate_nano_usd
    from brisk_private.ask_brisk_preview_budgets b
    where r.id = p_request_id and r.budget_id = p_budget_id and b.id = r.budget_id
      and b.actor_id = actor and b.studio_id = studio and r.estimated_nano_usd is null
      and p_estimate_nano_usd between 0 and r.reserved_nano_usd
    returning r.reserved_nano_usd into held;
  if not found then return null; end if;
  update brisk_private.ask_brisk_preview_budgets
    set reserved_nano_usd = reserved_nano_usd - held, spent_nano_usd = spent_nano_usd + p_estimate_nano_usd
    where id = p_budget_id;
  return brisk_test_api.read_ask_brisk_budget(p_budget_id);
end
$$;

revoke all on function brisk_test_api.read_ask_brisk_budget(uuid), brisk_test_api.reserve_ask_brisk_budget(uuid,uuid,bigint),
  brisk_test_api.settle_ask_brisk_budget(uuid,uuid,bigint) from public, anon, authenticated, service_role;
grant execute on function brisk_test_api.read_ask_brisk_budget(uuid), brisk_test_api.reserve_ask_brisk_budget(uuid,uuid,bigint),
  brisk_test_api.settle_ask_brisk_budget(uuid,uuid,bigint) to authenticated;
