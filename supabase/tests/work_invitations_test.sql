-- All identities and records in this transaction are synthetic.
begin;
select gen_random_uuid() studio,gen_random_uuid() admin,gen_random_uuid() staff,gen_random_uuid() guest,
       gen_random_uuid() freelancer,gen_random_uuid() stranger,gen_random_uuid() owner,gen_random_uuid() other_studio \gset
insert into auth.users(id,email) values
  (:'admin','admin@invite.invalid'),(:'staff','staff@invite.invalid'),(:'guest','client@invite.invalid'),
  (:'freelancer','editor@invite.invalid'),(:'stranger','other@invite.invalid'),(:'owner','owner@invite.invalid');
insert into brisk.studios(id,name) values(:'studio','Invitation fixture'),(:'other_studio','Unrelated Studio');
insert into brisk.studio_memberships(studio_id,user_id,access_level) values(:'studio',:'admin','studio_admin'),(:'other_studio',:'stranger','studio_admin');
insert into brisk_private.studio_work_records values
  (:'studio','client','client','{"id":"client","name":"Fixture company"}'),
  (:'studio','project','one','{"id":"one","name":"Assigned film","clientId":"client","team":["internal-cost"]}'),
  (:'studio','project','two','{"id":"two","name":"Other film","clientId":"client"}'),
  (:'studio','brief','one-brief','{"id":"one-brief","projectId":"one","clientId":"client","fields":{"description":{"value":"Shared description","privateNote":"internal-note"},"cost":{"value":"internal-cost"}}}');

insert into brisk_private.studio_work_records(studio_id,kind,id,data)
select :'studio','chat',id,jsonb_build_object('id',id,'projectId',projectId,'channel',channel,'senderSystem','Studio producer',
  'senderRole','team','body',body,'createdAt','2026-11-29T01:00:00.000Z','deletedAt',deletedAt,'attachments',jsonb_build_array('private-file-metadata'))
from (values
  ('staff-external','one','external','Shared with the client',null),
  ('staff-internal','one','internal','Internal Chat note',null),
  ('staff-deleted','one','external','Deleted Chat note','2026-11-29T01:01:00.000Z'),
  ('other-project','two','external','Another project note',null)
) as seed(id,projectId,channel,body,deletedAt);

create function pg_temp.act(actor uuid) returns text language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true)
$$;
create function pg_temp.check_true(result boolean) returns void language plpgsql as $$ begin
  if result is distinct from true then raise exception 'Invitation assertion failed'; end if;
end $$;
create function pg_temp.denied(command text) returns void language plpgsql as $$ begin
  execute command; raise exception 'Expected access denial';
exception when insufficient_privilege then null; end $$;

set local role authenticated;
select pg_temp.act(:'admin');
select brisk_test_api.invite_work_teammate(:'studio','staff@invite.invalid','studio_staff');
select brisk_test_api.invite_work_projects(:'studio',array['one'],'client@invite.invalid','client_user');
select brisk_test_api.invite_work_projects(:'studio',array['one'],'client@invite.invalid','client_user');
select brisk_test_api.invite_work_projects(:'studio',array['one'],'owner@invite.invalid','client_owner');
select brisk_test_api.invite_work_projects(:'studio',array['two'],'editor@invite.invalid','studio_freelancer');
select pg_temp.check_true(brisk_test_api.read_invitation_delivery(:'studio','staff@invite.invalid')->>'email'='staff@invite.invalid'
  and brisk_test_api.read_invitation_delivery(:'studio','client@invite.invalid')->>'email'='client@invite.invalid'
  and brisk_test_api.read_invitation_delivery(:'studio','arbitrary@invite.invalid') is null);
select pg_temp.act(:'stranger');
select pg_temp.check_true(brisk_test_api.read_invitation_delivery(:'studio','client@invite.invalid') is null);
select pg_temp.act(:'guest');
select pg_temp.check_true(jsonb_array_length(brisk_test_api.read_invited_work()->'invitations')=1);
select brisk_test_api.read_invited_work() #>> '{invitations,0,id}' invitation \gset
select pg_temp.act(:'stranger');
select pg_temp.denied(format('select brisk_test_api.invite_work_projects(%L,array[''one''],''other@invite.invalid'',''client_user'')',:'studio'));
select pg_temp.denied(format('select brisk_test_api.accept_work_invitation(%L)',:'invitation'));
select pg_temp.check_true(brisk_test_api.read_invited_work()='{"invitations":[],"projects":[]}'::jsonb);
reset role;
update auth.users set email_confirmed_at=null where id=:'guest';
set local role authenticated;
select pg_temp.act(:'guest');
select pg_temp.denied(format('select brisk_test_api.accept_work_invitation(%L)',:'invitation'));
reset role;
update auth.users set email_confirmed_at=now() where id=:'guest';
set local role authenticated;
select brisk_test_api.accept_work_invitation(:'invitation');
select brisk_test_api.accept_work_invitation(:'invitation');
select pg_temp.check_true(jsonb_array_length(brisk_test_api.read_invited_work()->'projects')=1
  and brisk_test_api.read_invited_work()#>>'{projects,0,brief,description}'='Shared description'
  and brisk_test_api.read_invited_work()::text not like '%internal-%');
