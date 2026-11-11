-- Brisk test-only relational foundation.
-- This migration is intentionally service-agnostic and contains no credentials,
-- storage integration, Shade integration or Mux integration.

create extension if not exists pgcrypto;

create schema if not exists brisk;
create schema if not exists brisk_api;
create schema if not exists brisk_private;

revoke all on schema brisk from public;
revoke all on schema brisk_api from public;
revoke all on schema brisk_private from public;
revoke all on schema brisk, brisk_api, brisk_private from anon, authenticated, service_role;

create type brisk.access_level as enum (
  'studio_admin',
  'studio_staff',
  'studio_freelancer',
  'client_owner',
  'client_user'
);

create type brisk.membership_state as enum ('active', 'revoked');
create type brisk.invitation_state as enum ('pending', 'accepted', 'revoked', 'expired');
create type brisk.approval_target_kind as enum ('brief_revision', 'script_revision', 'media_version');
create type brisk.comment_visibility as enum ('studio_internal', 'client_shared');

create table brisk.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null check (email = lower(email)),
  display_name text not null check (length(trim(display_name)) > 0),
  created_at timestamptz not null default clock_timestamp(),
  unique (email)
);

create table brisk.studios (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default clock_timestamp()
);

create table brisk.client_companies (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references brisk.studios(id) on delete restrict,
  name text not null check (length(trim(name)) > 0),
  billing_email text check (billing_email is null or billing_email = lower(billing_email)),
  created_at timestamptz not null default clock_timestamp(),
  unique (studio_id, id)
);

create table brisk.studio_memberships (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references brisk.studios(id) on delete restrict,
  user_id uuid not null references brisk.profiles(user_id) on delete restrict,
  access_level brisk.access_level not null
    check (access_level in ('studio_admin', 'studio_staff', 'studio_freelancer')),
  state brisk.membership_state not null default 'active',
  created_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz,
  check ((state = 'active' and revoked_at is null) or (state = 'revoked' and revoked_at is not null)),
  unique (studio_id, user_id),
  unique (studio_id, user_id, access_level)
);

create table brisk.client_memberships (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  client_company_id uuid not null,
  user_id uuid not null references brisk.profiles(user_id) on delete restrict,
  access_level brisk.access_level not null
    check (access_level in ('client_owner', 'client_user')),
  state brisk.membership_state not null default 'active',
  created_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz,
  foreign key (studio_id, client_company_id)
    references brisk.client_companies(studio_id, id) on delete restrict,
  check ((state = 'active' and revoked_at is null) or (state = 'revoked' and revoked_at is not null)),
  unique (client_company_id, user_id),
  unique (studio_id, client_company_id, user_id, access_level)
);

create table brisk.projects (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references brisk.studios(id) on delete restrict,
  client_company_id uuid not null,
  name text not null check (length(trim(name)) > 0),
  project_code text not null check (length(trim(project_code)) > 0),
  created_by uuid not null references brisk.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  archived_at timestamptz,
  foreign key (studio_id, client_company_id)
    references brisk.client_companies(studio_id, id) on delete restrict,
  unique (studio_id, project_code),
  unique (studio_id, id),
  unique (id, client_company_id)
);

create table brisk.project_memberships (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  project_id uuid not null,
  user_id uuid not null references brisk.profiles(user_id) on delete restrict,
  access_level brisk.access_level not null
    check (access_level in ('studio_freelancer', 'client_owner', 'client_user')),
  invited_by uuid not null references brisk.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz,
  foreign key (studio_id, project_id) references brisk.projects(studio_id, id) on delete restrict,
  unique (project_id, user_id)
);

create table brisk.project_invitations (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  project_id uuid not null,
  client_company_id uuid,
  invited_email text not null check (invited_email = lower(invited_email)),
  access_level brisk.access_level not null
    check (access_level in ('studio_freelancer', 'client_owner', 'client_user')),
  state brisk.invitation_state not null default 'pending',
  invited_by uuid not null references brisk.profiles(user_id) on delete restrict,
  accepted_by uuid references brisk.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  accepted_at timestamptz,
  revoked_at timestamptz,
  foreign key (studio_id, project_id) references brisk.projects(studio_id, id) on delete restrict,
  check (
    (access_level = 'studio_freelancer' and client_company_id is null)
    or (access_level in ('client_owner', 'client_user') and client_company_id is not null)
  ),
  check (
    (state = 'pending' and accepted_by is null and accepted_at is null and revoked_at is null)
    or (state = 'accepted' and accepted_by is not null and accepted_at is not null and revoked_at is null)
    or (state in ('revoked', 'expired') and revoked_at is not null)
  )
);

create unique index project_invitations_one_pending
  on brisk.project_invitations(project_id, invited_email)
  where state = 'pending';

create table brisk.briefs (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  project_id uuid not null unique,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (studio_id, project_id) references brisk.projects(studio_id, id) on delete restrict,
  unique (id, project_id)
);

create table brisk.brief_revisions (
  id uuid primary key default gen_random_uuid(),
  brief_id uuid not null,
  project_id uuid not null,
  revision_number integer not null check (revision_number > 0),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  created_by uuid not null references brisk.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (brief_id, project_id) references brisk.briefs(id, project_id) on delete restrict,
  unique (brief_id, revision_number),
  unique (id, project_id)
);

