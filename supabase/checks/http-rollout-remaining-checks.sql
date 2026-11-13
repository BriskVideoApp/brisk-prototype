-- READ ONLY: remaining hosted prerequisites after the 13 November supplied export.
-- No business contents, email addresses, tokens or Auth secrets are returned.
rollback;
begin read only;
set local statement_timeout = '10s';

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
), head_check as (
select (select count(*) from brisk.projects) as existing_projects,
 count(*) as existing_brief_heads,
 count(*) filter(where unsupported) as heads_needing_review
from assessed
)
select head_check.*, current_user as checking_role,
 (select count(*) = 4 and bool_and(pg_get_userbyid(n.nspowner)=current_user
   and has_schema_privilege(current_user,n.oid,'USAGE')
   and has_schema_privilege(current_user,n.oid,'CREATE'))
  from pg_namespace n where n.nspname in ('brisk','brisk_api','brisk_private','brisk_test_api'))
  as owns_and_can_use_all_four_schemas,
 has_schema_privilege(current_user,'auth','USAGE') as can_use_auth_schema,
 has_table_privilege(current_user,'auth.users','REFERENCES') as can_reference_auth_users,
 has_column_privilege(current_user,'auth.users','id','REFERENCES') as can_reference_auth_user_id
from head_check;
rollback;
