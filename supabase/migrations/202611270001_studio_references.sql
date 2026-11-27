-- Studio-only creative notes. Link metadata never grants access to source media.
create table brisk_private.studio_references (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references brisk.studios(id) on delete cascade,
  url text not null check (length(url) <= 2048 and url ~ '^https?://[^[:space:]/]+'),
  title text not null check (length(trim(title)) between 1 and 200),
  notes jsonb not null check (jsonb_typeof(notes) = 'array' and jsonb_array_length(notes) between 0 and 7 and octet_length(notes::text) <= 32000),
  featured boolean not null default false,
  revision integer not null default 1,
  unique(studio_id, url), unique(studio_id, id)
);
create table brisk_private.reference_imports (
  studio_id uuid not null references brisk.studios(id) on delete cascade,
  url text not null,
  primary key(studio_id,url)
);
alter table brisk_private.reference_imports enable row level security;
revoke all on brisk_private.reference_imports from public, anon, authenticated, service_role;
create table brisk_private.project_reference_choices (
  studio_id uuid not null,
  project_id uuid not null,
  reference_id uuid not null,
  aspects text[] not null,
  primary key(project_id, reference_id),
  foreign key(studio_id, project_id) references brisk.projects(studio_id, id) on delete cascade,
  foreign key(studio_id, reference_id) references brisk_private.studio_references(studio_id, id) on delete cascade
);
alter table brisk_private.studio_references enable row level security;
alter table brisk_private.project_reference_choices enable row level security;
revoke all on brisk_private.studio_references, brisk_private.project_reference_choices from public, anon, authenticated, service_role;

create function brisk_private.reference_library(p_studio uuid, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  ref brisk_private.studio_references%rowtype;
  item jsonb;
  moment jsonb;
  keys text[] := '{}';
  chosen text[];
  project uuid := (p_data->>'project')::uuid;
begin
  if p_action='studios' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id)
      from brisk.studios where brisk_private.is_studio_staff(id)), '[]');
  end if;
  if not brisk_private.is_studio_staff(p_studio) then
    raise exception 'Studio membership required' using errcode='42501';
  end if;
  if project is not null and not exists(select from brisk.projects where id=project and studio_id=p_studio) then
    raise exception 'Project unavailable' using errcode='42501';
  end if;
  if p_action='list' then
    return coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('selected',coalesce(c.aspects,'{}')) order by r.featured desc, lower(r.title), r.id)
      from brisk_private.studio_references r left join brisk_private.project_reference_choices c
        on c.reference_id=r.id and c.project_id=project where r.studio_id=p_studio),'[]');
  end if;
  if p_action='import' then
    insert into brisk_private.reference_imports values(p_studio,p_data->>'url') on conflict do nothing;
    if found then
      insert into brisk_private.studio_references(studio_id,url,title,notes)
        values(p_studio,p_data->>'url',p_data->>'title','[]') on conflict(studio_id,url) do nothing;
    end if;
    return 'true'::jsonb;
  end if;
  if p_action <> 'create' then
    select * into ref from brisk_private.studio_references where studio_id=p_studio and id=(p_data->>'id')::uuid for update;
    if not found or ref.revision is distinct from (p_data->>'revision')::integer then
      raise exception 'Reference changed. Refresh and try again.' using errcode='40001';
    end if;
  end if;
  if p_action='delete' then
    delete from brisk_private.studio_references where id=ref.id;
  elsif p_action='select' and project is not null then
    select coalesce(array_agg(distinct aspect),'{}') into chosen from jsonb_array_elements_text(p_data->'aspects') aspect;
    if not chosen <@ array(select n->>'aspect' from jsonb_array_elements(ref.notes) n) then
      raise exception 'Unknown aspect' using errcode='22023';
    end if;
    if cardinality(chosen)=0 then
      delete from brisk_private.project_reference_choices where project_id=project and reference_id=ref.id;
    else
      insert into brisk_private.project_reference_choices values(p_studio, project, ref.id, chosen)
        on conflict(project_id, reference_id) do update set aspects=excluded.aspects;
    end if;
  elsif p_action in ('create','update') then
    if jsonb_array_length(p_data->'notes')=0 then raise exception 'Add a creative note' using errcode='22023'; end if;
    for item in select value from jsonb_array_elements(p_data->'notes') loop
      if coalesce(item->>'aspect','') <> all(array['Storytelling','Sound design','Music','Graphics and motion','Visual style','Editing and pacing','Other'])
        or item->>'aspect'=any(keys) or jsonb_typeof(item->'note') is distinct from 'string'
        or length(trim(item->>'note')) not between 1 and 2000 or jsonb_typeof(item->'moments') is distinct from 'array' then
        raise exception 'Invalid creative note' using errcode='22023';
      end if;
      keys := array_append(keys,item->>'aspect');
      for moment in select value from jsonb_array_elements(item->'moments') loop
        if jsonb_typeof(moment->'start') is distinct from 'number' or jsonb_typeof(moment->'end') is distinct from 'number'
          or (moment->>'start')::int < 0 or (moment->>'end')::int <= (moment->>'start')::int
          or jsonb_typeof(moment->'note') is distinct from 'string' or length(trim(moment->>'note')) not between 1 and 1000 then
          raise exception 'Invalid reference moment' using errcode='22023';
        end if;
      end loop;
    end loop;
    if p_action='create' then
      insert into brisk_private.studio_references(studio_id,url,title,notes,featured) values
        (p_studio,p_data->>'url',p_data->>'title',p_data->'notes',(p_data->>'featured')::boolean);
    else
      update brisk_private.studio_references set url=p_data->>'url',title=p_data->>'title',notes=p_data->'notes',
        featured=(p_data->>'featured')::boolean,revision=revision+1 where id=ref.id;
      update brisk_private.project_reference_choices set aspects=array(select a from unnest(aspects) a where a=any(keys))
        where reference_id=ref.id and not aspects <@ keys;
      delete from brisk_private.project_reference_choices where reference_id=ref.id and cardinality(aspects)=0;
    end if;
  else
    raise exception 'Unknown reference operation' using errcode='22023';
  end if;
  return 'true'::jsonb;
end
$$;
create function brisk_test_api.reference_library(p_studio uuid,p_action text,p_data jsonb default '{}')
returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select brisk_private.reference_library(p_studio,p_action,p_data)
$$;
revoke all on function brisk_private.reference_library(uuid,text,jsonb), brisk_test_api.reference_library(uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function brisk_private.reference_library(uuid,text,jsonb), brisk_test_api.reference_library(uuid,text,jsonb) to authenticated;