create table brisk.scripts (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  project_id uuid not null unique,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (studio_id, project_id) references brisk.projects(studio_id, id) on delete restrict,
  unique (id, project_id)
);

create table brisk.script_revisions (
  id uuid primary key default gen_random_uuid(),
  script_id uuid not null,
  project_id uuid not null,
  revision_number integer not null check (revision_number > 0),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  created_by uuid not null references brisk.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (script_id, project_id) references brisk.scripts(id, project_id) on delete restrict,
  unique (script_id, revision_number),
  unique (id, project_id)
);

create table brisk.media_assets (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  project_id uuid not null,
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (studio_id, project_id) references brisk.projects(studio_id, id) on delete restrict,
  unique (id, project_id)
);

create table brisk.media_versions (
  id uuid primary key default gen_random_uuid(),
  media_asset_id uuid not null,
  project_id uuid not null,
  version_number integer not null check (version_number > 0),
  storage_reference text not null check (length(trim(storage_reference)) > 0),
  created_by uuid not null references brisk.profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (media_asset_id, project_id) references brisk.media_assets(id, project_id) on delete restrict,
  unique (media_asset_id, version_number),
  unique (id, project_id)
);

create table brisk.approval_targets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references brisk.projects(id) on delete restrict,
  kind brisk.approval_target_kind not null,
  brief_revision_id uuid,
  script_revision_id uuid,
  media_version_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  check (num_nonnulls(brief_revision_id, script_revision_id, media_version_id) = 1),
  check (
    (kind = 'brief_revision' and brief_revision_id is not null)
    or (kind = 'script_revision' and script_revision_id is not null)
    or (kind = 'media_version' and media_version_id is not null)
  ),
  foreign key (brief_revision_id, project_id) references brisk.brief_revisions(id, project_id) on delete restrict,
  foreign key (script_revision_id, project_id) references brisk.script_revisions(id, project_id) on delete restrict,
  foreign key (media_version_id, project_id) references brisk.media_versions(id, project_id) on delete restrict
);

create unique index approval_targets_brief_revision on brisk.approval_targets(brief_revision_id)
  where brief_revision_id is not null;
create unique index approval_targets_script_revision on brisk.approval_targets(script_revision_id)
  where script_revision_id is not null;
create unique index approval_targets_media_version on brisk.approval_targets(media_version_id)
  where media_version_id is not null;

create table brisk.client_releases (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references brisk.projects(id) on delete restrict,
  target_id uuid not null references brisk.approval_targets(id) on delete restrict,
  released_by uuid not null references brisk.profiles(user_id) on delete restrict,
  released_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz,
  unique (id, target_id)
);

create unique index client_releases_one_active_target on brisk.client_releases(target_id)
  where revoked_at is null;

create table brisk.approvals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references brisk.projects(id) on delete restrict,
  release_id uuid not null,
  target_id uuid not null,
  approved_by uuid not null references brisk.profiles(user_id) on delete restrict,
  approved_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz,
  foreign key (release_id, target_id) references brisk.client_releases(id, target_id) on delete restrict
);

create unique index approvals_one_active_user_release on brisk.approvals(release_id, approved_by)
  where revoked_at is null;

create table brisk.project_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references brisk.projects(id) on delete restrict,
  author_id uuid not null references brisk.profiles(user_id) on delete restrict,
  visibility brisk.comment_visibility not null,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default clock_timestamp()
);

create table brisk.project_costs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references brisk.projects(id) on delete restrict,
  freelancer_user_id uuid references brisk.profiles(user_id) on delete restrict,
  description text not null check (length(trim(description)) > 0),
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default clock_timestamp()
);

create table brisk.audit_events (
  id bigint generated always as identity primary key,
  studio_id uuid not null references brisk.studios(id) on delete restrict,
  project_id uuid references brisk.projects(id) on delete restrict,
  actor_id uuid not null references brisk.profiles(user_id) on delete restrict,
  action text not null check (length(trim(action)) > 0),
  entity_type text not null check (length(trim(entity_type)) > 0),
  entity_id uuid not null,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  occurred_at timestamptz not null default clock_timestamp()
);

create or replace function brisk_private.current_user_id()
returns uuid language sql stable
set search_path = pg_catalog
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$$;

create or replace function brisk_private.is_studio_admin(p_studio_id uuid, p_user_id uuid default brisk_private.current_user_id())
returns boolean language sql stable security definer
set search_path = pg_catalog, brisk
as $$
  select exists (
    select 1 from brisk.studio_memberships
    where studio_id = p_studio_id and user_id = p_user_id
      and access_level = 'studio_admin' and state = 'active'
  )
$$;

create or replace function brisk_private.is_studio_staff(p_studio_id uuid, p_user_id uuid default brisk_private.current_user_id())
returns boolean language sql stable security definer
set search_path = pg_catalog, brisk
as $$
  select exists (
    select 1 from brisk.studio_memberships
    where studio_id = p_studio_id and user_id = p_user_id
      and access_level in ('studio_admin', 'studio_staff') and state = 'active'
  )
$$;

create or replace function brisk_private.is_client_owner(p_client_company_id uuid, p_user_id uuid default brisk_private.current_user_id())
returns boolean language sql stable security definer
set search_path = pg_catalog, brisk
as $$
  select exists (
    select 1 from brisk.client_memberships
    where client_company_id = p_client_company_id and user_id = p_user_id
      and access_level = 'client_owner' and state = 'active'
  )
$$;

