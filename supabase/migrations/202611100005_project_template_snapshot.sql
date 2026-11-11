-- The first synthetic slice has one versioned Studio Brief template and an
-- explicitly empty configured default team. It does not import mock people,
-- demo approvals, customer counters or mutable browser settings.
create function brisk_private.valid_studio_brief_template(p_template jsonb)
returns boolean language plpgsql immutable set search_path = pg_catalog, brisk_private
as $$
declare v_config jsonb; v_entry record; v_item jsonb; v_ids text[] := array[
 'workingTitle','videoType','platform','description','purpose','audience','feeling','referenceVideos',
 'brandKit','liveFootage','voiceover','callToAction','deliverables','deadline'];
begin
  if jsonb_typeof(p_template) is distinct from 'object' then return false; end if;
  if jsonb_typeof(p_template->'name') is distinct from 'string' or length(trim(p_template->>'name'))=0 then return false; end if;
  if not brisk_private.valid_brief_content(1,jsonb_build_object('logline','','fields',p_template->'fields')) then return false; end if;
  -- Deliberately bounded to the first live-action template. Other production
  -- profiles/custom types need their own reviewed contract, not guessed defaults.
  if p_template->'videoTypeIds' is distinct from '["Live Action"]'::jsonb
    or p_template->'customVideoTypes' is distinct from '[]'::jsonb
    or p_template->'customVideoType' is distinct from 'null'::jsonb then return false; end if;
  if p_template#>>'{fields,videoType,value}' not in ('','Live Action')
    or p_template#>>'{fields,liveFootage,value}' <> ''
    or p_template#>>'{fields,deadline,value}' <> ''
    or p_template#>>'{fields,deliverables,value}' <> '' then return false; end if;
  v_config:=p_template->'configuration';
  if jsonb_typeof(v_config) is distinct from 'object'
    or jsonb_typeof(v_config->'excludedFieldIds') is distinct from 'array'
    or jsonb_typeof(v_config->'excludedOptionValues') is distinct from 'object'
    or jsonb_typeof(v_config->'showClientDeliveryDates') is distinct from 'boolean'
    or jsonb_typeof(v_config->'fieldOrder') is distinct from 'array' then return false; end if;
  if jsonb_array_length(v_config->'fieldOrder')<>14
    or (select count(distinct value) from jsonb_array_elements_text(v_config->'fieldOrder'))<>14 then return false; end if;
  for v_item in select value from jsonb_array_elements((v_config->'excludedFieldIds') || (v_config->'fieldOrder')) loop
    if jsonb_typeof(v_item) is distinct from 'string' or not ((v_item#>>'{}')=any(v_ids)) then return false; end if;
  end loop;
  for v_entry in select * from jsonb_each(v_config->'excludedOptionValues') loop
    if not (v_entry.key=any(v_ids)) or jsonb_typeof(v_entry.value) is distinct from 'array' then return false; end if;
    if exists(select 1 from jsonb_array_elements(v_entry.value) e where jsonb_typeof(e) is distinct from 'string') then return false; end if;
  end loop;
  return true;
exception when others then return false;
end
$$;

create table brisk.studio_brief_templates (
 id uuid primary key default gen_random_uuid(),
 studio_id uuid not null unique references brisk.studios(id),
 created_at timestamptz not null default clock_timestamp(),
 unique(studio_id,id)
);
create table brisk.studio_brief_template_revisions (
 id uuid primary key default gen_random_uuid(),
 studio_id uuid not null,
 template_id uuid not null,
 revision_number integer not null check(revision_number>0),
 schema_version integer not null check(schema_version=1),
 template jsonb not null check(brisk_private.valid_studio_brief_template(template)),
 production_defaults jsonb not null,
 created_by uuid not null references brisk.profiles(user_id),
 created_at timestamptz not null default clock_timestamp(),
 foreign key(studio_id,template_id) references brisk.studio_brief_templates(studio_id,id),
 unique(template_id,revision_number), unique(studio_id,template_id,id)
);
create table brisk.project_initial_snapshots (
 project_id uuid primary key,
 studio_id uuid not null,
 client_company_id uuid not null,
 template_id uuid not null,
 template_revision_id uuid not null,
 initial_brief_revision_id uuid not null,
 schema_version integer not null check(schema_version=1),
 initial_state jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 foreign key(studio_id,project_id,client_company_id) references brisk.projects(studio_id,id,client_company_id),
 foreign key(studio_id,template_id,template_revision_id) references brisk.studio_brief_template_revisions(studio_id,template_id,id),
 foreign key(initial_brief_revision_id,project_id) references brisk.brief_revisions(id,project_id)
);
create trigger studio_brief_template_revision_immutable before update or delete on brisk.studio_brief_template_revisions
 for each row execute function brisk_private.reject_mutation();
create trigger project_initial_snapshot_immutable before update or delete on brisk.project_initial_snapshots
 for each row execute function brisk_private.reject_mutation();
alter table brisk.studio_brief_templates enable row level security;
alter table brisk.studio_brief_template_revisions enable row level security;
alter table brisk.project_initial_snapshots enable row level security;
create policy templates_select on brisk.studio_brief_templates for select to authenticated
 using(brisk_private.is_studio_staff(studio_id));
create policy template_revisions_select on brisk.studio_brief_template_revisions for select to authenticated
 using(brisk_private.is_studio_staff(studio_id));
-- The snapshot includes unreleased template content: never expose it merely
-- because a Client has project access. Client Brief reads use revision RLS.
create policy project_initial_snapshots_select on brisk.project_initial_snapshots for select to authenticated
 using(brisk_private.is_studio_staff(studio_id));
revoke all on brisk.studio_brief_templates,brisk.studio_brief_template_revisions,brisk.project_initial_snapshots from public,anon,authenticated,service_role;
grant select on brisk.studio_brief_templates,brisk.studio_brief_template_revisions,brisk.project_initial_snapshots to authenticated;

create function brisk_api.save_studio_brief_template(
 p_studio_id uuid,p_template jsonb,p_expected_studio_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare v_actor uuid:=brisk_private.current_user_id(); v_operation record; v_revision bigint;
 v_template uuid; v_template_revision uuid; v_number integer;
begin
 if p_expected_studio_revision is null then raise exception 'Expected Studio revision is required' using errcode='22023'; end if;
 if not brisk_private.is_studio_admin(p_studio_id,v_actor) then raise exception 'Studio Admin access required' using errcode='42501'; end if;
 -- Lock the aggregate BEFORE inserting the operation row. Its Studio FK takes
 -- a key-share lock; concurrent inserts followed by FOR UPDATE would deadlock
 -- when both transactions tried to upgrade that lock.
 select revision into v_revision from brisk.studios where id=p_studio_id for update;
 if not brisk_private.is_studio_admin(p_studio_id,v_actor) then raise exception 'Studio Admin access required' using errcode='42501'; end if;
 select * into v_operation from brisk_private.claim_operation(p_studio_id,'studio.brief_template.save',p_idempotency_key,
   jsonb_build_object('template',p_template,'expected_revision',p_expected_studio_revision));
 if v_operation.replayed then return v_operation.prior_result; end if;
 if v_revision<>p_expected_studio_revision then raise exception 'Stale Studio revision' using errcode='40001'; end if;
 if not brisk_private.valid_studio_brief_template(p_template) then raise exception 'Unsupported first-slice template' using errcode='23514'; end if;
 insert into brisk.studio_brief_templates(studio_id) values(p_studio_id) on conflict(studio_id) do nothing;
 select id into v_template from brisk.studio_brief_templates where studio_id=p_studio_id;
 select coalesce(max(revision_number),0)+1 into v_number from brisk.studio_brief_template_revisions where template_id=v_template;
 insert into brisk.studio_brief_template_revisions(studio_id,template_id,revision_number,schema_version,template,production_defaults,created_by)
 values(p_studio_id,v_template,v_number,1,p_template,
  '{"videoType":"liveAction","videoLengthSeconds":60,"defaultTeam":[],"flow":{"stages":["brief","script","shoot","edit","masters"],"postProductionTerm":"edit","hiddenStageLocations":{}},"deadlineEditingEnabled":false}',v_actor)
 returning id into v_template_revision;
 update brisk.studios set revision=revision+1 where id=p_studio_id returning revision into v_revision;
 perform brisk_private.write_audit(p_studio_id,null,v_actor,'studio.brief_template_saved','studio_brief_template_revision',v_template_revision);
 return brisk_private.complete_operation(v_operation.operation_id,jsonb_build_object('template_id',v_template,
  'template_revision_id',v_template_revision,'template_revision_number',v_number,'studio_revision',v_revision));
end
$$;

create function brisk_api.create_project_from_template(
 p_studio_id uuid,p_client_company_id uuid,p_template_revision_id uuid,p_name text,
 p_expected_studio_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare v_actor uuid:=brisk_private.current_user_id(); v_operation record; v_studio brisk.studios%rowtype;
 v_template brisk.studio_brief_template_revisions%rowtype; v_client brisk.client_companies%rowtype;
 v_project uuid; v_brief uuid; v_brief_revision uuid; v_prefix text; v_sequence numeric; v_code text;
 v_first boolean; v_state jsonb; v_now timestamptz:=clock_timestamp();
begin
 if p_expected_studio_revision is null then raise exception 'Expected Studio revision is required' using errcode='22023'; end if;
 if not brisk_private.is_studio_staff(p_studio_id,v_actor) then raise exception 'Studio Staff access required' using errcode='42501'; end if;
 select * into v_client from brisk.client_companies where id=p_client_company_id and studio_id=p_studio_id;
 if not found then raise exception 'Client not found in Studio' using errcode='23503'; end if;
 -- Same aggregate-before-operation lock order as template saving. This also
 -- serialises code allocation and first-Client-project detection.
 select * into v_studio from brisk.studios where id=p_studio_id for update;
 if not brisk_private.is_studio_staff(p_studio_id,v_actor) then raise exception 'Studio Staff access required' using errcode='42501'; end if;
 select * into v_operation from brisk_private.claim_operation(p_studio_id,'project.create_from_template',p_idempotency_key,
  jsonb_build_object('client_company_id',p_client_company_id,'template_revision_id',p_template_revision_id,'name',trim(p_name),'expected_revision',p_expected_studio_revision));
 if v_operation.replayed then return v_operation.prior_result; end if;
 if v_studio.revision<>p_expected_studio_revision then raise exception 'Stale Studio revision' using errcode='40001'; end if;
 select * into v_template from brisk.studio_brief_template_revisions where id=p_template_revision_id and studio_id=p_studio_id;
 if not found then raise exception 'Template not found in Studio' using errcode='23503'; end if;
 if exists(select 1 from brisk.studio_brief_template_revisions where template_id=v_template.template_id and revision_number>v_template.revision_number) then
  raise exception 'Stale template revision' using errcode='40001';
 end if;
 v_prefix:=coalesce(nullif(left(regexp_replace(lower(v_client.name),'[^a-z]','','g'),5),''),'client');
 select coalesce(max(substring(lower(project_code) from ('^'||v_prefix||'-?([0-9]+)$'))::numeric),0)+1
  into v_sequence from brisk.projects where studio_id=p_studio_id;
 v_code:=v_prefix||case when length(v_sequence::text)<3 then lpad(v_sequence::text,3,'0') else v_sequence::text end;
 select not exists(select 1 from brisk.projects where studio_id=p_studio_id and client_company_id=p_client_company_id) into v_first;
 insert into brisk.projects(studio_id,client_company_id,name,project_code,created_by,created_at)
  values(p_studio_id,p_client_company_id,trim(p_name),v_code,v_actor,v_now) returning id into v_project;
 insert into brisk.briefs(studio_id,project_id) values(p_studio_id,v_project) returning id into v_brief;
 insert into brisk.brief_revisions(brief_id,project_id,revision_number,schema_version,content,created_by)
  values(v_brief,v_project,1,1,jsonb_build_object('logline','','fields',v_template.template->'fields'),v_actor) returning id into v_brief_revision;
 v_state:=jsonb_build_object('videoType',v_template.production_defaults->'videoType',
  'videoLengthSeconds',v_template.production_defaults->'videoLengthSeconds','deadlineAt','','isCritical',false,
  'status',case when v_first then 'In Production' else 'Queued' end,'briefStatus','Not sent',
  'clientMemberIds','[]'::jsonb,'file_locations','[]'::jsonb,'team','[]'::jsonb,'timeEntries','[]'::jsonb,
  'latestUpdate',jsonb_build_object('label','Project created','timestamp',v_now),
  'stages',jsonb_build_object('brief',jsonb_build_object('state','in_progress','assignedTo',v_studio.name,'inputRequired',true),
   'script',jsonb_build_object('state','not_started'),'shoot',jsonb_build_object('state','not_started'),
   'media',jsonb_build_object('state','not_started'),'edit',jsonb_build_object('state','not_started'),'masters',jsonb_build_object('state','not_started')),
  'productionDefaults',v_template.production_defaults,'briefTemplate',v_template.template);
 insert into brisk.project_initial_snapshots(project_id,studio_id,client_company_id,template_id,template_revision_id,initial_brief_revision_id,schema_version,initial_state)
  values(v_project,p_studio_id,p_client_company_id,v_template.template_id,v_template.id,v_brief_revision,1,v_state);
 update brisk.studios set revision=revision+1 where id=p_studio_id returning revision into v_studio.revision;
 perform brisk_private.write_audit(p_studio_id,v_project,v_actor,'project.created','project',v_project);
 perform brisk_private.write_audit(p_studio_id,v_project,v_actor,'brief.revision_created','brief_revision',v_brief_revision,jsonb_build_object('revision_number',1,'template_revision_id',v_template.id));
 return brisk_private.complete_operation(v_operation.operation_id,jsonb_build_object('project_id',v_project,'project_code',v_code,
  'project_revision',1,'studio_revision',v_studio.revision,'brief_revision_id',v_brief_revision,
  'template_id',v_template.template_id,'template_revision_id',v_template.id));
end
$$;

create function brisk_api.read_project_initial_snapshot(p_project_id uuid)
returns jsonb language sql stable security invoker set search_path=pg_catalog,brisk
as $$
 select jsonb_build_object('project_id',p.id,'name',p.name,'project_code',p.project_code,'studio_id',p.studio_id,
  'client_company_id',p.client_company_id,'project_revision',p.revision,'template_id',s.template_id,
  'template_revision_id',s.template_revision_id,'initial_brief_revision_id',s.initial_brief_revision_id,'initial_state',s.initial_state)
 from brisk.projects p join brisk.project_initial_snapshots s on s.project_id=p.id where p.id=p_project_id
$$;

revoke all on function brisk_api.save_studio_brief_template(uuid,jsonb,bigint,text) from public,anon,authenticated,service_role;
revoke all on function brisk_api.create_project_from_template(uuid,uuid,uuid,text,bigint,text) from public,anon,authenticated,service_role;
revoke all on function brisk_api.read_project_initial_snapshot(uuid) from public,anon,authenticated,service_role;
grant execute on function brisk_api.save_studio_brief_template(uuid,jsonb,bigint,text) to authenticated;
grant execute on function brisk_api.create_project_from_template(uuid,uuid,uuid,text,bigint,text) to authenticated;
grant execute on function brisk_api.read_project_initial_snapshot(uuid) to authenticated;
revoke all on all functions in schema brisk_private from public,anon,authenticated,service_role;
grant execute on function brisk_private.current_user_id() to authenticated;
grant execute on function brisk_private.is_studio_admin(uuid,uuid) to authenticated;
grant execute on function brisk_private.is_studio_staff(uuid,uuid) to authenticated;
grant execute on function brisk_private.is_client_owner(uuid,uuid) to authenticated;
grant execute on function brisk_private.has_project_access(uuid,uuid) to authenticated;
grant execute on function brisk_private.is_project_client(uuid,uuid) to authenticated;
grant execute on function brisk_private.comment_target_is_released(uuid,brisk.approval_target_kind,uuid) to authenticated;
grant execute on function brisk_private.can_read_comment_target(uuid,brisk.approval_target_kind,uuid,uuid) to authenticated;
