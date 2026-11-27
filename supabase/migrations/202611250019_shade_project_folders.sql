-- Draft database backing for the server-side Shade binding.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '15s';

create table brisk_private.shade_project_folders (
  project_id uuid primary key,
  studio_id uuid not null,
  shade_workspace_id text not null check (octet_length(shade_workspace_id) between 1 and 512 and btrim(shade_workspace_id) = shade_workspace_id),
  shade_drive_id text not null check (octet_length(shade_drive_id) between 1 and 512 and btrim(shade_drive_id) = shade_drive_id),
  shade_folder_id text not null check (octet_length(shade_folder_id) between 1 and 512 and btrim(shade_folder_id) = shade_folder_id),
  shade_parent_id text not null check (octet_length(shade_parent_id) between 1 and 512 and btrim(shade_parent_id) = shade_parent_id),
  created_at timestamptz not null default clock_timestamp(),
  constraint shade_folder_is_child check (shade_folder_id <> shade_parent_id),
  foreign key (studio_id, project_id) references brisk.projects(studio_id, id) on delete restrict,
  unique (shade_workspace_id, shade_drive_id, shade_folder_id)
);

alter table brisk_private.shade_project_folders enable row level security;
revoke all on brisk_private.shade_project_folders from public, anon, authenticated, service_role;

-- The caller gets the saved winner on retry. A binding is immutable through this command.
create function brisk_private.bind_shade_project_folder(
  p_project_id uuid, p_studio_id uuid, p_workspace_id text,
  p_drive_id text, p_folder_id text, p_parent_id text
) returns brisk_private.shade_project_folders
language plpgsql volatile set search_path = pg_catalog
as $$
declare v_binding brisk_private.shade_project_folders;
begin
  perform 1 from brisk.projects
  where id = p_project_id and studio_id = p_studio_id and archived_at is null
  for share;
  if not found then
    raise exception 'Active Studio project required for a Shade binding' using errcode = '42501';
  end if;

  insert into brisk_private.shade_project_folders
    (project_id, studio_id, shade_workspace_id, shade_drive_id, shade_folder_id, shade_parent_id)
  values (p_project_id, p_studio_id, p_workspace_id, p_drive_id, p_folder_id, p_parent_id)
  on conflict (project_id) do nothing returning * into v_binding;
  if not found then
    select * into strict v_binding from brisk_private.shade_project_folders
    where project_id = p_project_id and studio_id = p_studio_id;
  end if;
  return v_binding;
end $$;

revoke all on function brisk_private.bind_shade_project_folder(uuid,uuid,text,text,text,text)
  from public, anon, authenticated, service_role;

-- Retain the attempt even if the provider response is lost before the folder is bound.
create table brisk_private.shade_copy_attempts (
  project_id uuid primary key,
  studio_id uuid not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  claimed_at timestamptz not null default clock_timestamp(),
  foreign key (studio_id, project_id) references brisk.projects(studio_id, id) on delete restrict
);
alter table brisk_private.shade_copy_attempts enable row level security;
revoke all on brisk_private.shade_copy_attempts from public, anon, authenticated, service_role;

create function brisk_private.claim_shade_copy_attempt(p_project_id uuid, p_studio_id uuid, p_fingerprint text)
returns boolean language plpgsql volatile set search_path = pg_catalog
as $$
declare v_fingerprint text;
begin
  perform 1 from brisk.projects
  where id = p_project_id and studio_id = p_studio_id and archived_at is null
  for share;
  if not found then
    raise exception 'Active Studio project required for a Shade copy' using errcode = '42501';
  end if;
  if p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid Shade copy fingerprint' using errcode = '22023';
  end if;

  insert into brisk_private.shade_copy_attempts(project_id, studio_id, fingerprint)
  values (p_project_id, p_studio_id, p_fingerprint) on conflict (project_id) do nothing;
  if found then return true; end if;

  select fingerprint into strict v_fingerprint from brisk_private.shade_copy_attempts
  where project_id = p_project_id and studio_id = p_studio_id;
  if v_fingerprint is distinct from p_fingerprint then
    raise exception 'Shade copy scope changed after the original attempt' using errcode = 'PT409';
  end if;
  return false;
end $$;

revoke all on function brisk_private.claim_shade_copy_attempt(uuid,uuid,text)
  from public, anon, authenticated, service_role;

commit;
