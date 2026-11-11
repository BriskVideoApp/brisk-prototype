-- Operator-only synthetic bootstrap, approved by Tom on 10 November 2026.
-- Target: brisk-foundation-test (ujfxeoyfpobxvvhdxqnu), never another project.
-- Render with scripts/render-test-bootstrap.mjs. This is NOT a migration or RPC.
-- Existing Auth accounts are read/locked only. No credentials or Auth changes.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
set local search_path = pg_catalog;
do $bootstrap$
declare
  v_admin constant uuid := '8b5e4e4b-c137-4e43-8280-3154f2af94d5';
  v_owner constant uuid := 'a1ff1abd-1281-4eab-ba33-2cbfec38c3c0';
  v_template jsonb := __BRIEF_TEMPLATE_JSON__;
  v_operation record;
  v_studio uuid;
  v_client uuid;
  v_membership uuid;
  v_result jsonb;
  v_template_result jsonb;
  v_provenance jsonb := jsonb_build_object('method','operator_approved_synthetic_bootstrap',
    'database_role',current_user,'project_ref','ujfxeoyfpobxvvhdxqnu',
    'approval_date','2026-11-10','real_user_sign_in',false);
begin
  if current_user <> 'postgres' then
    raise exception 'Operator-only bootstrap' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(782650110002);
  -- Identity binding uses both previously verified UUIDs and synthetic emails.
  perform 1 from auth.users where id in (v_admin,v_owner) for share;
  if not exists(select 1 from auth.users where id=v_admin and email='admin-a@example.test' and email_confirmed_at is not null)
    or not exists(select 1 from auth.users where id=v_owner and email='owner-a@example.test' and email_confirmed_at is not null)
    or not exists(select 1 from brisk.profiles where user_id=v_admin and email='admin-a@example.test')
    or not exists(select 1 from brisk.profiles where user_id=v_owner and email='owner-a@example.test') then
    raise exception 'Expected confirmed synthetic identities/profiles not found' using errcode='42501';
  end if;
  -- This operator attribution is NOT a JWT/sign-in test. Only postgres may run it.
  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated')::text,true);
  select * into v_operation from brisk_private.claim_operation(null,'test.fixture.bootstrap',
    'chopchop-test-bootstrap-20261110-v1',jsonb_build_object('admin',v_admin,'owner',v_owner,
      'studio','ChopChop Test','client','ChopChop Internal Test','template',v_template,
      'admin_display_name','Studio Admin 1','owner_display_name','Client Owner 1'));
  if v_operation.replayed then
    v_studio := (v_operation.prior_result->>'studio_id')::uuid;
    v_client := (v_operation.prior_result->>'client_company_id')::uuid;
    if not brisk_private.is_studio_admin(v_studio,v_admin)
      or not exists(select 1 from brisk.client_memberships where studio_id=v_studio and client_company_id=v_client
        and user_id=v_owner and access_level='client_owner' and state='active') then
      raise exception 'Bootstrap membership changed; refusing replay or restoration' using errcode='42501';
    end if;
    raise notice 'Bootstrap already completed; no changes made';
    return;
  end if;
  -- Refuse adoption of any pre-existing business dataset or extra Auth users.
  lock table brisk.studios,brisk.client_companies,brisk.studio_memberships,brisk.client_memberships in exclusive mode;
  if (select count(*) from auth.users)<>2
    or exists(select 1 from brisk.studios) or exists(select 1 from brisk.client_companies)
    or exists(select 1 from brisk.studio_memberships) or exists(select 1 from brisk.client_memberships)
    or exists(select 1 from brisk.projects) or exists(select 1 from brisk.studio_brief_templates)
    or exists(select 1 from brisk.audit_events)
    or exists(select 1 from brisk.operations where id<>v_operation.operation_id) then
    raise exception 'First bootstrap requires the approved empty business dataset' using errcode='55000';
  end if;
  v_result := brisk_api.create_studio('ChopChop Test','chopchop-test-studio-20261110-v1');
  v_studio := (v_result->>'studio_id')::uuid;
  v_result := brisk_api.create_client_company(v_studio,'ChopChop Internal Test',null,1,
    'chopchop-test-client-20261110-v1');
  v_client := (v_result->>'client_company_id')::uuid;
  -- No project exists for an invitation. This narrowly approved operator seed
  -- creates the initial company owner with an audit, not a general enrolment API.
  insert into brisk.client_memberships(studio_id,client_company_id,user_id,access_level)
    values(v_studio,v_client,v_owner,'client_owner') returning id into v_membership;
  perform brisk_private.write_audit(v_studio,null,v_admin,'test.client_owner_bootstrapped',
    'client_membership',v_membership,v_provenance || jsonb_build_object('user_id',v_owner,'client_company_id',v_client));
  update brisk.profiles set display_name='Studio Admin 1' where user_id=v_admin;
  perform brisk_private.write_audit(v_studio,null,v_admin,'test.profile_display_name_set','profile',v_admin,
    v_provenance || jsonb_build_object('display_name','Studio Admin 1'));
  update brisk.profiles set display_name='Client Owner 1' where user_id=v_owner;
  perform brisk_private.write_audit(v_studio,null,v_admin,'test.profile_display_name_set','profile',v_owner,
    v_provenance || jsonb_build_object('display_name','Client Owner 1'));
  v_template_result := brisk_api.save_studio_brief_template(v_studio,v_template,2,
    'chopchop-test-template-20261110-v1');
  perform brisk_private.write_audit(v_studio,null,v_admin,'test.fixture_bootstrapped','studio',v_studio,v_provenance);
  perform brisk_private.complete_operation(v_operation.operation_id,
    jsonb_build_object('studio_id',v_studio,'client_company_id',v_client,'owner_membership_id',v_membership)
      || v_template_result);
  if (select count(*) from brisk.studios)<>1 or (select count(*) from brisk.client_companies)<>1
    or (select count(*) from brisk.studio_memberships)<>1 or (select count(*) from brisk.client_memberships)<>1
    or (select count(*) from brisk.studio_brief_template_revisions)<>1
    or (select count(*) from brisk.audit_events)<>7 or (select count(*) from brisk.operations)<>4
    or exists(select 1 from brisk.operations where completed_at is null)
    or exists(select 1 from brisk.projects) or exists(select 1 from brisk.project_memberships)
    or exists(select 1 from brisk.project_invitations) or exists(select 1 from brisk.client_releases) then
    raise exception 'Bootstrap postcondition failed' using errcode='23514';
  end if;
end
$bootstrap$;
commit;
select result as bootstrap_receipt from brisk.operations
where actor_id='8b5e4e4b-c137-4e43-8280-3154f2af94d5'
  and operation_kind='test.fixture.bootstrap' and idempotency_key='chopchop-test-bootstrap-20261110-v1';
