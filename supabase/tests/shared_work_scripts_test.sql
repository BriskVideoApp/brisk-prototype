begin;
select gen_random_uuid() studio,gen_random_uuid() admin,gen_random_uuid() staff,gen_random_uuid() guest,gen_random_uuid() outsider \gset
insert into auth.users(id,email) values
  (:'admin','admin@script.invalid'),(:'staff','staff@script.invalid'),
  (:'guest','client@script.invalid'),(:'outsider','other@script.invalid');
insert into brisk.studios(id,name) values(:'studio','Script fixture');
insert into brisk.studio_memberships(studio_id,user_id,access_level)
values (:'studio',:'admin','studio_admin'),(:'studio',:'staff','studio_staff');
insert into brisk_private.studio_work_records values
  (:'studio','client','client','{"id":"client","name":"Fixture company"}'),
  (:'studio','project','film','{"id":"film","name":"Fixture film","clientId":"client"}'),
  (:'studio','project','other','{"id":"other","name":"Other film","clientId":"client"}');

create function pg_temp.actor(actor uuid) returns text language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true)
$$;
create function pg_temp.assert_script(ok boolean) returns void language plpgsql as $$ begin
  if ok is distinct from true then raise exception 'Script assertion failed'; end if;
end $$;
create function pg_temp.expect_script_error(command text, expected text) returns void language plpgsql as $$ begin
  execute command;
  raise exception 'Command should have failed';
exception when others then
  if sqlstate is distinct from expected then raise; end if;
end $$;
create function pg_temp.script(words text) returns jsonb language sql as $$
  select jsonb_build_object('started',true,'versions',jsonb_build_array(jsonb_build_object(
    'id','first','label','V1','rows',jsonb_build_array(
      jsonb_build_object('id','row-one','words',words,'visuals','Opening landscape','durationSeconds',4,'media',jsonb_build_array('private media'),'source',jsonb_build_object('label','private transcript')),
      jsonb_build_object('id','deleted','words','deleted words','visuals','','durationSeconds',2,'media','[]'::jsonb,'deletedMeta',jsonb_build_object('person','Staff'))))),
    'versionMetaById','{}'::jsonb,'comments',jsonb_build_array(jsonb_build_object('visibility','internal','body','private Studio note')))
$$;

set local role authenticated;
select pg_temp.actor(:'admin');
select pg_temp.assert_script(brisk_test_api.read_work_script(:'studio','film')->>'revision'='0');
select pg_temp.assert_script(brisk_test_api.save_work_script(:'studio','film',0,pg_temp.script('First draft'))->>'revision'='1');
select pg_temp.assert_script(brisk_test_api.save_work_script(:'studio','film',0,pg_temp.script('First draft'))->>'revision'='1');
select brisk_test_api.invite_work_projects(:'studio',array['film'],'client@script.invalid','client_user');
select pg_temp.actor(:'guest');
select brisk_test_api.accept_work_invitation((brisk_test_api.read_invited_work()#>>'{invitations,0,id}')::uuid);
select (brisk_test_api.read_invited_work()#>>'{projects,0,id}')::uuid client_project \gset
select pg_temp.assert_script(brisk_test_api.read_released_work_script(:'client_project') is null);
select pg_temp.expect_script_error(format('select brisk_test_api.read_work_script(%L,%L)',:'studio','film'),'42501');
select pg_temp.expect_script_error(format('select brisk_test_api.release_work_script(%L,%L,1,%L)',:'studio','film','first'),'42501');
select pg_temp.actor(:'staff');
select pg_temp.assert_script(brisk_test_api.read_work_script(:'studio','film')#>>'{document,versions,0,rows,0,words}'='First draft');
select pg_temp.assert_script(brisk_test_api.save_work_script(:'studio','film',1,pg_temp.script('Shared opening'))->>'revision'='2');
select pg_temp.expect_script_error(format('select brisk_test_api.save_work_script(%L,%L,1,pg_temp.script(%L))',:'studio','film','Stale edit'),'40001');
select pg_temp.expect_script_error(format('select brisk_test_api.release_work_script(%L,%L,1,%L)',:'studio','film','first'),'40001');
select brisk_test_api.release_work_script(:'studio','film',2,'first') as release_receipt \gset
select pg_temp.assert_script(brisk_test_api.release_work_script(:'studio','film',2,'first')=:'release_receipt'::jsonb);
select pg_temp.assert_script(brisk_test_api.save_work_script(:'studio','film',2,pg_temp.script('Private rewrite'))->>'revision'='3');
select pg_temp.actor(:'guest');
select pg_temp.assert_script(brisk_test_api.read_released_work_script(:'client_project')#>>'{rows,0,words}'='Shared opening'
  and jsonb_array_length(brisk_test_api.read_released_work_script(:'client_project')->'rows')=1
  and brisk_test_api.read_released_work_script(:'client_project')::text not like '%private%'
  and not (brisk_test_api.read_released_work_script(:'client_project') ? 'comments'));
select pg_temp.actor(:'outsider');
select pg_temp.assert_script(brisk_test_api.read_released_work_script(:'client_project') is null);
select pg_temp.expect_script_error(format('select brisk_test_api.read_work_script(%L,%L)',:'studio','film'),'42501');
select pg_temp.actor(:'admin');
select brisk_test_api.change_work_project_access(:'studio','client',array['film'],'client@script.invalid',array[]::text[],'client_user');
select pg_temp.actor(:'guest');
select pg_temp.assert_script(brisk_test_api.read_released_work_script(:'client_project') is null);
rollback;
