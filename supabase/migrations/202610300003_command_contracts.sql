-- Apply the operation ledger and expected-revision contract to the remaining
-- state-changing foundation commands. Legacy signatures stay owner-callable
-- for these wrappers, but are not executable by application roles.

create or replace function brisk_private.lock_studio_revision(p_studio_id uuid, p_expected_revision bigint)
returns brisk.studios language plpgsql volatile security definer
set search_path = pg_catalog, brisk
as $$
declare v_studio brisk.studios%rowtype;
begin
  select * into v_studio from brisk.studios where id = p_studio_id for update;
  if not found then raise exception 'Studio not found' using errcode = 'P0002'; end if;
  if p_expected_revision is null or v_studio.revision <> p_expected_revision then
    raise exception 'Stale Studio revision: expected %, current %', p_expected_revision, v_studio.revision using errcode = '40001';
  end if;
  return v_studio;
end
$$;

create or replace function brisk_private.advance_studio_revision(p_studio_id uuid)
returns bigint language sql volatile security definer
set search_path = pg_catalog, brisk
as $$ update brisk.studios set revision = revision + 1 where id = p_studio_id returning revision $$;

create or replace function brisk_private.lock_client_revision(p_client_id uuid, p_expected_revision bigint)
returns brisk.client_companies language plpgsql volatile security definer
set search_path = pg_catalog, brisk
as $$
declare v_client brisk.client_companies%rowtype;
begin
  select * into v_client from brisk.client_companies where id = p_client_id for update;
  if not found then raise exception 'Client company not found' using errcode = 'P0002'; end if;
  if p_expected_revision is null or v_client.revision <> p_expected_revision then
    raise exception 'Stale Client revision: expected %, current %', p_expected_revision, v_client.revision using errcode = '40001';
  end if;
  return v_client;
end
$$;

revoke execute on function brisk_api.create_studio(text) from authenticated;
revoke execute on function brisk_api.create_client_company(uuid,text,text) from authenticated;
revoke execute on function brisk_api.update_client_company(uuid,text,text) from authenticated;
revoke execute on function brisk_api.set_studio_membership_access(uuid,uuid,brisk.access_level) from authenticated;
revoke execute on function brisk_api.release_to_client(uuid,brisk.approval_target_kind,uuid) from authenticated;
revoke execute on function brisk_api.approve_release(uuid) from authenticated;
revoke execute on function brisk_api.revoke_client_release(uuid) from authenticated;
revoke execute on function brisk_api.record_project_cost(uuid,uuid,text,bigint,text) from authenticated;
revoke execute on function brisk_api.revoke_project_access(uuid,uuid) from authenticated;

create or replace function brisk_api.create_studio(p_name text, p_idempotency_key text)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private, brisk_api
as $$
declare v_operation record; v_studio uuid; v_result jsonb;
begin
  select * into v_operation from brisk_private.claim_operation(null,'studio.create',p_idempotency_key,
    jsonb_build_object('name',trim(p_name)));
  if v_operation.replayed then return v_operation.prior_result; end if;
  v_studio := brisk_api.create_studio(p_name);
  v_result := jsonb_build_object('studio_id',v_studio,'studio_revision',1);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

