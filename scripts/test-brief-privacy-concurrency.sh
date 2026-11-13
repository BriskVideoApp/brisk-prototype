# Sourced by the disposable database runner after the 008 assertions.
# A Client who loaded the visible Brief queues a save while Staff make it private.
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres \
 >"$backend_test_tmp/privacy-a.out" 2>&1 <<'SQL' &
begin;
set application_name='brisk-privacy-change';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select brisk_test_api.read_brief_draft('83000000-0000-0000-0000-000000000001')#>>'{brief,revision_id}' as head \gset
select brisk_test_api.make_brief_private('83000000-0000-0000-0000-000000000001',13,:'head','visibility-race-private');
select pg_sleep(4);
commit;
SQL
privacy_pid=$!
privacy_seen=0
for _ in $(seq 1 60); do
 n="$(docker --host=unix:///var/run/docker.sock exec "$container_name" psql -U postgres -Atc "select count(*) from pg_stat_activity where application_name='brisk-privacy-change' and wait_event='PgSleep'")"
 if [ "$n" -gt 0 ]; then privacy_seen=1; break; fi
 sleep 0.05
done
[ "$privacy_seen" = 1 ] || { echo 'Privacy transaction not observed'; exit 1; }
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres \
 >"$backend_test_tmp/privacy-b.out" 2>&1 <<'SQL' &
set application_name='brisk-queued-client-save';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',false);
select brisk_test_api.read_brief_draft('83000000-0000-0000-0000-000000000001')#>>'{brief,revision_id}' as head \gset
select test.expect_error(format('select brisk_test_api.save_brief_draft(''83000000-0000-0000-0000-000000000001'',test.valid_brief_content(''queued private overwrite''),13,%L,''visibility-queued-save'')',:'head'),'40001','queued save cannot cross privacy change');
SQL
privacy_save_pid=$!
privacy_wait=0
for _ in $(seq 1 60); do
 n="$(docker --host=unix:///var/run/docker.sock exec "$container_name" psql -U postgres -Atc "select count(*) from pg_stat_activity where application_name='brisk-queued-client-save' and wait_event_type='Lock'")"
 if [ "$n" -gt 0 ]; then privacy_wait=1; break; fi
 sleep 0.05
done
[ "$privacy_wait" = 1 ] || { echo 'Queued Client save lock wait not observed'; exit 1; }
wait "$privacy_pid" || { cat "$backend_test_tmp/privacy-a.out"; exit 1; }
wait "$privacy_save_pid" || { cat "$backend_test_tmp/privacy-b.out"; exit 1; }
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres <<'SQL'
select test.assert_true((select revision from brisk.projects where id='83000000-0000-0000-0000-000000000001')=14,'only privacy change advanced project');
select test.assert_true(not exists(select 1 from brisk.operations where idempotency_key='visibility-queued-save'),'queued save rolled back operation');
select test.assert_true((select count(*) from brisk.brief_revisions where project_id='83000000-0000-0000-0000-000000000001')=5,'queued save appended nothing');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',false);
select test.assert_true(brisk_test_api.read_brief_draft('83000000-0000-0000-0000-000000000001') is null,'Client cannot reload after privacy commit');
SQL
echo 'queued Client save versus Make private passed (lock wait observed)'
