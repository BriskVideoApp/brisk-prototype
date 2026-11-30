begin;
select gen_random_uuid() studio,gen_random_uuid() admin,gen_random_uuid() staff,gen_random_uuid() guest,
  gen_random_uuid() outsider,gen_random_uuid() first_cut,gen_random_uuid() second_cut,gen_random_uuid() client_note \gset
insert into auth.users(id,email) values
  (:'admin','admin@edit.invalid'),(:'staff','staff@edit.invalid'),
  (:'guest','guest@edit.invalid'),(:'outsider','outsider@edit.invalid');
insert into brisk.studios(id,name) values (:'studio','Edit fixture');
insert into brisk.studio_memberships(studio_id,user_id,access_level) values
  (:'studio',:'admin','studio_admin'),(:'studio',:'staff','studio_staff');
insert into brisk_private.studio_work_records values
  (:'studio','client','company','{"id":"company","name":"Synthetic client"}'),
  (:'studio','project','film','{"id":"film","name":"Synthetic edit","clientId":"company"}');

create function pg_temp.edit_actor(actor uuid) returns text language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true)
$$;
create function pg_temp.assert_edit(ok boolean) returns void language plpgsql as $$ begin
  if ok is distinct from true then raise exception 'Edit assertion failed'; end if;
end $$;
create function pg_temp.deny_edit(command text, expected text) returns void language plpgsql as $$ begin
  execute command;
  raise exception 'Expected a denied Edit command';
exception when others then
  if sqlstate is distinct from expected then raise; end if;
end $$;
select pg_temp.assert_edit(not has_function_privilege('anon','brisk_test_api.read_work_edit(uuid,text,uuid)','EXECUTE')
  and not has_function_privilege('authenticated','brisk_test_api.record_work_edit_upload(uuid,uuid,text,text,text,double precision)','EXECUTE')
  and not has_table_privilege('authenticated','brisk_private.work_edit_versions','SELECT'));

set local role authenticated;
select pg_temp.edit_actor(:'admin');
select pg_temp.assert_edit(brisk_test_api.begin_work_edit_upload(:'studio','film',:'first_cut','Opening.mp4',7077));
select pg_temp.assert_edit(not brisk_test_api.begin_work_edit_upload(:'studio','film',:'first_cut','Opening.mp4',7077));
select pg_temp.assert_edit(brisk_test_api.begin_work_edit_upload(:'studio','film',:'second_cut','Unreleased ending.mp4',7077));
select pg_temp.deny_edit(format('select brisk_test_api.release_work_edit(%L,%L,%L)',:'studio','film',:'first_cut'),'22023');
reset role;

set local role service_role;
select pg_temp.assert_edit(brisk_test_api.record_work_edit_upload(:'first_cut',:'admin','upload0001'));
select pg_temp.assert_edit(brisk_test_api.record_work_edit_upload(:'first_cut',:'admin','upload0001','asset00001','playback0001',8.4));
select pg_temp.assert_edit(brisk_test_api.record_work_edit_upload(:'first_cut',:'admin','upload0001','asset00001','playback0001',8.4));
select pg_temp.deny_edit(format('select brisk_test_api.record_work_edit_upload(%L,%L,%L,%L,%L,%s)',
  :'first_cut',:'admin','upload0001','asset_other','other_playback',8.4),'PT409');
select pg_temp.assert_edit(brisk_test_api.record_work_edit_upload(:'second_cut',:'admin','upload0002'));
select pg_temp.assert_edit(brisk_test_api.record_work_edit_upload(:'second_cut',:'admin','upload0002','asset00002','playback0002',5));
reset role;

set local role authenticated;
select pg_temp.edit_actor(:'staff');
select pg_temp.assert_edit(jsonb_array_length(brisk_test_api.read_work_edit(:'studio','film')->'versions')=2);
select pg_temp.assert_edit(brisk_test_api.check_work_edit_playback(:'first_cut',:'studio','film')->>'playbackId'='playback0001');
select brisk_test_api.invite_work_projects(:'studio',array['film'],'guest@edit.invalid','client_user');

