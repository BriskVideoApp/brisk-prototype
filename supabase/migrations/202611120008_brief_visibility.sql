-- LOCAL ONLY. Requires separate approval with the compatible screen before hosted use.
-- New Briefs are visible to all active project Clients. Preserve historical
-- private preparation during upgrade; Staff can explicitly share it afterwards.
create table brisk.brief_visibility (
 project_id uuid primary key references brisk.projects(id),
 is_private boolean not null default false,
 first_client_revision integer not null default 1 check(first_client_revision > 0)
);
alter table brisk.brief_visibility enable row level security;
revoke all on brisk.brief_visibility from public,anon,authenticated,service_role;
insert into brisk.brief_visibility(project_id,is_private,first_client_revision)
select p.id,not exists(select 1 from brisk.brief_collaborators c
 join brisk.project_memberships m on m.id=c.membership_id and m.project_id=c.project_id
 where c.project_id=p.id and m.revoked_at is null and brisk_private.is_project_client(p.id,m.user_id)),
 coalesce((select max(r.revision_number) from brisk.brief_revisions r where r.project_id=p.id),1)
from brisk.projects p;

create function brisk_private.brief_visible_to_clients(p_project_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,brisk
as $$ select not coalesce((select is_private from brisk.brief_visibility where project_id=p_project_id),false) $$;
revoke all on function brisk_private.brief_visible_to_clients(uuid) from public,anon,authenticated,service_role;

create or replace function brisk_private.can_work_brief(p_project_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,brisk
as $$ select exists(select 1 from brisk.projects p where p.id=p_project_id and
 (brisk_private.is_studio_staff(p.studio_id) or brisk_private.is_assigned_brief_freelancer(p.id) or
  (brisk_private.is_project_client(p.id) and brisk_private.brief_visible_to_clients(p.id)))) $$;

create or replace function brisk_private.can_read_brief_revision(p_project_id uuid,p_number integer)
returns boolean language sql stable security definer set search_path=pg_catalog,brisk
as $$ select exists(select 1 from brisk.projects p where p.id=p_project_id and
 (brisk_private.is_studio_staff(p.studio_id) or brisk_private.is_assigned_brief_freelancer(p.id) or
  (brisk_private.is_project_client(p.id) and brisk_private.brief_visible_to_clients(p.id)
   and p_number>=coalesce((select first_client_revision from brisk.brief_visibility where project_id=p.id),1)))) $$;

-- All changes share the existing project lock, expected revision and retry receipt.
create function brisk_private.change_brief_visibility(p_project_id uuid,p_private boolean,
 p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_idempotency_key text)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,brisk
as $$ declare v_project brisk.projects%rowtype; v_op record; v_number integer; v_revision bigint; begin
 select * into v_project from brisk.projects where id=p_project_id;
 if not brisk_private.is_studio_staff(v_project.studio_id) then raise exception 'Studio Staff required' using errcode='42501'; end if;
 if p_private is null then raise exception 'Visibility required' using errcode='22023'; end if;
 select * into v_op from brisk_private.claim_operation(v_project.studio_id,'brief.visibility',p_idempotency_key,
 jsonb_build_object('project',p_project_id,'private',p_private,'project_revision',p_expected_project_revision,'brief_base',p_expected_brief_revision_id));
 if v_op.replayed then return v_op.prior_result; end if;
 perform brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
 if not brisk_private.is_studio_staff(v_project.studio_id) then raise exception 'Studio Staff required' using errcode='42501'; end if;
 perform brisk_private.check_brief_base(p_project_id,p_expected_brief_revision_id);
 if not p_private and exists(select 1 from brisk.brief_revisions r where r.id=p_expected_brief_revision_id and
  ((r.content - 'logline' - 'fields') <> '{}'::jsonb or exists(select 1 from jsonb_each(r.content->'fields') f
   where (f.value - 'id' - 'label' - 'value' - 'required' - 'confidence' - 'source') <> '{}'::jsonb)))
 then raise exception 'Unsupported private fields must be removed before sharing' using errcode='23514'; end if;
 select revision_number into v_number from brisk.brief_revisions where id=p_expected_brief_revision_id;
 -- Sharing publishes the saved head, not intermediate private drafts/history.
 insert into brisk.brief_visibility(project_id,is_private,first_client_revision)
 values(p_project_id,p_private,coalesce(v_number,1))
 on conflict(project_id) do update set is_private=excluded.is_private,
 first_client_revision=case when brisk.brief_visibility.is_private and not excluded.is_private
 then excluded.first_client_revision else brisk.brief_visibility.first_client_revision end;
 v_revision:=brisk_private.advance_project_revision(p_project_id);
 perform brisk_private.write_audit(v_project.studio_id,p_project_id,brisk_private.current_user_id(),
 case when p_private then 'brief.made_private' else 'brief.shared' end,'project',p_project_id,
 jsonb_build_object('audience',case when p_private then 'studio' else 'project_clients' end));
 return brisk_private.complete_operation(v_op.operation_id,jsonb_build_object('project_revision',v_revision));
end $$;
revoke all on function brisk_private.change_brief_visibility(uuid,boolean,bigint,uuid,text) from public,anon,authenticated,service_role;
-- Retain historical definition but remove the superseded selected-person command.
revoke execute on function brisk_test_api.share_brief(uuid,uuid,bigint,uuid,text) from authenticated;
create function brisk_test_api.share_brief(p_project_id uuid,p_expected_project_revision bigint,
 p_expected_brief_revision_id uuid,p_idempotency_key text)
returns jsonb language sql volatile security definer set search_path=pg_catalog
as $$ select brisk_private.change_brief_visibility(p_project_id,false,p_expected_project_revision,p_expected_brief_revision_id,p_idempotency_key) $$;
create function brisk_test_api.make_brief_private(p_project_id uuid,p_expected_project_revision bigint,
 p_expected_brief_revision_id uuid,p_idempotency_key text)
returns jsonb language sql volatile security definer set search_path=pg_catalog
as $$ select brisk_private.change_brief_visibility(p_project_id,true,p_expected_project_revision,p_expected_brief_revision_id,p_idempotency_key) $$;
revoke all on function brisk_test_api.share_brief(uuid,bigint,uuid,text),brisk_test_api.make_brief_private(uuid,bigint,uuid,text) from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.share_brief(uuid,bigint,uuid,text),brisk_test_api.make_brief_private(uuid,bigint,uuid,text) to authenticated;

create or replace function brisk_test_api.read_brief_workflow(p_project_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,brisk
as $$ select jsonb_build_object('shared',brisk_private.brief_visible_to_clients(p.id),
 'handoff',(select jsonb_build_object('id',h.id,'revision_id',h.revision_id,'recipient',h.recipient)
 from brisk.brief_handoffs h where h.project_id=p.id order by h.project_revision desc limit 1),
 'approved_revision_id',(select t.brief_revision_id from brisk.approvals a join brisk.approval_targets t on t.id=a.target_id
 join brisk.client_releases ar on ar.id=a.release_id and ar.target_id=a.target_id
 where a.project_id=p.id and t.kind='brief_revision' and a.revoked_at is null and ar.revoked_at is null
 order by a.approved_at desc limit 1))
 from brisk.projects p where p.id=p_project_id and brisk_private.can_work_brief(p.id) $$;

create or replace function brisk_test_api.transition_brief(p_project_id uuid,p_action text,
 p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_idempotency_key text)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,brisk
as $$ declare v_project brisk.projects%rowtype; v_op record; v_handoff brisk.brief_handoffs%rowtype;
 v_staff boolean; v_release uuid; v_id uuid; v_revision bigint; begin
 if p_action not in ('send','approve') or p_action is null then raise exception 'Unsupported action' using errcode='22023'; end if;
 if not brisk_private.can_work_brief(p_project_id) then raise exception 'Brief access required' using errcode='42501'; end if;
 select * into v_project from brisk.projects where id=p_project_id;
 v_staff:=brisk_private.is_studio_staff(v_project.studio_id);
 if not v_staff and not brisk_private.is_project_client(p_project_id) then raise exception 'Client access required' using errcode='42501'; end if;
 if p_action='approve' and v_staff then raise exception 'Client approval required' using errcode='42501'; end if;
 select * into v_op from brisk_private.claim_operation(v_project.studio_id,'brief.working.'||p_action,p_idempotency_key,
 jsonb_build_object('project',p_project_id,'project_revision',p_expected_project_revision,'brief_base',p_expected_brief_revision_id));
 if v_op.replayed then return v_op.prior_result; end if;
 perform brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
 if not brisk_private.can_work_brief(p_project_id) then raise exception 'Brief access required' using errcode='42501'; end if;
 -- Membership may change while waiting for the aggregate lock. Read/save
 -- authority is insufficient for Send/approval (assigned Freelancers retain it).
 v_staff:=brisk_private.is_studio_staff(v_project.studio_id);
 if not v_staff and not brisk_private.is_project_client(p_project_id) then
  raise exception 'Current handoff access required' using errcode='42501'; end if;
 if p_action='approve' and v_staff then raise exception 'Client approval required' using errcode='42501'; end if;
 perform brisk_private.check_brief_base(p_project_id,p_expected_brief_revision_id);
 if p_expected_brief_revision_id is null then raise exception 'Saved Brief required' using errcode='23514'; end if;
 if not brisk_private.brief_visible_to_clients(p_project_id) then
  raise exception 'Share the private Brief before sending' using errcode='42501'; end if;
 if not exists(select 1 from brisk.project_memberships m where m.project_id=p_project_id
  and m.revoked_at is null and brisk_private.is_project_client(p_project_id,m.user_id)) then
  raise exception 'Active project Client required' using errcode='42501'; end if;
 select * into v_handoff from brisk.brief_handoffs where project_id=p_project_id order by project_revision desc limit 1;
 if p_action='approve' then
  if v_handoff.recipient is distinct from 'client' or v_handoff.revision_id is distinct from p_expected_brief_revision_id
  then raise exception 'Send this exact revision for approval first' using errcode='40001'; end if;
  -- The same immutable revision may be handed back and re-sent. An existing
  -- effective approval by this actor still targets exactly this release/revision.
  select a.id into v_id from brisk.approvals a join brisk.client_releases r on r.id=a.release_id
   where a.release_id=v_handoff.release_id and a.approved_by=brisk_private.current_user_id()
   and a.revoked_at is null and r.revoked_at is null;
  if v_id is null then v_id:=brisk_api.approve_release(v_handoff.release_id); end if;
 else
  if v_staff then
   -- Project row lock serializes handoffs and the revision-aware revoke command.
   select r.id into v_release from brisk.client_releases r join brisk.approval_targets t on t.id=r.target_id
    where r.project_id=p_project_id and t.project_id=p_project_id and t.kind='brief_revision'
     and t.brief_revision_id=p_expected_brief_revision_id and r.revoked_at is null;
   if v_release is null then v_release:=brisk_api.release_to_client(p_project_id,'brief_revision',p_expected_brief_revision_id); end if;
  end if;
 end if;
 v_revision:=brisk_private.advance_project_revision(p_project_id);
 if p_action='send' then
  insert into brisk.brief_handoffs(project_id,revision_id,recipient,release_id,actor_id,project_revision)
  values(p_project_id,p_expected_brief_revision_id,case when v_staff then 'client' else 'studio' end,v_release,brisk_private.current_user_id(),v_revision)
  returning id into v_id;
 end if;
 perform brisk_private.write_audit(v_project.studio_id,p_project_id,brisk_private.current_user_id(),'brief.'||p_action,'brief_revision',p_expected_brief_revision_id,jsonb_build_object('event_id',v_id));
 return brisk_private.complete_operation(v_op.operation_id,jsonb_build_object('event_id',v_id,'project_revision',v_revision));
end $$;