create or replace function brisk_private.has_project_access(p_project_id uuid, p_user_id uuid default brisk_private.current_user_id())
returns boolean language sql stable security definer
set search_path = pg_catalog, brisk
as $$
  select exists (
    select 1
    from brisk.projects p
    where p.id = p_project_id and (
      brisk_private.is_studio_staff(p.studio_id, p_user_id)
      or exists (
        select 1 from brisk.project_memberships pm
        where pm.project_id = p.id and pm.user_id = p_user_id and pm.revoked_at is null
          and (
            (pm.access_level = 'studio_freelancer' and exists (
              select 1 from brisk.studio_memberships sm
              where sm.studio_id = p.studio_id and sm.user_id = p_user_id
                and sm.access_level = 'studio_freelancer' and sm.state = 'active'
            ))
            or (pm.access_level in ('client_owner', 'client_user') and exists (
              select 1 from brisk.client_memberships cm
              where cm.client_company_id = p.client_company_id and cm.user_id = p_user_id
                and cm.access_level = pm.access_level and cm.state = 'active'
            ))
          )
      )
    )
  )
$$;

create or replace function brisk_private.is_project_client(p_project_id uuid, p_user_id uuid default brisk_private.current_user_id())
returns boolean language sql stable security definer
set search_path = pg_catalog, brisk
as $$
  select exists (
    select 1 from brisk.project_memberships pm
    join brisk.projects p on p.id = pm.project_id
    join brisk.client_memberships cm
      on cm.client_company_id = p.client_company_id and cm.user_id = pm.user_id
    where pm.project_id = p_project_id and pm.user_id = p_user_id
      and pm.revoked_at is null and pm.access_level in ('client_owner', 'client_user')
      and cm.state = 'active' and cm.access_level = pm.access_level
  )
$$;

create or replace function brisk_private.write_audit(
  p_studio_id uuid,
  p_project_id uuid,
  p_actor_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_details jsonb default '{}'::jsonb
) returns void language plpgsql volatile security definer
set search_path = pg_catalog, brisk
as $$
begin
  insert into brisk.audit_events(studio_id, project_id, actor_id, action, entity_type, entity_id, details)
  values (p_studio_id, p_project_id, p_actor_id, p_action, p_entity_type, p_entity_id, p_details);
end
$$;

create or replace function brisk_private.reject_mutation()
returns trigger language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception '% records are immutable', tg_table_name using errcode = '55000';
end
$$;

create trigger brief_revisions_immutable before update or delete on brisk.brief_revisions
  for each row execute function brisk_private.reject_mutation();
create trigger script_revisions_immutable before update or delete on brisk.script_revisions
  for each row execute function brisk_private.reject_mutation();
create trigger media_versions_immutable before update or delete on brisk.media_versions
  for each row execute function brisk_private.reject_mutation();
create trigger audit_events_immutable before update or delete on brisk.audit_events
  for each row execute function brisk_private.reject_mutation();

create or replace function brisk_private.handle_auth_user_created()
returns trigger language plpgsql security definer
set search_path = pg_catalog, brisk
as $$
begin
  insert into brisk.profiles(user_id, email, display_name)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1))
  )
  on conflict (user_id) do nothing;
  return new;
end
$$;

drop trigger if exists brisk_auth_user_created on auth.users;
create trigger brisk_auth_user_created
  after insert on auth.users for each row execute function brisk_private.handle_auth_user_created();

create or replace function brisk_api.create_studio(p_name text)
returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_studio uuid;
begin
  if v_actor is null or not exists (select 1 from brisk.profiles where user_id = v_actor) then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  insert into brisk.studios(name) values (trim(p_name)) returning id into v_studio;
  insert into brisk.studio_memberships(studio_id, user_id, access_level)
    values (v_studio, v_actor, 'studio_admin');
  perform brisk_private.write_audit(v_studio, null, v_actor, 'studio.created', 'studio', v_studio);
  return v_studio;
end
$$;

create or replace function brisk_api.create_client_company(p_studio_id uuid, p_name text, p_billing_email text default null)
returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_client uuid;
begin
  if not brisk_private.is_studio_staff(p_studio_id, v_actor) then
    raise exception 'Studio Staff access required' using errcode = '42501';
  end if;
  insert into brisk.client_companies(studio_id, name, billing_email)
    values (p_studio_id, trim(p_name), lower(p_billing_email)) returning id into v_client;
  perform brisk_private.write_audit(p_studio_id, null, v_actor, 'client.created', 'client_company', v_client);
  return v_client;
end
$$;

create or replace function brisk_api.create_project(
  p_studio_id uuid,
  p_client_company_id uuid,
  p_name text,
  p_project_code text
) returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_project uuid;
begin
  if not brisk_private.is_studio_staff(p_studio_id, v_actor) then
    raise exception 'Studio Staff access required' using errcode = '42501';
  end if;
  insert into brisk.projects(studio_id, client_company_id, name, project_code, created_by)
    values (p_studio_id, p_client_company_id, trim(p_name), trim(p_project_code), v_actor)
    returning id into v_project;
  perform brisk_private.write_audit(p_studio_id, v_project, v_actor, 'project.created', 'project', v_project);
  return v_project;
end
$$;

