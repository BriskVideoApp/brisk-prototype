\set ON_ERROR_STOP on
reset role;
select format('create function test.project_template_fixture() returns jsonb language sql immutable as %L',
 'select '||quote_literal(:'first_slice_template')||'::jsonb') \gexec
insert into auth.users(id,email) values
 ('50000000-0000-0000-0000-000000000001','creation-admin@example.test'),
 ('50000000-0000-0000-0000-000000000002','creation-staff@example.test'),
 ('50000000-0000-0000-0000-000000000003','creation-freelancer@example.test'),
 ('50000000-0000-0000-0000-000000000004','creation-client@example.test');
set role authenticated;
select set_config('request.jwt.claim.sub','',false);
select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-000000000001"}',false);
select brisk_api.create_studio('Synthetic Creation Studio','creation-studio-0001')->>'studio_id' as creation_studio \gset
select brisk_test_api.save_studio_brief_template(:'creation_studio',:'first_slice_template',1,'creation-template-0001') as saved_template \gset
select test.assert_true(brisk_api.save_studio_brief_template(:'creation_studio',:'first_slice_template',1,'creation-template-0001')=:'saved_template'::jsonb,'template retry changed receipt');
select test.expect_error(format('select brisk_api.save_studio_brief_template(%L,%L,1,%L)',:'creation_studio',jsonb_set(:'first_slice_template'::jsonb,'{name}','"Different name"'),'creation-template-0001'),'23505','template retry payload mismatch accepted');
select :'saved_template'::jsonb->>'template_revision_id' as template_revision \gset
select brisk_api.create_client_company(:'creation_studio','Synthetic Client',null,2,'creation-client-0001')->>'client_company_id' as creation_client \gset
select brisk_api.set_studio_membership_access(:'creation_studio','50000000-0000-0000-0000-000000000002','studio_staff',3,'creation-add-staff-0001');
select brisk_api.set_studio_membership_access(:'creation_studio','50000000-0000-0000-0000-000000000003','studio_freelancer',4,'creation-add-free-0001');
select test.expect_error(format('select brisk_api.save_studio_brief_template(%L,%L,5,%L)',:'creation_studio',jsonb_set(:'first_slice_template'::jsonb,'{fields,deadline,value}','"2026-12-01"'),'creation-date-template-01'),'23514','template carried a deadline');
select test.expect_error(format('select brisk_api.save_studio_brief_template(%L,%L,5,%L)',:'creation_studio',(:'first_slice_template'::jsonb-'fields'),'creation-bad-template-01'),'23514','malformed template accepted');
select test.assert_true((select count(*)=0 from brisk.operations where idempotency_key in ('creation-date-template-01','creation-bad-template-01')),'failed template save left an operation');
select test.expect_error(format('select brisk_api.create_project_from_template(%L,%L,%L,%L,null,%L)',:'creation_studio',:'creation_client',:'template_revision','Missing revision','creation-null-rev-01'),'22023','missing creation revision accepted');
select test.expect_error(format('select brisk_api.create_project_from_template(%L,%L,%L,%L,5,%L)',:'creation_studio',:'client_b',:'template_revision','Wrong Client','creation-wrong-client-01'),'23503','cross-Studio Client accepted');

