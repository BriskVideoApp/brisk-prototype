-- One-use synthetic fake-provider proof. Never creates a live-provider allowance.
-- Target: synthetic brisk-foundation-test / ujfxeoyfpobxvvhdxqnu only.
-- Fake provider only. No live-provider allowance or credential is introduced.
begin;

create table brisk_private.brief_ai_test_allowance (
  id smallint primary key check (id = 1),
  project_id uuid not null references brisk.projects(id)
    check (project_id = 'd31eaa64-c2e8-4002-bd9c-8d16ee1bb415'),
  expected_project_revision bigint not null check (expected_project_revision > 0),
  brief_revision_id uuid not null
    check (brief_revision_id = '95ac11f1-5a34-4666-89de-c487ad74ba7c'),
  foreign key (brief_revision_id, project_id) references brisk.brief_revisions(id, project_id),
  provider_mode text not null check (provider_mode = 'fake'),
  priced_model text not null check (priced_model = 'gpt-6-luna'),
  input_token_ceiling integer not null check (input_token_ceiling = 1024),
  output_token_ceiling integer not null check (output_token_ceiling = 1024),
  ceiling_nano_usd bigint not null check (ceiling_nano_usd = 10000000),
  expires_at timestamptz not null,
  disabled_at timestamptz,
  consumed_at timestamptz,
  consumed_by uuid references auth.users(id),
  reserved_nano_usd bigint,
  check ((consumed_at is null and consumed_by is null and reserved_nano_usd is null)
    or (consumed_at is not null and consumed_by is not null and reserved_nano_usd is not null
        and reserved_nano_usd = 614400 and reserved_nano_usd <= ceiling_nano_usd))
);
alter table brisk_private.brief_ai_test_allowance enable row level security;
-- No table policy or direct table grant. Only the owner-run checked RPC can write.
revoke all on table brisk_private.brief_ai_test_allowance from public, anon, authenticated, service_role;

do $$
declare v_project brisk.projects%rowtype; v_head uuid;
begin
  select * into v_project from brisk.projects
    where id = 'd31eaa64-c2e8-4002-bd9c-8d16ee1bb415'
      and studio_id = '62f440e0-dc70-43c0-8692-8cb381e0540b'
      and client_company_id = '52abad1d-26e5-443b-93b1-7cde780ed41e'
    for share;
  if not found then raise exception 'Approved synthetic project tuple unavailable' using errcode = 'P0002'; end if;
  select id into v_head from brisk.brief_revisions where project_id = v_project.id
    order by revision_number desc limit 1;
  if v_head is distinct from '95ac11f1-5a34-4666-89de-c487ad74ba7c'::uuid then
    raise exception 'Approved synthetic saved Brief changed; review required' using errcode = 'PT409';
  end if;
  -- No UPSERT, refill, reset, automatic renewal or caller-chosen allowance ID.
  insert into brisk_private.brief_ai_test_allowance
    (id, project_id, expected_project_revision, brief_revision_id, provider_mode, priced_model,
     input_token_ceiling, output_token_ceiling, ceiling_nano_usd, expires_at)
    values (1, v_project.id, v_project.revision, v_head, 'fake', 'gpt-6-luna',
            1024, 1024, 10000000, clock_timestamp() + interval '24 hours');
end $$;

create function brisk_test_api.reserve_fake_brief_ai_attempt(
  p_project_id uuid, p_expected_project_revision bigint, p_expected_brief_revision_id uuid
) returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_project brisk.projects%rowtype;
  v_head uuid;
  v_claimed smallint;
begin
  if v_actor is null or p_project_id is distinct from 'd31eaa64-c2e8-4002-bd9c-8d16ee1bb415'::uuid then
    raise exception 'Approved Studio project access required' using errcode = '42501';
  end if;
  select * into v_project from brisk.projects
    where id = p_project_id and studio_id = '62f440e0-dc70-43c0-8692-8cb381e0540b'
      and client_company_id = '52abad1d-26e5-443b-93b1-7cde780ed41e'
    for share;
  if not found then raise exception 'Approved Studio project access required' using errcode = '42501'; end if;
  -- Authenticated is a database role shared by Clients and Studio users.
  -- Enforce the application role here, not merely in the browser or EXECUTE grant.
  if not brisk_private.is_studio_staff(v_project.studio_id, v_actor) then
    raise exception 'Active Studio Admin or Staff required' using errcode = '42501';
  end if;
  perform 1 from brisk.studio_memberships
    where studio_id = v_project.studio_id and user_id = v_actor
      and access_level in ('studio_admin', 'studio_staff') and state = 'active' and revoked_at is null
    for share;
  if not found then raise exception 'Active Studio Admin or Staff required' using errcode = '42501'; end if;
  select id into v_head from brisk.brief_revisions where project_id = p_project_id
    order by revision_number desc limit 1;
  if p_expected_project_revision is distinct from v_project.revision
    or p_expected_brief_revision_id is distinct from v_head
    or v_head is distinct from '95ac11f1-5a34-4666-89de-c487ad74ba7c'::uuid then
    raise exception 'Saved Brief changed; review required' using errcode = 'PT409';
  end if;
  update brisk_private.brief_ai_test_allowance
    set consumed_at = clock_timestamp(), consumed_by = v_actor, reserved_nano_usd = 614400
    where id = 1 and project_id = p_project_id and provider_mode = 'fake'
      and expected_project_revision = p_expected_project_revision
      and brief_revision_id = p_expected_brief_revision_id
      and consumed_at is null and disabled_at is null and expires_at > clock_timestamp()
    returning id into v_claimed;
  -- Deliberately no generic claim_operation/replay receipt: only the winning
  -- invocation may start one fake evaluation after this transaction commits.
  return jsonb_build_object('claimed', v_claimed is not null, 'provider_mode', 'fake');
end $$;

revoke all on function brisk_test_api.reserve_fake_brief_ai_attempt(uuid,bigint,uuid)
  from public, anon, authenticated, service_role;
grant execute on function brisk_test_api.reserve_fake_brief_ai_attempt(uuid,bigint,uuid) to authenticated;
-- Existing schema usage, roles, project RLS, memberships and Brief data unchanged.
notify pgrst, 'reload schema';
commit;
