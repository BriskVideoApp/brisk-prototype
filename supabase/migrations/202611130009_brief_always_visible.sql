-- LOCAL ONLY. Requires separate approval with the compatible screen before hosted use.
-- Brief privacy is deferred. Current Briefs are visible to active project Clients;
-- earlier private revision history and Studio-only comments remain protected.
begin;
lock table brisk.projects in share row exclusive mode;
lock table brisk.brief_visibility in access exclusive mode;

-- Do not publish unreviewed legacy extra fields while making an old head visible.
-- Abort the whole migration for explicit review instead of deleting or leaking them.
do $$ begin
 if exists (
  select 1 from brisk.brief_visibility v
  join lateral (select r.content from brisk.brief_revisions r where r.project_id=v.project_id
                order by r.revision_number desc limit 1) head on true
  where v.is_private and ((head.content - 'logline' - 'fields') <> '{}'::jsonb
   or exists(select 1 from jsonb_each(head.content->'fields') f
    where (f.value - 'id' - 'label' - 'value' - 'required' - 'confidence' - 'source') <> '{}'::jsonb))
 ) then raise exception 'Review unsupported legacy Brief fields before enabling project-client visibility' using errcode='23514'; end if;
end $$;

-- Invalidate editors opened under the earlier visibility rule.
update brisk.projects p set revision=revision+1
 where exists(select 1 from brisk.brief_visibility v where v.project_id=p.id and v.is_private);
update brisk.brief_visibility v set is_private=false,
 first_client_revision=greatest(v.first_client_revision,
  coalesce((select max(r.revision_number) from brisk.brief_revisions r where r.project_id=v.project_id),1))
 where v.is_private;
alter table brisk.brief_visibility add constraint brief_visibility_always_visible check(not is_private);

-- Close the old command as well as removing its UI. Keep its historical definition
-- for provenance; neither ordinary callers nor the service role may execute it.
revoke all on function brisk_test_api.make_brief_private(uuid,bigint,uuid,text)
 from public,anon,authenticated,service_role;
commit;
