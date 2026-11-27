-- REVIEW DRAFT ONLY. Disable this addition, retaining the consumed tombstone.
-- Revert the fake-guard preview to the recorded prior deployment separately.
-- Do not delete/reseed allowance rows or rewrite migration history.
begin;
update brisk_private.brief_ai_test_allowance
  set disabled_at = coalesce(disabled_at, clock_timestamp()) where id = 1;
revoke all on function brisk_test_api.reserve_fake_brief_ai_attempt(uuid,bigint,uuid)
  from public, anon, authenticated, service_role;
notify pgrst, 'reload schema';
commit;
