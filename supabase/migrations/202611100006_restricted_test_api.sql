-- Only this schema is proposed for the first isolated PostgREST deployment.
-- Keep brisk, brisk_private and brisk_api UNEXPOSED in that test project.
-- Function grants alone do not configure PostgREST; hosted exposure is a
-- separate approval and HTTP-negative-test gate. No settings are changed here.
create schema brisk_test_api;
revoke all on schema brisk_test_api from public,anon,authenticated,service_role;
grant usage on schema brisk_test_api to authenticated;

create function brisk_test_api.read_session_access()
returns jsonb language sql stable security invoker set search_path=pg_catalog,brisk,brisk_private
as $$
 select jsonb_build_object('user_id',brisk_private.current_user_id(),
  'studio_memberships',coalesce((select jsonb_agg(jsonb_build_object('studio_id',m.studio_id,'access_level',m.access_level))
    from brisk.studio_memberships m where m.user_id=brisk_private.current_user_id() and m.state='active'),'[]'::jsonb),
  'client_memberships',coalesce((select jsonb_agg(jsonb_build_object('studio_id',m.studio_id,'client_company_id',m.client_company_id,'access_level',m.access_level))
    from brisk.client_memberships m where m.user_id=brisk_private.current_user_id() and m.state='active'),'[]'::jsonb))
$$;

create function brisk_test_api.read_creation_context(p_studio_id uuid)
returns jsonb language sql stable security invoker set search_path=pg_catalog,brisk,brisk_private
as $$
 select jsonb_build_object('studio_id',s.id,'studio_revision',s.revision,
  'clients',coalesce((select jsonb_agg(jsonb_build_object('client_company_id',c.id,'name',c.name) order by c.id)
    from brisk.client_companies c where c.studio_id=s.id),'[]'::jsonb),
  'template',(select jsonb_build_object('template_id',t.template_id,'template_revision_id',t.id,
    'template_revision_number',t.revision_number,'schema_version',t.schema_version,'template',t.template,'production_defaults',t.production_defaults)
    from brisk.studio_brief_template_revisions t where t.studio_id=s.id order by t.revision_number desc limit 1))
 from brisk.studios s where s.id=p_studio_id and brisk_private.is_studio_staff(s.id)
$$;

create function brisk_test_api.save_studio_brief_template(p_studio_id uuid,p_template jsonb,p_expected_studio_revision bigint,p_idempotency_key text)
returns jsonb language sql volatile security invoker set search_path=pg_catalog
as $$ select brisk_api.save_studio_brief_template(p_studio_id,p_template,p_expected_studio_revision,p_idempotency_key) $$;
create function brisk_test_api.create_project_from_template(p_studio_id uuid,p_client_company_id uuid,p_template_revision_id uuid,p_name text,p_expected_studio_revision bigint,p_idempotency_key text)
returns jsonb language sql volatile security invoker set search_path=pg_catalog
as $$ select brisk_api.create_project_from_template(p_studio_id,p_client_company_id,p_template_revision_id,p_name,p_expected_studio_revision,p_idempotency_key) $$;
create function brisk_test_api.read_project_initial_snapshot(p_project_id uuid)
returns jsonb language sql stable security invoker set search_path=pg_catalog
as $$ select brisk_api.read_project_initial_snapshot(p_project_id) $$;
create function brisk_test_api.read_brief_draft(p_project_id uuid)
returns jsonb language sql stable security invoker set search_path=pg_catalog
as $$ select brisk_api.read_brief_draft(p_project_id) $$;
create function brisk_test_api.save_brief_draft(p_project_id uuid,p_content jsonb,p_expected_project_revision bigint,p_idempotency_key text)
returns jsonb language sql volatile security invoker set search_path=pg_catalog
as $$ select brisk_api.save_brief_draft(p_project_id,p_content,p_expected_project_revision,p_idempotency_key) $$;

revoke all on all functions in schema brisk_test_api from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.read_session_access() to authenticated;
grant execute on function brisk_test_api.read_creation_context(uuid) to authenticated;
grant execute on function brisk_test_api.save_studio_brief_template(uuid,jsonb,bigint,text) to authenticated;
grant execute on function brisk_test_api.create_project_from_template(uuid,uuid,uuid,text,bigint,text) to authenticated;
grant execute on function brisk_test_api.read_project_initial_snapshot(uuid) to authenticated;
grant execute on function brisk_test_api.read_brief_draft(uuid) to authenticated;
grant execute on function brisk_test_api.save_brief_draft(uuid,jsonb,bigint,text) to authenticated;