create or replace function brisk_api.update_client_company(
  p_client_company_id uuid,
  p_name text,
  p_billing_email text
) returns void language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_client brisk.client_companies%rowtype;
begin
  select * into v_client from brisk.client_companies where id = p_client_company_id for update;
  if not found then raise exception 'Client company not found' using errcode = 'P0002'; end if;
  if not brisk_private.is_studio_staff(v_client.studio_id, v_actor)
      and not brisk_private.is_client_owner(p_client_company_id, v_actor) then
    raise exception 'Client Owner or Studio Staff access required' using errcode = '42501';
  end if;
  update brisk.client_companies
    set name = trim(p_name), billing_email = lower(p_billing_email)
    where id = p_client_company_id;
  perform brisk_private.write_audit(
    v_client.studio_id, null, v_actor, 'client.updated', 'client_company', p_client_company_id
  );
end
$$;

create or replace function brisk_api.set_studio_membership_access(
  p_studio_id uuid,
  p_user_id uuid,
  p_access_level brisk.access_level
) returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_membership uuid;
begin
  -- Serialise every elevated Studio membership change for this Studio. The
  -- authorisation and last-Admin checks must observe the same locked state.
  perform pg_advisory_xact_lock(hashtextextended('brisk:studio_membership:' || p_studio_id::text, 0));
  if not brisk_private.is_studio_admin(p_studio_id, v_actor) then
    raise exception 'Studio Admin access required' using errcode = '42501';
  end if;
  if p_access_level not in ('studio_admin', 'studio_staff', 'studio_freelancer') then
    raise exception 'Invalid Studio access level' using errcode = '22023';
  end if;
  if p_access_level <> 'studio_admin'
      and exists (
        select 1 from brisk.studio_memberships
        where studio_id = p_studio_id and user_id = p_user_id
          and access_level = 'studio_admin' and state = 'active'
      )
      and (select count(*) from brisk.studio_memberships
        where studio_id = p_studio_id and access_level = 'studio_admin' and state = 'active') <= 1 then
    raise exception 'A Studio must retain at least one active Studio Admin' using errcode = '23514';
  end if;
  insert into brisk.studio_memberships(studio_id, user_id, access_level)
    values (p_studio_id, p_user_id, p_access_level)
  on conflict (studio_id, user_id) do update
    set access_level = excluded.access_level, state = 'active', revoked_at = null
  returning id into v_membership;
  perform brisk_private.write_audit(
    p_studio_id, null, v_actor, 'studio_membership.access_set', 'studio_membership', v_membership,
    jsonb_build_object('user_id', p_user_id, 'access_level', p_access_level)
  );
  return v_membership;
end
$$;

create or replace function brisk_api.invite_project_member(
  p_project_id uuid,
  p_email text,
  p_access_level brisk.access_level
) returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_project brisk.projects%rowtype;
  v_invitation uuid;
  v_client uuid;
begin
  select * into v_project from brisk.projects where id = p_project_id;
  if not found then raise exception 'Project not found' using errcode = 'P0002'; end if;
  if p_access_level not in ('studio_freelancer', 'client_owner', 'client_user') then
    raise exception 'Elevated Studio roles cannot be assigned by project invitation' using errcode = '42501';
  end if;
  if brisk_private.is_studio_staff(v_project.studio_id, v_actor) then
    null;
  elsif brisk_private.is_client_owner(v_project.client_company_id, v_actor)
      and brisk_private.has_project_access(p_project_id, v_actor)
      and p_access_level = 'client_user' then
    null;
  else
    raise exception 'Not authorised to invite this access level' using errcode = '42501';
  end if;
  if p_access_level in ('client_owner', 'client_user') then v_client := v_project.client_company_id; end if;
  insert into brisk.project_invitations(
    studio_id, project_id, client_company_id, invited_email, access_level, invited_by
  ) values (
    v_project.studio_id, p_project_id, v_client, lower(trim(p_email)), p_access_level, v_actor
  ) returning id into v_invitation;
  perform brisk_private.write_audit(
    v_project.studio_id, p_project_id, v_actor, 'project_invitation.created', 'project_invitation', v_invitation,
    jsonb_build_object('access_level', p_access_level)
  );
  return v_invitation;
end
$$;

create or replace function brisk_api.accept_project_invitation(p_invitation_id uuid)
returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_invitation brisk.project_invitations%rowtype;
  v_email text;
  v_membership uuid;
