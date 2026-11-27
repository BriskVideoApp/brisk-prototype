-- Reviewed row-only rollback candidate. No claim, receipt or grant changes.
begin;
set local lock_timeout='5s';
set local statement_timeout='10s';
do $$
declare v_rows integer;
begin
 update brisk_private.brief_ai_live_replacement_allowance
 set disabled_at=clock_timestamp(),count_enabled=false,generation_enabled=false
 where id=1 and project_id='d31eaa64-c2e8-4002-bd9c-8d16ee1bb415'
 and expected_project_revision=13 and brief_revision_id='95ac11f1-5a34-4666-89de-c487ad74ba7c'
 and payload_sha256='0528a24664a993886806feb85cef1dd63310ef8064785cd2e0cc09f2c6752743'
 and input_sha256='69b05e718e853221123c490ff518d88aec01288538e4dd8099dff218d419e1c8';
 get diagnostics v_rows=row_count;
 if v_rows<>1 then raise exception 'Pinned replacement allowance changed; stop'; end if;
end $$;
commit;
