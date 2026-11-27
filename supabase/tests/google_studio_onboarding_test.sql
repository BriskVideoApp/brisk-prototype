\set ON_ERROR_STOP on
begin;

insert into auth.users(id,email) values
  ('25000100-0000-0000-0000-000000000001','first-studio@example.test'),
  ('25000100-0000-0000-0000-000000000002','other-studio@example.test'),
  ('25000100-0000-0000-0000-000000000003','password-only@example.test');
insert into auth.identities(user_id,provider) values
  ('25000100-0000-0000-0000-000000000001','google'),
  ('25000100-0000-0000-0000-000000000002','google'),
  ('25000100-0000-0000-0000-000000000003','email');
insert into auth.sessions(id,user_id) values
  ('25000100-0000-0000-0000-000000000011','25000100-0000-0000-0000-000000000001'),
  ('25000100-0000-0000-0000-000000000012','25000100-0000-0000-0000-000000000002'),
  ('25000100-0000-0000-0000-000000000013','25000100-0000-0000-0000-000000000003');

set local role supabase_auth_admin;
do $$ begin
  if brisk_private.before_google_signup('{"user":{"email":"first-studio@example.test","app_metadata":{"provider":"google"}}}') #>> '{error,http_code}' <> '403' then
    raise exception 'The initial signup hook must be closed';
  end if;
end $$;
reset role;

insert into brisk_private.google_signup_test_users(email) values ('first-studio@example.test'), ('password-only@example.test');
set local role supabase_auth_admin;
do $$ begin
  if brisk_private.before_google_signup('{"user":{"email":"First-Studio@Example.test","app_metadata":{"provider":"google"}}}') <> '{}'::jsonb then
    raise exception 'Eligible Google account was rejected';
  end if;
  if brisk_private.before_google_signup('{"user":{"email":"first-studio@example.test","app_metadata":{"provider":"email"},"user_metadata":{"provider":"google"}}}') #>> '{error,http_code}' is distinct from '403' then
    raise exception 'Caller metadata was used as Google identity';
  end if;
end $$;
reset role;

select test.assert_true(not has_function_privilege('anon','brisk_test_api.create_first_studio(text)','EXECUTE'), 'anonymous access is denied');
select test.assert_true(not has_function_privilege('authenticated','brisk_private.before_google_signup(jsonb)','EXECUTE'), 'only Auth may invoke the hook');
select test.assert_true(not has_table_privilege('authenticated','brisk_private.google_signup_test_users','SELECT,INSERT,UPDATE,DELETE'), 'test enrolment is private');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"25000100-0000-0000-0000-000000000001","session_id":"25000100-0000-0000-0000-000000000011"}',true);
select test.assert_true(brisk_test_api.read_first_studio() is null, 'new account starts without a Studio');
select test.expect_error($fn$select brisk_test_api.create_first_studio(' ')$fn$,'22023','Studio name is validated');
select test.assert_true(brisk_test_api.create_first_studio(' Synthetic First Studio ')->>'name' = 'Synthetic First Studio','a real Studio is saved');
select test.assert_true(brisk_test_api.create_first_studio('Accidental duplicate name') = brisk_test_api.read_first_studio(),'retry reopens the same Studio');
select set_config('request.jwt.claims','{"sub":"25000100-0000-0000-0000-000000000002","session_id":"25000100-0000-0000-0000-000000000012"}',true);
select test.assert_true(brisk_test_api.read_first_studio() is null,'an unrelated identity cannot open the first Studio');
select test.expect_error($fn$select brisk_test_api.create_first_studio('Unauthorised Studio')$fn$,'42501','unenrolled Google users cannot create a Studio');
select set_config('request.jwt.claims','{"sub":"25000100-0000-0000-0000-000000000003","session_id":"25000100-0000-0000-0000-000000000013"}',true);
select test.expect_error($fn$select brisk_test_api.create_first_studio('Wrong provider')$fn$,'42501','password-only user cannot use Google setup');
reset role;

select test.assert_true((select count(*) = 1 from brisk.studio_memberships where user_id='25000100-0000-0000-0000-000000000001'
  and access_level='studio_admin' and state='active'),'creator is the only Admin assigned by the command');
select test.assert_true((select count(*) = 1 from brisk.audit_events where actor_id='25000100-0000-0000-0000-000000000001'
  and action='studio.created'),'one creation audit event');
update brisk.studio_memberships set state='revoked',revoked_at=now() where user_id='25000100-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"25000100-0000-0000-0000-000000000001","session_id":"25000100-0000-0000-0000-000000000011"}',true);
select test.expect_error($fn$select brisk_test_api.read_first_studio()$fn$,'42501','revoked membership blocks reopening');
select test.expect_error($fn$select brisk_test_api.create_first_studio('Create again')$fn$,'42501','revoked membership blocks replay');
reset role;
delete from auth.sessions where id='25000100-0000-0000-0000-000000000012';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"25000100-0000-0000-0000-000000000002","session_id":"25000100-0000-0000-0000-000000000012"}',true);
select test.expect_error($fn$select brisk_test_api.read_first_studio()$fn$,'42501','a revoked session cannot open setup');
reset role;

rollback;
