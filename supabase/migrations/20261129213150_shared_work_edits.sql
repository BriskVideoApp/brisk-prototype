-- Native review cuts are immutable after the provider confirms a signed MP4.
create table brisk_private.work_edit_versions (
  id uuid primary key,
  studio_id uuid not null,
  project_id text not null,
  kind text generated always as ('project') stored,
  uploaded_by uuid not null references brisk.profiles(user_id),
  file_name text not null,
  byte_count bigint not null,
  created_at timestamptz not null default clock_timestamp(),
  number integer,
  mux_upload text unique,
  mux_asset text unique,
  playback_id text unique,
  duration_seconds double precision,
  released_at timestamptz,
  released_by uuid references brisk.profiles(user_id),
  unique(studio_id,project_id,number),
  foreign key(studio_id,kind,project_id) references brisk_private.studio_work_records on delete cascade
);
create table brisk_private.work_edit_notes (
  studio_id uuid not null,
  project_id text not null,
  kind text generated always as ('project') stored,
  revision integer not null check(revision>0),
  document jsonb not null,
  primary key(studio_id,project_id),
  foreign key(studio_id,kind,project_id) references brisk_private.studio_work_records on delete cascade
);
alter table brisk_private.work_edit_versions enable row level security;
alter table brisk_private.work_edit_notes enable row level security;
revoke all on brisk_private.work_edit_versions,brisk_private.work_edit_notes from public,anon,authenticated,service_role;

-- Studio calls use native IDs; invitees use the membership-backed project UUID.
create function brisk_private.edit_scope(p_studio uuid,p_project text,p_client_project uuid)
returns table(studio uuid,project text,is_client boolean)
language sql stable security invoker set search_path=pg_catalog as $$
  select r.studio_id,r.id,false
  from brisk_private.studio_work_records r
  where p_client_project is null and (r.studio_id,r.kind,r.id)=(p_studio,'project',p_project)
    and r.data->>'status' is distinct from 'Archived' and brisk_private.is_studio_staff(r.studio_id)
  union all
  select b.studio_id,b.work_id,true
  from brisk_private.invitable_work_projects b
  where p_studio is null and p_project is null and b.project_id=p_client_project
    and brisk_private.is_project_client(b.project_id) and brisk_private.has_project_access(b.project_id)
$$;

create function brisk_private.edit_version_receipt(v brisk_private.work_edit_versions)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$
  select jsonb_build_object('id',v.id,'label','v'||v.number,'number',v.number,'fileName',v.file_name,
    'bytes',v.byte_count,'durationSeconds',v.duration_seconds,'uploadedAt',v.created_at,
    'uploadedBy',(select p.display_name from brisk.profiles p where p.user_id=v.uploaded_by),
    'releasedToClient',v.released_at is not null)
$$;

create function brisk_private.read_work_edit(p_studio uuid,p_project text,p_client_project uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare scope record; notes brisk_private.work_edit_notes%rowtype; versions jsonb; comments jsonb; people jsonb;
begin
  select * into scope from brisk_private.edit_scope(p_studio,p_project,p_client_project);
  if not found then raise exception 'Edit access required' using errcode='42501'; end if;
  select * into notes from brisk_private.work_edit_notes n where (n.studio_id,n.project_id)=(scope.studio,scope.project);
  select coalesce(jsonb_agg(brisk_private.edit_version_receipt(v) order by v.number),'[]') into versions
    from brisk_private.work_edit_versions v
    where (v.studio_id,v.project_id)=(scope.studio,scope.project) and v.number is not null
    and (not scope.is_client or v.released_at is not null);
  if scope.is_client then
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',c->'id','versionLabel',c->'versionLabel','authorId',c->'authorId','body',c->'body',
      'visibility','external','resolved',c->'resolved','createdAgo',c->'createdAgo',
      'timecodeSeconds',c->'timecodeSeconds','replies',coalesce((select jsonb_agg(jsonb_build_object(
        'id',r->'id','authorId',r->'authorId','body',r->'body','createdAgo',r->'createdAgo'))
        from jsonb_array_elements(c->'replies') r),'[]'::jsonb))) order by ordinal),'[]') into comments
      from jsonb_array_elements(notes.document->'comments') with ordinality as threads(c,ordinal)
      where c->>'visibility'='external' and exists(select from jsonb_array_elements(versions) v where v->>'label'=c->>'versionLabel');
  else
    comments:=coalesce(notes.document->'comments','[]');
  end if;
  select coalesce(jsonb_object_agg(p.user_id,p.display_name),'{}') into people from brisk.profiles p
    where (exists(select from brisk.studio_memberships m where m.studio_id=scope.studio and m.user_id=p.user_id)
      or exists(select from brisk_private.work_project_bindings b join brisk.project_memberships m on m.project_id=b.project_id
        where (b.studio_id,b.work_id)=(scope.studio,scope.project) and m.user_id=p.user_id))
      and exists(select from jsonb_array_elements(comments) c where c->>'authorId'=p.user_id::text
        or exists(select from jsonb_array_elements(c->'replies') r where r->>'authorId'=p.user_id::text));
  return jsonb_build_object('revision',coalesce(notes.revision,0),'versions',versions,'comments',comments,'people',people,
    'statuses',case when scope.is_client then '{}'::jsonb else coalesce(notes.document->'statuses','{}') end);
