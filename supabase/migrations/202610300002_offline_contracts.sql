-- Offline contract hardening for the Brisk test foundation.

alter table brisk.studios add column revision bigint not null default 1 check (revision > 0);
alter table brisk.client_companies add column revision bigint not null default 1 check (revision > 0);
alter table brisk.projects add column revision bigint not null default 1 check (revision > 0);
alter table brisk.projects add unique (studio_id, id, client_company_id);

alter table brisk.project_invitations
  add column token_hash text,
  add column expires_at timestamptz;
update brisk.project_invitations
  set token_hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(id::text, 'UTF8')), 'hex'),
      expires_at = created_at + interval '7 days';
alter table brisk.project_invitations
  alter column token_hash set not null,
  alter column expires_at set not null,
  add check (token_hash ~ '^[0-9a-f]{64}$'),
  add check (expires_at > created_at),
  add unique (token_hash);

-- Invitation digests are authentication material. Application sessions can
-- inspect invitation metadata through RLS, but never retrieve the digest.
revoke select on brisk.project_invitations from authenticated;
grant select (
  id, studio_id, project_id, client_company_id, invited_email, access_level,
  state, invited_by, accepted_by, created_at, accepted_at, revoked_at, expires_at
) on brisk.project_invitations to authenticated;

-- Bind grants to stable membership identity and tenant/user scope. Access level
-- remains a checked attribute, not part of the FK, so authorised role changes
-- do not invalidate historical project-grant rows.
alter table brisk.studio_memberships add unique (id, studio_id, user_id);
alter table brisk.client_memberships add unique (id, studio_id, client_company_id, user_id);
alter table brisk.project_memberships
  add column client_company_id uuid,
  add column studio_membership_id uuid,
  add column client_membership_id uuid;

create or replace function brisk_private.bind_project_membership()
returns trigger language plpgsql security definer
set search_path = pg_catalog, brisk
as $$
declare
  v_client uuid;
  v_studio_membership uuid;
  v_client_membership uuid;
begin
  select client_company_id into v_client from brisk.projects
    where id = new.project_id and studio_id = new.studio_id;
  if not found then raise exception 'Project scope not found' using errcode = '23503'; end if;
  if new.client_company_id is not null and new.client_company_id <> v_client then
    raise exception 'Project Client scope mismatch' using errcode = '23503';
  end if;
  new.client_company_id := v_client;
  if new.access_level = 'studio_freelancer' then
    select id into v_studio_membership from brisk.studio_memberships
      where studio_id = new.studio_id and user_id = new.user_id
        and access_level = 'studio_freelancer' and state = 'active';
    if new.studio_membership_id is not null and new.studio_membership_id <> v_studio_membership then
      raise exception 'Wrong Studio membership for project grant' using errcode = '23503';
    end if;
    new.studio_membership_id := v_studio_membership;
    new.client_membership_id := null;
    if new.studio_membership_id is null then
      raise exception 'Active Freelancer membership required' using errcode = '23503';
    end if;
  else
    select id into v_client_membership from brisk.client_memberships
      where studio_id = new.studio_id and client_company_id = v_client
        and user_id = new.user_id and access_level = new.access_level and state = 'active';
    if new.client_membership_id is not null and new.client_membership_id <> v_client_membership then
      raise exception 'Wrong Client membership for project grant' using errcode = '23503';
    end if;
    new.client_membership_id := v_client_membership;
    new.studio_membership_id := null;
    if new.client_membership_id is null then
      raise exception 'Active Client membership required' using errcode = '23503';
    end if;
  end if;
  return new;
end
$$;

create trigger project_membership_binding
  before insert or update of studio_id, project_id, user_id, access_level
  on brisk.project_memberships for each row
  execute function brisk_private.bind_project_membership();

alter table brisk.project_memberships
  alter column client_company_id set not null,
  add check (num_nonnulls(studio_membership_id, client_membership_id) = 1),
  add check (
    (access_level = 'studio_freelancer' and studio_membership_id is not null)
    or (access_level in ('client_owner', 'client_user') and client_membership_id is not null)
  ),
  add foreign key (studio_id, project_id, client_company_id)
    references brisk.projects(studio_id, id, client_company_id) on delete restrict,
  add foreign key (studio_membership_id, studio_id, user_id)
    references brisk.studio_memberships(id, studio_id, user_id) on delete restrict,
  add foreign key (client_membership_id, studio_id, client_company_id, user_id)
    references brisk.client_memberships(id, studio_id, client_company_id, user_id) on delete restrict;

-- Every project-owned record stores and validates the same tenant tuple.
create or replace function brisk_private.bind_project_scope()
returns trigger language plpgsql security definer
set search_path = pg_catalog, brisk
as $$
declare v_studio uuid; v_client uuid;
begin
  select studio_id, client_company_id into v_studio, v_client
    from brisk.projects where id = new.project_id;
  if not found then raise exception 'Project scope not found' using errcode = '23503'; end if;
  if new.studio_id is not null and new.studio_id <> v_studio then raise exception 'Project Studio scope mismatch' using errcode = '23503'; end if;
  if new.client_company_id is not null and new.client_company_id <> v_client then raise exception 'Project Client scope mismatch' using errcode = '23503'; end if;
  new.studio_id := v_studio;
  new.client_company_id := v_client;
  return new;
end
$$;