select pg_temp.edit_actor(:'admin');
select jsonb_build_object('comments',jsonb_build_array(
  jsonb_build_object('id','public-note','versionLabel','v1','body','Client-facing note','authorId',:'admin',
    'visibility','external','resolved',false,'createdAgo','Just now','replies','[]'::jsonb,'unpublishedMetadata','another private value'),
  jsonb_build_object('id','private-note','versionLabel','v1','body','Internal producer note','authorId',:'admin',
    'visibility','internal','resolved',false,'createdAgo','Just now','replies','[]'::jsonb),
  jsonb_build_object('id','unreleased-note','versionLabel','v2','body','Draft ending note','authorId',:'admin',
    'visibility','external','resolved',false,'createdAgo','Just now','replies','[]'::jsonb)),
  'statuses','{}'::jsonb) notes \gset
select pg_temp.assert_edit(brisk_test_api.save_work_edit_notes(:'studio','film',0,:'notes')=1);
select pg_temp.assert_edit(brisk_test_api.save_work_edit_notes(:'studio','film',0,:'notes')=1);
select pg_temp.deny_edit(format('select brisk_test_api.save_work_edit_notes(%L,%L,1,%L)',:'studio','film',
  jsonb_set(:'notes','{comments,0,authorId}',to_jsonb(:'outsider'::text))),'42501');

select pg_temp.edit_actor(:'guest');
select brisk_test_api.accept_work_invitation((brisk_test_api.read_invited_work()#>>'{invitations,0,id}')::uuid);
select (brisk_test_api.read_invited_work()#>>'{projects,0,id}')::uuid project \gset
select pg_temp.assert_edit(brisk_test_api.read_work_edit(p_client_project=>:'project')->'versions'='[]'::jsonb);
select pg_temp.assert_edit(brisk_test_api.check_work_edit_playback(:'first_cut',p_client_project=>:'project') is null);
select pg_temp.deny_edit(format('select brisk_test_api.release_work_edit(%L,%L,%L)',:'studio','film',:'first_cut'),'42501');
select pg_temp.deny_edit(format('select brisk_test_api.save_work_edit_notes(%L,%L,1,%L)',:'studio','film',:'notes'),'42501');

select pg_temp.edit_actor(:'staff');
select brisk_test_api.release_work_edit(:'studio','film',:'first_cut');
select brisk_test_api.release_work_edit(:'studio','film',:'first_cut');

select pg_temp.edit_actor(:'guest');
select pg_temp.assert_edit(brisk_test_api.read_work_edit(p_client_project=>:'project')#>>'{versions,0,id}'=:'first_cut'
  and jsonb_array_length(brisk_test_api.read_work_edit(p_client_project=>:'project')->'versions')=1
  and jsonb_array_length(brisk_test_api.read_work_edit(p_client_project=>:'project')->'comments')=1
  and brisk_test_api.read_work_edit(p_client_project=>:'project')::text not like '%private%');
select pg_temp.assert_edit(brisk_test_api.check_work_edit_playback(:'second_cut',p_client_project=>:'project') is null);
select pg_temp.assert_edit(brisk_test_api.check_work_edit_playback(:'first_cut',p_client_project=>:'project')->>'playbackId'='playback0001');
select pg_temp.deny_edit(format('select brisk_test_api.add_released_edit_note(%L,%L,%L,%L)',:'project',:'second_cut',:'client_note','Blocked'),'42501');
select brisk_test_api.add_released_edit_note(:'project',:'first_cut',:'client_note','Client feedback',1.25);
select brisk_test_api.add_released_edit_note(:'project',:'first_cut',:'client_note','Client feedback',1.25);
select pg_temp.assert_edit(jsonb_array_length(brisk_test_api.read_work_edit(p_client_project=>:'project')->'comments')=2);

select pg_temp.edit_actor(:'staff');
select pg_temp.assert_edit(brisk_test_api.read_work_edit(:'studio','film')->>'revision'='2'
  and brisk_test_api.read_work_edit(:'studio','film')#>>'{comments,3,body}'='Client feedback');
select pg_temp.deny_edit(format('select brisk_test_api.save_work_edit_notes(%L,%L,1,%L)',:'studio','film',:'notes'),'40001');
select brisk_test_api.change_work_project_access(:'studio','company',array['film'],'guest@edit.invalid',array[]::text[],'client_user');

select pg_temp.edit_actor(:'guest');
select pg_temp.assert_edit(brisk_test_api.check_work_edit_playback(:'first_cut',p_client_project=>:'project') is null);
select pg_temp.deny_edit(format('select brisk_test_api.read_work_edit(p_client_project=>%L)',:'project'),'42501');
select pg_temp.edit_actor(:'outsider');
select pg_temp.deny_edit(format('select brisk_test_api.read_work_edit(%L,%L)',:'studio','film'),'42501');
rollback;
