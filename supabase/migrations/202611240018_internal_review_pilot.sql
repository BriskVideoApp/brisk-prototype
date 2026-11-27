-- Unapplied pilot scope. An operator selects one project and cut separately.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '15s';

create table brisk_private.internal_review_pilot (
  singleton boolean primary key default true check (singleton),
  project_id uuid not null,
  media_version_id uuid not null,
  duration_ms integer not null check (duration_ms > 0),
  foreign key (media_version_id, project_id) references brisk.media_versions(id, project_id)
);
alter table brisk_private.internal_review_pilot enable row level security;
revoke all on brisk_private.internal_review_pilot from public, anon, authenticated, service_role;

create or replace function brisk_private.lock_internal_chat_access(p_project_id uuid)
returns uuid language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_pilot_project uuid;
begin
  select project_id into v_pilot_project from brisk_private.internal_review_pilot
  where project_id = p_project_id for share;

  perform 1 from brisk.projects p join brisk.studio_memberships m on m.studio_id = p.studio_id
  where p.id = p_project_id and p.archived_at is null
    and (p.id = v_pilot_project or (
      p.studio_id = '62f440e0-dc70-43c0-8692-8cb381e0540b'
      and p.client_company_id = '52abad1d-26e5-443b-93b1-7cde780ed41e'))
    and m.user_id = v_actor and m.access_level in ('studio_admin', 'studio_staff')
    and m.state = 'active' and m.revoked_at is null
  for share of p, m;
  if not found then
    raise exception 'Active Studio access required' using errcode = '42501';
  end if;
  return v_actor;
end $$;

-- Pilot metadata and duration come from an operator-selected immutable cut.
-- The legacy synthetic path keeps its original scope and duration.
create function brisk_private.internal_cut_duration(p_project_id uuid, p_cut_id uuid, p_include_synthetic boolean default true)
returns integer language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare v_duration integer;
begin
  select p.duration_ms into v_duration
  from brisk_private.internal_review_pilot p join brisk.media_versions m
    on m.id = p.media_version_id and m.project_id = p.project_id
  where p.project_id = p_project_id and p.media_version_id = p_cut_id
    and m.storage_reference ~ '^internal:mux-review-cut-v1:[a-zA-Z0-9_-]{8,128}:(360p|highest)[.]mp4$'
  for share of p, m;
  if found then return v_duration; end if;

  if p_include_synthetic and p_project_id = 'd31eaa64-c2e8-4002-bd9c-8d16ee1bb415'
    and p_cut_id = '9dced882-63c7-48c3-b10b-cab94dc2a471' then
    perform 1 from brisk.media_versions where id = p_cut_id and project_id = p_project_id and version_number = 1
      and storage_reference ~ '^synthetic:mux-review-cut-v1:[a-zA-Z0-9_-]{8,128}:(360p|highest)[.]mp4$'
      for share;
    if found then return 8000; end if;
  end if;
  raise exception 'Studio cut unavailable' using errcode = '42501';
end $$;
revoke all on function brisk_private.internal_cut_duration(uuid,uuid,boolean) from public, anon, authenticated, service_role;

create or replace function brisk_private.lock_internal_cut_review(p_project_id uuid, p_cut_id uuid)
returns uuid language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare v_actor uuid := brisk_private.lock_internal_chat_access(p_project_id);
begin
  perform brisk_private.internal_cut_duration(p_project_id, p_cut_id);
  return v_actor;
end $$;

-- The command validates the timestamp against the locked cut's duration.
alter table brisk_private.internal_cut_notes drop constraint internal_cut_notes_time_ms_check;
alter table brisk_private.internal_cut_notes add constraint internal_cut_notes_time_ms_check check (time_ms >= 0);

