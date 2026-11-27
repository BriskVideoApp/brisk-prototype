\set ON_ERROR_STOP on
-- Disposable database: keep the write committed while reconnecting as a teammate.
\set studio 62f440e0-dc70-43c0-8692-8cb381e05501
\set project 70000000-0000-0000-0000-000000000501
insert into brisk.studios(id,name) values (:'studio','Reference test');
insert into brisk.client_companies(id,studio_id,name) values ('52abad1d-26e5-443b-93b1-7cde780ed501',:'studio','Reference project client');
insert into brisk.studio_memberships(studio_id,user_id,access_level) values
  (:'studio','00000000-0000-0000-0000-000000000001','studio_admin'),
  (:'studio','00000000-0000-0000-0000-000000000002','studio_staff'),
  (:'studio','00000000-0000-0000-0000-000000000003','studio_freelancer');
insert into brisk.projects(id,studio_id,client_company_id,name,project_code,created_by)
  values (:'project',:'studio','52abad1d-26e5-443b-93b1-7cde780ed501','Reference test','reference-test','00000000-0000-0000-0000-000000000001');
select test.assert_true(not has_function_privilege('anon','brisk_test_api.reference_library(uuid,text,jsonb)','EXECUTE'), 'anonymous cannot open library');
select test.assert_true(not has_table_privilege('authenticated','brisk_private.studio_references','SELECT'), 'no direct access to Studio notes');

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
\set draft '{"url":"https://example.test/ref","title":"Sound example","featured":true,"notes":[{"aspect":"Music","note":"Sparse instruments","moments":[{"start":5,"end":10,"note":"The bass enters"}]},{"aspect":"Storytelling","note":"A short question","moments":[]}]}'
select brisk_test_api.reference_library(:'studio','create',:'draft');
select test.expect_error(format('select brisk_test_api.reference_library(%L,%L,%L)',:'studio','create',:'draft'),'23505','duplicate links are rejected');

\connect -
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select brisk_test_api.reference_library(:'studio','list')->0 as entry \gset
select test.assert_true(:'entry'::jsonb #>> '{notes,0,moments,0,note}' = 'The bass enters', 'second teammate sees saved moments on fresh connection');
select brisk_test_api.reference_library(:'studio','select', :'entry'::jsonb || jsonb_build_object('project',:'project','aspects',array['Music']));
select brisk_test_api.reference_library(:'studio','update', :'entry'::jsonb || '{"title":"Shared title"}'::jsonb);
select test.expect_error(format('select brisk_test_api.reference_library(%L,%L,%L)',:'studio','delete',:'entry'),'40001','stale editor cannot remove changed notes');
select test.expect_error(format('select brisk_test_api.reference_library(%L,%L,%L)',:'studio','list','{"project":"70000000-1000-0000-0000-000000000999"}'),'42501','out of scope project denied');

\connect -
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select brisk_test_api.reference_library(:'studio','list',jsonb_build_object('project',:'project'))->0 as entry \gset
select test.assert_true(:'entry'::jsonb->>'title' = 'Shared title' and :'entry'::jsonb->'selected' = '["Music"]', 'first teammate reads edit and selected aspects');
select brisk_test_api.reference_library(:'studio','delete', :'entry'::jsonb);
select test.assert_true(brisk_test_api.reference_library(:'studio','list') = '[]', 'deletion is shared');
select brisk_test_api.reference_library(:'studio','import',:'draft');
select brisk_test_api.reference_library(:'studio','delete', brisk_test_api.reference_library(:'studio','list')->0);
select brisk_test_api.reference_library(:'studio','import',:'draft');
select test.assert_true(brisk_test_api.reference_library(:'studio','list') = '[]', 'repeat import cannot restore a deleted link');
reset role;
update brisk.studio_memberships set state='revoked',revoked_at=now() where studio_id=:'studio' and user_id='00000000-0000-0000-0000-000000000002';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select test.expect_error(format('select brisk_test_api.reference_library(%L,%L)',:'studio','list'),'42501','revoked teammate excluded');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
select test.expect_error(format('select brisk_test_api.reference_library(%L,%L)',:'studio','list'),'42501','freelancer excluded');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select test.expect_error(format('select brisk_test_api.reference_library(%L,%L)',:'studio','list'),'42501','client excluded');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',false);
select test.expect_error(format('select brisk_test_api.reference_library(%L,%L,%L)',:'studio','create',:'draft'),'42501','other Studio cannot write references');