end $$;

create function brisk_private.save_work_edit_notes(p_studio uuid,p_project text,p_revision integer,p_document jsonb)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare current brisk_private.work_edit_notes%rowtype; actor text:=brisk_private.current_user_id()::text;
begin
  if not exists(select from brisk_private.edit_scope(p_studio,p_project,null)) then
    raise exception 'Edit access required' using errcode='42501';
  end if;
  if p_revision is null or p_revision<0 or jsonb_typeof(p_document) is distinct from 'object'
    or p_document-'{comments,statuses}'::text[]<>'{}' or octet_length(p_document::text)>2097152
    or jsonb_typeof(p_document->'comments') is distinct from 'array'
    or jsonb_typeof(p_document->'statuses') is distinct from 'object' then
    raise exception 'Invalid review notes' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_studio::text,1));
  if not exists(select from brisk_private.edit_scope(p_studio,p_project,null)) then
    raise exception 'Edit access required' using errcode='42501';
  end if;
  select * into current from brisk_private.work_edit_notes n where (n.studio_id,n.project_id)=(p_studio,p_project);
  if current.document=p_document then return current.revision; end if;
  if coalesce(current.revision,0)<>p_revision then raise exception 'Review notes changed' using errcode='40001'; end if;
  if exists(select from jsonb_array_elements(p_document->'comments') c
    where coalesce(c->>'visibility','') not in ('internal','external') or c ? 'attachments'
      or jsonb_typeof(c->'replies') is distinct from 'array' or jsonb_typeof(c->'id') is distinct from 'string'
      or jsonb_typeof(c->'body') is distinct from 'string' or jsonb_typeof(c->'resolved') is distinct from 'boolean'
      or not exists(select from brisk_private.work_edit_versions v where (v.studio_id,v.project_id)=(p_studio,p_project)
        and v.number is not null and 'v'||v.number=c->>'versionLabel')) then
    raise exception 'Invalid cut or comment' using errcode='22023';
  end if;
  if exists(
    select from jsonb_array_elements(p_document->'comments') c
    left join lateral (select old from jsonb_array_elements(current.document->'comments') old where old->>'id'=c->>'id') prior on true
    where c->>'authorId' is distinct from coalesce(prior.old->>'authorId',actor)
      or (prior.old is not null and c->>'versionLabel' is distinct from prior.old->>'versionLabel')
      or exists(select from jsonb_array_elements(c->'replies') r
        left join lateral (select saved from jsonb_array_elements(prior.old->'replies') saved
          where saved->>'id'=r->>'id') old_reply on true
        where jsonb_typeof(r->'id') is distinct from 'string' or jsonb_typeof(r->'body') is distinct from 'string'
          or r->>'authorId' is distinct from coalesce(old_reply.saved->>'authorId',actor))
  ) then raise exception 'Comment attribution must match the signed-in author' using errcode='42501'; end if;
  if (select count(distinct c->>'id') from jsonb_array_elements(p_document->'comments') c)<>jsonb_array_length(p_document->'comments') then
    raise exception 'Duplicate comments' using errcode='22023';
  end if;
  insert into brisk_private.work_edit_notes(studio_id,project_id,revision,document)
    values(p_studio,p_project,p_revision+1,p_document)
    on conflict(studio_id,project_id) do update set revision=excluded.revision,document=excluded.document;
  return p_revision+1;
