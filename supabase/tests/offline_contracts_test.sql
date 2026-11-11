-- Additional offline contract regressions. Included by foundation_test.sql so
-- the existing psql variables remain available.

reset role;
insert into auth.users(id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000008', 'cancelled@example.test', '{"display_name":"Cancelled Invite"}'),
  ('00000000-0000-0000-0000-000000000009', 'unverified@example.test', '{"display_name":"Unverified Invite"}'),
  ('00000000-0000-0000-0000-000000000010', 'expired@example.test', '{"display_name":"Expired Invite"}');
update auth.users set email_confirmed_at = null where id = '00000000-0000-0000-0000-000000000009';

-- Inventory every private function grant. Only the read-only predicates used
-- by RLS may be executable, and only by authenticated.
select test.assert_true(
  not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    cross join (values('public'),('anon'),('authenticated'),('service_role')) r(role_name)
    where n.nspname='brisk_private'
      and has_function_privilege(r.role_name,p.oid,'EXECUTE')
      and not (
        r.role_name='authenticated' and p.oid = any(array[
          to_regprocedure('brisk_private.current_user_id()'),
          to_regprocedure('brisk_private.is_studio_admin(uuid,uuid)'),
          to_regprocedure('brisk_private.is_studio_staff(uuid,uuid)'),
          to_regprocedure('brisk_private.is_client_owner(uuid,uuid)'),
          to_regprocedure('brisk_private.has_project_access(uuid,uuid)'),
          to_regprocedure('brisk_private.is_project_client(uuid,uuid)'),
          to_regprocedure('brisk_private.comment_target_is_released(uuid,brisk.approval_target_kind,uuid)'),
          to_regprocedure('brisk_private.can_read_comment_target(uuid,brisk.approval_target_kind,uuid,uuid)')
        ]::oid[])
      )
  ),
  'private function inventory contains an executable non-whitelisted helper'
);
select test.assert_true(
  (select count(*)=8 from unnest(array[
    to_regprocedure('brisk_private.current_user_id()'),
    to_regprocedure('brisk_private.is_studio_admin(uuid,uuid)'),
    to_regprocedure('brisk_private.is_studio_staff(uuid,uuid)'),
    to_regprocedure('brisk_private.is_client_owner(uuid,uuid)'),
    to_regprocedure('brisk_private.has_project_access(uuid,uuid)'),
    to_regprocedure('brisk_private.is_project_client(uuid,uuid)'),
    to_regprocedure('brisk_private.comment_target_is_released(uuid,brisk.approval_target_kind,uuid)'),
    to_regprocedure('brisk_private.can_read_comment_target(uuid,brisk.approval_target_kind,uuid,uuid)')
  ]::oid[]) f(oid) where has_function_privilege('authenticated',oid,'EXECUTE')),
  'one or more RLS predicate helpers is not executable by authenticated'
);
select revision as private_probe_project_revision from brisk.projects where id=:'project_b' \gset
select count(*) as private_probe_audit_count from brisk.audit_events where project_id=:'project_b' \gset

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);

-- The application role cannot call private row-returning or mutating helpers,
-- including against another tenant. Failed calls leave revision/audit intact.
select test.expect_error(
  format('select (brisk_private.lock_project_revision(%L::uuid,1)).id',:'project_b'),
  '42501',
  'authenticated directly read a cross-tenant project through a private helper'
);
select test.expect_error(
  format('select brisk_private.advance_project_revision(%L::uuid)',:'project_b'),
  '42501',
  'authenticated directly mutated a cross-tenant project through a private helper'
);
reset role;
select test.assert_true((select revision=:private_probe_project_revision from brisk.projects where id=:'project_b'), 'denied private helper changed cross-tenant revision');
select test.assert_true((select count(*)=:private_probe_audit_count from brisk.audit_events where project_id=:'project_b'), 'denied private helper changed cross-tenant audit state');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);

