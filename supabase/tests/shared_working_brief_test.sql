\set ON_ERROR_STOP on
reset role;
-- Independent synthetic fixtures; no remote connections or account operations.
insert into brisk.studios(id,name) values('71000000-0000-0000-0000-000000000001','Shared Brief Studio');
insert into brisk.client_companies(id,studio_id,name) values
 ('72000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000001','Named Client'),
 ('72000000-0000-0000-0000-000000000002','71000000-0000-0000-0000-000000000001','Other Client');
insert into brisk.studio_memberships(studio_id,user_id,access_level) values
 ('71000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','studio_admin'),
 ('71000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','studio_staff');
insert into brisk.client_memberships(studio_id,client_company_id,user_id,access_level) values
 ('71000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000004','client_owner'),
 ('71000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000005','client_user'),
 ('71000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000007','client_owner');
insert into brisk.projects(id,studio_id,client_company_id,name,project_code,created_by) values
 ('73000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','Working Brief','SHARED-1','00000000-0000-0000-0000-000000000001');
insert into brisk.project_memberships(studio_id,project_id,user_id,access_level,invited_by) values
 ('71000000-0000-0000-0000-000000000001','73000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000004','client_owner','00000000-0000-0000-0000-000000000001'),
 ('71000000-0000-0000-0000-000000000001','73000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000005','client_user','00000000-0000-0000-0000-000000000001');
\set p '73000000-0000-0000-0000-000000000001'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Studio private'),1,null,'shared-brief-save-0001') as result \gset
select (:'result'::jsonb->>'revision_id') as base \gset
select test.assert_true((brisk_test_api.read_brief_workflow(:'p')->>'shared')::boolean=false,'Save does not share');
select test.assert_true(brisk_test_api.read_brief_workflow(:'p')->'handoff'='null'::jsonb,'Save does not send');
select test.assert_true(brisk_test_api.read_brief_workflow(:'p')->'approved_revision_id'='null'::jsonb,'Save does not approve');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'Client private read denied, not brief:null');
select test.assert_true(brisk_test_api.read_project_access(:'p') is null,'Client project route private denied');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''unseen overwrite''),2,null,''shared-private-client'')',:'p'),'42501','private Client write denied');
select test.expect_error(format('select brisk_api.append_brief_revision(%L,1,test.valid_brief_content(''bypass''),2,''shared-legacy-bypass'')',:'p'),'42501','legacy append blocked');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''bypass''),2,''shared-legacy-bypass'')',:'p'),'42501','legacy save blocked');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select brisk_test_api.share_brief(:'p','00000000-0000-0000-0000-000000000004',2,:'base','shared-named-owner-001');
select test.assert_true(brisk_test_api.read_brief_workflow(:'p')->'handoff'='null'::jsonb,'Share does not Send');
select test.expect_error(format('select brisk_test_api.share_brief(%L,''00000000-0000-0000-0000-000000000007'',3,%L,''shared-other-client-01'')',:'p',:'base'),'42501','cross Client sharing denied');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'Unselected teammate still private');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p')#>>'{brief,content,logline}'='Studio private','Named owner reads true head');
select test.assert_true(brisk_test_api.read_project_access(:'p')->>'side'='client','Client project scope');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''blind''),3,null,''shared-blind-base-01'')',:'p'),'40001','fresh project revision does not authorize unseen base');
select brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Client working'),3,:'base','shared-client-save-01') as result \gset
select (:'result'::jsonb->>'revision_id') as client_base \gset
select test.assert_true(brisk_test_api.read_brief_workflow(:'p')->'handoff'='null'::jsonb,'Client save does not Send');
select test.assert_true(brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Client working'),3,:'base','shared-client-save-01')=:'result'::jsonb,'exact retry replays');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''stale''),4,%L,''shared-stale-base-01'')',:'p',:'base'),'40001','stale Brief base denied despite fresh project revision');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p')#>>'{brief,content,logline}'='Client working','Staff reads Client latest');
select brisk_test_api.share_brief(:'p','00000000-0000-0000-0000-000000000005',4,:'client_base','shared-named-user-001');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',false);
select test.assert_true((select count(*) from brisk.brief_revisions where project_id=:'p')=1,'pre-share history stays private');
select brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('Teammate working'),5,:'client_base','shared-teammate-save1') as result \gset
select (:'result'::jsonb->>'revision_id') as latest \gset
select brisk_test_api.transition_brief(:'p','send',6,:'latest','shared-client-send-01');
select test.assert_true(brisk_test_api.read_brief_workflow(:'p')#>>'{handoff,recipient}'='studio','Client Send hands to Studio');
select test.assert_true(brisk_test_api.read_brief_draft(:'p')#>>'{brief,revision_id}'=:'latest','Send creates no draft copy');
select test.expect_error(format('select brisk_test_api.transition_brief(%L,''approve'',7,%L,''shared-approve-early'')',:'p',:'latest'),'40001','approval requires exact Studio send');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select brisk_test_api.transition_brief(:'p','send',7,:'latest','shared-studio-send-01');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',false);
select brisk_test_api.transition_brief(:'p','approve',8,:'latest','shared-client-approve');
select test.assert_true(brisk_test_api.read_brief_workflow(:'p')->>'approved_revision_id'=:'latest','approval exact immutable revision');
select brisk_test_api.save_brief_draft(:'p',test.valid_brief_content('After approval'),9,:'latest','shared-after-approval') as result \gset
select (:'result'::jsonb->>'revision_id') as newest \gset
select test.assert_true(brisk_test_api.read_brief_workflow(:'p')->>'approved_revision_id'=:'latest','saving does not transfer approval');
select test.expect_error(format('select brisk_test_api.transition_brief(%L,''approve'',10,%L,''shared-approve-unsent'')',:'p',:'newest'),'40001','new unsent revision cannot be approved');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''notes'') || ''{"internal_notes":"private"}''::jsonb,10,%L,''shared-internal-note'')',:'p',:'newest'),'23514','internal content envelope rejected');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,jsonb_set(test.valid_brief_content(''deadline''),''{fields,deadline,value}'',''"tomorrow"''),10,%L,''shared-deadline-test'')',:'p',:'newest'),'23514','deadline excluded');
reset role;
insert into brisk.project_comments(project_id,author_id,visibility,body,target_kind,brief_revision_id) values(:'p','00000000-0000-0000-0000-000000000002','studio_internal','Private Studio note','brief_revision',:'latest');
set role authenticated;
select test.assert_true((select count(*) from brisk.project_comments where project_id=:'p')=0,'Client cannot read internal notes');
reset role;
update brisk.project_memberships set revoked_at=now() where project_id=:'p' and user_id='00000000-0000-0000-0000-000000000005';
set role authenticated;
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'Revoked collaborator denied latest');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''After approval''),9,%L,''shared-after-approval'')',:'p',:'latest'),'42501','revoked replay denied');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'cross Studio denied');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000007',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'cross Client denied');
reset role;
select test.assert_true((select count(*) from brisk.brief_revisions where project_id=:'p')=4,'only Saves append, historical Studio revision retained');
select test.assert_true((select count(*) from brisk.brief_handoffs where project_id=:'p')=2,'exactly two explicit Sends');
\echo 'shared working Brief contract assertions passed'

