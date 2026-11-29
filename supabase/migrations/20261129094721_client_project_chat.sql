-- Invited clients use the same External conversation as Studio Chat.
-- Return display fields only, without mentions, connector identifiers or files.
create function brisk_private.read_client_project_chat(p_project uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object('id',m.id,'body',m.data->>'body',
      'author',coalesce(nullif(m.data->>'senderSystem',''),
        case m.data->>'senderRole' when 'client' then 'Client' else 'Studio' end),
      'createdAt',m.data->>'createdAt') order by m.data->>'createdAt',m.id)
    from (
      select r.id,r.data from brisk_private.studio_work_records r
      where r.studio_id=b.studio_id and r.kind='chat' and r.data->>'projectId'=b.work_id
        and r.data->>'channel'='external' and r.data->>'deletedAt' is null
        and r.data->>'createdAt' is not null
      order by r.data->>'createdAt' desc,r.id desc limit 100
    ) m
  ),'[]')
  from brisk_private.invitable_work_projects b
  where b.project_id=p_project and brisk_private.is_project_client(p_project)
    and brisk_private.has_project_access(p_project)
$$;

create function brisk_private.send_client_project_message(p_project uuid,p_request uuid,p_body text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid := brisk_private.current_user_id();
  project brisk_private.invitable_work_projects%rowtype;
  author text;
  previous jsonb;
  body text := btrim(p_body);
begin
  if p_request is null or body is null or octet_length(body)>4000 or body !~ '[^[:space:]]' then
    raise exception 'Enter a message up to 4000 bytes' using errcode='22023';
  end if;
  select * into project from brisk_private.invitable_work_projects where project_id=p_project;
  if not found or not brisk_private.is_project_client(p_project) then
    raise exception 'Project access required' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(project.studio_id::text,1));
  if not exists(select from brisk_private.invitable_work_projects where project_id=p_project)
    or not brisk_private.is_project_client(p_project) or not brisk_private.has_project_access(p_project) then
    raise exception 'Project access required' using errcode='42501';
  end if;

  select r.data into previous from brisk_private.studio_work_records r
  where r.studio_id=project.studio_id and r.kind='chat' and r.id=p_request::text;
  if found then
    if previous->>'senderId'=actor::text and previous->>'projectId'=project.work_id
       and previous->>'channel'='external' and previous->>'body'=body
       and previous->>'deletedAt' is null then return; end if;
    raise exception 'Message ID already used' using errcode='PT409';
  end if;
  select left(p.display_name,100) into strict author from brisk.profiles p where p.user_id=actor;
  insert into brisk_private.studio_work_records(studio_id,kind,id,data)
  values(project.studio_id,'chat',p_request::text,jsonb_build_object(
    'id',p_request,'projectId',project.work_id,'channel','external','threadId',null,
    'senderId',actor,'senderSystem',author,'senderRole','client','body',body,
    'attachments','[]'::jsonb,'reactions','[]'::jsonb,'mentions','[]'::jsonb,
    'sourceChannel','brisk','createdAt',to_char(statement_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'editedAt',null,'deletedAt',null));
end $$;

create function brisk_test_api.read_client_project_chat(p_project uuid)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$
  select brisk_private.read_client_project_chat(p_project)
$$;

create function brisk_test_api.send_client_project_message(p_project uuid,p_request uuid,p_body text)
returns void language sql security invoker set search_path=pg_catalog as $$
  select brisk_private.send_client_project_message(p_project,p_request,p_body)
$$;

revoke all on function brisk_private.read_client_project_chat(uuid),
  brisk_private.send_client_project_message(uuid,uuid,text),
  brisk_test_api.read_client_project_chat(uuid),brisk_test_api.send_client_project_message(uuid,uuid,text)
from public,anon,authenticated,service_role;
grant execute on function brisk_private.read_client_project_chat(uuid),
  brisk_private.send_client_project_message(uuid,uuid,text),
  brisk_test_api.read_client_project_chat(uuid),brisk_test_api.send_client_project_message(uuid,uuid,text)
to authenticated;
