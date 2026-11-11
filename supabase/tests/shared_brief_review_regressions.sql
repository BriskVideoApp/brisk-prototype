\set ON_ERROR_STOP on
\set p '73000000-0000-0000-0000-000000000001'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select brisk_test_api.read_brief_draft(:'p')#>>'{brief,revision_id}' as base \gset
select brisk_test_api.transition_brief(:'p','send',11,:'base','review-studio-send-001');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select brisk_test_api.transition_brief(:'p','send',12,:'base','review-client-send-001');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select brisk_test_api.transition_brief(:'p','send',13,:'base','review-studio-resend-1');
select brisk_test_api.transition_brief(:'p','send',14,:'base','review-studio-resend-2') as resend \gset
select test.assert_true(brisk_test_api.transition_brief(:'p','send',14,:'base','review-studio-resend-2')=:'resend'::jsonb,'lost-response handoff retry returns same receipt');
select test.assert_true((select count(*) from brisk.brief_revisions where project_id=:'p')=5,'repeat Send never copies the Brief');
select test.assert_true((select count(*) from brisk.client_releases r join brisk.approval_targets t on t.id=r.target_id where t.brief_revision_id=:'base' and r.revoked_at is null)=1,'same revision reuses one active release');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select brisk_test_api.transition_brief(:'p','approve',15,:'base','review-owner-approve1') as approval \gset
select brisk_test_api.transition_brief(:'p','approve',16,:'base','review-owner-approve2') as repeated \gset
select test.assert_true(:'approval'::jsonb->>'event_id'=:'repeated'::jsonb->>'event_id','repeat approval retains exact existing approval');
select test.assert_true(brisk_test_api.read_brief_workflow(:'p')->>'approved_revision_id'=:'base','Owner approval is exact revision');
select test.expect_error(format('select brisk_api.approve_release(%L,17,''review-legacy-approve'')',(select release_id from brisk.approvals where id=(:'approval'::jsonb->>'event_id')::uuid)),'42501','legacy Brief approval cannot bypass handoff');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select r.id as active_release from brisk.client_releases r join brisk.approval_targets t on t.id=r.target_id where t.brief_revision_id=:'base' and r.revoked_at is null \gset
select test.expect_error(format('select brisk_api.release_to_client(%L,''brief_revision'',%L,17,''review-legacy-release'')',:'p',:'base'),'42501','legacy Brief release blocked');
select brisk_api.revoke_client_release(:'active_release',17,'review-revoke-release');
select test.assert_true((brisk_test_api.read_brief_workflow(:'p')->>'approved_revision_id') is distinct from :'base','revoked release is not effective approval');
select brisk_test_api.transition_brief(:'p','send',18,:'base','review-resend-revoked');
select r.id as new_release from brisk.client_releases r join brisk.approval_targets t on t.id=r.target_id where t.brief_revision_id=:'base' and r.revoked_at is null \gset
select test.assert_true(:'new_release'<>:'active_release','revoked release is never reactivated');
select test.assert_true((brisk_test_api.read_brief_workflow(:'p')->>'approved_revision_id') is distinct from :'base','new release does not inherit revoked approval');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select brisk_test_api.transition_brief(:'p','approve',19,:'base','review-new-approval-1');
reset role;
update brisk.approvals set revoked_at=now() where release_id=:'new_release';
set role authenticated;
select test.assert_true((brisk_test_api.read_brief_workflow(:'p')->>'approved_revision_id') is distinct from :'base','revoked approval not presented as effective');
reset role;
-- Fresh assigned/unassigned Freelancer fixtures: assignment restores existing
-- Studio preparation, never public sharing, internal notes or handoff powers.
\set pf '73000000-0000-0000-0000-000000000002'
insert into brisk.studio_memberships(studio_id,user_id,access_level) values
 ('71000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','studio_freelancer');
insert into auth.users(id,email) values('74000000-0000-0000-0000-000000000001','unassigned-freelancer@example.test');
insert into brisk.studio_memberships(studio_id,user_id,access_level) values
 ('71000000-0000-0000-0000-000000000001','74000000-0000-0000-0000-000000000001','studio_freelancer');
insert into brisk.projects(id,studio_id,client_company_id,name,project_code,created_by) values
 (:'pf','71000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','Freelancer Brief','FREE-BRIEF','00000000-0000-0000-0000-000000000002');
insert into brisk.project_memberships(studio_id,project_id,user_id,access_level,invited_by) values
 ('71000000-0000-0000-0000-000000000001',:'pf','00000000-0000-0000-0000-000000000003','studio_freelancer','00000000-0000-0000-0000-000000000002'),
 ('71000000-0000-0000-0000-000000000001',:'pf','00000000-0000-0000-0000-000000000004','client_owner','00000000-0000-0000-0000-000000000002');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select brisk_test_api.save_brief_draft(:'pf',test.valid_brief_content('Studio team private'),1,null,'review-free-studio-save')->>'revision_id' as private_base \gset
