#!/usr/bin/env bash
# Disposable local database fixture only. Owner-level fixture updates simulate
# a membership change during a queued command; no hosted role operation.
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres <<'SQL'
update brisk.studio_memberships set access_level='studio_staff' where studio_id='71000000-0000-0000-0000-000000000001' and user_id='00000000-0000-0000-0000-000000000003';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select brisk_test_api.read_brief_draft('73000000-0000-0000-0000-000000000002')#>>'{brief,revision_id}' as base \gset
select brisk_test_api.transition_brief('73000000-0000-0000-0000-000000000002','send',11,:'base','review-role-race-setup');
SQL
# Hold only the project row while a Staff Send begins and waits for it.
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres > "$backend_test_tmp/role-lock.out" 2>&1 <<'SQL' &
begin;
select id from brisk.projects where id='73000000-0000-0000-0000-000000000002' for update;
select pg_advisory_xact_lock(7711007);
select pg_sleep(5);
commit;
SQL
role_lock_pid=$!
role_lock_seen=0
for _ in $(seq 1 100); do
 n="$(docker --host=unix:///var/run/docker.sock exec "$container_name" psql -U postgres -Atc "select count(*) from pg_locks where locktype='advisory' and objid=7711007 and granted")"
 if [ "$n" -gt 0 ]; then role_lock_seen=1; break; fi
 sleep 0.05
done
[ "$role_lock_seen" = 1 ] || { echo 'Role-race project lock not observed'; exit 1; }
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres > "$backend_test_tmp/role-send.out" 2>&1 <<'SQL' &
set application_name='brisk-downgrade-send';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
select brisk_test_api.read_brief_draft('73000000-0000-0000-0000-000000000002')#>>'{brief,revision_id}' as base \gset
select test.expect_error(format('select brisk_test_api.transition_brief(''73000000-0000-0000-0000-000000000002'',''send'',12,%L,''review-queued-free-send'')',:'base'),'42501','queued Staff Send must reject after downgrade to assigned Freelancer');
SQL
role_send_pid=$!
role_wait_seen=0
for _ in $(seq 1 100); do
 n="$(docker --host=unix:///var/run/docker.sock exec "$container_name" psql -U postgres -Atc "select count(*) from pg_stat_activity where application_name='brisk-downgrade-send' and wait_event_type='Lock'")"
 if [ "$n" -gt 0 ]; then role_wait_seen=1; break; fi
 sleep 0.05
done
[ "$role_wait_seen" = 1 ] || { echo 'Queued Send lock wait not observed'; exit 1; }
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres <<'SQL'
update brisk.studio_memberships set access_level='studio_freelancer' where studio_id='71000000-0000-0000-0000-000000000001' and user_id='00000000-0000-0000-0000-000000000003';
select test.assert_true(exists(select 1 from pg_stat_activity where application_name='brisk-downgrade-send' and wait_event_type='Lock'),'downgrade happened while Send was still waiting');
SQL
wait "$role_lock_pid" || { cat "$backend_test_tmp/role-lock.out"; exit 1; }
wait "$role_send_pid" || { cat "$backend_test_tmp/role-send.out"; exit 1; }
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres <<'SQL'
select test.assert_true((select revision from brisk.projects where id='73000000-0000-0000-0000-000000000002')=12,'rejected queued Send did not advance project');
select test.assert_true((select count(*) from brisk.brief_handoffs where project_id='73000000-0000-0000-0000-000000000002')=1,'rejected queued Send did not create handoff');
select test.assert_true(not exists(select 1 from brisk.operations where idempotency_key='review-queued-free-send'),'rejected queued Send rolled back operation');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
select test.assert_true(brisk_private.can_work_brief('73000000-0000-0000-0000-000000000002'),'downgraded assigned Freelancer retains read/save, not Send');
SQL
echo 'queued Send role-downgrade race passed (wait observed, assigned Freelancer denied)'