alter table brisk.briefs add column client_company_id uuid;
alter table brisk.brief_revisions add column studio_id uuid, add column client_company_id uuid, add column schema_version integer not null default 1;
alter table brisk.scripts add column client_company_id uuid;
alter table brisk.script_revisions add column studio_id uuid, add column client_company_id uuid, add column schema_version integer not null default 1;
alter table brisk.media_assets add column client_company_id uuid;
alter table brisk.media_versions add column studio_id uuid, add column client_company_id uuid;
alter table brisk.approval_targets add column studio_id uuid, add column client_company_id uuid;
alter table brisk.client_releases add column studio_id uuid, add column client_company_id uuid;
alter table brisk.approvals add column studio_id uuid, add column client_company_id uuid;
alter table brisk.project_comments add column studio_id uuid, add column client_company_id uuid;
alter table brisk.project_costs add column studio_id uuid, add column client_company_id uuid;
alter table brisk.audit_events add column client_company_id uuid;

create trigger briefs_scope before insert or update of project_id on brisk.briefs for each row execute function brisk_private.bind_project_scope();
create trigger brief_revisions_scope before insert or update of project_id on brisk.brief_revisions for each row execute function brisk_private.bind_project_scope();
create trigger scripts_scope before insert or update of project_id on brisk.scripts for each row execute function brisk_private.bind_project_scope();
create trigger script_revisions_scope before insert or update of project_id on brisk.script_revisions for each row execute function brisk_private.bind_project_scope();
create trigger media_assets_scope before insert or update of project_id on brisk.media_assets for each row execute function brisk_private.bind_project_scope();
create trigger media_versions_scope before insert or update of project_id on brisk.media_versions for each row execute function brisk_private.bind_project_scope();
create trigger approval_targets_scope before insert or update of project_id on brisk.approval_targets for each row execute function brisk_private.bind_project_scope();
create trigger client_releases_scope before insert or update of project_id on brisk.client_releases for each row execute function brisk_private.bind_project_scope();
create trigger approvals_scope before insert or update of project_id on brisk.approvals for each row execute function brisk_private.bind_project_scope();
create trigger project_comments_scope before insert or update of project_id on brisk.project_comments for each row execute function brisk_private.bind_project_scope();
create trigger project_costs_scope before insert or update of project_id on brisk.project_costs for each row execute function brisk_private.bind_project_scope();
create trigger audit_events_scope before insert or update of project_id on brisk.audit_events for each row when (new.project_id is not null) execute function brisk_private.bind_project_scope();

alter table brisk.briefs alter column client_company_id set not null;
alter table brisk.brief_revisions alter column studio_id set not null, alter column client_company_id set not null;
alter table brisk.scripts alter column client_company_id set not null;
alter table brisk.script_revisions alter column studio_id set not null, alter column client_company_id set not null;
alter table brisk.media_assets alter column client_company_id set not null;
alter table brisk.media_versions alter column studio_id set not null, alter column client_company_id set not null;
alter table brisk.approval_targets alter column studio_id set not null, alter column client_company_id set not null;
alter table brisk.client_releases alter column studio_id set not null, alter column client_company_id set not null;
alter table brisk.approvals alter column studio_id set not null, alter column client_company_id set not null;
alter table brisk.project_comments alter column studio_id set not null, alter column client_company_id set not null;
alter table brisk.project_costs alter column studio_id set not null, alter column client_company_id set not null;

alter table brisk.briefs add foreign key (studio_id, project_id, client_company_id) references brisk.projects(studio_id, id, client_company_id);
alter table brisk.brief_revisions add foreign key (studio_id, project_id, client_company_id) references brisk.projects(studio_id, id, client_company_id);
alter table brisk.scripts add foreign key (studio_id, project_id, client_company_id) references brisk.projects(studio_id, id, client_company_id);
alter table brisk.script_revisions add foreign key (studio_id, project_id, client_company_id) references brisk.projects(studio_id, id, client_company_id);
alter table brisk.media_assets add foreign key (studio_id, project_id, client_company_id) references brisk.projects(studio_id, id, client_company_id);
alter table brisk.media_versions add foreign key (studio_id, project_id, client_company_id) references brisk.projects(studio_id, id, client_company_id);
alter table brisk.approval_targets add foreign key (studio_id, project_id, client_company_id) references brisk.projects(studio_id, id, client_company_id);
alter table brisk.client_releases add foreign key (studio_id, project_id, client_company_id) references brisk.projects(studio_id, id, client_company_id);
alter table brisk.approvals add foreign key (studio_id, project_id, client_company_id) references brisk.projects(studio_id, id, client_company_id);
alter table brisk.project_comments add foreign key (studio_id, project_id, client_company_id) references brisk.projects(studio_id, id, client_company_id);
alter table brisk.project_costs add foreign key (studio_id, project_id, client_company_id) references brisk.projects(studio_id, id, client_company_id);
alter table brisk.audit_events add foreign key (studio_id, project_id, client_company_id) references brisk.projects(studio_id, id, client_company_id);

-- Versioned content validators mirror the current BriefDraft and ScriptRow shapes.
create or replace function brisk_private.valid_brief_content(p_schema_version integer, p_content jsonb)
returns boolean language plpgsql immutable
set search_path = pg_catalog
as $$
declare
  v_field_id text;
  v_field jsonb;
begin
  if p_schema_version is distinct from 1 or jsonb_typeof(p_content) is distinct from 'object' then return false; end if;
  if jsonb_typeof(p_content -> 'logline') is distinct from 'string' then return false; end if;
  if jsonb_typeof(p_content -> 'fields') is distinct from 'object' then return false; end if;
  if (select count(*) from jsonb_object_keys(p_content -> 'fields')) <> 14 then return false; end if;
  foreach v_field_id in array array[
    'workingTitle','videoType','platform','description','purpose','audience','feeling','referenceVideos',
    'brandKit','liveFootage','voiceover','callToAction','deliverables','deadline'
  ] loop
    v_field := (p_content -> 'fields') -> v_field_id;
    if jsonb_typeof(v_field) is distinct from 'object' then return false; end if;
    if jsonb_typeof(v_field -> 'id') is distinct from 'string' or v_field ->> 'id' <> v_field_id then return false; end if;
    if jsonb_typeof(v_field -> 'label') is distinct from 'string' then return false; end if;
    if jsonb_typeof(v_field -> 'value') is distinct from 'string' then return false; end if;
    if jsonb_typeof(v_field -> 'confidence') is distinct from 'string'
        or v_field ->> 'confidence' not in ('confident','guess','missing') then return false; end if;
    if jsonb_typeof(v_field -> 'source') is distinct from 'string'
        or v_field ->> 'source' not in ('client_input','ai_inferred','manual_edit','missing') then return false; end if;
    if jsonb_typeof(v_field -> 'required') is distinct from 'boolean' then return false; end if;
  end loop;
  return true;
