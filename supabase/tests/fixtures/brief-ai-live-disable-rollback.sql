begin;
update brisk_private.brief_ai_live_allowance set disabled_at=clock_timestamp(),count_enabled=false,generation_enabled=false where id=1;
revoke execute on function brisk_test_api.reserve_brief_ai_count(uuid,bigint,uuid,text,text) from authenticated;
revoke execute on function brisk_test_api.record_brief_ai_count(uuid,bigint,uuid,text,text,uuid,integer,text) from authenticated;
revoke execute on function brisk_test_api.read_brief_ai_count(uuid,bigint,uuid,text,text) from authenticated;
revoke execute on function brisk_test_api.reserve_brief_ai_generation(uuid,bigint,uuid,text,text,uuid,text) from authenticated;
-- Preserve all count/generation consumption and the existing fake allowance.
notify pgrst,'reload schema';
commit;
