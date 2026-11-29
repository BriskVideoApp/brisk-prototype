-- Private working Script and explicitly published snapshots for the native Studio.
create table brisk_private.work_scripts (
  studio_id uuid not null,
  project_id text not null,
  kind text generated always as ('project') stored,
  revision integer not null check(revision>0),
  document jsonb not null,
  saved_at timestamptz not null default now(),
  primary key(studio_id,project_id),
  foreign key(studio_id,kind,project_id) references brisk_private.studio_work_records on delete cascade
);
create table brisk_private.work_script_releases (
  studio_id uuid not null,
  project_id text not null,
  revision integer not null,
  version_id text not null,
  snapshot jsonb not null,
  released_by uuid not null references brisk.profiles(user_id),
  released_at timestamptz not null default clock_timestamp(),
  primary key(studio_id,project_id,revision,version_id),
  foreign key(studio_id,project_id) references brisk_private.work_scripts on delete cascade
);
alter table brisk_private.work_scripts enable row level security;
alter table brisk_private.work_script_releases enable row level security;
revoke all on brisk_private.work_scripts,brisk_private.work_script_releases from public,anon,authenticated,service_role;

create function brisk_private.check_work_script_access(studio uuid,project text)
returns void language plpgsql stable security invoker set search_path=pg_catalog as $$
begin
  if not brisk_private.is_studio_staff(studio) or not exists(
    select from brisk_private.studio_work_records r where (r.studio_id,r.kind,r.id)=(studio,'project',project)
      and r.data->>'status' is distinct from 'Archived'
  ) then raise exception 'Script access required' using errcode='42501'; end if;
end $$;

