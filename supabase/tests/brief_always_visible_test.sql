-- Runs after historical 008 tests and its observed Client-save/privacy race.
\set p '83000000-0000-0000-0000-000000000001'
\set staff '00000000-0000-0000-0000-000000000002'
\set teammate '00000000-0000-0000-0000-000000000005'
select test.assert_true(not exists(select 1 from brisk.brief_visibility where is_private),'no private Briefs remain');
select test.assert_true((select revision from brisk.projects where id=:'p')=15,'visibility upgrade invalidates stale editors');
select test.expect_error(format('update brisk.brief_visibility set is_private=true where project_id=%L',:'p'),'23514','constraint prevents dormant helper from hiding a Brief');
set role authenticated;
select set_config('request.jwt.claim.sub',:'staff',false);
select brisk_test_api.read_brief_draft(:'p')#>>'{brief,revision_id}' as head \gset
select test.expect_error(format('select brisk_test_api.make_brief_private(%L,15,%L,''always-visible-staff-denied'')',:'p',:'head'),'42501','Staff cannot invoke removed privacy command');
select set_config('request.jwt.claim.sub',:'teammate',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is not null,'previously private head is visible to active project Clients');
select test.assert_true((brisk_test_api.read_brief_workflow(:'p')->>'shared')::boolean,'workflow is visible without sharing');
select test.assert_true((select count(*) from brisk.brief_revisions where project_id=:'p')=1,'earlier private history stays hidden');
select test.assert_true(not exists(select 1 from brisk.project_comments where visibility='studio_internal'),'internal comments remain private');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''stale''),14,%L,''always-visible-stale-save'')',:'p',:'head'),'40001','old editors must reload');
select brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Always visible edit'),15,:'head','always-visible-client-save')->>'revision_id' as saved \gset
select test.expect_error(format('select brisk_test_api.transition_brief(%L,''approve'',16,%L,''always-visible-unsent'')',:'p',:'saved'),'40001','visibility and Save do not grant approval');
select set_config('request.jwt.claim.sub',:'staff',false);
select brisk_test_api.transition_brief(:'p','send',16,:'saved','always-visible-send');
select set_config('request.jwt.claim.sub',:'teammate',false);
select brisk_test_api.transition_brief(:'p','approve',17,:'saved','always-visible-approve');
select test.assert_true(brisk_test_api.read_brief_workflow(:'p')->>'approved_revision_id'=:'saved','Client approves exact sent revision');
-- Owner was revoked by the earlier test; always-visible never grants project access.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'revoked project Client remains denied');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000007',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'other company remains denied');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'other Studio remains denied');
select test.assert_true(not has_function_privilege('authenticated','brisk_test_api.make_brief_private(uuid,bigint,uuid,text)','execute'),'authenticated privacy grant absent');
select test.assert_true(not has_function_privilege('anon','brisk_test_api.make_brief_private(uuid,bigint,uuid,text)','execute'),'anonymous privacy grant absent');
select test.assert_true(not has_function_privilege('service_role','brisk_test_api.make_brief_private(uuid,bigint,uuid,text)','execute'),'service-role privacy grant absent');
select test.assert_true(not has_table_privilege('authenticated','brisk.brief_visibility','UPDATE'),'raw visibility writes denied');
reset role;
\echo 'Always-visible Brief: previous private state, access boundaries, notes, stale saves, exact approval and removed command passed'
