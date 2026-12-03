\set ON_ERROR_STOP on
begin;

insert into auth.users(id,email) values
  ('1b100000-0000-0000-0000-000000000001','brief-owner@example.test'),
  ('1b100000-0000-0000-0000-000000000002','brief-staff@example.test'),
  ('1b100000-0000-0000-0000-000000000003','other-studio-owner@example.test');
insert into brisk.studios(id,name) values
  ('1b200000-0000-0000-0000-000000000001','Brief Fixture Studio'),
  ('1b200000-0000-0000-0000-000000000002','Other Fixture Studio');
insert into brisk.studio_memberships(studio_id,user_id,access_level,state) values
  ('1b200000-0000-0000-0000-000000000001','1b100000-0000-0000-0000-000000000001','studio_admin','active'),
  ('1b200000-0000-0000-0000-000000000001','1b100000-0000-0000-0000-000000000002','studio_staff','active'),
  ('1b200000-0000-0000-0000-000000000002','1b100000-0000-0000-0000-000000000003','studio_admin','active');
insert into brisk_private.studio_work_records(studio_id,kind,id,data) values
  ('1b200000-0000-0000-0000-000000000001','project','brief-fixture','{"id":"brief-fixture"}'),
  ('1b200000-0000-0000-0000-000000000002','project','other-fixture','{"id":"other-fixture"}');
insert into brisk_private.studio_brief_ai_budgets(studio_id,limit_nano_usd,expires_at) values
  ('1b200000-0000-0000-0000-000000000001',100,now()+interval '1 day');

select test.assert_true(not has_function_privilege('anon','brisk_test_api.studio_brief_ai_budget(uuid,text,text,uuid,bigint)','EXECUTE'),
  'anonymous requests cannot use the budget');
select test.assert_true(not has_table_privilege('authenticated','brisk_private.studio_brief_ai_budgets','SELECT,INSERT,UPDATE,DELETE'),
  'direct reads and writes are restricted');

set local role authenticated;
select set_config('request.jwt.claim.sub','1b100000-0000-0000-0000-000000000003',true);
select test.assert_true(brisk_test_api.studio_brief_ai_budget('1b200000-0000-0000-0000-000000000002','other-fixture','read') is null,
  'a Studio without a budget cannot draft');
select test.expect_error($check$select brisk_test_api.studio_brief_ai_budget('1b200000-0000-0000-0000-000000000001','brief-fixture','read')$check$,
  '42501','another Studio cannot access this project budget');

select set_config('request.jwt.claim.sub','1b100000-0000-0000-0000-000000000001',true);
select test.expect_error($check$select brisk_test_api.studio_brief_ai_budget('1b200000-0000-0000-0000-000000000001','other-fixture','read')$check$,
  '42501','even a Staff user needs a valid project within the Studio');
select test.assert_true(brisk_test_api.studio_brief_ai_budget('1b200000-0000-0000-0000-000000000001','brief-fixture','reserve',
  '1b300000-0000-0000-0000-000000000001',85)->>'remaining_nano_usd'='15','reservation subtracts from the allowance');
select test.assert_true(brisk_test_api.studio_brief_ai_budget('1b200000-0000-0000-0000-000000000001','brief-fixture','reserve',
  '1b300000-0000-0000-0000-000000000002',16) is null,'cap prevents overspend');

select set_config('request.jwt.claim.sub','1b100000-0000-0000-0000-000000000002',true);
select test.assert_true(brisk_test_api.studio_brief_ai_budget('1b200000-0000-0000-0000-000000000001','brief-fixture','settle',
  '1b300000-0000-0000-0000-000000000001',1) is null,'different Staff user cannot settle the reservation');

select set_config('request.jwt.claim.sub','1b100000-0000-0000-0000-000000000001',true);
select test.assert_true(brisk_test_api.studio_brief_ai_budget('1b200000-0000-0000-0000-000000000001','brief-fixture','settle',
  '1b300000-0000-0000-0000-000000000001',25)->>'remaining_nano_usd'='75','settlement releases unused allowance');
select test.assert_true(brisk_test_api.studio_brief_ai_budget('1b200000-0000-0000-0000-000000000001','brief-fixture','settle',
  '1b300000-0000-0000-0000-000000000001',25) is null,'settlement cannot be replayed');

select test.assert_true(brisk_test_api.studio_brief_ai_budget('1b200000-0000-0000-0000-000000000001',null,'reserve',
  '1b300000-0000-0000-0000-000000000003',20)->>'remaining_nano_usd'='55','workspace drafts share the Studio budget');
select test.assert_true(brisk_test_api.studio_brief_ai_budget('1b200000-0000-0000-0000-000000000001','brief-fixture','settle',
  '1b300000-0000-0000-0000-000000000003',0) is null,'a project cannot settle a workspace reservation');
select test.assert_true(brisk_test_api.studio_brief_ai_budget('1b200000-0000-0000-0000-000000000001',null,'settle',
  '1b300000-0000-0000-0000-000000000003',2)->>'remaining_nano_usd'='73','workspace reservation settles against the same cap');

reset role;
update brisk.studio_memberships set state='revoked', revoked_at=now()
  where studio_id='1b200000-0000-0000-0000-000000000001' and user_id='1b100000-0000-0000-0000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub','1b100000-0000-0000-0000-000000000002',true);
select test.expect_error($check$select brisk_test_api.studio_brief_ai_budget('1b200000-0000-0000-0000-000000000001','brief-fixture','read')$check$,
  '42501','revoked Staff no longer has project access');
rollback;
