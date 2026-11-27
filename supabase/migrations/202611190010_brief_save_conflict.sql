-- Brief save only: keep shared helpers and other command contracts unchanged.
-- CREATE OR REPLACE retains this existing function's owner and EXECUTE grants.
-- Do not catch serialization_failure: genuine database failures retain their code.
create or replace function brisk_test_api.save_brief_draft(p_project_id uuid,p_content jsonb,
 p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_idempotency_key text)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,brisk
as $$ declare v_project brisk.projects%rowtype; v_op record; v_result jsonb; v_head uuid; begin
 if not brisk_private.can_work_brief(p_project_id) then raise exception 'Brief access required' using errcode='42501'; end if;
 select * into v_project from brisk.projects where id=p_project_id;
 select * into v_op from brisk_private.claim_operation(v_project.studio_id,'brief.working.save',p_idempotency_key,
 jsonb_build_object('project',p_project_id,'content',p_content,'project_revision',p_expected_project_revision,'brief_base',p_expected_brief_revision_id));
 if v_op.replayed then return v_op.prior_result; end if;
 -- Keep the project row locked until this transaction ends. Intentional stale
 -- input is an HTTP conflict, not a retryable PostgreSQL serialization failure.
 select * into v_project from brisk.projects where id=p_project_id for update;
 if not found then raise exception 'Project not found' using errcode='P0002'; end if;
 if p_expected_project_revision is null or v_project.revision<>p_expected_project_revision then
  raise exception 'Stale project revision: expected %, current %',p_expected_project_revision,v_project.revision using errcode='PT409';
 end if;
 if not brisk_private.can_work_brief(p_project_id) then raise exception 'Brief access required' using errcode='42501'; end if;
 select id into v_head from brisk.brief_revisions where project_id=p_project_id order by revision_number desc limit 1;
 if v_head is distinct from p_expected_brief_revision_id then
  raise exception 'Brief base changed' using errcode='PT409';
 end if;
 -- No hidden/internal note fields may enter the shared content envelope.
 if (p_content - 'logline' - 'fields') <> '{}'::jsonb then raise exception 'Unsupported Brief content' using errcode='23514'; end if;
 if exists(select 1 from jsonb_each(p_content->'fields') f where
  (f.value - 'id' - 'label' - 'value' - 'required' - 'confidence' - 'source') <> '{}'::jsonb) then
  raise exception 'Unsupported Brief field' using errcode='23514'; end if;
 -- Retain the existing strict schema, deliverable/deadline checks and append audit.
 v_result:=brisk_api.save_brief_draft(p_project_id,p_content,p_expected_project_revision,p_idempotency_key);
 return brisk_private.complete_operation(v_op.operation_id,v_result);
end $$;
