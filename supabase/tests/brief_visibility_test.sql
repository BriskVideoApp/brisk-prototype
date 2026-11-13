\set ON_ERROR_STOP on
reset role;
-- Upgrade keeps never-shared preparation private and its historical rows intact.
select test.assert_true(exists(select 1 from brisk.brief_visibility where is_private),'upgrade records private legacy projects');
\set p '83000000-0000-0000-0000-000000000001'
\set staff '00000000-0000-0000-0000-000000000002'
\set owner '00000000-0000-0000-0000-000000000004'
\set teammate '00000000-0000-0000-0000-000000000005'
insert into brisk.projects(id,studio_id,client_company_id,name,project_code,created_by) values
 (:'p','71000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','Visible Brief','VISIBLE-1',:'staff');
insert into brisk.project_memberships(studio_id,project_id,user_id,access_level,invited_by) values
 ('71000000-0000-0000-0000-000000000001',:'p',:'owner','client_owner',:'staff'),
 ('71000000-0000-0000-0000-000000000001',:'p',:'teammate','client_user',:'staff'),
 ('71000000-0000-0000-0000-000000000001',:'p','00000000-0000-0000-0000-000000000003','studio_freelancer',:'staff');
set role authenticated;
select set_config('request.jwt.claim.sub',:'staff',false);
select brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Studio started'),1,null,'visibility-first-save')->>'revision_id' as first \gset
select test.assert_true((brisk_test_api.read_brief_workflow(:'p')->>'shared')::boolean,'new Brief is visible by default');
select set_config('request.jwt.claim.sub',:'owner',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p')#>>'{brief,content,logline}'='Studio started','owner sees Staff-created Brief without sharing');
select test.expect_error(format('select brisk_test_api.make_brief_private(%L,2,%L,''visibility-client-private'')',:'p',:'first'),'42501','Clients cannot make private');
select set_config('request.jwt.claim.sub',:'teammate',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is not null,'every active project Client sees default Brief');
select brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Client saved'),2,:'first','visibility-client-save')->>'revision_id' as client_head \gset
select test.expect_error(format('select brisk_test_api.transition_brief(%L,''approve'',3,%L,''visibility-unsent-approve'')',:'p',:'client_head'),'40001','visible does not mean sent for approval');
select set_config('request.jwt.claim.sub',:'staff',false);
select brisk_test_api.transition_brief(:'p','send',3,:'client_head','visibility-studio-send');
select brisk_api.add_project_comment(:'p','brief_revision',:'client_head','client_shared','Public comment',4,'visibility-public-comment');
select brisk_api.add_project_comment(:'p','brief_revision',:'client_head','studio_internal','Private note',5,'visibility-private-note');
select brisk_test_api.make_brief_private(:'p',6,:'client_head','visibility-make-private') as receipt \gset
select test.assert_true(brisk_test_api.make_brief_private(:'p',6,:'client_head','visibility-make-private')=:'receipt'::jsonb,'privacy retry returns same receipt');
select test.expect_error(format('select brisk_test_api.share_brief(%L,6,%L,''visibility-stale-share'')',:'p',:'client_head'),'40001','stale visibility change denied');
select set_config('request.jwt.claim.sub',:'teammate',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'private hides even Client-authored revision');
select test.assert_true(brisk_test_api.read_project_access(:'p') is null,'private invalidates Client Brief session');
select test.assert_true(brisk_test_api.read_brief_workflow(:'p') is null,'private hides workflow');
select test.assert_true((select count(*) from brisk.brief_revisions where project_id=:'p')=0,'direct reads cannot bypass private');
select test.assert_true((select count(*) from brisk.project_comments where project_id=:'p')=0,'private hides released comments too');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''Client saved''),2,%L,''visibility-client-save'')',:'p',:'first'),'42501','private denies old save replay');
select test.expect_error(format('select brisk_test_api.transition_brief(%L,''approve'',7,%L,''visibility-private-approve'')',:'p',:'client_head'),'42501','private denies approval of previous Send');
select test.expect_error(format('select brisk_api.add_project_comment(%L,''brief_revision'',%L,''client_shared'',''blocked'',7,''visibility-blocked-comment'')',:'p',:'client_head'),'42501','private denies comment writes');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is not null,'assigned Freelancer retains private preparation');
select test.assert_true((select count(*) from brisk.project_comments where project_id=:'p' and visibility='studio_internal')=0,'Freelancer never reads internal notes');
select test.expect_error(format('select brisk_test_api.share_brief(%L,7,%L,''visibility-free-share'')',:'p',:'client_head'),'42501','Freelancer cannot share');
select test.expect_error(format('select brisk_test_api.make_brief_private(%L,7,%L,''visibility-free-private'')',:'p',:'client_head'),'42501','Freelancer cannot change privacy');
select set_config('request.jwt.claim.sub',:'staff',false);
select brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Private intermediate'),7,:'client_head','visibility-private-save')->>'revision_id' as hidden \gset
select brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Ready to share'),8,:'hidden','visibility-shareable-save')->>'revision_id' as head \gset
select test.expect_error(format('select brisk_test_api.transition_brief(%L,''send'',9,%L,''visibility-private-send'')',:'p',:'head'),'42501','Send requires visible Brief');
select brisk_test_api.share_brief(:'p',9,:'head','visibility-share-all');
select test.assert_true(brisk_test_api.read_brief_workflow(:'p')#>>'{handoff,revision_id}'=:'client_head','Share never sends newer draft');
select set_config('request.jwt.claim.sub',:'owner',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p')#>>'{brief,revision_id}'=:'head','owner sees shared head');
select set_config('request.jwt.claim.sub',:'teammate',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p')#>>'{brief,revision_id}'=:'head','teammate also sees shared head');
select test.assert_true((select count(*) from brisk.brief_revisions where project_id=:'p')=1,'private intermediate history remains hidden after sharing');
select test.assert_true((select count(*) from brisk.project_comments where project_id=:'p')=0,'hidden revision comments and internal notes remain hidden');
select test.expect_error(format('select brisk_test_api.transition_brief(%L,''approve'',10,%L,''visibility-share-not-send'')',:'p',:'head'),'40001','sharing is not sending for approval');
select set_config('request.jwt.claim.sub',:'staff',false);
select brisk_test_api.transition_brief(:'p','send',10,:'head','visibility-send-new-head');
select set_config('request.jwt.claim.sub',:'teammate',false);
select brisk_test_api.transition_brief(:'p','approve',11,:'head','visibility-teammate-approve');
select test.assert_true(brisk_test_api.read_brief_workflow(:'p')->>'approved_revision_id'=:'head','Teammate approves exact sent revision');
select brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Next Client edit'),12,:'head','visibility-next-edit')->>'revision_id' as final_head \gset
select test.assert_true(brisk_test_api.read_brief_workflow(:'p')->>'approved_revision_id'=:'head','Save does not transfer approval');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000007',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'other company denied');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'other Studio denied');
reset role;
update brisk.project_memberships set revoked_at=now() where project_id=:'p' and user_id=:'owner';
set role authenticated;
select set_config('request.jwt.claim.sub',:'owner',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'revoked project access denied despite public Brief');
reset role;
update brisk.client_memberships set state='revoked',revoked_at=now() where client_company_id='72000000-0000-0000-0000-000000000001' and user_id=:'teammate';
set role authenticated;
select set_config('request.jwt.claim.sub',:'teammate',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'revoked company access denied');
select test.assert_true(not has_function_privilege('anon','brisk_test_api.share_brief(uuid,bigint,uuid,text)','execute'),'anonymous share denied');
select test.assert_true(not has_function_privilege('service_role','brisk_test_api.make_brief_private(uuid,bigint,uuid,text)','execute'),'service role privacy grant absent');
select test.assert_true(not has_function_privilege('authenticated','brisk_test_api.share_brief(uuid,uuid,bigint,uuid,text)','execute'),'legacy selected-person share denied');
select test.assert_true(not has_function_privilege('authenticated','brisk_private.change_brief_visibility(uuid,boolean,bigint,uuid,text)','execute'),'private helper denied');
select test.assert_true(not has_table_privilege('authenticated','brisk.brief_visibility','INSERT'),'raw privacy writes denied');
reset role;
-- Leave the synthetic Client active for the queued-write regression.
update brisk.client_memberships set state='active',revoked_at=null where client_company_id='72000000-0000-0000-0000-000000000001' and user_id=:'teammate';
\echo 'Brief visibility: default, private, whole project sharing, history, identity, notes, exact approval and privileges passed'

-- A Client can also start the working content; visibility does not depend on author.
insert into brisk.projects(id,studio_id,client_company_id,name,project_code,created_by) values
 ('83000000-0000-0000-0000-000000000002','71000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','Client-started Brief','VISIBLE-2',:'owner');
insert into brisk.project_memberships(studio_id,project_id,user_id,access_level,invited_by) values
 ('71000000-0000-0000-0000-000000000001','83000000-0000-0000-0000-000000000002',:'owner','client_owner',:'staff'),
 ('71000000-0000-0000-0000-000000000001','83000000-0000-0000-0000-000000000002',:'teammate','client_user',:'staff');
set role authenticated;
select set_config('request.jwt.claim.sub',:'owner',false);
select brisk_test_api.save_brief_draft('83000000-0000-0000-0000-000000000002',test.valid_brief_content('Client started'),1,null,'visibility-client-started');
select set_config('request.jwt.claim.sub',:'teammate',false);
select test.assert_true(brisk_test_api.read_brief_draft('83000000-0000-0000-0000-000000000002')#>>'{brief,content,logline}'='Client started','another Client reads Client-started Brief without sharing');
reset role;