begin
  select * into v_invitation from brisk.project_invitations where id = p_invitation_id for update;
  if not found or v_invitation.state <> 'pending' then
    raise exception 'Pending invitation not found' using errcode = 'P0002';
  end if;
  select email into v_email from brisk.profiles where user_id = v_actor;
  if v_email is null or v_email <> v_invitation.invited_email then
    raise exception 'Invitation does not belong to the current user' using errcode = '42501';
  end if;
  if v_invitation.access_level = 'studio_freelancer' then
    if exists (
      select 1 from brisk.studio_memberships
      where studio_id = v_invitation.studio_id and user_id = v_actor
        and access_level <> 'studio_freelancer'
    ) then
      raise exception 'Project invitation cannot change an existing Studio access level' using errcode = '42501';
    end if;
    insert into brisk.studio_memberships(studio_id, user_id, access_level)
      values (v_invitation.studio_id, v_actor, 'studio_freelancer')
    on conflict (studio_id, user_id) do update
      set access_level = 'studio_freelancer', state = 'active', revoked_at = null;
  else
    if exists (
      select 1 from brisk.client_memberships
      where client_company_id = v_invitation.client_company_id and user_id = v_actor
        and access_level <> v_invitation.access_level
    ) then
      raise exception 'Project invitation cannot change an existing Client access level' using errcode = '42501';
    end if;
    insert into brisk.client_memberships(studio_id, client_company_id, user_id, access_level)
      values (v_invitation.studio_id, v_invitation.client_company_id, v_actor, v_invitation.access_level)
    on conflict (client_company_id, user_id) do update
      set access_level = excluded.access_level, state = 'active', revoked_at = null;
  end if;
  if exists (
    select 1 from brisk.project_memberships
    where project_id = v_invitation.project_id and user_id = v_actor
      and access_level <> v_invitation.access_level
  ) then
    raise exception 'Project invitation cannot change an existing project access level' using errcode = '42501';
  end if;
  insert into brisk.project_memberships(studio_id, project_id, user_id, access_level, invited_by)
    values (v_invitation.studio_id, v_invitation.project_id, v_actor, v_invitation.access_level, v_invitation.invited_by)
  on conflict (project_id, user_id) do update
    set access_level = excluded.access_level, invited_by = excluded.invited_by, revoked_at = null
  returning id into v_membership;
  update brisk.project_invitations
    set state = 'accepted', accepted_by = v_actor, accepted_at = clock_timestamp()
    where id = p_invitation_id;
  perform brisk_private.write_audit(
    v_invitation.studio_id, v_invitation.project_id, v_actor,
    'project_invitation.accepted', 'project_membership', v_membership,
    jsonb_build_object('invitation_id', p_invitation_id, 'access_level', v_invitation.access_level)
  );
  return v_membership;
end
$$;

create or replace function brisk_api.append_brief_revision(p_project_id uuid, p_content jsonb)
returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_project brisk.projects%rowtype;
  v_brief uuid;
  v_revision uuid;
  v_number integer;
begin
  select * into v_project from brisk.projects where id = p_project_id;
  if not found or not brisk_private.has_project_access(p_project_id, v_actor) then
    raise exception 'Project access required' using errcode = '42501';
  end if;
  insert into brisk.briefs(studio_id, project_id) values (v_project.studio_id, p_project_id)
    on conflict (project_id) do update set project_id = excluded.project_id
    returning id into v_brief;
  perform pg_advisory_xact_lock(hashtextextended(v_brief::text, 0));
  select coalesce(max(revision_number), 0) + 1 into v_number
    from brisk.brief_revisions where brief_id = v_brief;
  insert into brisk.brief_revisions(brief_id, project_id, revision_number, content, created_by)
    values (v_brief, p_project_id, v_number, p_content, v_actor) returning id into v_revision;
  perform brisk_private.write_audit(
    v_project.studio_id, p_project_id, v_actor, 'brief.revision_created', 'brief_revision', v_revision,
    jsonb_build_object('revision_number', v_number)
  );
  return v_revision;
end
$$;

create or replace function brisk_api.append_script_revision(p_project_id uuid, p_content jsonb)
returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_project brisk.projects%rowtype;
  v_script uuid;
  v_revision uuid;
  v_number integer;
begin
  select * into v_project from brisk.projects where id = p_project_id;
  if not found or not brisk_private.has_project_access(p_project_id, v_actor) then
    raise exception 'Project access required' using errcode = '42501';
  end if;
  insert into brisk.scripts(studio_id, project_id) values (v_project.studio_id, p_project_id)
    on conflict (project_id) do update set project_id = excluded.project_id
    returning id into v_script;
  perform pg_advisory_xact_lock(hashtextextended(v_script::text, 0));
  select coalesce(max(revision_number), 0) + 1 into v_number
    from brisk.script_revisions where script_id = v_script;
  insert into brisk.script_revisions(script_id, project_id, revision_number, content, created_by)
    values (v_script, p_project_id, v_number, p_content, v_actor) returning id into v_revision;
  perform brisk_private.write_audit(
    v_project.studio_id, p_project_id, v_actor, 'script.revision_created', 'script_revision', v_revision,
    jsonb_build_object('revision_number', v_number)
  );
  return v_revision;
end
$$;

create or replace function brisk_api.append_media_version(
  p_project_id uuid,
  p_media_asset_id uuid,
  p_asset_name text,
  p_storage_reference text
) returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_project brisk.projects%rowtype;
  v_asset uuid;
  v_version uuid;
  v_number integer;
begin
  select * into v_project from brisk.projects where id = p_project_id;
  if not found or not brisk_private.has_project_access(p_project_id, v_actor) then
    raise exception 'Project access required' using errcode = '42501';
  end if;
  if p_media_asset_id is null then
    insert into brisk.media_assets(studio_id, project_id, name)
      values (v_project.studio_id, p_project_id, trim(p_asset_name)) returning id into v_asset;
  else
    select id into v_asset from brisk.media_assets
      where id = p_media_asset_id and project_id = p_project_id;
    if not found then raise exception 'Media asset not found in project' using errcode = 'P0002'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_asset::text, 0));
  select coalesce(max(version_number), 0) + 1 into v_number
    from brisk.media_versions where media_asset_id = v_asset;
  insert into brisk.media_versions(media_asset_id, project_id, version_number, storage_reference, created_by)
    values (v_asset, p_project_id, v_number, p_storage_reference, v_actor) returning id into v_version;
  perform brisk_private.write_audit(
    v_project.studio_id, p_project_id, v_actor, 'media.version_created', 'media_version', v_version,
    jsonb_build_object('version_number', v_number, 'media_asset_id', v_asset)
  );
  return v_version;