select brisk_api.add_project_comment(:'pf','brief_revision',:'private_base','studio_internal','Staff-only Brief note',2,'review-private-note1');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'pf')#>>'{brief,content,logline}'='Studio team private','assigned Freelancer reads Studio preparation before Client share');
select test.assert_true(brisk_test_api.read_project_access(:'pf')->>'side'='freelancer','restricted Freelancer project route');
select test.assert_true((select count(*) from brisk.project_comments where project_id=:'pf')=0,'Freelancer cannot read internal Brief note');
select test.expect_error(format('select brisk_api.add_project_comment(%L,''brief_revision'',%L,''studio_internal'',''not permitted'',3,''review-free-internal'')',:'pf',:'private_base'),'42501','Freelancer cannot create internal Brief note');
select brisk_test_api.save_brief_draft(:'pf',test.valid_brief_content('Assigned Freelancer edit'),3,:'private_base','review-free-save-001')->>'revision_id' as free_base \gset
select test.assert_true((brisk_test_api.read_brief_workflow(:'pf')->>'shared')::boolean=false,'Freelancer save does not share');
select test.expect_error(format('select brisk_test_api.share_brief(%L,''00000000-0000-0000-0000-000000000004'',4,%L,''review-free-share-01'')',:'pf',:'free_base'),'42501','Freelancer cannot share');
select test.expect_error(format('select brisk_test_api.transition_brief(%L,''send'',4,%L,''review-free-send-001'')',:'pf',:'free_base'),'42501','Freelancer cannot Send');
select test.expect_error(format('select brisk_test_api.transition_brief(%L,''approve'',4,%L,''review-free-approve1'')',:'pf',:'free_base'),'42501','Freelancer cannot approve');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'pf') is null,'Client still private before explicit share after Freelancer save');
select set_config('request.jwt.claim.sub','74000000-0000-0000-0000-000000000001',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'pf') is null,'unassigned Freelancer cannot read');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''unassigned''),4,%L,''review-unassigned-01'')',:'pf',:'free_base'),'42501','unassigned Freelancer cannot save');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select brisk_test_api.share_brief(:'pf','00000000-0000-0000-0000-000000000004',4,:'free_base','review-share-free-work');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'pf')#>>'{brief,content,logline}'='Assigned Freelancer edit','explicit named Client share sees latest Freelancer save');
select test.assert_true((select count(*) from brisk.project_comments where project_id=:'pf')=0,'shared Client cannot read internal Brief note');
reset role;
update brisk.project_memberships set revoked_at=now() where project_id=:'pf' and user_id='00000000-0000-0000-0000-000000000003';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
select test.assert_true(brisk_test_api.read_project_access(:'pf') is null,'revoked Freelancer project assignment denied');
reset role;
update brisk.project_memberships set revoked_at=null where project_id=:'pf' and user_id='00000000-0000-0000-0000-000000000003';
update brisk.studio_memberships set state='revoked',revoked_at=now() where studio_id='71000000-0000-0000-0000-000000000001' and user_id='00000000-0000-0000-0000-000000000003';
set role authenticated;
select test.assert_true(brisk_test_api.read_project_access(:'pf') is null,'revoked Freelancer Studio membership denied');
select test.assert_true(brisk_test_api.read_brief_draft('73000000-0000-0000-0000-000000000001') is null,'assignment never broadens to another project');
reset role;
update brisk.studio_memberships set state='active',revoked_at=null where studio_id='71000000-0000-0000-0000-000000000001' and user_id='00000000-0000-0000-0000-000000000003';
-- Post-007 template/project creation still produces a private initial Brief.
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select brisk_test_api.save_studio_brief_template('71000000-0000-0000-0000-000000000001',test.project_template_fixture(),1,'review-post007-template')->>'template_revision_id' as template \gset
select brisk_test_api.create_project_from_template('71000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001',:'template','After migration007',2,'review-post007-create') as created \gset
select test.assert_true(brisk_test_api.read_brief_draft((:'created'::jsonb->>'project_id')::uuid)->'brief' is not null,'post007 template creation initial Brief readable');
select test.assert_true((brisk_test_api.read_brief_workflow((:'created'::jsonb->>'project_id')::uuid)->>'shared')::boolean=false,'post007 creation stays private');
-- Script release/approval retains its existing contract, without Brief sharing changes.
select brisk_api.append_script_revision(:'pf',1,test.valid_script_content('Unchanged script contract'),5,'review-script-append')->>'revision_id' as script \gset
select brisk_api.release_to_client(:'pf','script_revision',:'script',6,'review-script-release')->>'release_id' as script_release \gset
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select brisk_api.approve_release(:'script_release',7,'review-script-approve');
select test.assert_true((select count(*) from brisk.approvals where release_id=:'script_release')=1,'post007 Script approval unchanged');
reset role;
\echo 'review regressions: repeated handoffs/approval, revoked status, Freelancer scope/privacy and post007 compatibility passed'
-- Metadata-only synthetic Media regression; no file, footage or service access.
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select brisk_api.append_media_version(:'pf',null,'Synthetic metadata only','synthetic://no-upload',8,'review-media-append1')->>'version_id' as media \gset
select brisk_api.release_to_client(:'pf','media_version',:'media',9,'review-media-release')->>'release_id' as media_release \gset
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select brisk_api.approve_release(:'media_release',10,'review-media-approve');
select test.assert_true((select count(*) from brisk.approvals where release_id=:'media_release')=1,'post007 Media metadata approval unchanged');
reset role;
\echo 'post007 Media metadata contract passed (no files or external services)'
