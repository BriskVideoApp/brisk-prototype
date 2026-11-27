-- Synthetic test workspace only. Existing Brief, comments and AI records are unchanged.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '15s';

create table brisk_private.internal_project_messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references brisk.projects(id),
  author_id uuid not null references brisk.profiles(user_id),
  request_id uuid not null,
  body text not null check (octet_length(body) between 1 and 4000 and body ~ '[^[:space:]]'),
  created_at timestamptz not null default clock_timestamp(),
  unique (project_id, author_id, request_id)
);
create index internal_project_messages_recent
  on brisk_private.internal_project_messages (project_id, created_at desc, id desc);
alter table brisk_private.internal_project_messages enable row level security;
revoke all on table brisk_private.internal_project_messages from public, anon, authenticated, service_role;

create function brisk_private.lock_internal_chat_access(p_project_id uuid)
returns uuid language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare v_actor uuid := brisk_private.current_user_id();
begin
  perform 1 from brisk.projects p join brisk.studio_memberships m on m.studio_id = p.studio_id
  where p.id = p_project_id and p.archived_at is null
    and p.studio_id = '62f440e0-dc70-43c0-8692-8cb381e0540b'
    and p.client_company_id = '52abad1d-26e5-443b-93b1-7cde780ed41e'
    and m.user_id = v_actor and m.access_level in ('studio_admin', 'studio_staff')
    and m.state = 'active' and m.revoked_at is null
  for share of p, m;
  if not found then
    raise exception 'Active Studio access required' using errcode = '42501';
  end if;
  return v_actor;
end $$;
revoke all on function brisk_private.lock_internal_chat_access(uuid) from public, anon, authenticated, service_role;

create function brisk_test_api.read_internal_project_chat(p_project_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog
as $$
begin
  perform brisk_private.lock_internal_chat_access(p_project_id);
  return jsonb_build_object('project_id', p_project_id, 'messages', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'author', left(p.display_name, 160),
      'body', m.body, 'created_at', m.created_at) order by m.created_at, m.id)
    from (select id, author_id, body, created_at from brisk_private.internal_project_messages
      where project_id = p_project_id order by created_at desc, id desc limit 50) m
    join brisk.profiles p on p.user_id = m.author_id
  ), '[]'::jsonb));
end $$;

create function brisk_test_api.send_internal_project_message(p_project_id uuid, p_request_id uuid, p_body text)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  v_actor uuid := brisk_private.lock_internal_chat_access(p_project_id);
  v_body text := btrim(p_body);
  v_message brisk_private.internal_project_messages%rowtype;
begin
  if p_request_id is null or v_body is null or octet_length(v_body) not between 1 and 4000
    or v_body !~ '[^[:space:]]' then
    raise exception 'Message text required within the size limit' using errcode = '22023';
  end if;
  insert into brisk_private.internal_project_messages(project_id, author_id, request_id, body)
    values (p_project_id, v_actor, p_request_id, v_body)
    on conflict (project_id, author_id, request_id) do nothing returning * into v_message;
  if found then
    insert into brisk.audit_events(studio_id, project_id, actor_id, action, entity_type, entity_id)
      values ('62f440e0-dc70-43c0-8692-8cb381e0540b', p_project_id, v_actor,
        'project.chat.message_sent', 'internal_project_message', v_message.id);
  else
    select * into strict v_message from brisk_private.internal_project_messages
      where project_id = p_project_id and author_id = v_actor and request_id = p_request_id;
    if v_message.body is distinct from v_body then
      raise exception 'Request ID already belongs to another message' using errcode = 'PT409';
    end if;
  end if;
  return jsonb_build_object('project_id', p_project_id, 'message_id', v_message.id);
end $$;

revoke all on function brisk_test_api.read_internal_project_chat(uuid),
  brisk_test_api.send_internal_project_message(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function brisk_test_api.read_internal_project_chat(uuid),
  brisk_test_api.send_internal_project_message(uuid, uuid, text) to authenticated;
notify pgrst, 'reload schema';
commit;