end $$;

create function brisk_private.release_work_edit(p_studio uuid,p_project text,p_version uuid)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_studio::text,1));
  if not exists(select from brisk_private.edit_scope(p_studio,p_project,null)) then
    raise exception 'Edit access required' using errcode='42501';
  end if;
  update brisk_private.work_edit_versions v
    set released_at=coalesce(v.released_at,clock_timestamp()),released_by=coalesce(v.released_by,brisk_private.current_user_id())
    where (v.id,v.studio_id,v.project_id)=(p_version,p_studio,p_project) and v.number is not null;
  if not found then raise exception 'Cut still processing' using errcode='22023'; end if;
end $$;

create function brisk_private.add_released_edit_note(p_client_project uuid,p_version uuid,p_note uuid,p_body text,p_seconds double precision default null)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare scope record; version_no integer; duration double precision; actor uuid:=brisk_private.current_user_id(); body text:=btrim(p_body);
  new_note jsonb; prior jsonb; current brisk_private.work_edit_notes%rowtype;
begin
  if p_note is null or body is null or body !~ '[^[:space:]]' or octet_length(body)>4000 then
    raise exception 'Invalid review note' using errcode='22023';
  end if;
  select * into scope from brisk_private.edit_scope(null,null,p_client_project);
  if not found then raise exception 'Edit access required' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(scope.studio::text,1));
  select v.number,v.duration_seconds into version_no,duration from brisk_private.work_edit_versions v
    where (v.id,v.studio_id,v.project_id)=(p_version,scope.studio,scope.project) and v.released_at is not null
    and exists(select from brisk_private.edit_scope(null,null,p_client_project));
  if version_no is null then raise exception 'Released cut access required' using errcode='42501'; end if;
  if p_seconds is not null and not (p_seconds>=0 and p_seconds<=duration) then
    raise exception 'Invalid timecode' using errcode='22023';
  end if;
  select * into current from brisk_private.work_edit_notes n where (n.studio_id,n.project_id)=(scope.studio,scope.project);
  select c into prior from jsonb_array_elements(current.document->'comments') c where c->>'id'=p_note::text;
  if found then
    if prior->>'body'=body and prior->>'authorId'=actor::text and prior->>'versionLabel'='v'||version_no
      and (prior->>'timecodeSeconds')::double precision is not distinct from p_seconds then return; end if;
    raise exception 'Request already used' using errcode='PT409';
  end if;
  new_note:=jsonb_build_object('id',p_note,'versionLabel','v'||version_no,'authorId',actor,'body',body,'visibility','external',
    'resolved',false,'replies','[]'::jsonb,'createdAgo','Just now');
  if p_seconds is not null then new_note:=new_note||jsonb_build_object('timecodeSeconds',p_seconds); end if;
  insert into brisk_private.work_edit_notes(studio_id,project_id,revision,document)
    values(scope.studio,scope.project,coalesce(current.revision,0)+1,jsonb_build_object(
      'statuses',coalesce(current.document->'statuses','{}'),'comments',coalesce(current.document->'comments','[]')||jsonb_build_array(new_note)))
    on conflict(studio_id,project_id) do update set revision=excluded.revision,document=excluded.document;
end $$;

