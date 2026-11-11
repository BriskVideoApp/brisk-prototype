\set ON_ERROR_STOP on

create schema test;
create or replace function test.assert_true(p_value boolean, p_message text)
returns void language plpgsql as $$
begin
  if p_value is not true then
    raise exception 'assertion failed: %', p_message;
  end if;
end
$$;

create or replace function test.expect_error(p_sql text, p_sqlstate text, p_message text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate = p_sqlstate then return; end if;
    raise exception 'assertion failed: %, expected SQLSTATE %, got % (%)', p_message, p_sqlstate, sqlstate, sqlerrm;
  end;
  raise exception 'assertion failed: %, statement unexpectedly succeeded', p_message;
end
$$;

-- Catch accidental reliance on public.digest or an extension search path.
select test.assert_true(to_regprocedure('public.digest(text,text)') is null,
  'compatibility fixture must not provide public.digest');
select test.assert_true((select n.nspname = 'extensions' from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pgcrypto'),
  'compatibility fixture must install pgcrypto in extensions');
select test.assert_true(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to('abc','UTF8')), 'hex')
  = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  'built-in SHA-256 known-answer mismatch');
select test.assert_true(pg_catalog.sha256(pg_catalog.convert_to('Synthetic café \\ token','UTF8'))
  = extensions.digest('Synthetic café \\ token', 'sha256'),
  'UTF8 and backslash payload hashes must match existing pgcrypto digests');

create or replace function test.valid_brief_content(p_title text)
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'logline', p_title,
    'fields', (
      select jsonb_object_agg(field_id, jsonb_build_object(
        'id', field_id, 'label', field_id, 'value', '', 'confidence', 'missing', 'source', 'missing', 'required', false
      ))
      from unnest(array[
        'workingTitle','videoType','platform','description','purpose','audience','feeling','referenceVideos',
        'brandKit','liveFootage','voiceover','callToAction','deliverables','deadline'
      ]) field_id
    )
  )
$$;

create or replace function test.valid_script_content(p_words text)
returns jsonb language sql immutable as $$
  select jsonb_build_object('rows', jsonb_build_array(jsonb_build_object(
    'id','row-1','words',p_words,'visuals','','durationSeconds',0,'elementType','action','media',jsonb_build_array()
  )))
$$;

grant usage on schema test to authenticated;
grant execute on all functions in schema test to authenticated;

insert into auth.users(id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'admin-a@example.test', '{"display_name":"Admin A"}'),
  ('00000000-0000-0000-0000-000000000002', 'staff-a@example.test', '{"display_name":"Staff A"}'),
  ('00000000-0000-0000-0000-000000000003', 'freelancer-a@example.test', '{"display_name":"Freelancer A"}'),
  ('00000000-0000-0000-0000-000000000004', 'owner-a@example.test', '{"display_name":"Owner A"}'),
  ('00000000-0000-0000-0000-000000000005', 'user-a@example.test', '{"display_name":"User A"}'),
  ('00000000-0000-0000-0000-000000000006', 'admin-b@example.test', '{"display_name":"Admin B"}'),
  ('00000000-0000-0000-0000-000000000007', 'outsider@example.test', '{"display_name":"Outsider"}');

