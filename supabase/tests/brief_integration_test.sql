\set ON_ERROR_STOP on
-- One synthetic Studio/Client/template-shaped draft. The additional identities
-- exist solely for negative cases. Auth remains a database compatibility stub.
reset role;
insert into auth.users(id,email) values
 ('40000000-0000-0000-0000-000000000020','slice-admin@example.test'),
 ('40000000-0000-0000-0000-000000000021','slice-client@example.test'),
 ('40000000-0000-0000-0000-000000000022','slice-other-client@example.test'),
 ('40000000-0000-0000-0000-000000000023','slice-other-studio@example.test'),
 ('40000000-0000-0000-0000-000000000024','slice-staff@example.test');
set role authenticated;
select set_config('request.jwt.claim.sub','',false);
select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000020"}',false);
select brisk_api.create_studio('Synthetic first slice','slice-create-studio-01')->>'studio_id' as slice_studio \gset
select brisk_api.create_client_company(:'slice_studio','Synthetic first Client',null,1,'slice-create-client-01')->>'client_company_id' as slice_client \gset
select brisk_api.create_project(:'slice_studio',:'slice_client','Synthetic partial Brief','SLICE-001',2,'slice-create-project-01') as slice_creation \gset
select :'slice_creation'::jsonb->>'project_id' as slice_project \gset
select test.assert_true(brisk_api.create_project(:'slice_studio',:'slice_client','Synthetic partial Brief','SLICE-001',2,'slice-create-project-01')=:'slice_creation'::jsonb,'project retry changed receipt');
select test.assert_true((brisk_api.read_brief_draft(:'slice_project')->'brief')='null'::jsonb,'new project has a fabricated Brief');

select jsonb_set(test.valid_brief_content('Synthetic partial logline'),'{fields,deliverables,value}',to_jsonb('[{"id":"main-video","name":"Main Video","subtitle":"Primary campaign asset","notes":"","platform":"YouTube (Main)","format":"Landscape","customFormat":"","duration":"3m","customMinutes":"","customSeconds":"","captions":true,"captionOptions":["Baked in captions"],"deadline":"","usesProjectDeadline":false,"isMain":true}]'::text)) as slice_content \gset
select brisk_api.save_brief_draft(:'slice_project',:'slice_content',1,'slice-save-partial-01') as slice_saved \gset
select test.assert_true(brisk_api.save_brief_draft(:'slice_project',:'slice_content',1,'slice-save-partial-01')=:'slice_saved'::jsonb,'draft retry changed receipt');
select test.assert_true((select count(*)=1 from brisk.brief_revisions where project_id=:'slice_project'),'draft retry added revision');
select test.assert_true((select count(*)=1 from brisk.audit_events where project_id=:'slice_project' and action='brief.revision_created'),'draft retry duplicated audit');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,1,%L)',:'slice_project',:'slice_content','slice-save-stale-01'),'40001','stale save succeeded');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,null,%L)',:'slice_project',:'slice_content','slice-save-null-01'),'22023','missing expected revision succeeded');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,2,%L)',:'slice_project',jsonb_set(:'slice_content'::jsonb,'{fields,deadline,value}','"2026-12-01"'),'slice-deadline-01'),'23514','top-level deadline accepted');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,2,%L)',:'slice_project',jsonb_set(:'slice_content'::jsonb,'{fields,deliverables,value}',to_jsonb(replace(:'slice_content'::jsonb#>>'{fields,deliverables,value}','"deadline":""','"deadline":"2026-12-01"'))),'slice-row-deadline-01'),'23514','nested deadline accepted');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,2,%L)',:'slice_project',jsonb_set(:'slice_content'::jsonb,'{fields,deliverables,value}','"[{}]"'),'slice-bad-deliverable-01'),'23514','empty deliverable object accepted');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,2,%L)',:'slice_project',jsonb_set(:'slice_content'::jsonb,'{fields,deliverables,value}','"not-json"'),'slice-bad-json-01'),'23514','malformed deliverables accepted');
select test.assert_true((select revision=2 from brisk.projects where id=:'slice_project'),'failed saves changed project revision');
select test.assert_true((select count(*)=0 from brisk.operations where idempotency_key in ('slice-save-stale-01','slice-save-null-01','slice-deadline-01','slice-row-deadline-01','slice-bad-deliverable-01','slice-bad-json-01')),'failed saves persisted operations');

select brisk_api.invite_project_member(:'slice_project','slice-client@example.test','client_user',encode(sha256('synthetic-first-slice-token'::bytea),'hex'),2,'slice-invite-client-01');
select test.assert_true((select count(*)=0 from brisk.client_releases where project_id=:'slice_project'),'save or invite released draft');
select brisk_api.set_studio_membership_access(:'slice_studio','40000000-0000-0000-0000-000000000024','studio_staff',3,'slice-add-staff-01');
select brisk_api.create_client_company(:'slice_studio','Synthetic other Client',null,4,'slice-other-client-01')->>'client_company_id' as slice_other_client \gset
reset role;
insert into brisk.client_memberships(studio_id,client_company_id,user_id,access_level)
 values(:'slice_studio',:'slice_other_client','40000000-0000-0000-0000-000000000022','client_owner');
set role authenticated;

select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000021"}',false);
select test.assert_true(brisk_api.read_brief_draft(:'slice_project') is null,'pending invitation granted read access');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,3,%L)',:'slice_project',:'slice_content','slice-pending-write-01'),'42501','pending invitation granted write access');
select brisk_api.accept_project_invitation('synthetic-first-slice-token',3,'slice-accept-client-01');
select test.assert_true(brisk_api.read_brief_draft(:'slice_project')->'brief'='null'::jsonb,'acceptance revealed unreleased Staff draft');

select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000022"}',false);
select test.assert_true(brisk_api.read_brief_draft(:'slice_project') is null,'other Client read project');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,4,%L)',:'slice_project',:'slice_content','slice-other-client-write-01'),'42501','other Client wrote draft');

select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000023"}',false);
select brisk_api.create_studio('Synthetic unrelated Studio','slice-other-studio-01');
select test.assert_true(brisk_api.read_brief_draft(:'slice_project') is null,'other Studio read project');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,4,%L)',:'slice_project',:'slice_content','slice-other-studio-write-01'),'42501','other Studio wrote draft');

