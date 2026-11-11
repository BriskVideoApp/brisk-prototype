-- LOCAL PREPARATION ONLY. Hosted migration-history reconciliation and independent
-- security/privacy review are required before any hosted application.
-- Sharing names existing active project collaborators; it never invites anyone.
create table brisk.brief_collaborators (
 project_id uuid not null references brisk.projects(id),
 membership_id uuid not null references brisk.project_memberships(id),
 first_revision integer not null check(first_revision > 0),
 shared_by uuid not null references auth.users(id),
 shared_at timestamptz not null default now(),
 primary key(project_id,membership_id)
);
create table brisk.brief_handoffs (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references brisk.projects(id),
 revision_id uuid not null,
 recipient text not null check(recipient in ('studio','client')),
 release_id uuid references brisk.client_releases(id),
 actor_id uuid not null references auth.users(id),
 project_revision bigint not null,
 foreign key(revision_id,project_id) references brisk.brief_revisions(id,project_id)
);
create trigger brief_handoffs_immutable before update or delete on brisk.brief_handoffs
 for each row execute function brisk_private.reject_mutation();

-- Preserve assigned Freelancer read/save authority inside their Studio's private
-- preparation. Assignment is required; this adds no sharing or release power.
create function brisk_private.is_assigned_brief_freelancer(p_project_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,brisk
as $$ select exists(select 1 from brisk.project_memberships pm
 join brisk.projects p on p.id=pm.project_id and p.studio_id=pm.studio_id
 join brisk.studio_memberships sm on sm.studio_id=p.studio_id and sm.user_id=pm.user_id
 where p.id=p_project_id and pm.user_id=brisk_private.current_user_id()
 and pm.access_level='studio_freelancer' and pm.revoked_at is null
 and sm.access_level='studio_freelancer' and sm.state='active' and sm.revoked_at is null) $$;

create function brisk_private.can_work_brief(p_project_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,brisk
as $$ select exists(select 1 from brisk.projects p where p.id=p_project_id and
 (brisk_private.is_studio_staff(p.studio_id) or brisk_private.is_assigned_brief_freelancer(p.id) or
  (brisk_private.has_project_access(p.id) and exists(select 1 from brisk.brief_collaborators c
   join brisk.project_memberships m on m.id=c.membership_id and m.project_id=c.project_id
   where c.project_id=p.id and m.user_id=brisk_private.current_user_id() and m.revoked_at is null)))) $$;
create function brisk_private.can_read_brief_revision(p_project_id uuid,p_number integer)
returns boolean language sql stable security definer set search_path=pg_catalog,brisk
as $$ select exists(select 1 from brisk.projects p where p.id=p_project_id and
 (brisk_private.is_studio_staff(p.studio_id) or brisk_private.is_assigned_brief_freelancer(p.id) or
  (brisk_private.can_work_brief(p.id) and exists(select 1 from brisk.brief_collaborators c
   join brisk.project_memberships m on m.id=c.membership_id and m.project_id=c.project_id
   where c.project_id=p.id and m.user_id=brisk_private.current_user_id() and m.revoked_at is null
    and p_number>=c.first_revision)))) $$;
alter table brisk.brief_collaborators enable row level security;
alter table brisk.brief_handoffs enable row level security;
revoke all on brisk.brief_collaborators,brisk.brief_handoffs from public,anon,authenticated,service_role;
-- No direct client enumeration of collaborator records or handoff history.
drop policy briefs_select on brisk.briefs;
create policy briefs_select on brisk.briefs for select to authenticated using(brisk_private.can_work_brief(project_id));
drop policy brief_revisions_select on brisk.brief_revisions;
create policy brief_revisions_select on brisk.brief_revisions for select to authenticated
 using(brisk_private.can_read_brief_revision(project_id,revision_number));

create function brisk_private.check_brief_base(p_project_id uuid,p_expected uuid)
returns uuid language plpgsql volatile security definer set search_path=pg_catalog,brisk
as $$ declare v_head uuid; begin
 select id into v_head from brisk.brief_revisions where project_id=p_project_id order by revision_number desc limit 1;
 if v_head is distinct from p_expected then raise exception 'Brief base changed' using errcode='40001'; end if;
 return v_head;
end $$;

create function brisk_test_api.read_project_access(p_project_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,brisk
as $$ select jsonb_build_object('project_id',p.id,'studio_id',p.studio_id,'client_company_id',p.client_company_id,
 'user_id',brisk_private.current_user_id(),'name',p.name,'project_code',p.project_code,
 'side',case when brisk_private.is_studio_staff(p.studio_id) then 'studio' when brisk_private.is_assigned_brief_freelancer(p.id) then 'freelancer' else 'client' end)
 from brisk.projects p where p.id=p_project_id and brisk_private.can_work_brief(p.id)
 -- Staff, assigned Freelancers and the two explicitly shared Client roles.
 and (brisk_private.is_studio_staff(p.studio_id) or brisk_private.is_assigned_brief_freelancer(p.id) or brisk_private.is_project_client(p.id)) $$;

create or replace function brisk_api.read_brief_draft(p_project_id uuid)
returns jsonb language sql stable security invoker set search_path=pg_catalog,brisk
as $$ select jsonb_build_object('project_id',p.id,'project_revision',p.revision,
 'brief',(select jsonb_build_object('revision_id',r.id,'revision_number',r.revision_number,
 'schema_version',r.schema_version,'content',r.content) from brisk.brief_revisions r
 where r.project_id=p.id order by r.revision_number desc limit 1))
 from brisk.projects p where p.id=p_project_id and brisk_private.can_work_brief(p.id) $$;

-- Old four-argument saves and raw append commands cannot bypass the Brief base.
revoke execute on function brisk_test_api.save_brief_draft(uuid,jsonb,bigint,text) from authenticated;
revoke execute on function brisk_api.save_brief_draft(uuid,jsonb,bigint,text) from authenticated;
revoke execute on function brisk_api.append_brief_revision(uuid,integer,jsonb,bigint,text) from authenticated;
create function brisk_test_api.save_brief_draft(p_project_id uuid,p_content jsonb,
 p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_idempotency_key text)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,brisk
as $$ declare v_project brisk.projects%rowtype; v_op record; v_result jsonb; begin
 if not brisk_private.can_work_brief(p_project_id) then raise exception 'Brief access required' using errcode='42501'; end if;
 select * into v_project from brisk.projects where id=p_project_id;
 select * into v_op from brisk_private.claim_operation(v_project.studio_id,'brief.working.save',p_idempotency_key,
 jsonb_build_object('project',p_project_id,'content',p_content,'project_revision',p_expected_project_revision,'brief_base',p_expected_brief_revision_id));
 if v_op.replayed then return v_op.prior_result; end if;
 perform brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
 if not brisk_private.can_work_brief(p_project_id) then raise exception 'Brief access required' using errcode='42501'; end if;
 perform brisk_private.check_brief_base(p_project_id,p_expected_brief_revision_id);
 -- No hidden/internal note fields may enter the shared content envelope.
 if (p_content - 'logline' - 'fields') <> '{}'::jsonb then raise exception 'Unsupported Brief content' using errcode='23514'; end if;
 if exists(select 1 from jsonb_each(p_content->'fields') f where
  (f.value - 'id' - 'label' - 'value' - 'required' - 'confidence' - 'source') <> '{}'::jsonb) then
  raise exception 'Unsupported Brief field' using errcode='23514'; end if;
 -- Retain the existing strict schema, deliverable/deadline checks and append audit.
 v_result:=brisk_api.save_brief_draft(p_project_id,p_content,p_expected_project_revision,p_idempotency_key);
 return brisk_private.complete_operation(v_op.operation_id,v_result);
end $$;

create function brisk_test_api.share_brief(p_project_id uuid,p_user_id uuid,
 p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_idempotency_key text)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,brisk
as $$ declare v_project brisk.projects%rowtype; v_op record; v_member uuid; v_number integer; v_revision bigint; begin
 select * into v_project from brisk.projects where id=p_project_id;
 if not brisk_private.is_studio_staff(v_project.studio_id) then raise exception 'Studio Staff required' using errcode='42501'; end if;
 -- Must name an existing, active Client collaborator in this exact project/company.
 select m.id into v_member from brisk.project_memberships m where m.project_id=p_project_id
 and m.user_id=p_user_id and m.revoked_at is null and brisk_private.is_project_client(p_project_id,p_user_id);
 if v_member is null then raise exception 'Active named Client required' using errcode='42501'; end if;
 select * into v_op from brisk_private.claim_operation(v_project.studio_id,'brief.working.share',p_idempotency_key,
 jsonb_build_object('project',p_project_id,'user',p_user_id,'project_revision',p_expected_project_revision,'brief_base',p_expected_brief_revision_id));
 if v_op.replayed then return v_op.prior_result; end if;
 perform brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
 if not brisk_private.is_studio_staff(v_project.studio_id) or not brisk_private.is_project_client(p_project_id,p_user_id)
 then raise exception 'Active sharing access required' using errcode='42501'; end if;
 perform brisk_private.check_brief_base(p_project_id,p_expected_brief_revision_id);
 if exists(select 1 from brisk.brief_revisions r where r.id=p_expected_brief_revision_id and
  ((r.content - 'logline' - 'fields') <> '{}'::jsonb or exists(select 1 from jsonb_each(r.content->'fields') f
   where (f.value - 'id' - 'label' - 'value' - 'required' - 'confidence' - 'source') <> '{}'::jsonb)))
 then raise exception 'Unsupported private fields must be removed before sharing' using errcode='23514'; end if;
 select revision_number into v_number from brisk.brief_revisions where id=p_expected_brief_revision_id;
 if v_number is null then raise exception 'Save a Brief before sharing' using errcode='23514'; end if;
 insert into brisk.brief_collaborators(project_id,membership_id,first_revision,shared_by)
 values(p_project_id,v_member,v_number,brisk_private.current_user_id()) on conflict do nothing;
 v_revision:=brisk_private.advance_project_revision(p_project_id);
 perform brisk_private.write_audit(v_project.studio_id,p_project_id,brisk_private.current_user_id(),'brief.shared','project',p_project_id,jsonb_build_object('user_id',p_user_id));
 return brisk_private.complete_operation(v_op.operation_id,jsonb_build_object('project_revision',v_revision));
end $$;

create function brisk_test_api.read_brief_workflow(p_project_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,brisk
as $$ select jsonb_build_object('shared',exists(select 1 from brisk.brief_collaborators c
 join brisk.project_memberships m on m.id=c.membership_id where c.project_id=p.id and m.revoked_at is null
 and brisk_private.is_project_client(p.id,m.user_id)),
 'handoff',(select jsonb_build_object('id',h.id,'revision_id',h.revision_id,'recipient',h.recipient)
 from brisk.brief_handoffs h where h.project_id=p.id order by h.project_revision desc limit 1),
 'approved_revision_id',(select t.brief_revision_id from brisk.approvals a join brisk.approval_targets t on t.id=a.target_id
 join brisk.client_releases ar on ar.id=a.release_id and ar.target_id=a.target_id
 where a.project_id=p.id and t.kind='brief_revision' and a.revoked_at is null and ar.revoked_at is null
 order by a.approved_at desc limit 1))
 from brisk.projects p where p.id=p_project_id and brisk_private.can_work_brief(p.id) $$;

create function brisk_test_api.transition_brief(p_project_id uuid,p_action text,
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
 if not exists(select 1 from brisk.brief_collaborators c join brisk.project_memberships m on m.id=c.membership_id
 where c.project_id=p_project_id and m.revoked_at is null and brisk_private.is_project_client(p_project_id,m.user_id))
 then raise exception 'Explicit sharing required' using errcode='42501'; end if;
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
create or replace function brisk_api.release_to_client(
  p_project_id uuid,p_target_kind brisk.approval_target_kind,p_target_id uuid,p_expected_project_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,brisk,brisk_private,brisk_api
as $$
declare v_project brisk.projects%rowtype; v_operation record; v_release uuid; v_revision bigint; v_result jsonb;
begin
  if p_target_kind='brief_revision' then raise exception 'Use the shared Brief workflow' using errcode='42501'; end if;
  select * into v_project from brisk.projects where id=p_project_id;
  if not found then raise exception 'Project not found' using errcode='P0002'; end if;
  if not brisk_private.is_studio_staff(v_project.studio_id) then raise exception 'Studio Staff access required to release work' using errcode='42501'; end if;
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode='22023'; end if;
  select * into v_operation from brisk_private.claim_operation(v_project.studio_id,'client_release.create',p_idempotency_key,
    jsonb_build_object('project_id',p_project_id,'target_kind',p_target_kind,'target_id',p_target_id,'expected_revision',p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  perform brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
  v_release:=brisk_api.release_to_client(p_project_id,p_target_kind,p_target_id);
  v_revision:=brisk_private.advance_project_revision(p_project_id);
  v_result:=jsonb_build_object('release_id',v_release,'project_revision',v_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

create or replace function brisk_api.approve_release(
  p_release_id uuid,p_expected_project_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,brisk,brisk_private,brisk_api
as $$
declare v_release brisk.client_releases%rowtype; v_operation record; v_approval uuid; v_revision bigint; v_result jsonb;
begin
  if exists(select 1 from brisk.client_releases r join brisk.approval_targets t on t.id=r.target_id where r.id=p_release_id and t.kind='brief_revision') then raise exception 'Use exact-revision Brief approval' using errcode='42501'; end if;
  select * into v_release from brisk.client_releases where id=p_release_id;
  if not found then raise exception 'Release not found' using errcode='P0002'; end if;
  if v_release.revoked_at is not null or not brisk_private.is_project_client(v_release.project_id) then
    raise exception 'Released project client access required' using errcode='42501';
  end if;
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode='22023'; end if;
  select * into v_operation from brisk_private.claim_operation(v_release.studio_id,'client_release.approve',p_idempotency_key,
    jsonb_build_object('release_id',p_release_id,'expected_revision',p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  perform brisk_private.lock_project_revision(v_release.project_id,p_expected_project_revision);
  v_approval:=brisk_api.approve_release(p_release_id);
  v_revision:=brisk_private.advance_project_revision(v_release.project_id);
  v_result:=jsonb_build_object('approval_id',v_approval,'project_revision',v_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;

revoke all on function brisk_private.can_work_brief(uuid) from public,anon,authenticated,service_role;
grant execute on function brisk_private.can_work_brief(uuid) to authenticated;
revoke all on function brisk_private.can_read_brief_revision(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function brisk_private.can_read_brief_revision(uuid,integer) to authenticated;
revoke all on function brisk_private.check_brief_base(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function brisk_test_api.read_project_access(uuid) from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.read_project_access(uuid) to authenticated;
revoke all on function brisk_test_api.save_brief_draft(uuid,jsonb,bigint,uuid,text) from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.save_brief_draft(uuid,jsonb,bigint,uuid,text) to authenticated;
revoke all on function brisk_test_api.share_brief(uuid,uuid,bigint,uuid,text) from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.share_brief(uuid,uuid,bigint,uuid,text) to authenticated;
revoke all on function brisk_test_api.read_brief_workflow(uuid) from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.read_brief_workflow(uuid) to authenticated;
revoke all on function brisk_test_api.transition_brief(uuid,text,bigint,uuid,text) from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.transition_brief(uuid,text,bigint,uuid,text) to authenticated;

-- Internal Brief notes are Staff-only. Non-internal comments still require the
-- existing comment policy AND visibility of this exact Brief revision.
create policy brief_comments_boundary on brisk.project_comments as restrictive for select to authenticated
 using(target_kind <> 'brief_revision' or
  (brisk_private.is_studio_staff(studio_id) or (visibility='client_shared' and exists(
   select 1 from brisk.brief_revisions r where r.id=brief_revision_id and r.project_id=project_comments.project_id))));
revoke all on function brisk_private.is_assigned_brief_freelancer(uuid) from public,anon,authenticated,service_role;
grant execute on function brisk_private.is_assigned_brief_freelancer(uuid) to authenticated;

create or replace function brisk_api.add_project_comment(
  p_project_id uuid,p_target_kind brisk.approval_target_kind,p_target_id uuid,
  p_visibility brisk.comment_visibility,p_body text,p_expected_project_revision bigint,p_idempotency_key text
) returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,brisk,brisk_private
as $$
declare v_actor uuid:=brisk_private.current_user_id(); v_project brisk.projects%rowtype; v_operation record;
  v_comment uuid; v_project_revision bigint; v_result jsonb;
begin
  if p_expected_project_revision is null then raise exception 'Expected project revision is required' using errcode='22023'; end if;
  select * into v_project from brisk.projects where id=p_project_id;
  if not found then raise exception 'Project not found' using errcode='P0002'; end if;
  if not brisk_private.has_project_access(p_project_id,v_actor) then raise exception 'Project access required' using errcode='42501'; end if;
  if p_target_kind='brief_revision' and (not brisk_private.can_work_brief(p_project_id)
    or (p_visibility='studio_internal' and not brisk_private.is_studio_staff(v_project.studio_id))) then
    raise exception 'Brief comment access required' using errcode='42501'; end if;
  if p_visibility='studio_internal' and brisk_private.is_project_client(p_project_id,v_actor) then raise exception 'Clients cannot create Studio-internal comments' using errcode='42501'; end if;
  if p_visibility='client_shared' then
    if brisk_private.is_project_client(p_project_id,v_actor) then
      if not brisk_private.can_read_comment_target(p_project_id,p_target_kind,p_target_id,v_actor) then
        raise exception 'Comment target is not visible to the Client' using errcode='42501';
      end if;
    elsif not brisk_private.comment_target_is_released(p_project_id,p_target_kind,p_target_id) then
      raise exception 'Client-shared comments require an active Client release' using errcode='42501';
    end if;
  end if;
  select * into v_operation from brisk_private.claim_operation(v_project.studio_id,'project.comment.add',p_idempotency_key,
    jsonb_build_object('project_id',p_project_id,'target_kind',p_target_kind,'target_id',p_target_id,'visibility',p_visibility,'body',trim(p_body),'expected_revision',p_expected_project_revision));
  if v_operation.replayed then return v_operation.prior_result; end if;
  v_project:=brisk_private.lock_project_revision(p_project_id,p_expected_project_revision);
  if not brisk_private.has_project_access(p_project_id,v_actor) then raise exception 'Project access required' using errcode='42501'; end if;
  if p_target_kind='brief_revision' and (not brisk_private.can_work_brief(p_project_id)
    or (p_visibility='studio_internal' and not brisk_private.is_studio_staff(v_project.studio_id))) then
    raise exception 'Brief comment access required' using errcode='42501'; end if;
  if p_visibility='studio_internal' and brisk_private.is_project_client(p_project_id,v_actor) then raise exception 'Clients cannot create Studio-internal comments' using errcode='42501'; end if;
  if p_visibility='client_shared' then
    if brisk_private.is_project_client(p_project_id,v_actor) then
      if not brisk_private.can_read_comment_target(p_project_id,p_target_kind,p_target_id,v_actor) then raise exception 'Comment target is not visible to the Client' using errcode='42501'; end if;
    elsif not brisk_private.comment_target_is_released(p_project_id,p_target_kind,p_target_id) then raise exception 'Client-shared comments require an active Client release' using errcode='42501'; end if;
  end if;
  insert into brisk.project_comments(project_id,author_id,visibility,body,target_kind,brief_revision_id,script_revision_id,media_version_id)
    values(p_project_id,v_actor,p_visibility,trim(p_body),p_target_kind,
      case when p_target_kind='brief_revision' then p_target_id end,
      case when p_target_kind='script_revision' then p_target_id end,
      case when p_target_kind='media_version' then p_target_id end)
    returning id into v_comment;
  v_project_revision:=brisk_private.advance_project_revision(p_project_id);
  perform brisk_private.write_audit(v_project.studio_id,p_project_id,v_actor,'project_comment.created','project_comment',v_comment,jsonb_build_object('visibility',p_visibility,'target_kind',p_target_kind,'target_id',p_target_id));
  v_result:=jsonb_build_object('comment_id',v_comment,'project_revision',v_project_revision);
  return brisk_private.complete_operation(v_operation.operation_id,v_result);
end
$$;