set role authenticated;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select (result ->> 'studio_id')::uuid as studio_a
from (select brisk_api.create_studio('Synthetic Studio A','create-studio-a-000001') result) created \gset
select (result ->> 'client_company_id')::uuid as client_a
from (select brisk_api.create_client_company(:'studio_a', 'Synthetic Client A', 'billing-a@example.test',1,'create-client-a-000001') result) created \gset
select (result ->> 'project_id')::uuid as project_a
from (select brisk_api.create_project(:'studio_a', :'client_a', 'Synthetic Project A', 'SYN-A', 2, 'project-a-create-0001') as result) created \gset
select test.expect_error(
  format(
    'select brisk_api.set_studio_membership_access(%L::uuid, %L::uuid, %L::brisk.access_level,3,%L)',
    :'studio_a', '00000000-0000-0000-0000-000000000001', 'studio_staff','demote-last-admin-0001'
  ),
  '23514',
  'the last Studio Admin must not be demoted'
);
select brisk_api.set_studio_membership_access(
  :'studio_a', '00000000-0000-0000-0000-000000000002', 'studio_staff',3,'add-staff-a-000000001'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000006', false);
select (result ->> 'studio_id')::uuid as studio_b
from (select brisk_api.create_studio('Synthetic Studio B','create-studio-b-000001') result) created \gset
select (result ->> 'client_company_id')::uuid as client_b
from (select brisk_api.create_client_company(:'studio_b', 'Synthetic Client B', null,1,'create-client-b-000001') result) created \gset
select (result ->> 'project_id')::uuid as project_b
from (select brisk_api.create_project(:'studio_b', :'client_b', 'Synthetic Project B', 'SYN-B', 2, 'project-b-create-0001') as result) created \gset

-- Studio Staff can create projects but cannot assign an elevated Studio role.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select (result ->> 'project_id')::uuid as project_a2
from (select brisk_api.create_project(:'studio_a', :'client_a', 'Synthetic Project A2', 'SYN-A2', 4, 'project-a2-create-0001') as result) created \gset
select test.expect_error(
  format(
    'select brisk_api.set_studio_membership_access(%L::uuid, %L::uuid, %L::brisk.access_level,5,%L)',
    :'studio_a', '00000000-0000-0000-0000-000000000007', 'studio_admin','staff-escalation-deny-1'
  ),
  '42501',
  'Studio Staff must not assign Studio Admin'
);
select test.expect_error(
  format(
    'select brisk_api.invite_project_member(%L::uuid, %L, %L::brisk.access_level, %L, 1, %L)',
    :'project_a', 'outsider@example.test', 'studio_staff', repeat('a', 64), 'forbidden-staff-role-0001'
  ),
  '42501',
  'project invitations must not assign elevated Studio access'
);

-- Staff invite the first Client Owner and a Freelancer.
select (result ->> 'invitation_id')::uuid as owner_invitation
from (select brisk_api.invite_project_member(:'project_a', 'owner-a@example.test', 'client_owner',
  encode(sha256(convert_to('synthetic-owner-token-000000000001', 'UTF8')), 'hex'), 1, 'invite-owner-00000001') as result) invited \gset
select (result ->> 'invitation_id')::uuid as freelancer_invitation
from (select brisk_api.invite_project_member(:'project_a', 'freelancer-a@example.test', 'studio_freelancer',
  encode(sha256(convert_to('synthetic-freelancer-token-0001', 'UTF8')), 'hex'), 2, 'invite-freelancer-0001') as result) invited \gset
select (result ->> 'invitation_id')::uuid as project_a2_user_invitation
from (select brisk_api.invite_project_member(:'project_a2', 'outsider@example.test', 'client_user',
  encode(sha256(convert_to('synthetic-a2-user-token-000001', 'UTF8')), 'hex'), 1, 'invite-a2-user-0000001') as result) invited \gset

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
select brisk_api.accept_project_invitation('synthetic-owner-token-000000000001', 3, 'accept-owner-00000001');

-- Client Owner manages its own company and invites a Client User, but not another Owner.
select brisk_api.update_client_company(:'client_a', 'Synthetic Client A Updated', 'accounts-a@example.test',1,'update-client-a-000001');
select (result ->> 'invitation_id')::uuid as user_invitation
from (select brisk_api.invite_project_member(:'project_a', 'user-a@example.test', 'client_user',
  encode(sha256(convert_to('synthetic-client-user-token-0001', 'UTF8')), 'hex'), 4, 'invite-client-user-001') as result) invited \gset
select test.expect_error(
  format(
    'select brisk_api.invite_project_member(%L::uuid, %L, %L::brisk.access_level, %L, 5, %L)',
    :'project_a', 'outsider@example.test', 'client_owner', repeat('b', 64), 'forbidden-owner-role-001'
  ),
  '42501',
  'Client Owner must not create another Client Owner through a project invitation'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', false);
select brisk_api.accept_project_invitation('synthetic-client-user-token-0001', 5, 'accept-client-user-001');
select test.expect_error(
  format(
    'select brisk_api.update_client_company(%L::uuid, %L, %L,2,%L)',
    :'client_a', 'Unauthorised name', 'unauthorised@example.test','client-user-update-deny'
  ),
  '42501',
  'Client User must not manage company details or billing'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
select brisk_api.accept_project_invitation('synthetic-freelancer-token-0001', 6, 'accept-freelancer-0001');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000007', false);
select brisk_api.accept_project_invitation('synthetic-a2-user-token-000001', 2, 'accept-a2-user-000001');

-- Company ownership never grants administration over an ungranted project.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
select test.assert_true((select count(*) = 0 from brisk.projects where id = :'project_a2'), 'Client Owner saw an ungranted company project');
select test.expect_error(
  format(
    'select brisk_api.invite_project_member(%L::uuid, %L, %L::brisk.access_level, %L, 3, %L)',
    :'project_a2', 'unseen-user@example.test', 'client_user', repeat('c', 64), 'unseen-project-invite-01'
  ),
  '42501',
  'Client Owner invited into an ungranted company project'
);
select test.expect_error(
  format(
    'select brisk_api.revoke_project_access(%L::uuid, %L::uuid,3,%L)',
    :'project_a2', '00000000-0000-0000-0000-000000000007','unseen-project-revoke-01'
  ),
  '42501',
  'Client Owner revoked access in an ungranted company project'
);

-- Every scoped access level can read its own Studio and Client company, but not another tenant.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
select test.assert_true((select count(*) = 1 from brisk.studios where id = :'studio_a'), 'Client Owner own Studio hidden');
select test.assert_true((select count(*) = 1 from brisk.client_companies where id = :'client_a'), 'Client Owner own company hidden');
select test.assert_true((select count(*) = 0 from brisk.studios where id = :'studio_b'), 'Client Owner saw another Studio');
select test.assert_true((select count(*) = 0 from brisk.client_companies where id = :'client_b'), 'Client Owner saw another Client company');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', false);
select test.assert_true((select count(*) = 1 from brisk.studios where id = :'studio_a'), 'Client User own Studio hidden');
select test.assert_true((select count(*) = 1 from brisk.client_companies where id = :'client_a'), 'Client User own company hidden');
select test.assert_true((select count(*) = 0 from brisk.studios where id = :'studio_b'), 'Client User saw another Studio');
select test.assert_true((select count(*) = 0 from brisk.client_companies where id = :'client_b'), 'Client User saw another Client company');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
select test.assert_true((select count(*) = 1 from brisk.studios where id = :'studio_a'), 'Freelancer own Studio hidden');
select test.assert_true((select count(*) = 1 from brisk.client_companies where id = :'client_a'), 'Freelancer assigned Client company hidden');
select test.assert_true((select count(*) = 0 from brisk.studios where id = :'studio_b'), 'Freelancer saw another Studio');
select test.assert_true((select count(*) = 0 from brisk.client_companies where id = :'client_b'), 'Freelancer saw another Client company');

-- Current PostgREST provides JWT claims as JSON; legacy individual settings remain compatible.
select set_config('request.jwt.claim.sub', '', false);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000004","role":"authenticated"}',
  false
);
select test.assert_true(
  brisk_private.current_user_id() = '00000000-0000-0000-0000-000000000004',
  'JSON claims subject was not resolved'
);
select test.assert_true((select count(*) = 1 from brisk.projects where id = :'project_a'), 'JSON claims subject lacked project access');
select set_config('request.jwt.claims', '', false);
select test.assert_true(brisk_private.current_user_id() is null, 'missing identity did not resolve to null');
select test.assert_true((select count(*) = 0 from brisk.projects where id = :'project_a'), 'missing identity retained project access');

-- Cross-tenant reads and writes are denied.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
select test.assert_true((select count(*) = 0 from brisk.projects where id = :'project_b'), 'cross-tenant project leaked');
select test.expect_error(
  format('select brisk_api.append_brief_revision(%L::uuid, 1, test.valid_brief_content(%L), 1, %L)', :'project_b', 'attack', 'cross-tenant-brief-001'),
  '42501',
  'cross-tenant Brief write must fail'
);

-- Direct table writes cannot bypass policy, audit or release APIs.
select test.expect_error(
  format(
    'insert into brisk.brief_revisions(brief_id, project_id, revision_number, content, created_by) values (%L::uuid, %L::uuid, 99, %L::jsonb, %L::uuid)',
    '00000000-0000-0000-0000-000000000099', :'project_a', '{}', '00000000-0000-0000-0000-000000000004'
  ),
  '42501',
  'authenticated direct revision insert must fail'
);
select test.expect_error(
  format(
    'insert into brisk.client_releases(project_id, target_id, released_by) values (%L::uuid, %L::uuid, %L::uuid)',
    :'project_a', '00000000-0000-0000-0000-000000000099', '00000000-0000-0000-0000-000000000004'
  ),
  '42501',
  'authenticated direct release insert must fail'
);

-- Staff create internal/shared comments and a freelancer-scoped project cost.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select (result ->> 'revision_id')::uuid as brief_rev_1
from (select brisk_api.append_brief_revision(:'project_a', 1, test.valid_brief_content('Brief revision one'), 7, 'brief-revision-one-001') as result) appended \gset
select (result ->> 'comment_id')::uuid as internal_comment
from (select brisk_api.add_project_comment(:'project_a', 'brief_revision', :'brief_rev_1', 'studio_internal', 'Synthetic internal note', 8, 'comment-internal-0001') as result) commented \gset
select test.expect_error(
  format(
    'select brisk_api.add_project_comment(%L::uuid,%L::brisk.approval_target_kind,%L::uuid,%L::brisk.comment_visibility,%L,9,%L)',
    :'project_a','brief_revision',:'brief_rev_1','client_shared','unreleased shared note','unreleased-shared-deny-1'
  ),
  '42501',
  'Staff created a Client-shared comment on an unreleased target'
);
select (result ->> 'project_cost_id')::uuid as project_cost
from (select brisk_api.record_project_cost(
  :'project_a', '00000000-0000-0000-0000-000000000003', 'Synthetic edit cost', 12500, 'aud',9,'project-cost-create-001'
) result) recorded \gset

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
select test.assert_true(
  (select count(*) = 0 from brisk.project_comments where project_id = :'project_a'),
  'Client saw an internal or unreleased-target comment'
);
select test.assert_true(
  (select count(*) = 0 from brisk.project_costs where project_id = :'project_a'),
  'Client must not see project costs'
);
select test.expect_error(
  format(
    'select brisk_api.add_project_comment(%L::uuid, %L::brisk.approval_target_kind, %L::uuid, %L::brisk.comment_visibility, %L, 10, %L)',
    :'project_a', 'brief_revision', :'brief_rev_1', 'studio_internal', 'client bypass attempt', 'client-internal-deny-01'
  ),
  '42501',
  'Client must not create Studio-internal comments'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
select test.assert_true(
  (select count(*) = 1 from brisk.project_costs where id = :'project_cost'),
  'assigned Freelancer must see its own commercial scope'
);

-- Revisions are immutable, manually released and approved against exact targets.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select (result ->> 'release_id')::uuid as brief_release_1
from (select brisk_api.release_to_client(:'project_a', 'brief_revision', :'brief_rev_1',10,'release-brief-one-0001') result) released \gset
select (result ->> 'comment_id')::uuid as shared_comment
from (select brisk_api.add_project_comment(:'project_a', 'brief_revision', :'brief_rev_1', 'client_shared', 'Synthetic shared note', 11, 'comment-shared-000001') as result) commented \gset

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
select test.assert_true((select count(*) = 1 from brisk.brief_revisions where id = :'brief_rev_1'), 'released Brief revision hidden');
select test.assert_true((select count(*) = 1 from brisk.project_comments where id = :'shared_comment'), 'released-target shared comment hidden');
select (result ->> 'approval_id')::uuid as owner_approval_1
from (select brisk_api.approve_release(:'brief_release_1',12,'approve-owner-brief1-01') result) approved \gset

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', false);
select (result ->> 'approval_id')::uuid as user_approval_1
from (select brisk_api.approve_release(:'brief_release_1',13,'approve-user-brief1-001') result) approved \gset

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select (result ->> 'revision_id')::uuid as brief_rev_2
from (select brisk_api.append_brief_revision(:'project_a', 1, test.valid_brief_content('Brief revision two'), 14, 'brief-revision-two-001') as result) appended \gset

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
select test.assert_true((select count(*) = 0 from brisk.brief_revisions where id = :'brief_rev_2'), 'unreleased later Brief revision leaked');
select test.expect_error(
  format(
    'select brisk_api.add_project_comment(%L::uuid,%L::brisk.approval_target_kind,%L::uuid,%L::brisk.comment_visibility,%L,15,%L)',
    :'project_a','brief_revision',:'brief_rev_2','client_shared','guessed hidden target','client-hidden-target-deny'
  ),
  '42501',
  'Client commented on an unreleased hidden target'
);
select test.assert_true(
  (select count(*) = 1 from brisk.approvals a join brisk.client_releases r on r.id = a.release_id
    join brisk.approval_targets t on t.id = r.target_id
    where a.id = :'owner_approval_1' and t.brief_revision_id = :'brief_rev_1'),
  'approval did not remain attached to exact first revision'
);
select test.expect_error(
  format(
    'insert into brisk.approvals(project_id, release_id, target_id, approved_by) values (%L::uuid, %L::uuid, %L::uuid, %L::uuid)',
    :'project_a', :'brief_release_1', '00000000-0000-0000-0000-000000000099', '00000000-0000-0000-0000-000000000004'
  ),
  '42501',
  'Client direct approval insert must fail'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select (result ->> 'release_id')::uuid as brief_release_2
from (select brisk_api.release_to_client(:'project_a', 'brief_revision', :'brief_rev_2',15,'release-brief-two-0001') result) released \gset
select (result ->> 'revision_id')::uuid as script_rev_1
from (select brisk_api.append_script_revision(:'project_a', 1, test.valid_script_content('Script revision one'), 16, 'script-revision-one-01') as result) appended \gset
select test.expect_error(
  format(
    'select brisk_api.add_project_comment(%L::uuid,%L::brisk.approval_target_kind,%L::uuid,%L::brisk.comment_visibility,%L,17,%L)',
    :'project_a','script_revision',:'script_rev_1','client_shared','unreleased script comment','unreleased-script-comment'
  ),
  '42501',
  'Staff shared a comment on an unreleased Script revision'
);
select (result ->> 'release_id')::uuid as script_release_1
from (select brisk_api.release_to_client(:'project_a', 'script_revision', :'script_rev_1',17,'release-script-one-001') result) released \gset
select (result ->> 'version_id')::uuid as media_v1
from (select brisk_api.append_media_version(:'project_a', null, 'Synthetic edit', 'synthetic/test/edit-v1', 18, 'media-version-one-0001') as result) appended \gset
select test.expect_error(
  format(
    'select brisk_api.add_project_comment(%L::uuid,%L::brisk.approval_target_kind,%L::uuid,%L::brisk.comment_visibility,%L,19,%L)',
    :'project_a','media_version',:'media_v1','client_shared','unreleased media comment','unreleased-media-comment-1'
  ),
  '42501',
  'Staff shared a comment on an unreleased media version'
);
select (result ->> 'release_id')::uuid as media_release_1
from (select brisk_api.release_to_client(:'project_a', 'media_version', :'media_v1',19,'release-media-one-00001') result) released \gset
select test.expect_error(
  format(
    'select brisk_api.release_to_client(%L::uuid, %L::brisk.approval_target_kind, %L::uuid,20,%L)',
    :'project_a', 'brief_revision', :'script_rev_1','release-kind-deny-0001'
  ),
  'P0002',
  'release kind must match its immutable target type'
);

-- Fixture a historical shared comment while the Script release is active so
-- the read policy can be checked again after release revocation.
reset role;
insert into brisk.project_comments(project_id,author_id,visibility,body,target_kind,script_revision_id)
values(:'project_a','00000000-0000-0000-0000-000000000002','client_shared','Released Script comment','script_revision',:'script_rev_1')
returning id as released_script_comment \gset
set role authenticated;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
select test.assert_true((select count(*) = 1 from brisk.project_comments where id=:'released_script_comment'), 'active-release Script comment hidden');
select (result ->> 'approval_id')::uuid as owner_approval_2
from (select brisk_api.approve_release(:'brief_release_2',20,'approve-owner-brief2-01') result) approved \gset
select (result ->> 'approval_id')::uuid as owner_script_approval
from (select brisk_api.approve_release(:'script_release_1',21,'approve-owner-script1-1') result) approved \gset
select (result ->> 'approval_id')::uuid as owner_media_approval
from (select brisk_api.approve_release(:'media_release_1',22,'approve-owner-media1-01') result) approved \gset
select test.assert_true(
  (select count(distinct target_id) = 2 from brisk.approvals
    where approved_by = '00000000-0000-0000-0000-000000000004'
      and project_id = :'project_a'
      and id in (:'owner_approval_1', :'owner_approval_2')),
  'later Brief revision inherited an earlier approval'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select brisk_api.revoke_client_release(:'script_release_1',23,'revoke-script-release-01');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
select test.assert_true(
  (select count(*) = 0 from brisk.script_revisions where id = :'script_rev_1'),
  'revoked Script release remained visible to the Client'
);
select test.assert_true((select count(*) = 0 from brisk.project_comments where id=:'released_script_comment'), 'revoked-target comment remained visible to the Client');

-- Mandatory audit coverage exists for every tested state-changing API category.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select test.assert_true(
  not exists (
    select required.action
    from (values
      ('studio.created'),
      ('client.created'),
      ('client.updated'),
      ('project.created'),
      ('studio_membership.access_set'),
      ('project_invitation.created'),
      ('project_invitation.accepted'),
      ('project_comment.created'),
      ('project_cost.created'),
      ('brief.revision_created'),
      ('script.revision_created'),
      ('media.version_created'),
      ('client_release.created'),
      ('client_release.revoked'),
      ('client_release.approved')
    ) required(action)
    where not exists (select 1 from brisk.audit_events a where a.action = required.action)
  ),
  'one or more state-changing API categories lacks an audit event'
);

-- Revocation removes access immediately and is itself audited.
select brisk_api.revoke_project_access(:'project_a', '00000000-0000-0000-0000-000000000005',24,'revoke-project-user-001');
select test.assert_true(
  (select count(*) = 1 from brisk.audit_events where action = 'project_membership.revoked'
    and details ->> 'user_id' = '00000000-0000-0000-0000-000000000005'),
  'revocation audit missing'
);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', false);
select test.assert_true((select count(*) = 0 from brisk.projects where id = :'project_a'), 'revoked access remained visible');
select test.expect_error(
  format('select brisk_api.append_brief_revision(%L::uuid, 1, test.valid_brief_content(%L), 25, %L)', :'project_a', 'revoked write', 'revoked-brief-write-01'),
  '42501',
  'revoked user retained write access'
);
select test.expect_error(
  format('select brisk_api.accept_project_invitation(%L,5,%L)', 'synthetic-client-user-token-0001','accept-client-user-001'),
  '42501',
  'revoked actor received a cached invitation-acceptance receipt'
);

reset role;
select test.assert_true(
  not has_table_privilege('service_role', 'brisk.projects', 'INSERT,UPDATE,DELETE'),
  'Supabase service role must not receive direct business-table write grants'
);
select test.assert_true(
  not has_function_privilege('service_role', 'brisk_api.release_to_client(uuid,brisk.approval_target_kind,uuid,bigint,text)', 'EXECUTE'),
  'Supabase service role must not receive release API execution by default'
);
select test.expect_error(
  format('update brisk.brief_revisions set content = %L::jsonb where id = %L::uuid', '{"mutated":true}', :'brief_rev_1'),
  '55000',
  'immutable Brief revision update must fail even for the migration owner'
);
select test.expect_error(
  format('delete from brisk.audit_events where entity_id = %L::uuid', :'brief_rev_1'),
  '55000',
  'audit deletion must fail even for the migration owner'
);

select 'backend foundation adversarial tests passed' as result;