end
$$;

create or replace function brisk_api.release_to_client(
  p_project_id uuid,
  p_kind brisk.approval_target_kind,
  p_revision_or_version_id uuid
) returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_project brisk.projects%rowtype;
  v_target uuid;
  v_release uuid;
begin
  select * into v_project from brisk.projects where id = p_project_id;
  if not found or not brisk_private.is_studio_staff(v_project.studio_id, v_actor) then
    raise exception 'Studio Staff access required to release work' using errcode = '42501';
  end if;
  if p_kind = 'brief_revision' and not exists (
    select 1 from brisk.brief_revisions where id = p_revision_or_version_id and project_id = p_project_id
  ) then raise exception 'Brief revision not found in project' using errcode = 'P0002';
  elsif p_kind = 'script_revision' and not exists (
    select 1 from brisk.script_revisions where id = p_revision_or_version_id and project_id = p_project_id
  ) then raise exception 'Script revision not found in project' using errcode = 'P0002';
  elsif p_kind = 'media_version' and not exists (
    select 1 from brisk.media_versions where id = p_revision_or_version_id and project_id = p_project_id
  ) then raise exception 'Media version not found in project' using errcode = 'P0002';
  end if;
  insert into brisk.approval_targets(project_id, kind, brief_revision_id, script_revision_id, media_version_id)
  values (
    p_project_id, p_kind,
    case when p_kind = 'brief_revision' then p_revision_or_version_id end,
    case when p_kind = 'script_revision' then p_revision_or_version_id end,
    case when p_kind = 'media_version' then p_revision_or_version_id end
  )
  on conflict do nothing;
  select id into v_target from brisk.approval_targets
    where project_id = p_project_id and (
      brief_revision_id = p_revision_or_version_id
      or script_revision_id = p_revision_or_version_id
      or media_version_id = p_revision_or_version_id
    );
  insert into brisk.client_releases(project_id, target_id, released_by)
    values (p_project_id, v_target, v_actor) returning id into v_release;
  perform brisk_private.write_audit(
    v_project.studio_id, p_project_id, v_actor, 'client_release.created', 'client_release', v_release,
    jsonb_build_object('target_id', v_target, 'target_kind', p_kind)
  );
  return v_release;
end
$$;

create or replace function brisk_api.approve_release(p_release_id uuid)
returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_release brisk.client_releases%rowtype;
  v_project brisk.projects%rowtype;
  v_approval uuid;
begin
  select * into v_release from brisk.client_releases where id = p_release_id and revoked_at is null;
  if not found or not brisk_private.is_project_client(v_release.project_id, v_actor) then
    raise exception 'Released project client access required' using errcode = '42501';
  end if;
  select * into v_project from brisk.projects where id = v_release.project_id;
  insert into brisk.approvals(project_id, release_id, target_id, approved_by)
    values (v_release.project_id, v_release.id, v_release.target_id, v_actor)
    returning id into v_approval;
  perform brisk_private.write_audit(
    v_project.studio_id, v_project.id, v_actor, 'client_release.approved', 'approval', v_approval,
    jsonb_build_object('release_id', v_release.id, 'target_id', v_release.target_id)
  );
  return v_approval;
end
$$;

create or replace function brisk_api.revoke_client_release(p_release_id uuid)
returns void language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_release brisk.client_releases%rowtype;
  v_project brisk.projects%rowtype;
begin
  select * into v_release from brisk.client_releases
    where id = p_release_id and revoked_at is null for update;
  if not found then raise exception 'Active release not found' using errcode = 'P0002'; end if;
  select * into v_project from brisk.projects where id = v_release.project_id;
  if not brisk_private.is_studio_staff(v_project.studio_id, v_actor) then
    raise exception 'Studio Staff access required to revoke a release' using errcode = '42501';
  end if;
  update brisk.client_releases set revoked_at = clock_timestamp() where id = p_release_id;
  perform brisk_private.write_audit(
    v_project.studio_id, v_project.id, v_actor, 'client_release.revoked', 'client_release', p_release_id,
    jsonb_build_object('target_id', v_release.target_id)
  );
end
$$;

create or replace function brisk_api.add_project_comment(
  p_project_id uuid,
  p_visibility brisk.comment_visibility,
  p_body text
) returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_project brisk.projects%rowtype;
  v_comment uuid;
begin
  select * into v_project from brisk.projects where id = p_project_id;
  if not found or not brisk_private.has_project_access(p_project_id, v_actor) then
    raise exception 'Project access required' using errcode = '42501';
  end if;
  if p_visibility = 'studio_internal' and brisk_private.is_project_client(p_project_id, v_actor) then
    raise exception 'Clients cannot create Studio-internal comments' using errcode = '42501';
  end if;
  insert into brisk.project_comments(project_id, author_id, visibility, body)
    values (p_project_id, v_actor, p_visibility, trim(p_body)) returning id into v_comment;
  perform brisk_private.write_audit(
    v_project.studio_id, p_project_id, v_actor, 'project_comment.created', 'project_comment', v_comment,
    jsonb_build_object('visibility', p_visibility)
  );
  return v_comment;
end
$$;

