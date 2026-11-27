\set ON_ERROR_STOP on
begin;

insert into brisk.studios(id, name) values ('62f440e0-dc70-43c0-8692-8cb381e0540b', 'Chat Studio') on conflict do nothing;
insert into brisk.client_companies(id, studio_id, name)
values ('52abad1d-26e5-443b-93b1-7cde780ed41e', '62f440e0-dc70-43c0-8692-8cb381e0540b', 'Chat fixture') on conflict do nothing;
insert into brisk.studio_memberships(studio_id, user_id, access_level) values
('62f440e0-dc70-43c0-8692-8cb381e0540b', '00000000-0000-0000-0000-000000000001', 'studio_admin'),
('62f440e0-dc70-43c0-8692-8cb381e0540b', '00000000-0000-0000-0000-000000000002', 'studio_staff'),
('62f440e0-dc70-43c0-8692-8cb381e0540b', '00000000-0000-0000-0000-000000000003', 'studio_freelancer')
on conflict do nothing;
insert into brisk.projects(id, studio_id, client_company_id, name, project_code, created_by)
select ('70000000-0000-0000-0000-00000000000' || n)::uuid, '62f440e0-dc70-43c0-8692-8cb381e0540b',
  '52abad1d-26e5-443b-93b1-7cde780ed41e', 'Internal video ' || n, 'internal-chat-' || n,
  '00000000-0000-0000-0000-000000000001' from generate_series(1, 2) n;

select test.assert_true(not has_table_privilege('authenticated', 'brisk_private.internal_project_messages', 'SELECT,INSERT'), 'message table is private');
select test.assert_true(not has_function_privilege('anon', 'brisk_test_api.read_internal_project_chat(uuid)', 'EXECUTE'), 'anonymous has no chat function');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select brisk_test_api.send_internal_project_message('70000000-0000-0000-0000-000000000001',
  '70000000-0000-0000-0000-000000000003', 'Please check the last title card.') as receipt \gset
select test.assert_true(brisk_test_api.send_internal_project_message('70000000-0000-0000-0000-000000000001',
  '70000000-0000-0000-0000-000000000003', 'Please check the last title card.') = :'receipt'::jsonb, 'same send returns its original receipt');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select test.assert_true(brisk_test_api.read_internal_project_chat('70000000-0000-0000-0000-000000000001') #>> '{messages,0,body}'
  = 'Please check the last title card.', 'staff sees the saved note after switching account');
select test.assert_true(brisk_test_api.read_internal_project_chat('70000000-0000-0000-0000-000000000002') -> 'messages' = '[]', 'each project has its own conversation');
select brisk_test_api.send_internal_project_message('70000000-0000-0000-0000-000000000001',
  '70000000-0000-0000-0000-000000000004', 'I will check it after the cut.');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
select test.expect_error($q$select brisk_test_api.read_internal_project_chat('70000000-0000-0000-0000-000000000001')$q$, '42501', 'freelancer excluded from first rollout');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', true);
select test.expect_error($q$select brisk_test_api.read_internal_project_chat('70000000-0000-0000-0000-000000000001')$q$, '42501', 'Client has no Studio conversation');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000006', true);
select test.expect_error($q$select brisk_test_api.read_internal_project_chat('70000000-0000-0000-0000-000000000001')$q$, '42501', 'other Studio cannot read this conversation');

reset role;
select test.assert_true((select count(*) = 2 and bool_and(details = '{}') from brisk.audit_events
  where project_id = '70000000-0000-0000-0000-000000000001' and action = 'project.chat.message_sent'), 'one audit entry per message with no message text');
select test.assert_true((select revision = 1 from brisk.projects where id = '70000000-0000-0000-0000-000000000001'), 'a chat message does not change the Brief revision');
update brisk.studio_memberships set state = 'revoked', revoked_at = clock_timestamp()
where studio_id = '62f440e0-dc70-43c0-8692-8cb381e0540b' and user_id = '00000000-0000-0000-0000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select test.expect_error($q$select brisk_test_api.read_internal_project_chat('70000000-0000-0000-0000-000000000001')$q$, '42501', 'revoked staff lose conversation access');
rollback;