exception when others then
  return false;
end
$$;

create or replace function brisk_private.valid_script_content(p_schema_version integer, p_content jsonb)
returns boolean language plpgsql immutable
set search_path = pg_catalog
as $$
declare v_row jsonb;
begin
  if p_schema_version is distinct from 1 or jsonb_typeof(p_content) is distinct from 'object' then return false; end if;
  if jsonb_typeof(p_content -> 'rows') is distinct from 'array' then return false; end if;
  for v_row in select value from jsonb_array_elements(p_content -> 'rows') loop
    if jsonb_typeof(v_row) is distinct from 'object' then return false; end if;
    if jsonb_typeof(v_row -> 'id') is distinct from 'string' then return false; end if;
    if jsonb_typeof(v_row -> 'words') is distinct from 'string' then return false; end if;
    if jsonb_typeof(v_row -> 'visuals') is distinct from 'string' then return false; end if;
    if jsonb_typeof(v_row -> 'durationSeconds') is distinct from 'number' then return false; end if;
    if (v_row ->> 'durationSeconds')::numeric < 0 then return false; end if;
    if jsonb_typeof(v_row -> 'elementType') is distinct from 'string'
        or v_row ->> 'elementType' not in ('scene','action','character','dialogue','parenthetical','transition') then return false; end if;
    if jsonb_typeof(v_row -> 'media') is distinct from 'array' then return false; end if;
  end loop;
  return true;
exception when others then
  return false;
end
$$;

alter table brisk.brief_revisions add check (brisk_private.valid_brief_content(schema_version, content));
alter table brisk.script_revisions add check (brisk_private.valid_script_content(schema_version, content));

-- Comments bind to exactly one immutable revision/version in the same project.
alter table brisk.project_comments
  add column target_kind brisk.approval_target_kind,
  add column brief_revision_id uuid,
  add column script_revision_id uuid,
  add column media_version_id uuid,
  add check (num_nonnulls(brief_revision_id, script_revision_id, media_version_id) = 1),
  add check (
    (target_kind = 'brief_revision' and brief_revision_id is not null)
    or (target_kind = 'script_revision' and script_revision_id is not null)
    or (target_kind = 'media_version' and media_version_id is not null)
  ),
  add foreign key (brief_revision_id, project_id) references brisk.brief_revisions(id, project_id),
  add foreign key (script_revision_id, project_id) references brisk.script_revisions(id, project_id),
  add foreign key (media_version_id, project_id) references brisk.media_versions(id, project_id);

create or replace function brisk_private.comment_target_is_released(
  p_project_id uuid, p_target_kind brisk.approval_target_kind, p_target_id uuid
) returns boolean language sql stable security definer
set search_path = pg_catalog, brisk
as $$
  select exists (
    select 1 from brisk.approval_targets t
    join brisk.client_releases r on r.target_id = t.id and r.revoked_at is null
    where t.project_id = p_project_id and (
      (p_target_kind = 'brief_revision' and t.brief_revision_id = p_target_id)
      or (p_target_kind = 'script_revision' and t.script_revision_id = p_target_id)
      or (p_target_kind = 'media_version' and t.media_version_id = p_target_id)
    )
  )
$$;

create or replace function brisk_private.can_read_comment_target(
  p_project_id uuid, p_target_kind brisk.approval_target_kind, p_target_id uuid,
  p_user_id uuid default brisk_private.current_user_id()
) returns boolean language sql stable security definer
set search_path = pg_catalog, brisk
as $$
  select brisk_private.has_project_access(p_project_id, p_user_id) and (
    not brisk_private.is_project_client(p_project_id, p_user_id)
    or brisk_private.comment_target_is_released(p_project_id, p_target_kind, p_target_id)
    or case p_target_kind
      when 'brief_revision' then exists (
        select 1 from brisk.brief_revisions where id = p_target_id and project_id = p_project_id and created_by = p_user_id
      )
      when 'script_revision' then exists (
        select 1 from brisk.script_revisions where id = p_target_id and project_id = p_project_id and created_by = p_user_id
      )
      when 'media_version' then exists (
        select 1 from brisk.media_versions where id = p_target_id and project_id = p_project_id and created_by = p_user_id
      )
      else false
    end
  )
$$;

drop policy comments_select on brisk.project_comments;
create policy comments_select on brisk.project_comments for select to authenticated
  using (
    brisk_private.has_project_access(project_id)
    and (
      (not brisk_private.is_project_client(project_id))
      or (
        visibility = 'client_shared'
        and brisk_private.can_read_comment_target(
          project_id, target_kind, coalesce(brief_revision_id, script_revision_id, media_version_id)
        )
      )
    )
  );

create table brisk.operations (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid references brisk.studios(id) on delete restrict,
  actor_id uuid not null references brisk.profiles(user_id) on delete restrict,
  operation_kind text not null check (length(operation_kind) between 1 and 100),
  idempotency_key text not null check (length(idempotency_key) between 16 and 200),
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  result jsonb,
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz
);
create unique index operations_idempotency_scope on brisk.operations(
  coalesce(studio_id, '00000000-0000-0000-0000-000000000000'::uuid), actor_id, operation_kind, idempotency_key
);
create trigger operations_immutable before update or delete on brisk.operations
  for each row when (old.completed_at is not null) execute function brisk_private.reject_mutation();