create or replace function brisk_api.record_project_cost(
  p_project_id uuid,
  p_freelancer_user_id uuid,
  p_description text,
  p_amount_minor bigint,
  p_currency text
) returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_project brisk.projects%rowtype;
  v_cost uuid;
begin
  select * into v_project from brisk.projects where id = p_project_id;
  if not found or not brisk_private.is_studio_staff(v_project.studio_id, v_actor) then
    raise exception 'Studio Staff access required' using errcode = '42501';
  end if;
  if p_freelancer_user_id is not null and not exists (
    select 1 from brisk.project_memberships
    where project_id = p_project_id and user_id = p_freelancer_user_id
      and access_level = 'studio_freelancer' and revoked_at is null
  ) then
    raise exception 'Freelancer is not assigned to this project' using errcode = '23514';
  end if;
  insert into brisk.project_costs(project_id, freelancer_user_id, description, amount_minor, currency)
    values (p_project_id, p_freelancer_user_id, trim(p_description), p_amount_minor, upper(p_currency))
    returning id into v_cost;
  perform brisk_private.write_audit(
    v_project.studio_id, p_project_id, v_actor, 'project_cost.created', 'project_cost', v_cost,
    jsonb_build_object('amount_minor', p_amount_minor, 'currency', upper(p_currency))
  );
  return v_cost;
end
$$;

create or replace function brisk_api.revoke_project_access(p_project_id uuid, p_user_id uuid)
returns void language plpgsql volatile security definer
set search_path = pg_catalog, brisk, brisk_private
as $$
declare
  v_actor uuid := brisk_private.current_user_id();
  v_project brisk.projects%rowtype;
  v_membership brisk.project_memberships%rowtype;
begin
  select * into v_project from brisk.projects where id = p_project_id;
  select * into v_membership from brisk.project_memberships
    where project_id = p_project_id and user_id = p_user_id and revoked_at is null for update;
  if not found then raise exception 'Active project membership not found' using errcode = 'P0002'; end if;
  if brisk_private.is_studio_staff(v_project.studio_id, v_actor) then
    null;
  elsif brisk_private.is_client_owner(v_project.client_company_id, v_actor)
      and brisk_private.has_project_access(p_project_id, v_actor)
      and v_membership.access_level = 'client_user' then
    null;
  else
    raise exception 'Not authorised to revoke this project access' using errcode = '42501';
  end if;
  update brisk.project_memberships set revoked_at = clock_timestamp() where id = v_membership.id;
  perform brisk_private.write_audit(
    v_project.studio_id, p_project_id, v_actor, 'project_membership.revoked', 'project_membership', v_membership.id,
    jsonb_build_object('user_id', p_user_id)
  );
end
$$;

alter table brisk.profiles enable row level security;
alter table brisk.studios enable row level security;
alter table brisk.client_companies enable row level security;
alter table brisk.studio_memberships enable row level security;
alter table brisk.client_memberships enable row level security;
alter table brisk.projects enable row level security;
alter table brisk.project_memberships enable row level security;
alter table brisk.project_invitations enable row level security;
alter table brisk.briefs enable row level security;
alter table brisk.brief_revisions enable row level security;
alter table brisk.scripts enable row level security;
alter table brisk.script_revisions enable row level security;
alter table brisk.media_assets enable row level security;
alter table brisk.media_versions enable row level security;
alter table brisk.approval_targets enable row level security;
alter table brisk.client_releases enable row level security;
alter table brisk.approvals enable row level security;
alter table brisk.project_comments enable row level security;
alter table brisk.project_costs enable row level security;
alter table brisk.audit_events enable row level security;

create policy studios_select on brisk.studios for select to authenticated
  using (brisk_private.is_studio_staff(id) or exists (
    select 1 from brisk.studio_memberships sm
    where sm.studio_id = studios.id
      and sm.user_id = brisk_private.current_user_id() and sm.state = 'active'
  ) or exists (
    select 1 from brisk.client_memberships cm
    where cm.studio_id = studios.id
      and cm.user_id = brisk_private.current_user_id() and cm.state = 'active'
  ));
create policy clients_select on brisk.client_companies for select to authenticated
  using (brisk_private.is_studio_staff(studio_id) or exists (
    select 1 from brisk.client_memberships cm
    where cm.client_company_id = client_companies.id
      and cm.user_id = brisk_private.current_user_id() and cm.state = 'active'
  ) or exists (
    select 1 from brisk.projects p
    where p.client_company_id = client_companies.id and brisk_private.has_project_access(p.id)
  ));
create policy projects_select on brisk.projects for select to authenticated
  using (brisk_private.has_project_access(id));
create policy project_memberships_select on brisk.project_memberships for select to authenticated
  using (brisk_private.has_project_access(project_id) and (
    brisk_private.is_studio_staff(studio_id)
    or user_id = brisk_private.current_user_id()
    or (access_level in ('client_owner', 'client_user') and brisk_private.is_project_client(project_id))
  ));
create policy project_invitations_select on brisk.project_invitations for select to authenticated
  using (brisk_private.is_studio_staff(studio_id) or invited_email = (
    select email from brisk.profiles where user_id = brisk_private.current_user_id()
  ));
create policy briefs_select on brisk.briefs for select to authenticated
  using (brisk_private.has_project_access(project_id));
