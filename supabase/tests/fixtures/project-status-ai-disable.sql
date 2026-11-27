-- Close only this trial. Preserve every consumption and receipt field.
begin;
set local lock_timeout='5s';
set local statement_timeout='15s';
update brisk_private.project_status_ai_allowance set count_enabled=false,generation_enabled=false,
 disabled_at=coalesce(disabled_at,clock_timestamp()) where id=1;
commit;
