begin;
select gen_random_uuid() studio,gen_random_uuid() staff,gen_random_uuid() outsider,
  gen_random_uuid() cut,gen_random_uuid() other_cut,gen_random_uuid() guest_note \gset
insert into auth.users(id,email) values (:'staff','reviewer@edit-link.invalid'),(:'outsider','outsider@edit-link.invalid');
insert into brisk.studios(id,name) values (:'studio','Guest review fixture');
insert into brisk.studio_memberships(studio_id,user_id,access_level) values (:'studio',:'staff','studio_staff');
insert into brisk_private.studio_work_records values
  (:'studio','client','company','{"id":"company","name":"Synthetic client"}'),
  (:'studio','project','film','{"id":"film","name":"Synthetic edit","clientId":"company"}');
insert into brisk_private.work_edit_versions
  (id,studio_id,project_id,uploaded_by,file_name,byte_count,number,playback_id,duration_seconds)
values (:'cut',:'studio','film',:'staff','Cut.mp4',100,1,'fixture_playback_one',20),
  (:'other_cut',:'studio','film',:'staff','Other.mp4',100,2,'fixture_playback_two',20);

create function pg_temp.assert_guest(ok boolean) returns void language plpgsql as $$ begin
  if ok is distinct from true then raise exception 'Guest review assertion failed'; end if;
end $$;
create function pg_temp.deny_guest(command text, expected text) returns void language plpgsql as $$ begin
  execute command;
  raise exception 'Expected command to be denied';
exception when others then
  if sqlstate is distinct from expected then raise; end if;
end $$;

select pg_temp.assert_guest(not has_table_privilege('authenticated','brisk_private.edit_review_links','SELECT')
  and not has_function_privilege('anon','brisk_test_api.manage_edit_review_link(uuid,text,uuid,text)','EXECUTE')
  and not has_function_privilege('authenticated','brisk_test_api.read_edit_review_link(text)','EXECUTE')
  and not has_function_privilege('anon','brisk_test_api.add_edit_review_link_comment(text,uuid,text,text,double precision)','EXECUTE'));

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',:'outsider','role','authenticated')::text,true);
select pg_temp.deny_guest(format('select brisk_test_api.manage_edit_review_link(%L,%L,%L,%L)',
  :'studio','film',:'cut','create'),'42501');
select set_config('request.jwt.claims',jsonb_build_object('sub',:'staff','role','authenticated')::text,true);
select jsonb_build_object('comments',jsonb_build_array(
  jsonb_build_object('id','private','versionLabel','v1','body','Internal producer note','authorId',:'staff',
    'visibility','internal','resolved',false,'replies','[]'::jsonb),
  jsonb_build_object('id','external','versionLabel','v1','body','Project-facing note','authorId',:'staff',
    'visibility','external','resolved',false,'replies','[]'::jsonb)), 'statuses','{}'::jsonb) notes \gset
select pg_temp.assert_guest(brisk_test_api.save_work_edit_notes(:'studio','film',0,:'notes')=1);
-- A staff member must release a playable version before creating its guest link.
select pg_temp.deny_guest(format('select brisk_test_api.manage_edit_review_link(%L,%L,%L,%L)',
  :'studio','film',:'cut','create'),'42501');
select brisk_test_api.release_work_edit(:'studio','film',:'cut');
select brisk_test_api.release_work_edit(:'studio','film',:'other_cut');
select brisk_test_api.manage_edit_review_link(:'studio','film',:'cut','create') token \gset
select brisk_test_api.manage_edit_review_link(:'studio','film',:'other_cut','create') other_token \gset
select pg_temp.assert_guest(length(:'token')=64 and :'token'<>:'other_token'
  and brisk_test_api.manage_edit_review_link(:'studio','film',:'cut','create')=:'token');

set local role service_role;
select pg_temp.assert_guest(brisk_test_api.read_edit_review_link(:'token')->>'playbackId'='fixture_playback_one'
  and brisk_test_api.read_edit_review_link(:'token')->'comments'='[]'::jsonb);
select pg_temp.deny_guest(format('select brisk_test_api.add_edit_review_link_comment(%L,%L,%L,%L,21)',
  :'token',:'guest_note','Mina','Too late'),'22023');
select pg_temp.deny_guest(format('select brisk_test_api.add_edit_review_link_comment(%L,%L,%L,%L,0)',
  :'token',:'guest_note',' ','Blank name'),'22023');
select pg_temp.assert_guest(brisk_test_api.add_edit_review_link_comment(:'token',:'guest_note',' Mina ','Review feedback',4.5)
  #>>'{comments,0,name}'='Mina');
select pg_temp.assert_guest(jsonb_array_length(brisk_test_api.add_edit_review_link_comment(
  :'token',:'guest_note','Mina','Review feedback',4.5)->'comments')=1);
select pg_temp.assert_guest(brisk_test_api.read_edit_review_link(:'other_token')->'comments'='[]'::jsonb);

set local role authenticated;
select pg_temp.assert_guest(brisk_test_api.read_work_edit(:'studio','film')->>'revision'='2'
  and brisk_test_api.read_work_edit(:'studio','film')#>>'{comments,2,guestName}'='Mina'
  and brisk_test_api.read_work_edit(:'studio','film')#>>'{comments,2,versionLabel}'='v1');
select brisk_test_api.manage_edit_review_link(:'studio','film',:'cut','revoke');
select pg_temp.assert_guest(brisk_test_api.manage_edit_review_link(:'studio','film',:'cut','status') is null);

set local role service_role;
select pg_temp.deny_guest(format('select brisk_test_api.read_edit_review_link(%L)',:'token'),'42501');
select pg_temp.deny_guest(format('select brisk_test_api.add_edit_review_link_comment(%L,%L,%L,%L,0)',
  :'token',:'guest_note','Mina','Revoked'),'42501');
select pg_temp.assert_guest(brisk_test_api.read_edit_review_link(:'other_token')->>'playbackId'='fixture_playback_two');
-- An existing token cannot read or comment on a cut whose release was removed.
reset role;
update brisk_private.work_edit_versions set released_at=null where id=:'other_cut';
set local role service_role;
select pg_temp.deny_guest(format('select brisk_test_api.read_edit_review_link(%L)',:'other_token'),'42501');
select pg_temp.deny_guest(format('select brisk_test_api.add_edit_review_link_comment(%L,%L,%L,%L,0)',
  :'other_token',:'guest_note','Mina','Blocked'),'42501');
rollback;