create function brisk_private.check_work_edit_playback(p_studio uuid,p_project text,p_client_project uuid,p_version uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select jsonb_build_object('actor',brisk_private.current_user_id(),'version',v.id,'playbackId',v.playback_id)
  from brisk_private.edit_scope(p_studio,p_project,p_client_project) s
  join brisk_private.work_edit_versions v on (v.studio_id,v.project_id)=(s.studio,s.project)
  where v.id=p_version and v.number is not null and (not s.is_client or v.released_at is not null)
$$;

-- Upload reservation is tied to the verified actor. Playback IDs are installed
-- only by the server after querying Mux. The service role has no read port here.
create function brisk_private.begin_work_edit_upload(p_studio uuid,p_project text,p_id uuid,p_name text,p_bytes bigint)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not exists(select from brisk_private.edit_scope(p_studio,p_project,null)) then
    raise exception 'Upload access required' using errcode='42501';
  end if;
  if p_id is null or p_name is null or length(btrim(p_name)) not between 1 and 255 or p_name~'[[:cntrl:]]'
     or p_bytes is null or p_bytes not between 1 and 5000000000 then
    raise exception 'Invalid upload' using errcode='22023';
  end if;
  insert into brisk_private.work_edit_versions(id,studio_id,project_id,uploaded_by,file_name,byte_count)
    values(p_id,p_studio,p_project,brisk_private.current_user_id(),btrim(p_name),p_bytes)
    on conflict(id) do nothing;
  return found;
end $$;

create function brisk_private.work_edit_upload_status(p_studio uuid,p_project text,p_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select jsonb_build_object('uploadId',v.mux_upload,'ready',v.number is not null,'version',v.id)
  from brisk_private.work_edit_versions v
  where (v.id,v.studio_id,v.project_id)=(p_id,p_studio,p_project) and v.uploaded_by=brisk_private.current_user_id()
    and exists(select from brisk_private.edit_scope(p_studio,p_project,null))
$$;

create function brisk_test_api.record_work_edit_upload(p_id uuid,p_actor uuid,p_upload text,p_asset text default null,
  p_playback text default null,p_duration double precision default null)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare cut brisk_private.work_edit_versions%rowtype; next_number integer;
begin
  if p_upload is null or p_upload !~ '^[a-zA-Z0-9_-]{8,128}$' then raise exception 'Invalid upload' using errcode='22023'; end if;
  select * into cut from brisk_private.work_edit_versions v where v.id=p_id and v.uploaded_by=p_actor;
  if not found or not brisk_private.is_studio_staff(cut.studio_id,p_actor) then
    raise exception 'Upload access required' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(cut.studio_id::text,1));
  select * into cut from brisk_private.work_edit_versions v where v.id=p_id and v.uploaded_by=p_actor;
  if not found or not brisk_private.is_studio_staff(cut.studio_id,p_actor)
    or not exists(select from brisk_private.studio_work_records r where (r.studio_id,r.kind,r.id)=(cut.studio_id,'project',cut.project_id)
      and r.data->>'status' is distinct from 'Archived') then
    raise exception 'Upload access required' using errcode='42501';
  end if;
  if p_asset is null and cut.mux_upload is null then
    update brisk_private.work_edit_versions set mux_upload=p_upload where id=p_id;
    return true;
  end if;
  if cut.mux_upload is distinct from p_upload then raise exception 'Upload mismatch' using errcode='42501'; end if;
  if p_asset is null then return true; end if;
  if p_asset !~ '^[a-zA-Z0-9_-]{8,128}$' or p_playback is null or p_playback !~ '^[a-zA-Z0-9_-]{8,128}$'
    or p_duration is null or not (p_duration>0 and p_duration<=86400) then raise exception 'Invalid cut' using errcode='22023'; end if;
  if cut.number is not null then
    if cut.mux_asset is distinct from p_asset or cut.playback_id is distinct from p_playback then
      raise exception 'Cut already registered' using errcode='PT409';
    end if;
    return true;
  end if;
  select coalesce(max(v.number),0)+1 into next_number from brisk_private.work_edit_versions v
    where (v.studio_id,v.project_id)=(cut.studio_id,cut.project_id);
  update brisk_private.work_edit_versions set mux_asset=p_asset,playback_id=p_playback,duration_seconds=p_duration,number=next_number where id=p_id;
  return true;
end $$;

create function brisk_test_api.read_work_edit(p_studio uuid default null,p_project text default null,p_client_project uuid default null)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$ select brisk_private.read_work_edit(p_studio,p_project,p_client_project) $$;
create function brisk_test_api.save_work_edit_notes(p_studio uuid,p_project text,p_revision integer,p_document jsonb)
returns integer language sql security invoker set search_path=pg_catalog as $$ select brisk_private.save_work_edit_notes(p_studio,p_project,p_revision,p_document) $$;
create function brisk_test_api.release_work_edit(p_studio uuid,p_project text,p_version uuid)
returns void language sql security invoker set search_path=pg_catalog as $$ select brisk_private.release_work_edit(p_studio,p_project,p_version) $$;
create function brisk_test_api.add_released_edit_note(p_client_project uuid,p_version uuid,p_note uuid,p_body text,p_seconds double precision default null)
returns void language sql security invoker set search_path=pg_catalog as $$ select brisk_private.add_released_edit_note(p_client_project,p_version,p_note,p_body,p_seconds) $$;
create function brisk_test_api.check_work_edit_playback(p_version uuid,p_studio uuid default null,p_project text default null,p_client_project uuid default null)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$ select brisk_private.check_work_edit_playback(p_studio,p_project,p_client_project,p_version) $$;
create function brisk_test_api.begin_work_edit_upload(p_studio uuid,p_project text,p_id uuid,p_name text,p_bytes bigint)
returns boolean language sql security invoker set search_path=pg_catalog as $$ select brisk_private.begin_work_edit_upload(p_studio,p_project,p_id,p_name,p_bytes) $$;
create function brisk_test_api.work_edit_upload_status(p_studio uuid,p_project text,p_id uuid)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$ select brisk_private.work_edit_upload_status(p_studio,p_project,p_id) $$;

revoke all on function brisk_private.edit_scope(uuid,text,uuid),brisk_private.edit_version_receipt(brisk_private.work_edit_versions),
  brisk_private.read_work_edit(uuid,text,uuid),brisk_private.save_work_edit_notes(uuid,text,integer,jsonb),
  brisk_private.release_work_edit(uuid,text,uuid),brisk_private.add_released_edit_note(uuid,uuid,uuid,text,double precision),
  brisk_private.check_work_edit_playback(uuid,text,uuid,uuid),brisk_private.begin_work_edit_upload(uuid,text,uuid,text,bigint),
  brisk_private.work_edit_upload_status(uuid,text,uuid),
  brisk_test_api.read_work_edit(uuid,text,uuid),brisk_test_api.save_work_edit_notes(uuid,text,integer,jsonb),
  brisk_test_api.release_work_edit(uuid,text,uuid),brisk_test_api.add_released_edit_note(uuid,uuid,uuid,text,double precision),
  brisk_test_api.check_work_edit_playback(uuid,uuid,text,uuid),brisk_test_api.begin_work_edit_upload(uuid,text,uuid,text,bigint),
  brisk_test_api.work_edit_upload_status(uuid,text,uuid),brisk_test_api.record_work_edit_upload(uuid,uuid,text,text,text,double precision)
  from public,anon,authenticated,service_role;
grant execute on function brisk_private.read_work_edit(uuid,text,uuid),brisk_private.save_work_edit_notes(uuid,text,integer,jsonb),
  brisk_private.release_work_edit(uuid,text,uuid),brisk_private.add_released_edit_note(uuid,uuid,uuid,text,double precision),
  brisk_private.check_work_edit_playback(uuid,text,uuid,uuid),brisk_private.begin_work_edit_upload(uuid,text,uuid,text,bigint),
  brisk_private.work_edit_upload_status(uuid,text,uuid),
  brisk_test_api.read_work_edit(uuid,text,uuid),brisk_test_api.save_work_edit_notes(uuid,text,integer,jsonb),
  brisk_test_api.release_work_edit(uuid,text,uuid),brisk_test_api.add_released_edit_note(uuid,uuid,uuid,text,double precision),
  brisk_test_api.check_work_edit_playback(uuid,uuid,text,uuid),brisk_test_api.begin_work_edit_upload(uuid,text,uuid,text,bigint),
  brisk_test_api.work_edit_upload_status(uuid,text,uuid) to authenticated;
grant usage on schema brisk_test_api to service_role;
grant execute on function brisk_test_api.record_work_edit_upload(uuid,uuid,text,text,text,double precision) to service_role;
