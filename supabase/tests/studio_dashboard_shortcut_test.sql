begin;

insert into auth.users(id, email) values
  ('ad400000-0000-0000-0000-000000000001', 'shortcut-studio@synthetic.example.test'),
  ('ad400000-0000-0000-0000-000000000002', 'shortcut-platform@synthetic.example.test');

insert into brisk.studios(id, name) values
  ('ad410000-0000-0000-0000-000000000001', 'Shortcut Banksia'),
  ('ad410000-0000-0000-0000-000000000002', 'Shortcut Wattle'),
  ('ad410000-0000-0000-0000-000000000003', 'Shortcut Other'),
  ('ad410000-0000-0000-0000-000000000004', 'Shortcut Unfinished');

insert into brisk.studio_memberships(studio_id, user_id, access_level) values
  ('ad410000-0000-0000-0000-000000000001', 'ad400000-0000-0000-0000-000000000001', 'studio_admin'),
  ('ad410000-0000-0000-0000-000000000002', 'ad400000-0000-0000-0000-000000000001', 'studio_staff'),
  ('ad410000-0000-0000-0000-000000000003', 'ad400000-0000-0000-0000-000000000001', 'studio_freelancer'),
  ('ad410000-0000-0000-0000-000000000004', 'ad400000-0000-0000-0000-000000000001', 'studio_admin');

insert into brisk_admin.staff_grants(user_id, role) values ('ad400000-0000-0000-0000-000000000002', 'support');
insert into brisk_private.studio_onboarding(studio_id, profile, finished_at)
select id, jsonb_build_object('name', name), statement_timestamp()
from brisk.studios where id in (
  'ad410000-0000-0000-0000-000000000001', 'ad410000-0000-0000-0000-000000000002', 'ad410000-0000-0000-0000-000000000003'
);

select test.assert_true(not has_function_privilege('anon','brisk_test_api.read_member_studio_work_setup(uuid)','execute'),
  'signed-out users cannot call the scoped workspace read');

set local role authenticated;
select set_config('request.jwt.claim.sub','ad400000-0000-0000-0000-000000000001',true);
select test.assert_true(brisk_test_api.read_member_studio_work_setup()#>>'{studio,name}' = 'Shortcut Banksia',
  'the ordinary entry still picks the default Studio');
select test.assert_true(brisk_test_api.read_member_studio_work_setup('ad410000-0000-0000-0000-000000000002')#>>'{studio,name}' = 'Shortcut Wattle',
  'the target Studio is used, even for a member of multiple Studios');
select test.assert_true(brisk_test_api.read_member_studio_work_setup('ad410000-0000-0000-0000-000000000003') is null,
  'an invited freelancer cannot open the Studio dashboard');
select test.assert_true(brisk_test_api.read_member_studio_work_setup('ad410000-0000-0000-0000-000000000004') is null,
  'an unfinished Studio has no dashboard shortcut');

select set_config('request.jwt.claim.sub','ad400000-0000-0000-0000-000000000002',true);
select test.assert_true(brisk_test_api.read_member_studio_work_setup('ad410000-0000-0000-0000-000000000002') is null,
  'Brisk Admin support grants do not grant Studio workspace access');

reset role;
update brisk.studio_memberships
set state = 'revoked', revoked_at = clock_timestamp()
where studio_id = 'ad410000-0000-0000-0000-000000000002' and user_id = 'ad400000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','ad400000-0000-0000-0000-000000000001',true);
select test.assert_true(brisk_test_api.read_member_studio_work_setup('ad410000-0000-0000-0000-000000000002') is null,
  'a revoked Studio membership cannot use an old shortcut');
rollback;
