\set ON_ERROR_STOP on
begin;

insert into brisk.studios(id,name) values
  ('25000000-0000-0000-0000-000000000001','Shade fixture Studio'),
  ('25000000-0000-0000-0000-000000000002','Separate fixture Studio');
insert into brisk.client_companies(id,studio_id,name)
  values ('25000000-0000-0000-0000-000000000003','25000000-0000-0000-0000-000000000001','Shade fixture company');
insert into brisk.projects(id,studio_id,client_company_id,name,project_code,created_by,archived_at) values
  ('25000000-0000-0000-0000-000000000004','25000000-0000-0000-0000-000000000001','25000000-0000-0000-0000-000000000003','Shade pilot','shade-pilot-fixture','00000000-0000-0000-0000-000000000001',null),
  ('25000000-0000-0000-0000-000000000005','25000000-0000-0000-0000-000000000001','25000000-0000-0000-0000-000000000003','Other video','shade-other-fixture','00000000-0000-0000-0000-000000000001',null),
  ('25000000-0000-0000-0000-000000000006','25000000-0000-0000-0000-000000000001','25000000-0000-0000-0000-000000000003','Archived video','shade-archived-fixture','00000000-0000-0000-0000-000000000001',clock_timestamp());

select test.assert_true((brisk_private.bind_shade_project_folder(
  '25000000-0000-0000-0000-000000000004','25000000-0000-0000-0000-000000000001',
  'shade-workspace','shade-drive','original-folder','pilot-parent')).shade_folder_id = 'original-folder','bind one stable folder');
update brisk.projects set name = 'Renamed fixture' where id = '25000000-0000-0000-0000-000000000004';
select test.assert_true((brisk_private.bind_shade_project_folder(
  '25000000-0000-0000-0000-000000000004','25000000-0000-0000-0000-000000000001',
  'shade-workspace','shade-drive','different-folder','pilot-parent')).shade_folder_id = 'original-folder','retry and project rename retain the original binding');
select test.expect_error($check$select brisk_private.bind_shade_project_folder(
  '25000000-0000-0000-0000-000000000005','25000000-0000-0000-0000-000000000001',
  'shade-workspace','shade-drive','original-folder','pilot-parent')$check$,'23505','a provider folder belongs to one project');
select test.expect_error($check$select brisk_private.bind_shade_project_folder(
  '25000000-0000-0000-0000-000000000005','25000000-0000-0000-0000-000000000002',
  'shade-workspace','shade-drive','other-folder','pilot-parent')$check$,'42501','a project must use its own Studio');
select test.expect_error($check$select brisk_private.bind_shade_project_folder(
  '25000000-0000-0000-0000-000000000006','25000000-0000-0000-0000-000000000001',
  'shade-workspace','shade-drive','archived-folder','pilot-parent')$check$,'42501','an archived project cannot acquire a binding');
select test.expect_error($check$select brisk_private.bind_shade_project_folder(
  '25000000-0000-0000-0000-000000000005','25000000-0000-0000-0000-000000000001',
  'shade-workspace','shade-drive','pilot-parent','pilot-parent')$check$,'23514','the approved parent cannot become the project folder');

select test.assert_true((select relrowsecurity from pg_class where oid='brisk_private.shade_project_folders'::regclass),'bindings use row-level security');
select test.assert_true(not exists (
  select from unnest(array['anon','authenticated','service_role']) as app_role
  where has_table_privilege(app_role,'brisk_private.shade_project_folders','SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege(app_role,'brisk_private.bind_shade_project_folder(uuid,uuid,text,text,text,text)','EXECUTE')
),'application roles have no direct binding access');
select test.assert_true((select count(*) = 1 from brisk_private.shade_project_folders),'rejected or repeated commands leave just one row');

select test.assert_true(brisk_private.claim_shade_copy_attempt(
  '25000000-0000-0000-0000-000000000005','25000000-0000-0000-0000-000000000001',repeat('a',64)),
  'the first Shade copy claims dispatch');
select test.assert_true(not brisk_private.claim_shade_copy_attempt(
  '25000000-0000-0000-0000-000000000005','25000000-0000-0000-0000-000000000001',repeat('a',64)),
  'an unresolved copy never opens another dispatch');
select test.expect_error($check$select brisk_private.claim_shade_copy_attempt(
  '25000000-0000-0000-0000-000000000005','25000000-0000-0000-0000-000000000001',repeat('b',64))$check$,
  'PT409','an attempt cannot be reused for a different destination');
select test.assert_true(not exists (
  select from unnest(array['anon','authenticated','service_role']) as app_role
  where has_table_privilege(app_role,'brisk_private.shade_copy_attempts','SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege(app_role,'brisk_private.claim_shade_copy_attempt(uuid,uuid,text)','EXECUTE')
),'application roles have no direct copy-attempt access');

rollback;