create or replace function brisk_test_api.add_internal_cut_note(p_project_id uuid, p_cut_id uuid, p_request_id uuid, p_time_ms integer, p_body text)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  v_actor uuid := brisk_private.lock_internal_chat_access(p_project_id);
  v_duration integer := brisk_private.internal_cut_duration(p_project_id, p_cut_id);
  v_body text := btrim(p_body);
  v_note brisk_private.internal_cut_notes%rowtype;
begin
  if p_request_id is null or p_time_ms is null or p_time_ms not between 0 and v_duration
    or v_body is null or octet_length(v_body) not between 1 and 4000 or v_body !~ '[^[:space:]]' then
    raise exception 'A valid timecode and note are required' using errcode = '22023';
  end if;
  insert into brisk_private.internal_cut_notes(project_id,media_version_id,author_id,request_id,time_ms,body)
    values (p_project_id,p_cut_id,v_actor,p_request_id,p_time_ms,v_body)
    on conflict (media_version_id,author_id,request_id) do nothing returning * into v_note;
  if found then
    insert into brisk.audit_events(studio_id,project_id,actor_id,action,entity_type,entity_id)
      select p.studio_id,p.id,v_actor,'project.cut.note_added','internal_cut_note',v_note.id
      from brisk.projects p where p.id=p_project_id;
  else
    select * into strict v_note from brisk_private.internal_cut_notes
      where media_version_id=p_cut_id and author_id=v_actor and request_id=p_request_id;
    if v_note.body is distinct from v_body or v_note.time_ms is distinct from p_time_ms then
      raise exception 'Request ID already belongs to another note' using errcode = 'PT409';
    end if;
  end if;
  return jsonb_build_object('project_id',p_project_id,'cut_id',p_cut_id,'note_id',v_note.id);
end $$;

-- Use the actual owning Studio in both the old and newly configured chat paths.
create or replace function brisk_test_api.send_internal_project_message(p_project_id uuid, p_request_id uuid, p_body text)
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
      select p.studio_id,p.id,v_actor,'project.chat.message_sent','internal_project_message',v_message.id
      from brisk.projects p where p.id=p_project_id;
  else
    select * into strict v_message from brisk_private.internal_project_messages
      where project_id = p_project_id and author_id = v_actor and request_id = p_request_id;
    if v_message.body is distinct from v_body then
      raise exception 'Request ID already belongs to another message' using errcode = 'PT409';
    end if;
  end if;
  return jsonb_build_object('project_id', p_project_id, 'message_id', v_message.id);
end $$;

create function brisk_test_api.read_internal_review_pilot()
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare v_pilot brisk_private.internal_review_pilot%rowtype;
begin
  select * into v_pilot from brisk_private.internal_review_pilot for share;
  if not found then raise exception 'Internal review unavailable' using errcode = '42501'; end if;
  perform brisk_private.lock_internal_chat_access(v_pilot.project_id);
  perform brisk_private.internal_cut_duration(v_pilot.project_id, v_pilot.media_version_id, false);
  return (select jsonb_build_object(
    'project_id',p.id,'project_name',p.name,'project_code',p.project_code,
    'cut_id',m.id,'version_number',m.version_number,'duration_ms',v_pilot.duration_ms)
    from brisk.projects p join brisk.media_versions m on m.project_id=p.id
    where p.id=v_pilot.project_id and m.id=v_pilot.media_version_id);
end $$;

create function brisk_test_api.check_internal_pilot_playback(p_project_id uuid, p_cut_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog
as $$
begin
  perform 1 from brisk_private.internal_review_pilot
  where project_id = p_project_id and media_version_id = p_cut_id for share;
  if not found then raise exception 'Studio cut unavailable' using errcode = '42501'; end if;
  perform brisk_private.internal_cut_duration(p_project_id, p_cut_id, false);
  return brisk_test_api.check_internal_cut_playback(p_project_id, p_cut_id);
end $$;

revoke all on function brisk_test_api.read_internal_review_pilot(),
  brisk_test_api.check_internal_pilot_playback(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function brisk_test_api.read_internal_review_pilot(),
  brisk_test_api.check_internal_pilot_playback(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