select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000020"}',false);
select brisk_api.release_to_client(:'slice_project','brief_revision',(:'slice_saved'::jsonb->>'revision_id')::uuid,4,'slice-manual-release-01')->>'release_id' as slice_release \gset
select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000021"}',false);
select test.assert_true(brisk_api.read_brief_draft(:'slice_project')#>'{brief,content}'=:'slice_content'::jsonb,'explicitly released Brief not visible');
select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000020"}',false);
select brisk_api.revoke_client_release(:'slice_release',5,'slice-revoke-release-01');
select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000021"}',false);
select test.assert_true(brisk_api.read_brief_draft(:'slice_project')->'brief'='null'::jsonb,'revoked release still visible');
select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000020"}',false);
select brisk_api.revoke_project_access(:'slice_project','40000000-0000-0000-0000-000000000021',6,'slice-revoke-client-01');
select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000021"}',false);
select test.assert_true(brisk_api.read_brief_draft(:'slice_project') is null,'revoked Client read project');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,5,%L)',:'slice_project',:'slice_content','slice-revoked-client-write-01'),'42501','revoked Client wrote draft');

select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000024"}',false);
select test.assert_true(brisk_api.read_brief_draft(:'slice_project') is not null,'active Studio Staff cannot read');
reset role;
-- Fixture mutation represents revoked base membership; not an application API.
update brisk.studio_memberships set state='revoked',revoked_at=clock_timestamp() where studio_id=:'slice_studio' and user_id='40000000-0000-0000-0000-000000000024';
set role authenticated;
select test.assert_true(brisk_api.read_brief_draft(:'slice_project') is null,'revoked Studio Staff read project');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,5,%L)',:'slice_project',:'slice_content','slice-revoked-staff-write-01'),'42501','revoked Studio Staff wrote draft');