create function brisk_private.read_work_script(p_studio uuid,p_project text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
  perform brisk_private.check_work_script_access(p_studio,p_project);
  select jsonb_build_object('revision',s.revision,'document',s.document,'savedAt',s.saved_at) into result
    from brisk_private.work_scripts s where (s.studio_id,s.project_id)=(p_studio,p_project);
  return coalesce(result,'{"revision":0,"document":null,"savedAt":null}'::jsonb);
end $$;

create function brisk_private.save_work_script(p_studio uuid,p_project text,p_revision integer,p_document jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare saved brisk_private.work_scripts%rowtype;
begin
  perform brisk_private.check_work_script_access(p_studio,p_project);
  if p_revision is null or p_revision<0 or octet_length(p_document::text)>4194304
    or jsonb_typeof(p_document) is distinct from 'object'
    or p_document-'{started,versions,versionMetaById,comments}'::text[]<>'{}'
    or jsonb_typeof(p_document->'started') is distinct from 'boolean'
    or jsonb_typeof(p_document->'versions') is distinct from 'array'
    or jsonb_typeof(p_document->'comments') is distinct from 'array'
    or jsonb_typeof(p_document->'versionMetaById') is distinct from 'object' then
    raise exception 'Invalid Script document' using errcode='22023';
  end if;
  if jsonb_array_length(p_document->'versions') not between 1 and 200
    or exists(select from jsonb_array_elements(p_document->'versions') v
      where jsonb_typeof(v->'id') is distinct from 'string' or length(v->>'id') not between 1 and 240
        or jsonb_typeof(v->'label') is distinct from 'string' or jsonb_typeof(v->'rows') is distinct from 'array')
    or (select count(distinct v->>'id') from jsonb_array_elements(p_document->'versions') v)<>jsonb_array_length(p_document->'versions') then
    raise exception 'Invalid Script versions' using errcode='22023';
  end if;
  if exists(select from jsonb_array_elements(p_document->'versions') v
    cross join lateral jsonb_array_elements(v->'rows') r
    where jsonb_typeof(r->'id') is distinct from 'string'
      or jsonb_typeof(r->'words') is distinct from 'string'
      or jsonb_typeof(r->'visuals') is distinct from 'string'
      or jsonb_typeof(r->'media') is distinct from 'array'
      or jsonb_typeof(r->'durationSeconds') is distinct from 'number') then
    raise exception 'Invalid Script rows' using errcode='22023';
  end if;

  -- Serialise first saves alongside project archiving and other Studio work changes.
  perform pg_advisory_xact_lock(hashtextextended(p_studio::text,1));
  perform brisk_private.check_work_script_access(p_studio,p_project);
  select * into saved from brisk_private.work_scripts s where (s.studio_id,s.project_id)=(p_studio,p_project) for update;
  if saved.document is distinct from p_document then
    if coalesce(saved.revision,0)<>p_revision then
      raise exception 'Script changed since the editor loaded it' using errcode='40001';
    end if;
    insert into brisk_private.work_scripts(studio_id,project_id,document,revision)
    values(p_studio,p_project,p_document,p_revision+1)
    on conflict(studio_id,project_id) do update set document=excluded.document,revision=excluded.revision,saved_at=clock_timestamp()
    returning * into saved;
  end if;
  return jsonb_build_object('revision',saved.revision,'savedAt',saved.saved_at);
end $$;

-- The only version projection available to a client or to the assistant.
create function brisk_private.work_script_version(document jsonb,version_id text)
returns jsonb language sql immutable security invoker set search_path=pg_catalog as $$
  select jsonb_build_object('id',v->>'id','label',left(v->>'label',80),
    'rows',coalesce((select jsonb_agg(jsonb_build_object('id',r->>'id','words',r->>'words',
      'visuals',r->>'visuals','durationSeconds',r->'durationSeconds') order by ordinal)
      from jsonb_array_elements(v->'rows') with ordinality as lines(r,ordinal)
      where r->>'deletedMeta' is null),'[]'))
  from jsonb_array_elements(document->'versions') v where v->>'id'=version_id
$$;

create function brisk_private.release_work_script(p_studio uuid,p_project text,p_revision integer,p_version text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare saved brisk_private.work_scripts%rowtype; preview jsonb; released timestamptz;
begin
  perform brisk_private.check_work_script_access(p_studio,p_project);
  perform pg_advisory_xact_lock(hashtextextended(p_studio::text,1));
  perform brisk_private.check_work_script_access(p_studio,p_project);
  select r.released_at into released from brisk_private.work_script_releases r
    where (r.studio_id,r.project_id,r.revision,r.version_id)=(p_studio,p_project,p_revision,p_version);
  if released is null then
    select * into saved from brisk_private.work_scripts s where (s.studio_id,s.project_id)=(p_studio,p_project);
    if saved.revision is null or saved.revision is distinct from p_revision then
      raise exception 'Review the latest saved Script before sending' using errcode='40001';
    end if;
    preview:=brisk_private.work_script_version(saved.document,p_version);
    if preview is null or not exists(select from jsonb_array_elements(preview->'rows') r
      where (r->>'words') ~ '[^[:space:]]' or (r->>'visuals') ~ '[^[:space:]]') then
      raise exception 'Script version needs Words or Visuals before sending' using errcode='22023';
    end if;
    insert into brisk_private.work_script_releases(studio_id,project_id,revision,version_id,snapshot,released_by)
      values (p_studio,p_project,p_revision,p_version,preview,brisk_private.current_user_id())
      returning released_at into released;
  end if;
  return jsonb_build_object('releasedAt',released);
end $$;

create function brisk_private.read_released_work_script(p_project uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select r.snapshot||jsonb_build_object('releasedAt',r.released_at)
  from brisk_private.invitable_work_projects b
  join brisk_private.work_script_releases r on (r.studio_id,r.project_id)=(b.studio_id,b.work_id)
  where b.project_id=p_project and brisk_private.is_project_client(p_project) and brisk_private.has_project_access(p_project)
  order by r.released_at desc,r.revision desc,r.version_id limit 1
$$;

create function brisk_test_api.read_work_script(p_studio uuid,p_project text)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$
  select brisk_private.read_work_script(p_studio,p_project)
$$;
create function brisk_test_api.save_work_script(p_studio uuid,p_project text,p_revision integer,p_document jsonb)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select brisk_private.save_work_script(p_studio,p_project,p_revision,p_document)
$$;
create function brisk_test_api.release_work_script(p_studio uuid,p_project text,p_revision integer,p_version text)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select brisk_private.release_work_script(p_studio,p_project,p_revision,p_version)
$$;
create function brisk_test_api.read_released_work_script(p_project uuid)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$
  select brisk_private.read_released_work_script(p_project)
$$;
revoke all on function brisk_private.check_work_script_access(uuid,text),brisk_private.work_script_version(jsonb,text),
  brisk_private.read_work_script(uuid,text),brisk_private.save_work_script(uuid,text,integer,jsonb),
  brisk_private.release_work_script(uuid,text,integer,text),brisk_private.read_released_work_script(uuid),
  brisk_test_api.read_work_script(uuid,text),brisk_test_api.save_work_script(uuid,text,integer,jsonb),
  brisk_test_api.release_work_script(uuid,text,integer,text),brisk_test_api.read_released_work_script(uuid)
  from public,anon,authenticated,service_role;
grant execute on function brisk_private.read_work_script(uuid,text),brisk_private.save_work_script(uuid,text,integer,jsonb),
  brisk_private.release_work_script(uuid,text,integer,text),brisk_private.read_released_work_script(uuid),
  brisk_test_api.read_work_script(uuid,text),brisk_test_api.save_work_script(uuid,text,integer,jsonb),
  brisk_test_api.release_work_script(uuid,text,integer,text),brisk_test_api.read_released_work_script(uuid) to authenticated;
