-- One disposable Studio QC cut; assets and notes are separate from the Brief.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '15s';

create table brisk_private.internal_cut_notes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  media_version_id uuid not null,
  author_id uuid not null references brisk.profiles(user_id),
  request_id uuid not null,
  time_ms integer not null check (time_ms between 0 and 8000),
  body text not null check (octet_length(body) between 1 and 4000 and body ~ '[^[:space:]]'),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (media_version_id, project_id) references brisk.media_versions(id, project_id),
  unique (media_version_id, author_id, request_id)
);
create index internal_cut_notes_recent on brisk_private.internal_cut_notes (media_version_id, created_at desc, id desc);
alter table brisk_private.internal_cut_notes enable row level security;
revoke all on brisk_private.internal_cut_notes from public, anon, authenticated, service_role;

create function brisk_private.lock_internal_cut_review(p_project_id uuid, p_cut_id uuid)
returns uuid language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare v_actor uuid;
begin
  if p_project_id is distinct from 'd31eaa64-c2e8-4002-bd9c-8d16ee1bb415'::uuid
    or p_cut_id is distinct from '9dced882-63c7-48c3-b10b-cab94dc2a471'::uuid then
    raise exception 'Synthetic cut required' using errcode = '42501';
  end if;
  v_actor := brisk_private.lock_internal_chat_access(p_project_id);
  perform 1 from brisk.media_versions where id=p_cut_id and project_id=p_project_id and version_number=1
    and storage_reference ~ '^synthetic:mux-review-cut-v1:[a-zA-Z0-9_-]{8,128}:(360p|highest)[.]mp4$' for share;
  if not found then raise exception 'Synthetic cut unavailable' using errcode = '42501'; end if;
  return v_actor;
end $$;
revoke all on function brisk_private.lock_internal_cut_review(uuid, uuid) from public, anon, authenticated, service_role;

create function brisk_test_api.check_internal_cut_playback(p_project_id uuid, p_cut_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare v_actor uuid := brisk_private.lock_internal_cut_review(p_project_id,p_cut_id);
begin
  return (select jsonb_build_object('actor_id',v_actor,'project_id',p_project_id,'cut_id',p_cut_id,
    'playback_id',split_part(storage_reference,':',3),'rendition',split_part(storage_reference,':',4))
    from brisk.media_versions where id=p_cut_id and project_id=p_project_id);
end $$;

create function brisk_test_api.read_internal_cut_review(p_project_id uuid, p_cut_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog
as $$
begin
  perform brisk_private.lock_internal_cut_review(p_project_id,p_cut_id);
  return jsonb_build_object('project_id',p_project_id,'cut_id',p_cut_id,'notes',coalesce((
    select jsonb_agg(jsonb_build_object('id',n.id,'author',left(p.display_name,160),'body',n.body,
      'time_ms',n.time_ms) order by n.created_at,n.id)
    from (select * from brisk_private.internal_cut_notes where project_id=p_project_id and media_version_id=p_cut_id
      order by created_at desc,id desc limit 50) n join brisk.profiles p on p.user_id=n.author_id
  ),'[]'::jsonb));
end $$;

create function brisk_test_api.add_internal_cut_note(p_project_id uuid, p_cut_id uuid, p_request_id uuid, p_time_ms integer, p_body text)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  v_actor uuid := brisk_private.lock_internal_cut_review(p_project_id,p_cut_id);
  v_body text := btrim(p_body);
  v_note brisk_private.internal_cut_notes%rowtype;
begin
  if p_request_id is null or p_time_ms is null or p_time_ms not between 0 and 8000
    or v_body is null or octet_length(v_body) not between 1 and 4000 or v_body !~ '[^[:space:]]' then
    raise exception 'A valid timecode and note are required' using errcode = '22023';
  end if;
  insert into brisk_private.internal_cut_notes(project_id,media_version_id,author_id,request_id,time_ms,body)
    values (p_project_id,p_cut_id,v_actor,p_request_id,p_time_ms,v_body)
    on conflict (media_version_id,author_id,request_id) do nothing returning * into v_note;
  if found then
    insert into brisk.audit_events(studio_id,project_id,actor_id,action,entity_type,entity_id)
      values ('62f440e0-dc70-43c0-8692-8cb381e0540b',p_project_id,v_actor,'project.cut.note_added','internal_cut_note',v_note.id);
  else
    select * into strict v_note from brisk_private.internal_cut_notes
      where media_version_id=p_cut_id and author_id=v_actor and request_id=p_request_id;
    if v_note.body is distinct from v_body or v_note.time_ms is distinct from p_time_ms then
      raise exception 'Request ID already belongs to another note' using errcode = 'PT409';
    end if;
  end if;
  return jsonb_build_object('project_id',p_project_id,'cut_id',p_cut_id,'note_id',v_note.id);
end $$;

revoke all on function brisk_test_api.check_internal_cut_playback(uuid,uuid), brisk_test_api.read_internal_cut_review(uuid,uuid),
  brisk_test_api.add_internal_cut_note(uuid,uuid,uuid,integer,text) from public, anon, authenticated, service_role;
grant execute on function brisk_test_api.check_internal_cut_playback(uuid,uuid), brisk_test_api.read_internal_cut_review(uuid,uuid),
  brisk_test_api.add_internal_cut_note(uuid,uuid,uuid,integer,text) to authenticated;
notify pgrst,'reload schema';
commit;
