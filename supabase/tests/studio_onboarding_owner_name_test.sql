\set ON_ERROR_STOP on
begin;

insert into auth.users(id, email) values
  ('26000000-0000-0000-0000-000000000001','name-fixture@example.test'),
  ('26000000-0000-0000-0000-000000000002','other-name@example.test');
insert into auth.identities(user_id, provider) values
  ('26000000-0000-0000-0000-000000000001','google'),
  ('26000000-0000-0000-0000-000000000002','google');
insert into auth.sessions(id, user_id) values
  ('26000000-0000-0000-0000-000000000011','26000000-0000-0000-0000-000000000001'),
  ('26000000-0000-0000-0000-000000000012','26000000-0000-0000-0000-000000000002');
insert into brisk_private.google_signup_test_users(email) values ('name-fixture@example.test');

select test.assert_true(not has_function_privilege('anon','brisk_test_api.save_studio_owner_name(text)','EXECUTE'),'anonymous cannot set a name');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"26000000-0000-0000-0000-000000000001","session_id":"26000000-0000-0000-0000-000000000011"}',true);
select test.assert_true(brisk_test_api.read_studio_owner_name() = '{"confirmed":false}'::jsonb,'generated profile name is not confirmation');
select test.expect_error($check$select brisk_test_api.save_studio_owner_name(' ')$check$,'22023','requires a valid name');
select test.assert_true(brisk_test_api.save_studio_owner_name(' Synthetic Person ') = '{"confirmed":true}'::jsonb,'saves name before Studio setup');
select test.assert_true(brisk_test_api.save_studio_owner_name('Synthetic Person') = brisk_test_api.read_studio_owner_name(),'retry keeps the same receipt');
select test.expect_error($check$select brisk_test_api.save_studio_owner_name('Second Name')$check$,'23505','a second submission cannot overwrite the confirmed name');
select set_config('request.jwt.claims','{"sub":"26000000-0000-0000-0000-000000000002","session_id":"26000000-0000-0000-0000-000000000012"}',true);
select test.expect_error($check$select brisk_test_api.read_studio_owner_name()$check$,'42501','only enrolled users can open the name step');
select test.expect_error($check$select brisk_test_api.save_studio_owner_name('Unenrolled')$check$,'42501','unenrolled users cannot save');
reset role;

select test.assert_true((select display_name = 'Synthetic Person' from brisk.profiles where user_id='26000000-0000-0000-0000-000000000001'),'display name is persisted');
select test.assert_true((select display_name = 'other-name' from brisk.profiles where user_id='26000000-0000-0000-0000-000000000002'),'other profile is untouched');
select test.assert_true((select count(*) = 1 from brisk.operations where actor_id='26000000-0000-0000-0000-000000000001'
  and operation_kind='onboarding.name.save' and completed_at is not null),'one immutable operation receipt');
select test.assert_true(not exists(select from brisk.studio_memberships where user_id='26000000-0000-0000-0000-000000000001'),'saving a name does not create a Studio');

rollback;
