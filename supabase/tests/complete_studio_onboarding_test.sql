\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values
  ('26100000-0000-0000-0000-000000000001','studio-flow-existing@example.test'),
  ('26100000-0000-0000-0000-000000000002','studio-flow-new@example.test'),
  ('26100000-0000-0000-0000-000000000003','studio-flow-unenrolled@example.test');
insert into auth.identities(user_id,provider) select id,'google' from auth.users where email like 'studio-flow-%@example.test';
insert into auth.sessions(id,user_id) values
  ('26100000-0000-0000-0000-000000000011','26100000-0000-0000-0000-000000000001'),
  ('26100000-0000-0000-0000-000000000012','26100000-0000-0000-0000-000000000002'),
  ('26100000-0000-0000-0000-000000000013','26100000-0000-0000-0000-000000000003');
insert into brisk_private.google_signup_test_users(email) values ('studio-flow-existing@example.test'),('studio-flow-new@example.test');
select test.assert_true(not has_function_privilege('anon','brisk_test_api.read_studio_onboarding()','execute'),'reads require sign-in');
select test.assert_true(not has_table_privilege('authenticated','brisk_private.studio_onboarding','SELECT,INSERT,UPDATE,DELETE'),'setup has no direct access');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"26100000-0000-0000-0000-000000000001","session_id":"26100000-0000-0000-0000-000000000011"}',true);
select set_config('test.original_studio',brisk_test_api.create_first_studio('Harbour Flow Fixture')->>'studio_id',true);
select test.assert_true(brisk_test_api.read_studio_onboarding()->'profile' = 'null'::jsonb,'existing first Studio needs the rest of setup');
select test.expect_error($check$select brisk_test_api.finish_studio_onboarding('Early Client')$check$,'42501','Client requires a saved profile');
select brisk_test_api.save_studio_owner_name('Ari Existing');
select set_config('test.onboarding_profile', '{"name":"Harbour Flow Fixture","description":"A fixture film studio","website":"https://studio.fixture.test/","logo":null,"production_model":"shoot-and-post","video_types":["Brand Film"],"custom_video_types":[]}',true);
select test.assert_true(brisk_test_api.save_studio_onboarding_profile(current_setting('test.onboarding_profile')::jsonb)#>>'{studio,studio_id}'
  = current_setting('test.original_studio'),'profile saved against the same Studio');
select test.assert_true(brisk_test_api.save_studio_onboarding_profile(current_setting('test.onboarding_profile')::jsonb)
  = brisk_test_api.read_studio_onboarding(),'replay reads existing profile');
select test.assert_true(brisk_test_api.finish_studio_onboarding(null)->>'finished' = 'true','skip completes onboarding');
select test.assert_true(brisk_test_api.finish_studio_onboarding('First Fixture Client')#>>'{first_client,name}' = 'First Fixture Client','first Client can be added later');
select test.assert_true(brisk_test_api.finish_studio_onboarding('First Fixture Client') = brisk_test_api.read_studio_onboarding(),'retry returns the same Client');
select set_config('request.jwt.claims','{"sub":"26100000-0000-0000-0000-000000000002","session_id":"26100000-0000-0000-0000-000000000012"}',true);
select test.assert_true(brisk_test_api.read_studio_onboarding() is null,'a different owner cannot read another Studio');
select test.expect_error($check$select brisk_test_api.save_studio_onboarding_profile(current_setting('test.onboarding_profile')::jsonb)$check$,'42501','name required before setup');
select brisk_test_api.save_studio_owner_name('Ari New');
select test.assert_true(brisk_test_api.save_studio_onboarding_profile(current_setting('test.onboarding_profile')::jsonb || '{"name":"New Flow Studio"}')#>>'{studio,name}'
  = 'New Flow Studio','fresh owner creates a Studio at profile save');
select test.assert_true(brisk_test_api.finish_studio_onboarding('New Flow Client')#>>'{first_client,name}' = 'New Flow Client','Client route returns the new Studio Client');
select set_config('request.jwt.claims','{"sub":"26100000-0000-0000-0000-000000000003","session_id":"26100000-0000-0000-0000-000000000013"}',true);
select test.expect_error($check$select brisk_test_api.read_studio_onboarding()$check$,'42501','unenrolled users cannot read onboarding');
reset role;
select test.assert_true((select count(*) = 1 from brisk.client_companies where studio_id = current_setting('test.original_studio')::uuid),'one first Client');
select test.assert_true((select count(*) = 1 from brisk.audit_events where studio_id = current_setting('test.original_studio')::uuid
  and action = 'studio.onboarding.profile_saved'),'one Studio profile audit');
select test.assert_true((select count(*) = 1 from brisk.audit_events where studio_id = current_setting('test.original_studio')::uuid
  and action = 'client.created'),'one Client creation audit');
select test.assert_true(not exists(select from brisk.client_memberships where studio_id = current_setting('test.original_studio')::uuid),'no Client access granted');
rollback;