create policy brief_revisions_select on brisk.brief_revisions for select to authenticated
  using (brisk_private.has_project_access(project_id) and (
    not brisk_private.is_project_client(project_id)
    or created_by = brisk_private.current_user_id()
    or exists (
      select 1 from brisk.approval_targets t
      join brisk.client_releases r on r.target_id = t.id and r.revoked_at is null
      where t.brief_revision_id = brief_revisions.id
    )
  ));
create policy scripts_select on brisk.scripts for select to authenticated
  using (brisk_private.has_project_access(project_id));
create policy script_revisions_select on brisk.script_revisions for select to authenticated
  using (brisk_private.has_project_access(project_id) and (
    not brisk_private.is_project_client(project_id)
    or created_by = brisk_private.current_user_id()
    or exists (
      select 1 from brisk.approval_targets t
      join brisk.client_releases r on r.target_id = t.id and r.revoked_at is null
      where t.script_revision_id = script_revisions.id
    )
  ));
create policy media_assets_select on brisk.media_assets for select to authenticated
  using (brisk_private.has_project_access(project_id) and (
    not brisk_private.is_project_client(project_id)
    or exists (
      select 1 from brisk.media_versions v
      where v.media_asset_id = media_assets.id and (
        v.created_by = brisk_private.current_user_id()
        or exists (
          select 1 from brisk.approval_targets t
          join brisk.client_releases r on r.target_id = t.id and r.revoked_at is null
          where t.media_version_id = v.id
        )
      )
    )
  ));
create policy media_versions_select on brisk.media_versions for select to authenticated
  using (brisk_private.has_project_access(project_id) and (
    not brisk_private.is_project_client(project_id)
    or created_by = brisk_private.current_user_id()
    or exists (
      select 1 from brisk.approval_targets t
      join brisk.client_releases r on r.target_id = t.id and r.revoked_at is null
      where t.media_version_id = media_versions.id
    )
  ));
create policy approval_targets_select on brisk.approval_targets for select to authenticated
  using (brisk_private.is_studio_staff((select studio_id from brisk.projects where id = project_id)) or exists (
    select 1 from brisk.client_releases r
    where r.target_id = approval_targets.id and r.revoked_at is null
      and brisk_private.is_project_client(approval_targets.project_id)
  ));
create policy client_releases_select on brisk.client_releases for select to authenticated
  using (brisk_private.is_studio_staff((select studio_id from brisk.projects where id = project_id))
    or (revoked_at is null and brisk_private.is_project_client(project_id)));
create policy approvals_select on brisk.approvals for select to authenticated
  using (brisk_private.is_studio_staff((select studio_id from brisk.projects where id = project_id))
    or brisk_private.is_project_client(project_id));
create policy comments_select on brisk.project_comments for select to authenticated
  using (brisk_private.has_project_access(project_id)
    and (visibility = 'client_shared' or not brisk_private.is_project_client(project_id)));
create policy costs_select on brisk.project_costs for select to authenticated
  using (
    brisk_private.is_studio_staff((select studio_id from brisk.projects where id = project_id))
    or (freelancer_user_id = brisk_private.current_user_id() and brisk_private.has_project_access(project_id))
  );
create policy audits_select on brisk.audit_events for select to authenticated
  using (brisk_private.is_studio_staff(studio_id));
create policy profiles_select on brisk.profiles for select to authenticated
  using (user_id = brisk_private.current_user_id() or exists (
    select 1 from brisk.project_memberships mine
    join brisk.project_memberships theirs on theirs.project_id = mine.project_id
    where mine.user_id = brisk_private.current_user_id() and mine.revoked_at is null
      and theirs.user_id = profiles.user_id and theirs.revoked_at is null
  ));
create policy studio_memberships_select on brisk.studio_memberships for select to authenticated
  using (user_id = brisk_private.current_user_id() or brisk_private.is_studio_staff(studio_id));
create policy client_memberships_select on brisk.client_memberships for select to authenticated
  using (user_id = brisk_private.current_user_id() or brisk_private.is_studio_staff(studio_id)
    or brisk_private.is_client_owner(client_company_id));

revoke all on all tables in schema brisk from public, anon, authenticated, service_role;
revoke all on all sequences in schema brisk from public, anon, authenticated, service_role;
revoke all on all functions in schema brisk_api from public, anon, authenticated, service_role;
revoke all on all functions in schema brisk_private from public, anon, authenticated, service_role;

grant usage on schema brisk, brisk_api, brisk_private to authenticated;
grant select on all tables in schema brisk to authenticated;
grant execute on all functions in schema brisk_api to authenticated;
grant execute on function brisk_private.current_user_id() to authenticated;
grant execute on function brisk_private.is_studio_admin(uuid, uuid) to authenticated;
grant execute on function brisk_private.is_studio_staff(uuid, uuid) to authenticated;
grant execute on function brisk_private.is_client_owner(uuid, uuid) to authenticated;
grant execute on function brisk_private.has_project_access(uuid, uuid) to authenticated;
grant execute on function brisk_private.is_project_client(uuid, uuid) to authenticated;

-- Keep future objects closed by default when this migration owner creates them.
alter default privileges in schema brisk revoke all on tables from public;
alter default privileges in schema brisk revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema brisk revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges in schema brisk_api revoke execute on functions from public;
alter default privileges in schema brisk_api revoke execute on functions from anon, authenticated, service_role;
alter default privileges in schema brisk_private revoke execute on functions from public;
alter default privileges in schema brisk_private revoke execute on functions from anon, authenticated, service_role;
