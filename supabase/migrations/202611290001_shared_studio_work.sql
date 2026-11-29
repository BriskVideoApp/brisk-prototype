-- Working records for signed-in production teams on the protected Studio preview.
create table brisk_private.studio_work_records (
  studio_id uuid not null references brisk.studios(id) on delete cascade,
  kind text not null check (kind in ('client','project','brief','schedule','chat')),
  id text not null check (length(id) between 1 and 240),
  data jsonb not null check (jsonb_typeof(data) = 'object' and data->>'id' = id),
  primary key (studio_id,kind,id)
);
create unique index studio_work_intake on brisk_private.studio_work_records(studio_id,(data->>'intakeKey'))
  where kind = 'project' and data ? 'intakeKey';
alter table brisk_private.studio_work_records enable row level security;
revoke all on brisk_private.studio_work_records from public,anon,authenticated,service_role;

create function brisk_private.studio_work_sync(p_studio uuid,p_ops jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  op jsonb;
  item jsonb;
  old jsonb;
  k text;
  item_id text;
begin
  perform 1 from brisk.studio_memberships where studio_id=p_studio
    and user_id=brisk_private.current_user_id() and state='active' and revoked_at is null
    and access_level in ('studio_admin','studio_staff') for share;
  if not found then raise exception 'Studio membership required' using errcode='42501'; end if;
  if jsonb_typeof(p_ops) is distinct from 'array' or jsonb_array_length(p_ops)>256
     or octet_length(p_ops::text)>8388608 then
    raise exception 'Invalid work changes' using errcode='22023';
  end if;
  if jsonb_array_length(p_ops)>0 then
    perform pg_advisory_xact_lock(hashtextextended(p_studio::text, 1));
  end if;
  for op in select value from jsonb_array_elements(p_ops) loop
    k := op->>'kind'; item_id := op->>'id'; item := nullif(op->'data','null'::jsonb);
    if k is null or k not in ('client','project','brief','schedule','chat') or item_id is null
       or length(item_id) not between 1 and 240 or not (op ?& array['before','data']) then
      raise exception 'Invalid record' using errcode='22023';
    end if;
    select r.data into old from brisk_private.studio_work_records r
      where r.studio_id=p_studio and r.kind=k and r.id=item_id;
    if old is not distinct from item then continue; end if;
    if old is distinct from nullif(op->'before','null'::jsonb) then
      raise exception 'Work record changed' using errcode='40001';
    end if;
    if item is null then
      delete from brisk_private.studio_work_records where studio_id=p_studio and kind=k and id=item_id;
      continue;
    end if;
    if jsonb_typeof(item) is distinct from 'object' or item->>'id' is distinct from item_id
      or (k in ('project','brief','client') and item->>'workspaceId' is distinct from p_studio::text)
      or (k in ('project','brief') and not exists(select from brisk_private.studio_work_records
          where studio_id=p_studio and kind='client' and id=item->>'clientId'))
      or (k in ('chat','schedule','brief') and not exists(select from brisk_private.studio_work_records
          where studio_id=p_studio and kind='project' and id=item->>'projectId'))
      or (k='chat' and (coalesce(item->>'channel','') not in ('internal','external')
          or jsonb_typeof(item->'body') is distinct from 'string'
          or item - array['id','projectId','channel','threadId','senderId','senderSystem','senderRole','body','attachments',
            'reactions','sourceChannel','createdAt','editedAt','deletedAt','mentions','connectorMessageKey','deepLinkStage','projectUpdate'] <> '{}'))
      or (k='schedule' and (coalesce(item->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          or item - array['id','projectId','personId','stage','date','startMinutes','status','hours','note','createdAt','updatedAt'] <> '{}')) then
      raise exception 'Invalid Studio record or project' using errcode='22023';
    end if;
    insert into brisk_private.studio_work_records values(p_studio,k,item_id,item)
      on conflict(studio_id,kind,id) do update set data=excluded.data;
  end loop;
  return coalesce((select jsonb_agg(jsonb_build_object('kind',r.kind,'data',r.data) order by kind,id)
    from brisk_private.studio_work_records r where r.studio_id=p_studio),'[]');
end $$;

create function brisk_test_api.studio_work_sync(p_studio uuid,p_ops jsonb default '[]')
returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select brisk_private.studio_work_sync(p_studio,p_ops)
$$;
revoke all on function brisk_private.studio_work_sync(uuid,jsonb),brisk_test_api.studio_work_sync(uuid,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function brisk_private.studio_work_sync(uuid,jsonb),brisk_test_api.studio_work_sync(uuid,jsonb) to authenticated;

-- Opening completed Studio work does not grant permission to change onboarding.
create function brisk_test_api.read_member_studio_work_setup()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select jsonb_build_object('studio',jsonb_build_object('studio_id',s.id,'name',s.name),
    'finished',true,'profile',o.profile,'first_client',
    case when c.id is not null then jsonb_build_object('id',c.id,'name',c.name) end)
  from brisk.studio_memberships m join brisk.studios s on s.id=m.studio_id
    join brisk_private.studio_onboarding o on o.studio_id=s.id and o.finished_at is not null
    left join brisk.client_companies c on c.studio_id=s.id and c.id=o.first_client_id
  where m.user_id=brisk_private.current_user_id() and m.state='active' and m.revoked_at is null
    and m.access_level in ('studio_admin','studio_staff')
  order by m.created_at,s.id limit 1
$$;
revoke all on function brisk_test_api.read_member_studio_work_setup() from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.read_member_studio_work_setup() to authenticated;