-- A genuinely new database connection, NOT a hosted login/browser session.
select pg_backend_pid() as slice_previous_pid \gset
\connect postgres
select test.assert_true(pg_backend_pid()<>:slice_previous_pid,'fresh connection was not established');
set role authenticated;
select test.assert_true(brisk_api.read_brief_draft(:'slice_project') is null,'missing identity read draft');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,5,%L)',:'slice_project',:'slice_content','slice-missing-identity-01'),'42501','missing identity wrote draft');
select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000020"}',false);
select test.assert_true(brisk_api.read_brief_draft(:'slice_project')#>'{brief,content}'=:'slice_content'::jsonb,'partial logline/deliverables did not survive fresh connection');
select test.assert_true((brisk_api.read_brief_draft(:'slice_project')->>'project_revision')::bigint=7,'snapshot returned stale aggregate revision');
select test.assert_true((select count(*)=1 and count(*) filter(where revoked_at is null)=0 from brisk.client_releases where project_id=:'slice_project'),'only the explicit, now-revoked release should exist');
select test.assert_true((select count(*)=1 from brisk.brief_revisions where project_id=:'slice_project'),'failed writes added revisions');
reset role;
-- Together with offline_contracts_test's eight-predicate private whitelist,
-- this inventories every function in all three foundation schemas.
select test.assert_true(not exists (
 select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname in ('brisk','brisk_api')
 and has_function_privilege('authenticated',p.oid,'EXECUTE')
 and p.oid <> all(array[
  'brisk_api.create_studio(text,text)'::regprocedure,
  'brisk_api.create_client_company(uuid,text,text,bigint,text)'::regprocedure,
  'brisk_api.update_client_company(uuid,text,text,bigint,text)'::regprocedure,
  'brisk_api.set_studio_membership_access(uuid,uuid,brisk.access_level,bigint,text)'::regprocedure,
  'brisk_api.release_to_client(uuid,brisk.approval_target_kind,uuid,bigint,text)'::regprocedure,
  'brisk_api.approve_release(uuid,bigint,text)'::regprocedure,
  'brisk_api.revoke_client_release(uuid,bigint,text)'::regprocedure,
  'brisk_api.record_project_cost(uuid,uuid,text,bigint,text,bigint,text)'::regprocedure,
  'brisk_api.revoke_project_access(uuid,uuid,bigint,text)'::regprocedure,
  'brisk_api.create_project(uuid,uuid,text,text,bigint,text)'::regprocedure,
  'brisk_api.invite_project_member(uuid,text,brisk.access_level,text,bigint,text)'::regprocedure,
  'brisk_api.cancel_project_invitation(uuid,bigint,text)'::regprocedure,
  'brisk_api.accept_project_invitation(text,bigint,text)'::regprocedure,
  'brisk_api.append_brief_revision(uuid,integer,jsonb,bigint,text)'::regprocedure,
  'brisk_api.append_script_revision(uuid,integer,jsonb,bigint,text)'::regprocedure,
  'brisk_api.append_media_version(uuid,uuid,text,text,bigint,text)'::regprocedure,
  'brisk_api.add_project_comment(uuid,brisk.approval_target_kind,uuid,brisk.comment_visibility,text,bigint,text)'::regprocedure,
  'brisk_api.read_brief_draft(uuid)'::regprocedure,
  'brisk_api.save_studio_brief_template(uuid,jsonb,bigint,text)'::regprocedure,
  'brisk_api.create_project_from_template(uuid,uuid,uuid,text,bigint,text)'::regprocedure,
  'brisk_api.read_project_initial_snapshot(uuid)'::regprocedure,
  'brisk_api.save_brief_draft(uuid,jsonb,bigint,text)'::regprocedure
 ]::oid[])
),'authenticated has executable non-whitelisted foundation API');
select test.assert_true(not exists (
 select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 cross join (values('public'),('anon'),('service_role')) r(role_name)
 where n.nspname in ('brisk','brisk_private','brisk_api')
 and has_function_privilege(r.role_name,p.oid,'EXECUTE')
),'non-application role has executable foundation function');
select test.assert_true((select count(*)=2 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='brisk_api' and p.proname in ('read_brief_draft','save_brief_draft')
 and not p.prosecdef and has_function_privilege('authenticated',p.oid,'EXECUTE')),'Brief boundary grants or invoker mode incorrect');
\echo first-slice Brief database boundary passed (Auth stub; fresh DB connection, not real sign-in)
