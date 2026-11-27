\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values ('26110000-0000-0000-0000-000000000001','ai-draft-fixture@example.test');
insert into auth.identities(user_id,provider) values ('26110000-0000-0000-0000-000000000001','google');
insert into auth.sessions(id,user_id) values ('26110000-0000-0000-0000-000000000011','26110000-0000-0000-0000-000000000001');
insert into brisk_private.google_signup_test_users(email) values ('ai-draft-fixture@example.test');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"26110000-0000-0000-0000-000000000001","session_id":"26110000-0000-0000-0000-000000000011"}',true);
select set_config('test.ai_studio',brisk_test_api.create_first_studio('AI Draft Fixture')->>'studio_id',true);
reset role;
insert into brisk_private.ask_brisk_preview_budgets(id,studio_id,actor_id,expires_at,limit_nano_usd) values
  ('26110000-0000-0000-0000-000000000022',current_setting('test.ai_studio')::uuid,'26110000-0000-0000-0000-000000000001',clock_timestamp() + interval '10 minutes',100),
  ('26110000-0000-0000-0000-000000000023',current_setting('test.ai_studio')::uuid,'26110000-0000-0000-0000-000000000001',clock_timestamp() - interval '1 minute',100);
select test.assert_true(not has_function_privilege('anon','brisk_test_api.reserve_ask_brisk_budget(uuid,uuid,bigint)','execute'),'signed-in callers only');
select test.assert_true(not has_table_privilege('authenticated','brisk_private.ask_brisk_preview_requests','UPDATE'),'caller cannot directly release budget holds');
set local role authenticated;
select test.assert_true(brisk_test_api.reserve_ask_brisk_budget('26110000-0000-0000-0000-000000000023','26110000-0000-0000-0000-000000000031',60) is null,'expired budget denied');
select test.assert_true(
  (brisk_test_api.reserve_ask_brisk_budget('26110000-0000-0000-0000-000000000022','26110000-0000-0000-0000-000000000031',60)->>'remaining_nano_usd')::bigint = 40,
  'reservation reduces available balance');
select test.assert_true(brisk_test_api.reserve_ask_brisk_budget('26110000-0000-0000-0000-000000000022','26110000-0000-0000-0000-000000000032',60) is null,'uncertain request stays reserved');
select test.assert_true(
  (brisk_test_api.settle_ask_brisk_budget('26110000-0000-0000-0000-000000000022','26110000-0000-0000-0000-000000000031',20)->>'remaining_nano_usd')::bigint = 80,
  'settlement frees the unused amount');
select test.assert_true(brisk_test_api.settle_ask_brisk_budget('26110000-0000-0000-0000-000000000022','26110000-0000-0000-0000-000000000031',10) is null,'settlement is final');
select test.assert_true(
  (brisk_test_api.reserve_ask_brisk_budget('26110000-0000-0000-0000-000000000022','26110000-0000-0000-0000-000000000032',60)->>'remaining_nano_usd')::bigint = 20,
  'budget supports repeated calls');
reset role;
select test.assert_true((select count(*)=2 from brisk.audit_events where studio_id=current_setting('test.ai_studio')::uuid and action='brief.ai_draft.requested'),'one audit per hold');
rollback;