create or replace function brisk_api.create_client_company(
  p_studio_id uuid,p_name text,p_billing_email text,p_expected_studio_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private, brisk_api
as $$
declare v_operation record; v_client uuid; v_revision bigint; v_result jsonb;
begin
  if not brisk_private.is_studio_staff(p_studio_id) then raise exception 'Studio Staff access required' using errcode='42501'; end if;
  if p_expected_studio_revision is null then raise exception 'Expected Studio revision is required' using errcode='22023'; end if;
  select * into v_operation from brisk_private.claim_operation(p_studio_id,'client.create',p_idempotency_key,
    jsonb_build_object('name',trim(p_name),'billing_email',lower(trim(p_billing_email)),'expected_revision',p_expected_studio_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  perform brisk_private.lock_studio_revision(p_studio_id,p_expected_studio_revision);
  v_client := brisk_api.create_client_company(p_studio_id,p_name,p_billing_email);
  v_revision := brisk_private.advance_studio_revision(p_studio_id);
  v_result := jsonb_build_object('client_company_id',v_client,'client_revision',1,'studio_revision',v_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

create or replace function brisk_api.update_client_company(
  p_client_company_id uuid,p_name text,p_billing_email text,p_expected_client_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private, brisk_api
as $$
declare v_client brisk.client_companies%rowtype; v_operation record; v_revision bigint; v_result jsonb;
begin
  select * into v_client from brisk.client_companies where id=p_client_company_id;
  if not found then raise exception 'Client company not found' using errcode='P0002'; end if;
  if not brisk_private.is_studio_staff(v_client.studio_id)
      and not brisk_private.is_client_owner(p_client_company_id) then
    raise exception 'Client Owner or Studio Staff access required' using errcode='42501';
  end if;
  if p_expected_client_revision is null then raise exception 'Expected Client revision is required' using errcode='22023'; end if;
  select * into v_operation from brisk_private.claim_operation(v_client.studio_id,'client.update',p_idempotency_key,
    jsonb_build_object('client_company_id',p_client_company_id,'name',trim(p_name),'billing_email',lower(trim(p_billing_email)),'expected_revision',p_expected_client_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  perform brisk_private.lock_client_revision(p_client_company_id,p_expected_client_revision);
  perform brisk_api.update_client_company(p_client_company_id,p_name,p_billing_email);
  update brisk.client_companies set revision=revision+1 where id=p_client_company_id returning revision into v_revision;
  v_result:=jsonb_build_object('client_company_id',p_client_company_id,'client_revision',v_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

create or replace function brisk_api.set_studio_membership_access(
  p_studio_id uuid,p_user_id uuid,p_access_level brisk.access_level,p_expected_studio_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private, brisk_api
as $$
declare v_operation record; v_membership uuid; v_revision bigint; v_result jsonb;
begin
  if not brisk_private.is_studio_admin(p_studio_id) then raise exception 'Studio Admin access required' using errcode='42501'; end if;
  if p_expected_studio_revision is null then raise exception 'Expected Studio revision is required' using errcode='22023'; end if;
  select * into v_operation from brisk_private.claim_operation(p_studio_id,'studio_membership.access_set',p_idempotency_key,
    jsonb_build_object('user_id',p_user_id,'access_level',p_access_level,'expected_revision',p_expected_studio_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  perform brisk_private.lock_studio_revision(p_studio_id,p_expected_studio_revision);
  v_membership:=brisk_api.set_studio_membership_access(p_studio_id,p_user_id,p_access_level);
  v_revision:=brisk_private.advance_studio_revision(p_studio_id);
  v_result:=jsonb_build_object('membership_id',v_membership,'studio_revision',v_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

create or replace function brisk_api.release_to_client(
  p_project_id uuid,p_target_kind brisk.approval_target_kind,p_target_id uuid,p_expected_project_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,brisk,brisk_private,brisk_api
as $$
declare v_project brisk.projects%rowtype; v_operation record; v_release uuid; v_revision bigint; v_result jsonb;
begin
  select * into v_project from brisk.projects where id=p_project_id;
  if not found then raise exception 'Project not found' using errcode='P0002'; end if;
  if not brisk_private.is_studio_staff(v_project.studio_id) then raise exception 'Studio Staff access required to release work' using errcode='42501'; end if;
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode='22023'; end if;
  select * into v_operation from brisk_private.claim_operation(v_project.studio_id,'client_release.create',p_idempotency_key,
    jsonb_build_object('project_id',p_project_id,'target_kind',p_target_kind,'target_id',p_target_id,'expected_revision',p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  perform brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
  v_release:=brisk_api.release_to_client(p_project_id,p_target_kind,p_target_id);
  v_revision:=brisk_private.advance_project_revision(p_project_id);
  v_result:=jsonb_build_object('release_id',v_release,'project_revision',v_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

create or replace function brisk_api.approve_release(
  p_release_id uuid,p_expected_project_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,brisk,brisk_private,brisk_api
as $$
declare v_release brisk.client_releases%rowtype; v_operation record; v_approval uuid; v_revision bigint; v_result jsonb;
begin
  select * into v_release from brisk.client_releases where id=p_release_id;
  if not found then raise exception 'Release not found' using errcode='P0002'; end if;
  if v_release.revoked_at is not null or not brisk_private.is_project_client(v_release.project_id) then
    raise exception 'Released project client access required' using errcode='42501';
  end if;
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode='22023'; end if;
  select * into v_operation from brisk_private.claim_operation(v_release.studio_id,'client_release.approve',p_idempotency_key,
    jsonb_build_object('release_id',p_release_id,'expected_revision',p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  perform brisk_private.lock_project_revision(v_release.project_id,p_expected_project_revision);
  v_approval:=brisk_api.approve_release(p_release_id);
  v_revision:=brisk_private.advance_project_revision(v_release.project_id);
  v_result:=jsonb_build_object('approval_id',v_approval,'project_revision',v_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

create or replace function brisk_api.revoke_client_release(
  p_release_id uuid,p_expected_project_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,brisk,brisk_private,brisk_api
as $$
declare v_release brisk.client_releases%rowtype; v_operation record; v_revision bigint; v_result jsonb;
begin
  select * into v_release from brisk.client_releases where id=p_release_id;
  if not found then raise exception 'Release not found' using errcode='P0002'; end if;
  if not brisk_private.is_studio_staff(v_release.studio_id) then raise exception 'Studio Staff access required to revoke a release' using errcode='42501'; end if;
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode='22023'; end if;
  select * into v_operation from brisk_private.claim_operation(v_release.studio_id,'client_release.revoke',p_idempotency_key,
    jsonb_build_object('release_id',p_release_id,'expected_revision',p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  perform brisk_private.lock_project_revision(v_release.project_id,p_expected_project_revision);
  perform brisk_api.revoke_client_release(p_release_id);
  v_revision:=brisk_private.advance_project_revision(v_release.project_id);
  v_result:=jsonb_build_object('release_id',p_release_id,'project_revision',v_revision,'state','revoked');
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

create or replace function brisk_api.record_project_cost(
  p_project_id uuid,p_freelancer_user_id uuid,p_description text,p_amount_minor bigint,p_currency text,
  p_expected_project_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,brisk,brisk_private,brisk_api
as $$
declare v_project brisk.projects%rowtype; v_operation record; v_cost uuid; v_revision bigint; v_result jsonb;
begin
  select * into v_project from brisk.projects where id=p_project_id;
  if not found then raise exception 'Project not found' using errcode='P0002'; end if;
  if not brisk_private.is_studio_staff(v_project.studio_id) then raise exception 'Studio Staff access required' using errcode='42501'; end if;
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode='22023'; end if;
  select * into v_operation from brisk_private.claim_operation(v_project.studio_id,'project_cost.create',p_idempotency_key,
    jsonb_build_object('project_id',p_project_id,'freelancer_user_id',p_freelancer_user_id,'description',trim(p_description),'amount_minor',p_amount_minor,'currency',lower(trim(p_currency)),'expected_revision',p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  perform brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
  v_cost:=brisk_api.record_project_cost(p_project_id,p_freelancer_user_id,p_description,p_amount_minor,p_currency);
  v_revision:=brisk_private.advance_project_revision(p_project_id);
  v_result:=jsonb_build_object('project_cost_id',v_cost,'project_revision',v_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

create or replace function brisk_api.revoke_project_access(
  p_project_id uuid,p_user_id uuid,p_expected_project_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,brisk,brisk_private,brisk_api
as $$
declare v_project brisk.projects%rowtype; v_operation record; v_revision bigint; v_result jsonb;
begin
  select * into v_project from brisk.projects where id=p_project_id;
  if not found then raise exception 'Project not found' using errcode='P0002'; end if;
  if brisk_private.is_studio_staff(v_project.studio_id) then null;
  elsif brisk_private.is_client_owner(v_project.client_company_id)
      and brisk_private.has_project_access(p_project_id)
      and exists (select 1 from brisk.project_memberships
        where project_id=p_project_id and user_id=p_user_id and access_level='client_user') then null;
  else raise exception 'Not authorised to revoke this project access' using errcode='42501'; end if;
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode='22023'; end if;
  select * into v_operation from brisk_private.claim_operation(v_project.studio_id,'project_access.revoke',p_idempotency_key,
    jsonb_build_object('project_id',p_project_id,'user_id',p_user_id,'expected_revision',p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  perform brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
  perform brisk_api.revoke_project_access(p_project_id,p_user_id);
  v_revision:=brisk_private.advance_project_revision(p_project_id);
  v_result:=jsonb_build_object('user_id',p_user_id,'project_revision',v_revision,'state','revoked');
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

revoke all on function brisk_api.create_studio(text,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.create_client_company(uuid,text,text,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.update_client_company(uuid,text,text,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.set_studio_membership_access(uuid,uuid,brisk.access_level,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.release_to_client(uuid,brisk.approval_target_kind,uuid,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.approve_release(uuid,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.revoke_client_release(uuid,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.record_project_cost(uuid,uuid,text,bigint,text,bigint,text) from public, anon, authenticated, service_role;
revoke all on function brisk_api.revoke_project_access(uuid,uuid,bigint,text) from public, anon, authenticated, service_role;
grant execute on function brisk_api.create_studio(text,text) to authenticated;
grant execute on function brisk_api.create_client_company(uuid,text,text,bigint,text) to authenticated;
grant execute on function brisk_api.update_client_company(uuid,text,text,bigint,text) to authenticated;
grant execute on function brisk_api.set_studio_membership_access(uuid,uuid,brisk.access_level,bigint,text) to authenticated;
grant execute on function brisk_api.release_to_client(uuid,brisk.approval_target_kind,uuid,bigint,text) to authenticated;
grant execute on function brisk_api.approve_release(uuid,bigint,text) to authenticated;
grant execute on function brisk_api.revoke_client_release(uuid,bigint,text) to authenticated;
grant execute on function brisk_api.record_project_cost(uuid,uuid,text,bigint,text,bigint,text) to authenticated;
grant execute on function brisk_api.revoke_project_access(uuid,uuid,bigint,text) to authenticated;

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