select (brisk_test_api.read_invited_work()#>>'{projects,0,id}')::uuid chat_project,gen_random_uuid() chat_message \gset
select pg_temp.check_true(jsonb_array_length(brisk_test_api.read_client_project_chat(:'chat_project'))=1
  and brisk_test_api.read_client_project_chat(:'chat_project')#>>'{0,body}'='Shared with the client'
  and not (brisk_test_api.read_client_project_chat(:'chat_project')->0 ? 'attachments'));
select brisk_test_api.send_client_project_message(:'chat_project',:'chat_message','Client reply');
select brisk_test_api.send_client_project_message(:'chat_project',:'chat_message','Client reply');
select pg_temp.check_true(jsonb_array_length(brisk_test_api.read_client_project_chat(:'chat_project'))=2);
select pg_temp.act(:'stranger');
select pg_temp.check_true(brisk_test_api.read_client_project_chat(:'chat_project') is null);
select pg_temp.denied(format('select brisk_test_api.send_client_project_message(%L,gen_random_uuid(),''Unrelated reply'')',:'chat_project'));
select pg_temp.act(:'admin');
select pg_temp.check_true(exists(select from jsonb_array_elements(brisk_test_api.studio_work_sync(:'studio')) r
  where r->'data'->>'id'=:'chat_message' and r->'data'->>'body'='Client reply'
    and r->'data'->>'senderId'=:'guest' and r->'data'->>'channel'='external'));
select pg_temp.act(:'guest');
select pg_temp.denied(format('select brisk_test_api.studio_work_sync(%L)',:'studio'));
select pg_temp.denied(format('select brisk_test_api.invite_work_projects(%L,array[''one''],''stranger@invite.invalid'',''client_user'')',:'studio'));
select pg_temp.act(:'owner');
select brisk_test_api.accept_work_invitation((brisk_test_api.read_invited_work()#>>'{invitations,0,id}')::uuid);
select brisk_test_api.invite_project_teammate((brisk_test_api.read_invited_work()#>>'{projects,0,id}')::uuid,'invitee@invite.invalid');
select pg_temp.denied(format('select brisk_test_api.invite_work_projects(%L,array[''two''],''invitee@invite.invalid'',''client_user'')',:'studio'));
select pg_temp.act(:'freelancer');
select brisk_test_api.accept_work_invitation((brisk_test_api.read_invited_work()#>>'{invitations,0,id}')::uuid);
select pg_temp.check_true(brisk_test_api.read_invited_work()#>>'{projects,0,name}'='Other film'
  and jsonb_array_length(brisk_test_api.read_invited_work()->'projects')=1);
select pg_temp.act(:'staff');
select brisk_test_api.accept_work_invitation((brisk_test_api.read_invited_work()#>>'{invitations,0,id}')::uuid);
select pg_temp.check_true(brisk_private.is_studio_staff(:'studio') and not brisk_private.is_studio_admin(:'studio'));
select pg_temp.denied(format('select brisk_test_api.invite_work_teammate(%L,''new@invite.invalid'',''studio_admin'')',:'studio'));
reset role;
set local role supabase_auth_admin;
select pg_temp.check_true(brisk_private.before_google_signup('{"user":{"email":"invitee@invite.invalid","app_metadata":{"provider":"google"}}}')='{}');
select pg_temp.check_true(brisk_private.before_google_signup('{"user":{"email":"other@invite.invalid","app_metadata":{"provider":"google"}}}') ? 'error');
select pg_temp.check_true(brisk_private.before_google_signup('{"user":{"email":"invitee@invite.invalid","app_metadata":{"provider":"email"}}}')='{}');
select pg_temp.check_true(brisk_private.before_google_signup('{"user":{"email":"other@invite.invalid","app_metadata":{"provider":"email"}}}') ? 'error');
reset role;
update brisk.project_invitations set expires_at=now()-interval '1 minute',created_at=now()-interval '8 days' where invited_email='invitee@invite.invalid';
set local role supabase_auth_admin;
select pg_temp.check_true(brisk_private.before_google_signup('{"user":{"email":"invitee@invite.invalid","app_metadata":{"provider":"google"}}}') ? 'error');
reset role;
set local role authenticated;
select pg_temp.act(:'admin');
select pg_temp.check_true(brisk_test_api.read_invitation_delivery(:'studio','client@invite.invalid') is null);
select brisk_test_api.change_work_project_access(:'studio','client',array['one'],'client@invite.invalid',array[]::text[],'client_user');
select pg_temp.act(:'guest');
select pg_temp.check_true(jsonb_array_length(brisk_test_api.read_invited_work()->'projects')=0);
select pg_temp.check_true(brisk_test_api.read_client_project_chat(:'chat_project') is null);
select pg_temp.denied(format('select brisk_test_api.send_client_project_message(%L,gen_random_uuid(),''Revoked reply'')',:'chat_project'));
select pg_temp.denied(format('select brisk_test_api.accept_work_invitation(%L)',:'invitation'));
rollback;
