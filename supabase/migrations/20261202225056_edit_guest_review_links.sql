-- Guest review links grant access to one released, playable version.
-- Link creation never releases a cut or changes project access.
create table brisk_private.edit_review_links (
  version_id uuid primary key references brisk_private.work_edit_versions on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','')
);
alter table brisk_private.edit_review_links enable row level security;
revoke all on brisk_private.edit_review_links from public,anon,authenticated,service_role;

create function brisk_private.manage_edit_review_link(p_studio uuid,p_project text,p_version uuid,p_action text)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare link text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_studio::text,1));
  if not exists(select from brisk_private.edit_scope(p_studio,p_project,null))
    or not exists(select from brisk_private.work_edit_versions v where (v.id,v.studio_id,v.project_id)=(p_version,p_studio,p_project)
      and v.number is not null and v.playback_id is not null and v.released_at is not null) then
    raise exception 'Cut access required' using errcode='42501';
  end if;
  case p_action
    when 'status' then select token into link from brisk_private.edit_review_links where version_id=p_version;
    when 'create' then
      insert into brisk_private.edit_review_links(version_id) values(p_version) on conflict(version_id) do nothing;
      select token into link from brisk_private.edit_review_links where version_id=p_version;
    when 'revoke' then delete from brisk_private.edit_review_links where version_id=p_version;
    else raise exception 'Invalid link action' using errcode='22023';
  end case;
  return link;
end $$;

create function brisk_private.edit_review_link_cut(p_token text)
returns brisk_private.work_edit_versions language sql stable security invoker set search_path=pg_catalog as $$
  select v.* from brisk_private.edit_review_links l
  join brisk_private.work_edit_versions v on v.id=l.version_id
  join brisk_private.studio_work_records r on (r.studio_id,r.kind,r.id)=(v.studio_id,'project',v.project_id)
  where l.token=p_token and v.released_at is not null and v.number is not null and v.playback_id is not null
    and r.data->>'status' is distinct from 'Archived'
$$;

create function brisk_private.edit_review_link_comments(p_document jsonb,p_number integer)
returns jsonb language sql immutable security invoker set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',c->'id','name',c->'guestName',
    'body',c->'body','seconds',c->'timecodeSeconds')) order by ord),'[]'::jsonb)
  from jsonb_array_elements(p_document->'comments') with ordinality as comments(c,ord)
  where c->>'visibility'='external' and c->>'versionLabel'='v'||p_number
    and c->>'authorId'='guest:'||(c->>'id') and jsonb_typeof(c->'guestName')='string'
$$;

