-- READ ONLY. Supplemental action-time checks for the 001-006 -> 007-009 rollout.
-- Select the isolated project ujfxeoyfpobxvvhdxqnu in the connector/dashboard first.
-- This does not establish project identity, full catalog parity or backup coverage.
-- No business content, email addresses, tokens or Auth secrets are returned.
begin read only;
set local statement_timeout = '10s';

select current_database() as database_name, current_user as current_role,
 session_user as session_role, current_setting('server_version') as server_version,
 to_regclass('supabase_migrations.schema_migrations') is not null as history_table_exists;

select name, to_regclass(name) is not null as present
from (values ('brisk.brief_collaborators'), ('brisk.brief_handoffs'),
 ('brisk.brief_visibility')) names(name) order by name;

select n.nspname as schema_name, p.proname as function_name,
 pg_get_function_identity_arguments(p.oid) as arguments,
 md5(pg_get_functiondef(p.oid)) as definition_md5,
 p.prosecdef as security_definer, p.proconfig as settings,
 pg_get_userbyid(p.proowner) as owner, p.proacl::text as acl
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('brisk_api','brisk_private','brisk_test_api') and p.prokind='f'
order by n.nspname,p.proname,pg_get_function_identity_arguments(p.oid);

select n.nspname as schema_name, pg_get_userbyid(n.nspowner) as owner,
 has_schema_privilege(current_user,n.oid,'USAGE') as usage,
 has_schema_privilege(current_user,n.oid,'CREATE') as create_allowed
from pg_namespace n
where n.nspname in ('brisk','brisk_api','brisk_private','brisk_test_api') order by n.nspname;
select has_schema_privilege(current_user,'auth','USAGE') as auth_usage,
 has_table_privilege(current_user,'auth.users','REFERENCES') as auth_table_references,
 has_column_privilege(current_user,'auth.users','id','REFERENCES') as auth_id_references;

-- On a clean 001-006 upgrade, 007's collaborators table starts empty, so 008
-- marks existing projects private and 009 publishes their current heads.
-- Review any nonzero unsupported count before running 009. Never strip fields.
with heads as (
 select distinct on (project_id) project_id,content from brisk.brief_revisions
 order by project_id,revision_number desc
), assessed as (
 select project_id,
  jsonb_typeof(content) is distinct from 'object'
  or jsonb_typeof(content->'fields') is distinct from 'object'
  or (content - 'logline' - 'fields') <> '{}'::jsonb
  or exists(select 1 from jsonb_each(case when jsonb_typeof(content->'fields')='object'
    then content->'fields' else '{}'::jsonb end) f
    where jsonb_typeof(f.value) is distinct from 'object'
     or (f.value - 'id' - 'label' - 'value' - 'required' - 'confidence' - 'source') <> '{}'::jsonb)
  as unsupported
 from heads
)
select (select count(*) from brisk.projects) as existing_projects,
 count(*) as existing_brief_heads,
 count(*) filter(where unsupported) as heads_needing_review
from assessed;

-- Timestamps are indicators only: deletes, direct writes and schema/config
-- changes need not appear here. Zero later events is not proof of full backup.
select (select max(occurred_at) from brisk.audit_events) as latest_audit,
 (select max(created_at) from brisk.operations) as latest_operation_created,
 (select max(completed_at) from brisk.operations) as latest_operation_completed,
 (select max(created_at) from brisk.brief_revisions) as latest_brief,
 (select max(created_at) from brisk.project_initial_snapshots) as latest_initial_snapshot;
rollback;

-- If history_table_exists is true, separately run this read-only query:
-- begin read only;
-- select version,name from supabase_migrations.schema_migrations order by version;
-- rollback;
-- On hosted Supabase only (the local Auth stub omits these columns), also run:
-- begin read only;
-- select max(created_at) as latest_auth_created,max(updated_at) as latest_auth_updated from auth.users;
-- rollback;