-- Missing expected revisions fail before any project, audit or operation row
-- can be persisted.
select count(*) as null_revision_projects_before from brisk.projects where studio_id=:'studio_a' \gset
select count(*) as null_revision_audits_before from brisk.audit_events where action='project.created' \gset
select count(*) as null_revision_operations_before from brisk.operations where idempotency_key='null-revision-project-01' \gset
select test.expect_error(
  format('select brisk_api.create_project(%L::uuid,%L::uuid,%L,%L,null,%L)',
    :'studio_a',:'client_a','Null revision project','NULL-REV','null-revision-project-01'),
  '22023',
  'NULL expected Studio revision bypassed project creation'
);
select test.assert_true((select count(*) = :null_revision_projects_before from brisk.projects where studio_id=:'studio_a'), 'NULL revision created a project');
select test.assert_true((select count(*) = :null_revision_audits_before from brisk.audit_events where action='project.created'), 'NULL revision created an audit');
select test.assert_true((select count(*) = :null_revision_operations_before from brisk.operations where idempotency_key='null-revision-project-01'), 'NULL revision persisted an operation');

-- A duplicate project command replays exactly one stored result. Reusing the
-- same actor/Studio/operation key with different input is a conflict.
select revision as studio_revision_before_replay from brisk.studios where id = :'studio_a' \gset
select brisk_api.create_project(
  :'studio_a', :'client_a', 'Replay Project', 'REPLAY-1',
  :studio_revision_before_replay, 'project-create-replay-0001'
) as replay_project_result \gset
select brisk_api.create_project(
  :'studio_a', :'client_a', 'Replay Project', 'REPLAY-1',
  :studio_revision_before_replay, 'project-create-replay-0001'
) as replay_project_result_again \gset
select test.assert_true(
  :'replay_project_result'::jsonb = :'replay_project_result_again'::jsonb,
  'idempotent project replay changed its stable result'
);
select test.assert_true(
  (select count(*) = 1 from brisk.projects where studio_id = :'studio_a' and project_code = 'REPLAY-1'),
  'duplicate project command created more than one project'
);
select test.assert_true(
  (select count(*) = 1 from brisk.audit_events where action = 'project.created'
    and entity_id = (:'replay_project_result'::jsonb ->> 'project_id')::uuid),
  'duplicate project replay wrote a duplicate audit event'
);
select test.expect_error(
  format(
    'select brisk_api.create_project(%L::uuid,%L::uuid,%L,%L,%s,%L)',
    :'studio_a', :'client_a', 'Different payload', 'REPLAY-2',
    :studio_revision_before_replay, 'project-create-replay-0001'
  ),
  '23505',
  'idempotency-key payload mismatch was not rejected'
);
select test.expect_error(
  format(
    'select brisk_api.create_project(%L::uuid,%L::uuid,%L,%L,%s,%L)',
    :'studio_a', :'client_a', 'Stale revision', 'STALE-1',
    :studio_revision_before_replay, 'project-create-stale-0001'
  ),
  '40001',
  'stale expected Studio revision was not rejected'
);

-- Invitation digests are not readable by authenticated application sessions.
select test.expect_error(
  'select token_hash from brisk.project_invitations limit 1',
  '42501',
  'authenticated session could read invitation token hashes'
);