-- Pending invitations never create Brief access or a share target.
insert into brisk.project_invitations(studio_id,project_id,client_company_id,invited_email,access_level,invited_by,token_hash,expires_at)
values('71000000-0000-0000-0000-000000000001',:'p','72000000-0000-0000-0000-000000000001','freelancer-a@example.test','client_user','00000000-0000-0000-0000-000000000001',repeat('a',64),now()+interval '1 day');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
select test.assert_true(brisk_test_api.read_project_access(:'p') is null,'pending invitation has no Client project scope');
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'pending invitation cannot read shared Brief');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''pending''),10,%L,''shared-pending-write'')',:'p',:'newest'),'42501','pending cannot save');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select test.expect_error(format('select brisk_test_api.share_brief(%L,''00000000-0000-0000-0000-000000000003'',10,%L,''shared-pending-share'')',:'p',:'newest'),'42501','cannot share to pending invite');
reset role;
update brisk.client_memberships set state='revoked',revoked_at=now() where client_company_id='72000000-0000-0000-0000-000000000001' and user_id='00000000-0000-0000-0000-000000000004';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select test.assert_true(brisk_test_api.read_brief_draft(:'p') is null,'revoked company membership denied despite live project membership');
select test.expect_error(format('select brisk_test_api.save_brief_draft(%L,test.valid_brief_content(''revoked''),10,%L,''shared-revoked-owner'')',:'p',:'newest'),'42501','revoked company member cannot save');
select test.assert_true(not has_function_privilege('anon','brisk_test_api.read_project_access(uuid)','execute'),'anonymous project scope denied');
select test.assert_true(not has_function_privilege('authenticated','brisk_private.check_brief_base(uuid,uuid)','execute'),'internal base helper not callable');
reset role;
update brisk.client_memberships set state='active',revoked_at=null where client_company_id='72000000-0000-0000-0000-000000000001' and user_id='00000000-0000-0000-0000-000000000004';
\echo 'pending/revoked membership and RPC privilege assertions passed'
