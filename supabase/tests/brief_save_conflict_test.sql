\set ON_ERROR_STOP on
-- Ordinary save/conflict fixtures, only for the disposable local test runner.
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000001','brief-test@example.test');
insert into brisk.studios(id,name) values ('71000000-0000-0000-0000-000000000001','Conflict Test Studio');
insert into brisk.studio_memberships(studio_id,user_id,access_level) values
 ('71000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','studio_admin');
insert into brisk.client_companies(id,studio_id,name) values
 ('72000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000001','Synthetic Client');
insert into brisk.projects(id,studio_id,client_company_id,name,project_code,created_by) values
 ('73000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','Conflict Test','CONFLICT-1','00000000-0000-0000-0000-000000000001');
\set p '73000000-0000-0000-0000-000000000001'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Baseline'),1,null,'conflict-baseline-01') as baseline \gset
select (:'baseline'::jsonb->>'revision_id') as base \gset
select brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Saved A'),2,:'base','conflict-save-a-0001') as saved \gset
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''Unsaved B''),2,%L,''conflict-stale-project'')',:'p',:'base'),'PT409','stale project must return PT409');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''Unsaved B''),3,%L,''conflict-stale-base'')',:'p',:'base'),'PT409','stale Brief base must return PT409');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''Unsaved B''),3,null,''conflict-null-base'')',:'p'),'PT409','missing existing Brief base must return PT409');
select test.assert_true(brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Saved A'),2,:'base','conflict-save-a-0001')=:'saved'::jsonb,'same-key replay returns the original receipt');
select test.assert_true(brisk_test_api.read_brief_draft(:'p')#>>'{brief,content,logline}'='Saved A','rejected saves preserve the saved head');
reset role;
select test.assert_true((select revision=3 from brisk.projects where id=:'p'),'rejections/replay do not advance project revision');
select test.assert_true((select count(*)=2 from brisk.brief_revisions where project_id=:'p'),'exactly two committed Brief revisions');
select test.assert_true((select count(*)=2 from brisk.audit_events where project_id=:'p' and action='brief.revision_created'),'exactly two save audit events');
select test.assert_true((select count(*)=4 from brisk.operations),'two completed operation receipts per successful save only');
select test.assert_true(not exists(select 1 from brisk.operations where completed_at is null),'no incomplete operations');
select test.assert_true(not exists(select 1 from brisk.brief_handoffs),'save/conflict does not hand off');
select test.assert_true(not exists(select 1 from brisk.approvals),'save/conflict does not approve');
\echo 'PT409 stale project/base, atomic rollback, exact replay and saved-head preservation passed'