-- Staff can create, not administer the Studio template. No client role or
-- job title is accepted as an input to either command.
select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-000000000002"}',false);
select test.expect_error(format('select brisk_api.save_studio_brief_template(%L,%L,5,%L)',:'creation_studio',:'first_slice_template','creation-staff-template-01'),'42501','Staff changed Studio template');
select brisk_test_api.create_project_from_template(:'creation_studio',:'creation_client',:'template_revision','  Synthetic film  ',5,'creation-project-0001') as created \gset
select :'created'::jsonb->>'project_id' as created_project \gset
select test.assert_true(brisk_api.create_project_from_template(:'creation_studio',:'creation_client',:'template_revision','Synthetic film',5,'creation-project-0001')=:'created'::jsonb,'project retry did not replay');
select test.assert_true(:'created'::jsonb->>'project_code'='synth001','wrong project code');
select test.assert_true((select count(*)=1 from brisk.projects where studio_id=:'creation_studio'),'duplicate creation created projects');
select test.assert_true((select count(*)=1 from brisk.brief_revisions where project_id=:'created_project'),'initial Brief missing or duplicated');
select test.assert_true((select count(*)=2 from brisk.audit_events where project_id=:'created_project'),'creation must audit project and initial Brief exactly once');
select test.assert_true((select count(*)=1 from brisk.operations where studio_id=:'creation_studio' and operation_kind='project.create_from_template'),'creation operation duplicated');
select test.assert_true(brisk_api.read_brief_draft(:'created_project')#>'{brief,content,fields}'=:'first_slice_template'::jsonb->'fields','template fields not copied');
select brisk_api.read_project_initial_snapshot(:'created_project') as initial_snapshot \gset
select test.assert_true(:'initial_snapshot'::jsonb->>'name'='Synthetic film','name not trimmed');
select test.assert_true(:'initial_snapshot'::jsonb#>'{initial_state,briefTemplate}'=:'first_slice_template'::jsonb,'template/configuration not snapshotted exactly');
select test.assert_true(:'initial_snapshot'::jsonb#>>'{initial_state,status}'='In Production'
 and :'initial_snapshot'::jsonb#>>'{initial_state,briefStatus}'='Not sent'
 and :'initial_snapshot'::jsonb#>>'{initial_state,videoType}'='liveAction'
 and :'initial_snapshot'::jsonb#>>'{initial_state,videoLengthSeconds}'='60'
 and :'initial_snapshot'::jsonb#>>'{initial_state,deadlineAt}'=''
 and :'initial_snapshot'::jsonb#>>'{initial_state,isCritical}'='false','initial project defaults wrong');
select test.assert_true(:'initial_snapshot'::jsonb#>'{initial_state,stages}'=
 '{"brief":{"state":"in_progress","assignedTo":"Synthetic Creation Studio","inputRequired":true},"script":{"state":"not_started"},"shoot":{"state":"not_started"},"media":{"state":"not_started"},"edit":{"state":"not_started"},"masters":{"state":"not_started"}}'::jsonb,'initial stage states wrong');
select test.assert_true(:'initial_snapshot'::jsonb#>'{initial_state,productionDefaults}'=
 '{"videoType":"liveAction","videoLengthSeconds":60,"defaultTeam":[],"flow":{"stages":["brief","script","shoot","edit","masters"],"postProductionTerm":"edit","hiddenStageLocations":{}},"deadlineEditingEnabled":false}'::jsonb,'effective production defaults wrong');
select test.assert_true((select count(*)=0 from brisk.client_releases where project_id=:'created_project'),'creation released initial Brief');
select test.assert_true((select count(*)=0 from brisk.project_memberships where project_id=:'created_project'),'creation fabricated member access');
select test.expect_error(format('select brisk_api.create_project_from_template(%L,%L,%L,%L,5,%L)',:'creation_studio',:'creation_client',:'template_revision','Changed name','creation-project-0001'),'23505','creation retry payload mismatch accepted');
select test.expect_error(format('select brisk_api.create_project_from_template(%L,%L,%L,%L,5,%L)',:'creation_studio',:'creation_client',:'template_revision','Stale creation','creation-stale-0001'),'40001','stale creation accepted');
select test.expect_error(format('update brisk.project_initial_snapshots set initial_state=%L where project_id=%L','{}',:'created_project'),'42501','direct snapshot update allowed');

-- A newer template cannot mutate existing project/Brief snapshots. The old
-- successful command still replays; a new command using the old version fails.
select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-000000000001"}',false);
select brisk_api.save_studio_brief_template(:'creation_studio',jsonb_set(:'first_slice_template'::jsonb,'{fields,purpose,value}','"Synthetic updated purpose"'),6,'creation-template-0002')->>'template_revision_id' as template_revision_2 \gset
select test.assert_true(brisk_api.read_project_initial_snapshot(:'created_project')=:'initial_snapshot'::jsonb,'later template changed project snapshot');
select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-000000000002"}',false);
select test.assert_true(brisk_api.create_project_from_template(:'creation_studio',:'creation_client',:'template_revision','Synthetic film',5,'creation-project-0001')=:'created'::jsonb,'retry after template change lost original result');
select test.expect_error(format('select brisk_api.create_project_from_template(%L,%L,%L,%L,7,%L)',:'creation_studio',:'creation_client',:'template_revision','Old template','creation-old-template-01'),'40001','outdated template accepted for new project');

-- Failure after business rows are inserted but before the audit can commit
-- must roll back project, Brief, snapshot, operation, revision and code allocation.
reset role;
create function test.reject_creation_audit() returns trigger language plpgsql as $$
begin
 if new.action='brief.revision_created' and exists(select 1 from brisk.projects where id=new.project_id and name='Synthetic rollback') then
  raise exception 'Injected audit failure' using errcode='P0001';
 end if;
 return new;
end $$;
create trigger test_reject_creation_audit before insert on brisk.audit_events for each row execute function test.reject_creation_audit();
set role authenticated;
select test.expect_error(format('select brisk_api.create_project_from_template(%L,%L,%L,%L,7,%L)',:'creation_studio',:'creation_client',:'template_revision_2','Synthetic rollback','creation-rollback-0001'),'P0001','injected audit failure not observed');
select test.assert_true((select revision=7 from brisk.studios where id=:'creation_studio'),'rollback advanced Studio revision');
select test.assert_true((select count(*)=1 from brisk.projects where studio_id=:'creation_studio'),'rollback retained project');
select test.assert_true((select count(*)=1 from brisk.project_initial_snapshots where studio_id=:'creation_studio'),'rollback retained snapshot');
select test.assert_true((select count(*)=1 from brisk.briefs where studio_id=:'creation_studio'),'rollback retained Brief');
select test.assert_true((select count(*)=1 from brisk.audit_events where studio_id=:'creation_studio' and action='project.created'),'rollback retained the earlier project audit');
select test.assert_true((select count(*)=0 from brisk.operations where idempotency_key='creation-rollback-0001'),'rollback retained operation');
reset role;
drop trigger test_reject_creation_audit on brisk.audit_events;
drop function test.reject_creation_audit();
set role authenticated;
select brisk_api.create_project_from_template(:'creation_studio',:'creation_client',:'template_revision_2','Synthetic rollback',7,'creation-rollback-0001') as second_created \gset
select test.assert_true(:'second_created'::jsonb->>'project_code'='synth002','rolled-back creation consumed code');
select test.assert_true(brisk_api.read_project_initial_snapshot((:'second_created'::jsonb->>'project_id')::uuid)#>>'{initial_state,status}'='Queued','second Client project should be Queued');

select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-000000000003"}',false);
select test.expect_error(format('select brisk_api.create_project_from_template(%L,%L,%L,%L,8,%L)',:'creation_studio',:'creation_client',:'template_revision_2','Forbidden','creation-freelancer-01'),'42501','Freelancer created Studio project');
select test.assert_true(brisk_api.read_project_initial_snapshot(:'created_project') is null,'unassigned Freelancer read snapshot');
select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-000000000004"}',false);
select test.expect_error(format('select brisk_api.create_project_from_template(%L,%L,%L,%L,8,%L)',:'creation_studio',:'creation_client',:'template_revision_2','Forbidden','creation-client-denied-01'),'42501','Client created Studio project');
select test.assert_true(brisk_api.read_project_initial_snapshot(:'created_project') is null,'Client read unreleased template snapshot');
select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-000000000001"}',false);
select brisk_api.invite_project_member(:'created_project','creation-client@example.test','client_owner',encode(sha256('synthetic-creation-client-token'::bytea),'hex'),1,'creation-invite-client-01');
select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-000000000004"}',false);
select test.assert_true(brisk_api.read_project_initial_snapshot(:'created_project') is null,'pending Client invitation revealed snapshot');
select brisk_api.accept_project_invitation('synthetic-creation-client-token',2,'creation-accept-client-01');
select test.assert_true(brisk_api.read_brief_draft(:'created_project')->'brief'='null'::jsonb,'invitation acceptance released initial Brief');
select test.assert_true(brisk_api.read_project_initial_snapshot(:'created_project') is null,'active Client Owner read unreleased template snapshot');
select test.expect_error(format('select brisk_api.create_project_from_template(%L,%L,%L,%L,8,%L)',:'creation_studio',:'creation_client',:'template_revision_2','Forbidden','creation-owner-denied-01'),'42501','active Client Owner created Studio project');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
select test.assert_true((select count(*)=0 from brisk.studio_brief_templates where studio_id=:'creation_studio'),'other Studio read template');
select revision as other_studio_revision from brisk.studios where id=:'studio_b' \gset
select test.expect_error(format('select brisk_api.create_project_from_template(%L,%L,%L,%L,%s,%L)',:'studio_b',:'client_b',:'template_revision_2','Wrong template',:other_studio_revision,'creation-wrong-template-01'),'23503','other Studio used template');

reset role;
select test.expect_error(format('update brisk.studio_brief_template_revisions set template=%L where id=%L',:'first_slice_template',:'template_revision'),'55000','template version not immutable');
select test.expect_error(format('update brisk.project_initial_snapshots set initial_state=%L where project_id=%L','{}',:'created_project'),'55000','initial snapshot not immutable');
update brisk.studio_memberships set state='revoked',revoked_at=clock_timestamp() where studio_id=:'creation_studio' and user_id='50000000-0000-0000-0000-000000000002';
set role authenticated;
select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-000000000002"}',false);
select test.expect_error(format('select brisk_api.create_project_from_template(%L,%L,%L,%L,5,%L)',:'creation_studio',:'creation_client',:'template_revision','Synthetic film','creation-project-0001'),'42501','revoked Staff replayed creation receipt');
select test.assert_true(brisk_api.read_project_initial_snapshot(:'created_project') is null,'revoked Staff read snapshot');

-- Reopen the complete creation snapshot and save a partial Brief through the
-- same boundary that the future frontend transport will call.
\connect postgres
set role authenticated;
select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-000000000001"}',false);
select test.assert_true(brisk_api.read_project_initial_snapshot(:'created_project')-'project_revision'=:'initial_snapshot'::jsonb-'project_revision','fresh session lost project defaults');
select test.assert_true(brisk_test_api.read_session_access()->>'user_id'='50000000-0000-0000-0000-000000000001','restricted session identity wrong');
select test.assert_true(jsonb_array_length(brisk_test_api.read_session_access()->'studio_memberships')=1,'session context leaked other memberships');
select test.assert_true(brisk_test_api.read_creation_context(:'creation_studio')#>>'{template,template_revision_id}'=:'template_revision_2','creation context did not select current template');
select test.assert_true(brisk_test_api.read_creation_context(:'studio_b') is null,'creation context leaked other Studio');
select test.assert_true(brisk_test_api.read_project_initial_snapshot(:'created_project')=brisk_api.read_project_initial_snapshot(:'created_project'),'restricted snapshot wrapper differs');
select brisk_test_api.save_brief_draft(:'created_project',jsonb_set(brisk_test_api.read_brief_draft(:'created_project')#>'{brief,content}','{logline}','"Synthetic reopened partial Brief"'),3,'creation-partial-save-01');
select test.expect_error(format('select brisk_api.save_brief_draft(%L,%L,3,%L)',:'created_project',test.valid_brief_content('stale'),'creation-partial-stale-01'),'40001','stale save after template creation succeeded');
select test.assert_true((select count(*)=0 from brisk.client_releases where project_id=:'created_project'),'partial draft save released work');
reset role;
select test.assert_true((select count(*)=7 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='brisk_test_api'),'restricted surface has unexpected function count');
select test.assert_true(not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='brisk_test_api' and (p.prosecdef or not has_function_privilege('authenticated',p.oid,'EXECUTE') or p.oid<>all(array[
 'brisk_test_api.read_session_access()'::regprocedure,'brisk_test_api.read_creation_context(uuid)'::regprocedure,
 'brisk_test_api.save_studio_brief_template(uuid,jsonb,bigint,text)'::regprocedure,
 'brisk_test_api.create_project_from_template(uuid,uuid,uuid,text,bigint,text)'::regprocedure,
 'brisk_test_api.read_project_initial_snapshot(uuid)'::regprocedure,'brisk_test_api.read_brief_draft(uuid)'::regprocedure,
 'brisk_test_api.save_brief_draft(uuid,jsonb,bigint,text)'::regprocedure]::oid[]))),'restricted surface grants/whitelist incorrect');
select test.assert_true(not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 cross join (values('public'),('anon'),('service_role')) r(role_name)
 where n.nspname='brisk_test_api' and has_function_privilege(r.role_name,p.oid,'EXECUTE')),'non-application role can execute restricted surface');
set role authenticated;
select test.expect_error('select brisk_test_api.create_project(null,null,null,null,null,null)','42883','restricted surface exposes bare creation');
select test.expect_error('select brisk_test_api.append_brief_revision(null,null,null,null,null)','42883','restricted surface exposes generic Brief append');
select test.expect_error('select brisk_test_api.release_to_client(null,null,null,null,null)','42883','restricted surface exposes release');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,%L,4,%L)',:'created_project',jsonb_set(test.valid_brief_content('deadline'),'{fields,deadline,value}','"2026-12-01"'),'restricted-deadline-01'),'23514','restricted API accepted deadline');
select set_config('request.jwt.claims','{"sub":"50000000-0000-0000-0000-000000000002"}',false);
select test.assert_true(brisk_test_api.read_session_access()->'studio_memberships'='[]'::jsonb,'revoked membership remained active in session context');
select test.assert_true(brisk_test_api.read_creation_context(:'creation_studio') is null,'revoked member read creation context');
reset role;
\echo template/project creation, permissions, replay, rollback and fresh-session workflow passed
