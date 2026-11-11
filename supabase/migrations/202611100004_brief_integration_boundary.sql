-- Offline preparation only. No Auth provider, UI wiring or deadline workflow.
-- A single statement returns the project revision and latest *visible* Brief
-- from one MVCC snapshot. SECURITY INVOKER retains all existing table RLS.
create function brisk_api.read_brief_draft(p_project_id uuid)
returns jsonb language sql stable security invoker
set search_path = pg_catalog, brisk
as $$
  select jsonb_build_object(
    'project_id', p.id, 'project_revision', p.revision,
    'brief', (
      select jsonb_build_object('revision_id', r.id,
        'revision_number', r.revision_number, 'schema_version', r.schema_version,
        'content', r.content)
      from brisk.brief_revisions r where r.project_id = p.id
      order by r.revision_number desc limit 1
    )
  ) from brisk.projects p where p.id = p_project_id
$$;

-- The first connected slice deliberately cannot carry deadline changes, even
-- inside the JSON-string deliverables field used by the approved Brief editor.
-- The existing append command remains the authoritative authorisation, schema,
-- expected-revision, idempotency and transactional audit boundary.
create function brisk_api.save_brief_draft(
  p_project_id uuid, p_content jsonb,
  p_expected_project_revision bigint, p_idempotency_key text
) returns jsonb language plpgsql volatile security invoker
set search_path = pg_catalog, brisk_api
as $$
declare v_rows jsonb; v_row jsonb; v_key text;
begin
  if p_content #>> '{fields,deadline,value}' is distinct from '' then
    raise exception 'Deadline editing is excluded from this slice' using errcode='23514';
  end if;
  if p_content #>> '{fields,deliverables,value}' is null then
    raise exception 'Deliverables field is required' using errcode='23514';
  end if;
  if p_content #>> '{fields,deliverables,value}' <> '' then
    begin
      v_rows := (p_content #>> '{fields,deliverables,value}')::jsonb;
    exception when invalid_text_representation then
      raise exception 'Deliverables must be a JSON array' using errcode='23514';
    end;
    if jsonb_typeof(v_rows) is distinct from 'array' then
      raise exception 'Deliverables must be a JSON array' using errcode='23514';
    end if;
    for v_row in select value from jsonb_array_elements(v_rows) loop
      if jsonb_typeof(v_row) is distinct from 'object' then
        raise exception 'Invalid deliverable row' using errcode='23514';
      end if;
      foreach v_key in array array['id','name','subtitle','platform','format','customFormat','duration','customMinutes','customSeconds'] loop
        if jsonb_typeof(v_row -> v_key) is distinct from 'string' then
          raise exception 'Invalid deliverable field: %',v_key using errcode='23514';
        end if;
      end loop;
      if jsonb_typeof(v_row -> 'captions') is distinct from 'boolean'
          or jsonb_typeof(v_row -> 'isMain') is distinct from 'boolean'
          or (v_row ? 'notes' and jsonb_typeof(v_row -> 'notes') is distinct from 'string') then
        raise exception 'Invalid deliverable metadata' using errcode='23514';
      end if;
      if v_row ? 'captionOptions' then
        if jsonb_typeof(v_row -> 'captionOptions') is distinct from 'array' then
          raise exception 'Invalid caption options' using errcode='23514';
        end if;
        if exists (select 1 from jsonb_array_elements(v_row -> 'captionOptions') c(value)
          where c.value not in ('"SRT file"'::jsonb,'"Baked in captions"'::jsonb,'"None"'::jsonb)) then
          raise exception 'Invalid caption option' using errcode='23514';
        end if;
      end if;
      if (v_row ? 'deadline' and v_row -> 'deadline' is distinct from '""'::jsonb)
          or (v_row ? 'usesProjectDeadline' and v_row -> 'usesProjectDeadline' is distinct from 'false'::jsonb) then
        raise exception 'Deliverable deadline editing is excluded from this slice' using errcode='23514';
      end if;
    end loop;
  end if;
  return brisk_api.append_brief_revision(p_project_id,1,p_content,p_expected_project_revision,p_idempotency_key);
end
$$;

-- Explicit revokes are necessary: per-schema default privileges do not remove
-- PostgreSQL's global PUBLIC EXECUTE default. No new private helper is added.
revoke all on function brisk_api.read_brief_draft(uuid) from public, anon, authenticated, service_role;
revoke all on function brisk_api.save_brief_draft(uuid,jsonb,bigint,text) from public, anon, authenticated, service_role;
grant execute on function brisk_api.read_brief_draft(uuid) to authenticated;
grant execute on function brisk_api.save_brief_draft(uuid,jsonb,bigint,text) to authenticated;