create function brisk_private.read_edit_review_link(p_token text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare cut brisk_private.work_edit_versions; doc jsonb;
begin
  select * into cut from brisk_private.edit_review_link_cut(p_token);
  if cut.id is null then raise exception 'Review link unavailable' using errcode='42501'; end if;
  select document into doc from brisk_private.work_edit_notes where (studio_id,project_id)=(cut.studio_id,cut.project_id);
  return jsonb_build_object('title',cut.file_name,'number',cut.number,'duration',cut.duration_seconds,
    'playbackId',cut.playback_id,'comments',brisk_private.edit_review_link_comments(doc,cut.number));
end $$;

create function brisk_private.add_edit_review_link_comment(p_token text,p_note uuid,p_name text,p_body text,p_seconds double precision)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare cut brisk_private.work_edit_versions; notes brisk_private.work_edit_notes; doc jsonb;
  guest_name text:=btrim(p_name); body text:=btrim(p_body); prior jsonb; note jsonb;
begin
  if p_note is null or guest_name is null or guest_name !~ '[^[:space:]]' or guest_name ~ '[[:cntrl:]]'
    or length(guest_name)>80 or body is null or body !~ '[^[:space:]]' or octet_length(body)>4000 then
    raise exception 'Invalid guest comment' using errcode='22023';
  end if;
  select * into cut from brisk_private.edit_review_link_cut(p_token);
  if cut.id is null then raise exception 'Review link unavailable' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(cut.studio_id::text,1));
  select * into cut from brisk_private.edit_review_link_cut(p_token);
  if cut.id is null then raise exception 'Review link unavailable' using errcode='42501'; end if;
  if p_seconds is not null and not (p_seconds>=0 and p_seconds<=cut.duration_seconds) then
    raise exception 'Invalid timecode' using errcode='22023';
  end if;
  select * into notes from brisk_private.work_edit_notes where (studio_id,project_id)=(cut.studio_id,cut.project_id);
  select c into prior from jsonb_array_elements(notes.document->'comments') c where c->>'id'=p_note::text;
  if found then
    if prior->>'authorId'='guest:'||p_note and prior->>'versionLabel'='v'||cut.number and prior->>'guestName'=guest_name
      and prior->>'body'=body and (prior->>'timecodeSeconds')::double precision is not distinct from p_seconds then
      return jsonb_build_object('comments',brisk_private.edit_review_link_comments(notes.document,cut.number));
    end if;
    raise exception 'Comment ID already in use' using errcode='PT409';
  end if;

  note:=jsonb_strip_nulls(jsonb_build_object('id',p_note,'versionLabel','v'||cut.number,'authorId','guest:'||p_note,
    'guestName',guest_name,'body',body,'visibility','external','resolved',false,'replies','[]'::jsonb,
    'createdAgo','Just now','timecodeSeconds',p_seconds));
  doc:=jsonb_build_object('statuses',coalesce(notes.document->'statuses','{}'),
    'comments',coalesce(notes.document->'comments','[]')||jsonb_build_array(note));
  if octet_length(doc::text)>2097152 then raise exception 'Review comment storage full' using errcode='PT429'; end if;
  insert into brisk_private.work_edit_notes(studio_id,project_id,revision,document)
    values(cut.studio_id,cut.project_id,coalesce(notes.revision,0)+1,doc)
    on conflict(studio_id,project_id) do update set revision=excluded.revision,document=excluded.document;
  return jsonb_build_object('comments',brisk_private.edit_review_link_comments(doc,cut.number));
end $$;

create function brisk_test_api.manage_edit_review_link(p_studio uuid,p_project text,p_version uuid,p_action text)
returns text language sql security invoker set search_path=pg_catalog as $$
  select brisk_private.manage_edit_review_link(p_studio,p_project,p_version,p_action)
$$;
create function brisk_test_api.read_edit_review_link(p_token text)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select brisk_private.read_edit_review_link(p_token)
$$;
create function brisk_test_api.add_edit_review_link_comment(p_token text,p_note uuid,p_name text,p_body text,p_seconds double precision)
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select brisk_private.add_edit_review_link_comment(p_token,p_note,p_name,p_body,p_seconds)
$$;

revoke all on function brisk_private.manage_edit_review_link(uuid,text,uuid,text),brisk_private.edit_review_link_cut(text),
  brisk_private.edit_review_link_comments(jsonb,integer),brisk_private.read_edit_review_link(text),
  brisk_private.add_edit_review_link_comment(text,uuid,text,text,double precision),
  brisk_test_api.manage_edit_review_link(uuid,text,uuid,text),brisk_test_api.read_edit_review_link(text),
  brisk_test_api.add_edit_review_link_comment(text,uuid,text,text,double precision)
  from public,anon,authenticated,service_role;
grant execute on function brisk_private.manage_edit_review_link(uuid,text,uuid,text),
  brisk_test_api.manage_edit_review_link(uuid,text,uuid,text) to authenticated;
grant execute on function brisk_test_api.read_edit_review_link(text),brisk_test_api.add_edit_review_link_comment(text,uuid,text,text,double precision)
  to service_role;

-- Preserve guest attribution in the existing client view of released cuts.
create or replace function brisk_private.read_work_edit(p_studio uuid,p_project text,p_client_project uuid)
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
      'guestName',case when c->>'authorId'='guest:'||(c->>'id') then c->'guestName' end,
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