alter table brisk.operations enable row level security;
create policy operations_select on brisk.operations for select to authenticated
  using (actor_id = brisk_private.current_user_id() or (studio_id is not null and brisk_private.is_studio_staff(studio_id)));
revoke all on brisk.operations from public, anon, authenticated, service_role;
grant select on brisk.operations to authenticated;

create or replace function brisk_private.claim_operation(
  p_studio_id uuid, p_kind text, p_key text, p_payload jsonb
) returns table(operation_id uuid, replayed boolean, prior_result jsonb)
language plpgsql volatile security definer
set search_path = pg_catalog, brisk
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  -- Built-in hashing is independent of the hosted pgcrypto extension schema.
  v_hash text := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_payload::text, 'UTF8')), 'hex');
  v_existing brisk.operations%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_key is null or length(p_key) < 16 then raise exception 'Idempotency key must be at least 16 characters' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(p_studio_id::text, 'none') || ':' || v_actor::text || ':' || p_kind || ':' || p_key, 0));
  select * into v_existing from brisk.operations
    where coalesce(studio_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = coalesce(p_studio_id, '00000000-0000-0000-0000-000000000000'::uuid)
      and actor_id = v_actor and operation_kind = p_kind and idempotency_key = p_key;
  if found then
    if v_existing.payload_hash <> v_hash then
      raise exception 'Idempotency key reused with different input' using errcode = '23505';
    end if;
    if v_existing.result is null then raise exception 'Operation is incomplete' using errcode = '40001'; end if;
    return query select v_existing.id, true, v_existing.result;
    return;
  end if;
  insert into brisk.operations(studio_id, actor_id, operation_kind, idempotency_key, payload_hash)
    values (p_studio_id, v_actor, p_kind, p_key, v_hash) returning id into operation_id;
  replayed := false;
  prior_result := null;
  return next;
end
$$;

create or replace function brisk_private.complete_operation(p_operation_id uuid, p_result jsonb)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk
as $$
begin
  update brisk.operations set result = p_result, completed_at = clock_timestamp()
    where id = p_operation_id and result is null;
  if not found then raise exception 'Operation completion conflict' using errcode = '40001'; end if;
  return p_result;
end
$$;

create or replace function brisk_private.lock_project_revision(p_project_id uuid, p_expected_revision bigint)
returns brisk.projects language plpgsql volatile security definer
set search_path = pg_catalog, brisk
as $$
declare v_project brisk.projects%rowtype;
begin
  select * into v_project from brisk.projects where id = p_project_id for update;
  if not found then raise exception 'Project not found' using errcode = 'P0002'; end if;
  if p_expected_revision is null or v_project.revision <> p_expected_revision then
    raise exception 'Stale project revision: expected %, current %', p_expected_revision, v_project.revision using errcode = '40001';
  end if;
  return v_project;
end
$$;

create or replace function brisk_private.advance_project_revision(p_project_id uuid)
returns bigint language plpgsql volatile security definer
set search_path = pg_catalog, brisk
as $$
declare v_revision bigint;
begin
  update brisk.projects set revision = revision + 1 where id = p_project_id returning revision into v_revision;
  return v_revision;
end
$$;

create or replace function brisk_private.verified_invited_user(p_user_id uuid, p_email text)
returns boolean language sql stable security definer
set search_path = pg_catalog, auth
as $$
  select exists (
    select 1 from auth.users
    where id = p_user_id and lower(email) = lower(p_email) and email_confirmed_at is not null
  )
$$;

-- Replace project creation with idempotent result replay and a Studio revision check.
revoke execute on function brisk_api.create_project(uuid, uuid, text, text) from authenticated;
create or replace function brisk_api.create_project(
  p_studio_id uuid, p_client_company_id uuid, p_name text, p_project_code text,
  p_expected_studio_revision bigint, p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_operation record;
  v_studio_revision bigint;
  v_project uuid;
  v_result jsonb;
begin
  if p_expected_studio_revision is null then raise exception 'Expected Studio revision is required' using errcode = '22023'; end if;
  if not brisk_private.is_studio_staff(p_studio_id, v_actor) then raise exception 'Studio Staff access required' using errcode = '42501'; end if;
  if not exists (select 1 from brisk.client_companies where id=p_client_company_id and studio_id=p_studio_id) then
    raise exception 'Client company not found in Studio' using errcode = '23503';
  end if;
  select * into v_operation from brisk_private.claim_operation(
    p_studio_id, 'project.create', p_idempotency_key,
    jsonb_build_object('client_company_id', p_client_company_id, 'name', trim(p_name), 'project_code', trim(p_project_code), 'expected_revision', p_expected_studio_revision)
  );
  if v_operation.replayed then return v_operation.prior_result; end if;
  select revision into v_studio_revision from brisk.studios where id = p_studio_id for update;
  if not found or not brisk_private.is_studio_staff(p_studio_id, v_actor) then raise exception 'Studio Staff access required' using errcode = '42501'; end if;
  if v_studio_revision <> p_expected_studio_revision then raise exception 'Stale Studio revision' using errcode = '40001'; end if;
  insert into brisk.projects(studio_id, client_company_id, name, project_code, created_by)
    values (p_studio_id, p_client_company_id, trim(p_name), trim(p_project_code), v_actor) returning id into v_project;
  update brisk.studios set revision = revision + 1 where id = p_studio_id returning revision into v_studio_revision;
  perform brisk_private.write_audit(p_studio_id, v_project, v_actor, 'project.created', 'project', v_project);
  v_result := jsonb_build_object('project_id', v_project, 'studio_revision', v_studio_revision, 'project_revision', 1);
  return brisk_private.complete_operation(v_operation.operation_id, v_result);
end
$$;

-- Project invitations store only a caller-supplied SHA-256 token digest. The
-- later server boundary must generate the random token and retain only its hash.
revoke execute on function brisk_api.invite_project_member(uuid, text, brisk.access_level) from authenticated;
revoke execute on function brisk_api.accept_project_invitation(uuid) from authenticated;

create or replace function brisk_api.invite_project_member(
  p_project_id uuid, p_email text, p_access_level brisk.access_level, p_token_hash text,
  p_expected_project_revision bigint, p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_project brisk.projects%rowtype;
  v_operation record;
  v_invitation uuid;
  v_client uuid;
  v_revision bigint;
  v_result jsonb;
begin
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode = '22023'; end if;
  select * into v_project from brisk.projects where id = p_project_id;
  if not found then raise exception 'Project not found' using errcode = 'P0002'; end if;
  if p_access_level not in ('studio_freelancer', 'client_owner', 'client_user') then
    raise exception 'Elevated Studio roles cannot be assigned by project invitation' using errcode = '42501';
  end if;
  if brisk_private.is_studio_staff(v_project.studio_id, v_actor) then null;
  elsif brisk_private.is_client_owner(v_project.client_company_id, v_actor)
      and brisk_private.has_project_access(p_project_id, v_actor) and p_access_level = 'client_user' then null;
  else raise exception 'Not authorised to invite this access level' using errcode = '42501'; end if;
  select * into v_operation from brisk_private.claim_operation(
    v_project.studio_id, 'project.invite', p_idempotency_key,
    jsonb_build_object('project_id', p_project_id, 'email', lower(trim(p_email)), 'access_level', p_access_level, 'token_hash', p_token_hash, 'expected_revision', p_expected_project_revision)
  );
  if v_operation.replayed then return v_operation.prior_result; end if;
  v_project := brisk_private.lock_project_revision(p_project_id, p_expected_project_revision);
  if p_access_level not in ('studio_freelancer', 'client_owner', 'client_user') then
    raise exception 'Elevated Studio roles cannot be assigned by project invitation' using errcode = '42501';
  end if;
  if brisk_private.is_studio_staff(v_project.studio_id, v_actor) then null;
  elsif brisk_private.is_client_owner(v_project.client_company_id, v_actor)
      and brisk_private.has_project_access(p_project_id, v_actor) and p_access_level = 'client_user' then null;
  else raise exception 'Not authorised to invite this access level' using errcode = '42501'; end if;
  if p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invitation token hash must be lowercase SHA-256 hex' using errcode = '22023'; end if;
  if p_access_level in ('client_owner', 'client_user') then v_client := v_project.client_company_id; end if;
  insert into brisk.project_invitations(studio_id, project_id, client_company_id, invited_email, access_level, invited_by, token_hash, expires_at)
    values (v_project.studio_id, p_project_id, v_client, lower(trim(p_email)), p_access_level, v_actor, p_token_hash, clock_timestamp() + interval '7 days')
    returning id into v_invitation;
  v_revision := brisk_private.advance_project_revision(p_project_id);
  perform brisk_private.write_audit(v_project.studio_id, p_project_id, v_actor, 'project_invitation.created', 'project_invitation', v_invitation, jsonb_build_object('access_level', p_access_level));
  v_result := jsonb_build_object('invitation_id', v_invitation, 'project_revision', v_revision);
  return brisk_private.complete_operation(v_operation.operation_id, v_result);
end
$$;

create or replace function brisk_api.cancel_project_invitation(
  p_invitation_id uuid, p_expected_project_revision bigint, p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id(); v_inv brisk.project_invitations%rowtype;
  v_project brisk.projects%rowtype; v_operation record; v_revision bigint; v_result jsonb;
begin
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode = '22023'; end if;
  select * into v_inv from brisk.project_invitations where id = p_invitation_id;
  if not found then raise exception 'Invitation not found' using errcode = 'P0002'; end if;
  select * into v_project from brisk.projects where id=v_inv.project_id;
  if brisk_private.is_studio_staff(v_project.studio_id, v_actor) then null;
  elsif brisk_private.is_client_owner(v_project.client_company_id, v_actor)
      and brisk_private.has_project_access(v_project.id, v_actor) and v_inv.access_level = 'client_user' then null;
  else raise exception 'Not authorised to cancel this invitation' using errcode = '42501'; end if;
  select * into v_operation from brisk_private.claim_operation(v_inv.studio_id, 'project_invitation.cancel', p_idempotency_key,
    jsonb_build_object('invitation_id', p_invitation_id, 'expected_revision', p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  v_project := brisk_private.lock_project_revision(v_inv.project_id, p_expected_project_revision);
  select * into v_inv from brisk.project_invitations where id = p_invitation_id for update;
  if v_inv.state <> 'pending' then raise exception 'Pending invitation not found' using errcode = 'P0002'; end if;
  if brisk_private.is_studio_staff(v_project.studio_id, v_actor) then null;
  elsif brisk_private.is_client_owner(v_project.client_company_id, v_actor)
      and brisk_private.has_project_access(v_project.id, v_actor) and v_inv.access_level = 'client_user' then null;
  else raise exception 'Not authorised to cancel this invitation' using errcode = '42501'; end if;
  update brisk.project_invitations set state = 'revoked', revoked_at = clock_timestamp() where id = p_invitation_id;
  v_revision := brisk_private.advance_project_revision(v_project.id);
  perform brisk_private.write_audit(v_project.studio_id, v_project.id, v_actor, 'project_invitation.revoked', 'project_invitation', p_invitation_id);
  v_result := jsonb_build_object('invitation_id', p_invitation_id, 'project_revision', v_revision, 'state', 'revoked');
  return brisk_private.complete_operation(v_operation.operation_id, v_result);
end
$$;

create or replace function brisk_api.accept_project_invitation(
  p_invitation_token text, p_expected_project_revision bigint, p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id(); v_inv brisk.project_invitations%rowtype;
  v_project brisk.projects%rowtype; v_operation record; v_membership uuid; v_revision bigint; v_result jsonb;
begin
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode = '22023'; end if;
  select * into v_inv from brisk.project_invitations
    where token_hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_invitation_token, 'UTF8')), 'hex');
  if not found then raise exception 'Invitation token not found' using errcode = 'P0002'; end if;
  if not brisk_private.verified_invited_user(v_actor, v_inv.invited_email) then
    raise exception 'Invitation requires the verified invited identity' using errcode = '42501';
  end if;
  if v_inv.state = 'accepted' and not brisk_private.has_project_access(v_inv.project_id, v_actor) then
    raise exception 'Current project access required to replay invitation acceptance' using errcode = '42501';
  elsif v_inv.state not in ('pending','accepted') then
    raise exception 'Pending invitation not found' using errcode = 'P0002';
  end if;
  select * into v_operation from brisk_private.claim_operation(v_inv.studio_id, 'project_invitation.accept', p_idempotency_key,
    jsonb_build_object('invitation_id', v_inv.id, 'expected_revision', p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  v_project := brisk_private.lock_project_revision(v_inv.project_id, p_expected_project_revision);
  select * into v_inv from brisk.project_invitations where id = v_inv.id for update;
  if v_inv.state <> 'pending' then raise exception 'Pending invitation not found' using errcode = 'P0002'; end if;
  if v_inv.expires_at <= clock_timestamp() then raise exception 'Invitation has expired' using errcode = '22023'; end if;
  if not brisk_private.verified_invited_user(v_actor, v_inv.invited_email) then
    raise exception 'Invitation requires the verified invited identity' using errcode = '42501';
  end if;
  if v_inv.access_level = 'studio_freelancer' then
    if exists (select 1 from brisk.studio_memberships where studio_id = v_inv.studio_id and user_id = v_actor and access_level <> 'studio_freelancer') then
      raise exception 'Project invitation cannot change an existing Studio access level' using errcode = '42501';
    end if;
    insert into brisk.studio_memberships(studio_id,user_id,access_level) values(v_inv.studio_id,v_actor,'studio_freelancer')
      on conflict(studio_id,user_id) do update set access_level='studio_freelancer',state='active',revoked_at=null;
  else
    if exists (select 1 from brisk.client_memberships where client_company_id=v_inv.client_company_id and user_id=v_actor and access_level<>v_inv.access_level) then
      raise exception 'Project invitation cannot change an existing Client access level' using errcode = '42501';
    end if;
    insert into brisk.client_memberships(studio_id,client_company_id,user_id,access_level)
      values(v_inv.studio_id,v_inv.client_company_id,v_actor,v_inv.access_level)
      on conflict(client_company_id,user_id) do update set access_level=excluded.access_level,state='active',revoked_at=null;
  end if;
  insert into brisk.project_memberships(studio_id,project_id,user_id,access_level,invited_by)
    values(v_inv.studio_id,v_inv.project_id,v_actor,v_inv.access_level,v_inv.invited_by)
    on conflict(project_id,user_id) do update set access_level=excluded.access_level,invited_by=excluded.invited_by,revoked_at=null
    returning id into v_membership;
  update brisk.project_invitations set state='accepted',accepted_by=v_actor,accepted_at=clock_timestamp() where id=v_inv.id;
  v_revision := brisk_private.advance_project_revision(v_project.id);
  perform brisk_private.write_audit(v_inv.studio_id,v_inv.project_id,v_actor,'project_invitation.accepted','project_membership',v_membership,jsonb_build_object('invitation_id',v_inv.id));
  v_result := jsonb_build_object('membership_id',v_membership,'invitation_id',v_inv.id,'project_revision',v_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

revoke all on function brisk_api.create_project(uuid,uuid,text,text,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.invite_project_member(uuid,text,brisk.access_level,text,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.cancel_project_invitation(uuid,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.accept_project_invitation(text,bigint,text) from public, anon, authenticated, service_role;
grant execute on function brisk_api.create_project(uuid,uuid,text,text,bigint,text) to authenticated;
grant execute on function brisk_api.invite_project_member(uuid,text,brisk.access_level,text,bigint,text) to authenticated;
grant execute on function brisk_api.cancel_project_invitation(uuid,bigint,text) to authenticated;
grant execute on function brisk_api.accept_project_invitation(text,bigint,text) to authenticated;

revoke execute on function brisk_api.append_brief_revision(uuid,jsonb) from authenticated;
revoke execute on function brisk_api.append_script_revision(uuid,jsonb) from authenticated;
revoke execute on function brisk_api.append_media_version(uuid,uuid,text,text) from authenticated;
revoke execute on function brisk_api.add_project_comment(uuid,brisk.comment_visibility,text) from authenticated;

create or replace function brisk_api.append_brief_revision(
  p_project_id uuid, p_schema_version integer, p_content jsonb,
  p_expected_project_revision bigint, p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare v_actor uuid:=brisk_private.current_user_id(); v_project brisk.projects%rowtype; v_operation record;
  v_brief uuid; v_revision_id uuid; v_number integer; v_project_revision bigint; v_result jsonb;
begin
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode='22023'; end if;
  select * into v_project from brisk.projects where id=p_project_id;
  if not found then raise exception 'Project not found' using errcode='P0002'; end if;
  if not brisk_private.has_project_access(p_project_id,v_actor) then raise exception 'Project access required' using errcode='42501'; end if;
  select * into v_operation from brisk_private.claim_operation(v_project.studio_id,'brief.revision.append',p_idempotency_key,
    jsonb_build_object('project_id',p_project_id,'schema_version',p_schema_version,'content',p_content,'expected_revision',p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  v_project:=brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
  if not brisk_private.has_project_access(p_project_id,v_actor) then raise exception 'Project access required' using errcode='42501'; end if;
  if not brisk_private.valid_brief_content(p_schema_version,p_content) then raise exception 'Invalid Brief schema or content' using errcode='23514'; end if;
  insert into brisk.briefs(studio_id,project_id) values(v_project.studio_id,p_project_id)
    on conflict(project_id) do update set project_id=excluded.project_id returning id into v_brief;
  perform pg_advisory_xact_lock(hashtextextended(v_brief::text,0));
  select coalesce(max(revision_number),0)+1 into v_number from brisk.brief_revisions where brief_id=v_brief;
  insert into brisk.brief_revisions(brief_id,project_id,revision_number,schema_version,content,created_by)
    values(v_brief,p_project_id,v_number,p_schema_version,p_content,v_actor) returning id into v_revision_id;
  v_project_revision:=brisk_private.advance_project_revision(p_project_id);
  perform brisk_private.write_audit(v_project.studio_id,p_project_id,v_actor,'brief.revision_created','brief_revision',v_revision_id,jsonb_build_object('revision_number',v_number,'schema_version',p_schema_version));
  v_result:=jsonb_build_object('revision_id',v_revision_id,'revision_number',v_number,'project_revision',v_project_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

create or replace function brisk_api.append_script_revision(
  p_project_id uuid, p_schema_version integer, p_content jsonb,
  p_expected_project_revision bigint, p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare v_actor uuid:=brisk_private.current_user_id(); v_project brisk.projects%rowtype; v_operation record;
  v_script uuid; v_revision_id uuid; v_number integer; v_project_revision bigint; v_result jsonb;
begin
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode='22023'; end if;
  select * into v_project from brisk.projects where id=p_project_id;
  if not found then raise exception 'Project not found' using errcode='P0002'; end if;
  if not brisk_private.has_project_access(p_project_id,v_actor) then raise exception 'Project access required' using errcode='42501'; end if;
  select * into v_operation from brisk_private.claim_operation(v_project.studio_id,'script.revision.append',p_idempotency_key,
    jsonb_build_object('project_id',p_project_id,'schema_version',p_schema_version,'content',p_content,'expected_revision',p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  v_project:=brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
  if not brisk_private.has_project_access(p_project_id,v_actor) then raise exception 'Project access required' using errcode='42501'; end if;
  if not brisk_private.valid_script_content(p_schema_version,p_content) then raise exception 'Invalid Script schema or content' using errcode='23514'; end if;
  insert into brisk.scripts(studio_id,project_id) values(v_project.studio_id,p_project_id)
    on conflict(project_id) do update set project_id=excluded.project_id returning id into v_script;
  perform pg_advisory_xact_lock(hashtextextended(v_script::text,0));
  select coalesce(max(revision_number),0)+1 into v_number from brisk.script_revisions where script_id=v_script;
  insert into brisk.script_revisions(script_id,project_id,revision_number,schema_version,content,created_by)
    values(v_script,p_project_id,v_number,p_schema_version,p_content,v_actor) returning id into v_revision_id;
  v_project_revision:=brisk_private.advance_project_revision(p_project_id);
  perform brisk_private.write_audit(v_project.studio_id,p_project_id,v_actor,'script.revision_created','script_revision',v_revision_id,jsonb_build_object('revision_number',v_number,'schema_version',p_schema_version));
  v_result:=jsonb_build_object('revision_id',v_revision_id,'revision_number',v_number,'project_revision',v_project_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

create or replace function brisk_api.append_media_version(
  p_project_id uuid,p_media_asset_id uuid,p_asset_name text,p_storage_reference text,
  p_expected_project_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,brisk,brisk_private
as $$
declare v_actor uuid:=brisk_private.current_user_id(); v_project brisk.projects%rowtype; v_operation record;
  v_asset uuid; v_version uuid; v_number integer; v_project_revision bigint; v_result jsonb;
begin
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode='22023'; end if;
  select * into v_project from brisk.projects where id=p_project_id;
  if not found then raise exception 'Project not found' using errcode='P0002'; end if;
  if not brisk_private.has_project_access(p_project_id,v_actor) then raise exception 'Project access required' using errcode='42501'; end if;
  select * into v_operation from brisk_private.claim_operation(v_project.studio_id,'media.version.append',p_idempotency_key,
    jsonb_build_object('project_id',p_project_id,'asset_id',p_media_asset_id,'asset_name',p_asset_name,'storage_reference',p_storage_reference,'expected_revision',p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  v_project:=brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
  if not brisk_private.has_project_access(p_project_id,v_actor) then raise exception 'Project access required' using errcode='42501'; end if;
  if p_media_asset_id is null then insert into brisk.media_assets(studio_id,project_id,name) values(v_project.studio_id,p_project_id,trim(p_asset_name)) returning id into v_asset;
  else select id into v_asset from brisk.media_assets where id=p_media_asset_id and project_id=p_project_id;
    if not found then raise exception 'Media asset not found in project' using errcode='P0002'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_asset::text,0));
  select coalesce(max(version_number),0)+1 into v_number from brisk.media_versions where media_asset_id=v_asset;
  insert into brisk.media_versions(media_asset_id,project_id,version_number,storage_reference,created_by)
    values(v_asset,p_project_id,v_number,p_storage_reference,v_actor) returning id into v_version;
  v_project_revision:=brisk_private.advance_project_revision(p_project_id);
  perform brisk_private.write_audit(v_project.studio_id,p_project_id,v_actor,'media.version_created','media_version',v_version,jsonb_build_object('version_number',v_number,'media_asset_id',v_asset));
  v_result:=jsonb_build_object('version_id',v_version,'media_asset_id',v_asset,'version_number',v_number,'project_revision',v_project_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

create or replace function brisk_api.add_project_comment(
  p_project_id uuid,p_target_kind brisk.approval_target_kind,p_target_id uuid,
  p_visibility brisk.comment_visibility,p_body text,p_expected_project_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,brisk,brisk_private
as $$
declare v_actor uuid:=brisk_private.current_user_id(); v_project brisk.projects%rowtype; v_operation record;
  v_comment uuid; v_project_revision bigint; v_result jsonb;
begin
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode='22023'; end if;
  select * into v_project from brisk.projects where id=p_project_id;
  if not found then raise exception 'Project not found' using errcode='P0002'; end if;
  if not brisk_private.has_project_access(p_project_id,v_actor) then raise exception 'Project access required' using errcode='42501'; end if;
  if p_visibility='studio_internal' and brisk_private.is_project_client(p_project_id,v_actor) then raise exception 'Clients cannot create Studio-internal comments' using errcode='42501'; end if;
  if p_visibility='client_shared' then
    if brisk_private.is_project_client(p_project_id,v_actor) then
      if not brisk_private.can_read_comment_target(p_project_id,p_target_kind,p_target_id,v_actor) then
        raise exception 'Comment target is not visible to the Client' using errcode='42501';
      end if;
    elsif not brisk_private.comment_target_is_released(p_project_id,p_target_kind,p_target_id) then
      raise exception 'Client-shared comments require an active Client release' using errcode='42501';
    end if;
  end if;
  select * into v_operation from brisk_private.claim_operation(v_project.studio_id,'project.comment.add',p_idempotency_key,
    jsonb_build_object('project_id',p_project_id,'target_kind',p_target_kind,'target_id',p_target_id,'visibility',p_visibility,'body',trim(p_body),'expected_revision',p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  v_project:=brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
  if not brisk_private.has_project_access(p_project_id,v_actor) then raise exception 'Project access required' using errcode='42501'; end if;
  if p_visibility='studio_internal' and brisk_private.is_project_client(p_project_id,v_actor) then raise exception 'Clients cannot create Studio-internal comments' using errcode='42501'; end if;
  if p_visibility='client_shared' then
    if brisk_private.is_project_client(p_project_id,v_actor) then
      if not brisk_private.can_read_comment_target(p_project_id,p_target_kind,p_target_id,v_actor) then raise exception 'Comment target is not visible to the Client' using errcode='42501'; end if;
    elsif not brisk_private.comment_target_is_released(p_project_id,p_target_kind,p_target_id) then raise exception 'Client-shared comments require an active Client release' using errcode='42501'; end if;
  end if;
  insert into brisk.project_comments(project_id,author_id,visibility,body,target_kind,brief_revision_id,script_revision_id,media_version_id)
    values(p_project_id,v_actor,p_visibility,trim(p_body),p_target_kind,
      case when p_target_kind='brief_revision' then p_target_id end,
      case when p_target_kind='script_revision' then p_target_id end,
      case when p_target_kind='media_version' then p_target_id end)
    returning id into v_comment;
  v_project_revision:=brisk_private.advance_project_revision(p_project_id);
  perform brisk_private.write_audit(v_project.studio_id,p_project_id,v_actor,'project_comment.created','project_comment',v_comment,jsonb_build_object('visibility',p_visibility,'target_kind',p_target_kind,'target_id',p_target_id));
  v_result:=jsonb_build_object('comment_id',v_comment,'project_revision',v_project_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

revoke all on function brisk_api.append_brief_revision(uuid,integer,jsonb,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.append_script_revision(uuid,integer,jsonb,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.append_media_version(uuid,uuid,text,text,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.add_project_comment(uuid,brisk.approval_target_kind,uuid,brisk.comment_visibility,text,bigint,text) from public, anon, authenticated, service_role;
grant execute on function brisk_api.append_brief_revision(uuid,integer,jsonb,bigint,text) to authenticated;
grant execute on function brisk_api.append_script_revision(uuid,integer,jsonb,bigint,text) to authenticated;
grant execute on function brisk_api.append_media_version(uuid,uuid,text,text,bigint,text) to authenticated;
grant execute on function brisk_api.add_project_comment(uuid,brisk.approval_target_kind,uuid,brisk.comment_visibility,text,bigint,text) to authenticated;

-- New functions receive PostgreSQL's global PUBLIC EXECUTE by default. Close
-- every private helper explicitly at this migration boundary, then expose only
-- the read-only predicates referenced by RLS policies.
revoke all on all functions in schema brisk_private from public, anon, authenticated, service_role;
grant execute on function brisk_private.current_user_id() to authenticated;
grant execute on function brisk_private.is_studio_admin(uuid,uuid) to authenticated;
grant execute on function brisk_private.is_studio_staff(uuid,uuid) to authenticated;
grant execute on function brisk_private.is_client_owner(uuid,uuid) to authenticated;
grant execute on function brisk_private.has_project_access(uuid,uuid) to authenticated;
grant execute on function brisk_private.is_project_client(uuid,uuid) to authenticated;
grant execute on function brisk_private.comment_target_is_released(uuid,brisk.approval_target_kind,uuid) to authenticated;
grant execute on function brisk_private.can_read_comment_target(uuid,brisk.approval_target_kind,uuid,uuid) to authenticated;