-- Wrong raw tokens, unverified identities, cancellation and expiry all fail.
select revision as project_revision from brisk.projects where id = :'project_a' \gset
select (result ->> 'invitation_id')::uuid as cancelled_invitation
from (select brisk_api.invite_project_member(
  :'project_a', 'cancelled@example.test', 'client_user',
  encode(sha256(convert_to('synthetic-cancelled-token-001', 'UTF8')), 'hex'),
  :project_revision, 'invite-cancelled-00001'
) result) invited \gset
select revision as project_revision from brisk.projects where id = :'project_a' \gset
select brisk_api.cancel_project_invitation(
  :'cancelled_invitation', :project_revision, 'cancel-invitation-0001'
);
reset role;
select revision as project_revision from brisk.projects where id = :'project_a' \gset
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000008', false);
select test.expect_error(
  format('select brisk_api.accept_project_invitation(%L,%s,%L)',
    'synthetic-cancelled-token-001', :project_revision, 'accept-cancelled-00001'),
  'P0002',
  'cancelled invitation could still be accepted'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select revision as project_revision from brisk.projects where id = :'project_a' \gset
select (result ->> 'invitation_id')::uuid as unverified_invitation
from (select brisk_api.invite_project_member(
  :'project_a', 'unverified@example.test', 'client_user',
  encode(sha256(convert_to('synthetic-unverified-token-01', 'UTF8')), 'hex'),
  :project_revision, 'invite-unverified-0001'
) result) invited \gset
reset role;
select revision as project_revision from brisk.projects where id = :'project_a' \gset
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000008', false);
select test.expect_error(
  format('select brisk_api.accept_project_invitation(%L,%s,%L)',
    'synthetic-unverified-token-01', :project_revision, 'accept-wrong-identity-001'),
  '42501',
  'verified but differently addressed identity accepted an invitation'
);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000009', false);
select test.expect_error(
  format('select brisk_api.accept_project_invitation(%L,%s,%L)',
    'synthetic-unverified-token-01', :project_revision, 'accept-unverified-0001'),
  '42501',
  'unverified identity accepted an invitation'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select revision as project_revision from brisk.projects where id = :'project_a' \gset
select (result ->> 'invitation_id')::uuid as expired_invitation
from (select brisk_api.invite_project_member(
  :'project_a', 'expired@example.test', 'client_user',
  encode(sha256(convert_to('synthetic-expired-token-0001', 'UTF8')), 'hex'),
  :project_revision, 'invite-expired-000001'
) result) invited \gset
reset role;
update brisk.project_invitations
  set created_at = clock_timestamp() - interval '8 days',
      expires_at = clock_timestamp() - interval '1 day'
  where id = :'expired_invitation';
select revision as project_revision from brisk.projects where id = :'project_a' \gset
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000010', false);
select test.expect_error(
  format('select brisk_api.accept_project_invitation(%L,%s,%L)',
    'synthetic-expired-token-0001', :project_revision, 'accept-expired-000001'),
  '22023',
  'expired invitation could still be accepted'
);
select test.expect_error(
  format('select brisk_api.accept_project_invitation(%L,%s,%L)',
    'not-the-real-token', :project_revision, 'accept-wrong-token-0001'),
  'P0002',
  'wrong invitation token was accepted'
);

-- Brief and Script content use the repository-derived v1 shapes.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select revision as project_revision from brisk.projects where id = :'project_a' \gset
select test.expect_error(
  format('select brisk_api.append_brief_revision(%L::uuid,2,test.valid_brief_content(%L),%s,%L)',
    :'project_a', 'unsupported', :project_revision, 'brief-schema-v2-deny-01'),
  '23514',
  'unsupported Brief schema version was accepted'
);
select test.expect_error(
  format('select brisk_api.append_brief_revision(%L::uuid,1,%L::jsonb,%s,%L)',
    :'project_a', '{"logline":"missing fields"}', :project_revision, 'brief-invalid-shape-001'),
  '23514',
  'invalid Brief content was accepted'
);
select test.expect_error(
  format('select brisk_api.append_script_revision(%L::uuid,1,%L::jsonb,%s,%L)',
    :'project_a', '{"rows":[{"id":"x","words":"x","visuals":"","durationSeconds":1,"elementType":"invalid","media":[]}]}',
    :project_revision, 'script-invalid-shape-01'),
  '23514',
  'invalid Script content was accepted'
);
select test.expect_error(
  format('select brisk_api.append_brief_revision(%L::uuid,1,%L::jsonb,%s,%L)',
    :'project_a', (test.valid_brief_content('missing logline') - 'logline')::text, :project_revision, 'brief-missing-logline-01'),
  '23514',
  'Brief without logline passed the public API'
);
select test.expect_error(
  format('select brisk_api.append_brief_revision(%L::uuid,1,%L::jsonb,%s,%L)',
    :'project_a', (select jsonb_build_object('logline','x','fields',jsonb_object_agg(k,'{}'::jsonb))::text from jsonb_object_keys(test.valid_brief_content('x')->'fields') k),
    :project_revision, 'brief-empty-field-objects'),
  '23514',
  'Brief with empty field objects passed the public API'
);
select test.expect_error(
  format('select brisk_api.append_script_revision(%L::uuid,1,%L::jsonb,%s,%L)',
    :'project_a', '{"rows":[{}]}', :project_revision, 'script-empty-row-deny-01'),
  '23514',
  'Script with an empty row passed the public API'
);
select test.expect_error(
  format('select brisk_api.append_script_revision(%L::uuid,1,%L::jsonb,%s,%L)',
    :'project_a', '{}', :project_revision, 'script-missing-rows-001'),
  '23514',
  'Script without rows passed the public API'
);

reset role;
select id as existing_brief_id from brisk.briefs where project_id=:'project_a' \gset
select id as existing_script_id from brisk.scripts where project_id=:'project_a' \gset
select test.expect_error(
  format('insert into brisk.brief_revisions(brief_id,project_id,revision_number,schema_version,content,created_by) values(%L::uuid,%L::uuid,999,1,%L::jsonb,%L::uuid)',
    :'existing_brief_id',:'project_a','{"fields":{}}','00000000-0000-0000-0000-000000000002'),
  '23514',
  'Brief table constraint accepted malformed content'
);
select test.expect_error(
  format('insert into brisk.script_revisions(script_id,project_id,revision_number,schema_version,content,created_by) values(%L::uuid,%L::uuid,999,1,%L::jsonb,%L::uuid)',
    :'existing_script_id',:'project_a','{"rows":[{}]}','00000000-0000-0000-0000-000000000002'),
  '23514',
  'Script table constraint accepted malformed content'
);
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);

-- Exact membership bindings and tenant tuples reject caller-supplied mismatch.
reset role;
select id as owner_membership from brisk.client_memberships
  where client_company_id = :'client_a' and user_id = '00000000-0000-0000-0000-000000000004' \gset
select id as user_membership from brisk.client_memberships
  where client_company_id = :'client_a' and user_id = '00000000-0000-0000-0000-000000000005' \gset
select test.expect_error(
  format(
    'insert into brisk.project_memberships(studio_id,project_id,client_company_id,user_id,access_level,client_membership_id) values(%L::uuid,%L::uuid,%L::uuid,%L::uuid,%L::brisk.access_level,%L::uuid)',
    :'studio_a', :'project_a', :'client_a', '00000000-0000-0000-0000-000000000004', 'client_owner', :'user_membership'
  ),
  '23503',
  'wrong Client membership foreign key was silently rebound'
);
select test.expect_error(
  format(
    'insert into brisk.briefs(studio_id,project_id,client_company_id) values(%L::uuid,%L::uuid,%L::uuid)',
    :'studio_b', :'project_a', :'client_a'
  ),
  '23503',
  'wrong Studio tuple on project-owned record was silently rebound'
);

-- A comment target must exist in the same project as the comment.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000006', false);
select revision as project_b_revision from brisk.projects where id = :'project_b' \gset
select (result ->> 'revision_id')::uuid as project_b_brief_revision
from (select brisk_api.append_brief_revision(
  :'project_b', 1, test.valid_brief_content('Project B target'),
  :project_b_revision, 'project-b-brief-target-01'
) result) appended \gset
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select revision as project_revision from brisk.projects where id = :'project_a' \gset
select test.expect_error(
  format(
    'select brisk_api.add_project_comment(%L::uuid,%L::brisk.approval_target_kind,%L::uuid,%L::brisk.comment_visibility,%L,%s,%L)',
    :'project_a', 'brief_revision', :'project_b_brief_revision', 'studio_internal', 'cross-project target',
    :project_revision, 'cross-project-comment-01'
  ),
  '23503',
  'comment accepted a target from another project'
);

reset role;
select test.assert_true(
  (select state = 'revoked' and revoked_at is not null from brisk.project_invitations where id = :'cancelled_invitation'),
  'cancelled invitation state was not durable'
);
select test.assert_true(
  (select count(*) = 1 from brisk.operations where operation_kind = 'project.create'
    and idempotency_key = 'project-create-replay-0001' and completed_at is not null),
  'stable replay did not preserve exactly one completed operation record'
);

-- Stable membership identity survives authorised Freelancer promotion and
-- demotion; the existing grant regains effect on demotion and is retained as
-- revoked history when project access is later removed.
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select revision as studio_role_revision from brisk.studios where id=:'studio_a' \gset
select id as freelancer_base_membership from brisk.studio_memberships
  where studio_id=:'studio_a' and user_id='00000000-0000-0000-0000-000000000003' \gset
select brisk_api.set_studio_membership_access(:'studio_a','00000000-0000-0000-0000-000000000003','studio_staff',:studio_role_revision,'promote-freelancer-0001');
select test.assert_true((select count(*)=1 from brisk.project_memberships where project_id=:'project_a' and user_id='00000000-0000-0000-0000-000000000003' and studio_membership_id=:'freelancer_base_membership' and revoked_at is null), 'promotion deleted or rebound project-grant history');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
select test.assert_true((select count(*)=1 from brisk.projects where id=:'project_a2'), 'promoted Studio Staff did not gain Studio project scope');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select revision as studio_role_revision from brisk.studios where id=:'studio_a' \gset
select brisk_api.set_studio_membership_access(:'studio_a','00000000-0000-0000-0000-000000000003','studio_freelancer',:studio_role_revision,'demote-freelancer-0001');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
select test.assert_true((select count(*)=1 from brisk.projects where id=:'project_a'), 'demoted Freelancer did not regain assigned grant');
select test.assert_true((select count(*)=0 from brisk.projects where id=:'project_a2'), 'demoted Freelancer retained Staff-wide project scope');

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select revision as project_role_revision from brisk.projects where id=:'project_a' \gset
select brisk_api.revoke_project_access(:'project_a','00000000-0000-0000-0000-000000000003',:project_role_revision,'revoke-freelancer-grant');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
select test.assert_true((select count(*)=0 from brisk.projects where id=:'project_a'), 'revoked Freelancer grant still provided access');
reset role;
select test.assert_true((select count(*)=1 from brisk.project_memberships where project_id=:'project_a' and user_id='00000000-0000-0000-0000-000000000003' and studio_membership_id=:'freelancer_base_membership' and revoked_at is not null), 'revocation deleted project-grant history');

-- A successful command receipt is replayable only while the actor still has
-- current command scope. Demoting the original Staff actor blocks replay but
-- does not mutate or delete the historical operation record.
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select revision as studio_role_revision from brisk.studios where id=:'studio_a' \gset
select brisk_api.set_studio_membership_access(:'studio_a','00000000-0000-0000-0000-000000000002','studio_freelancer',:studio_role_revision,'demote-staff-replay-001');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select test.expect_error(
  format('select brisk_api.create_project(%L::uuid,%L::uuid,%L,%L,4,%L)',
    :'studio_a',:'client_a','Synthetic Project A2','SYN-A2','project-a2-create-0001'),
  '42501',
  'demoted actor received a cached project-create receipt'
);
select test.expect_error(
  format('select brisk_api.invite_project_member(%L::uuid,%L,%L::brisk.access_level,%L,1,%L)',
    :'project_a2','outsider@example.test','client_user',encode(sha256(convert_to('synthetic-a2-user-token-000001','UTF8')),'hex'),'invite-a2-user-0000001'),
  '42501',
  'demoted actor received a cached project-invitation receipt'
);
reset role;
select test.assert_true((select count(*)=1 from brisk.operations where actor_id='00000000-0000-0000-0000-000000000002' and operation_kind='project.create' and idempotency_key='project-a2-create-0001' and completed_at is not null), 'authorization-aware replay altered historical operation receipt');

-- Invitation-acceptance replay also revalidates the currently verified Auth
-- identity. Changing the stub identity blocks the receipt without altering it.
update auth.users set email='owner-a-renamed@example.test' where id='00000000-0000-0000-0000-000000000004';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select test.expect_error(
  format('select brisk_api.accept_project_invitation(%L,3,%L)','synthetic-owner-token-000000000001','accept-owner-00000001'),
  '42501',
  'changed verified identity received a cached invitation-acceptance receipt'
);
reset role;
update auth.users set email='owner-a@example.test' where id='00000000-0000-0000-0000-000000000004';

select 'offline contract adversarial tests passed' as result;
