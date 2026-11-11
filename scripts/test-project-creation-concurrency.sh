#!/usr/bin/env bash
# Sourced by test-backend-foundation.sh with its scoped disposable container.
set -euo pipefail
: "${container_name:?run via test-backend-foundation.sh}"
: "${backend_test_tmp:?run via test-backend-foundation.sh}"

docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
  psql --set ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select brisk_api.save_studio_brief_template('30000000-0000-0000-0000-000000000001',test.project_template_fixture(),2,'concurrent-template-save-01');
SQL

docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
  psql --set ON_ERROR_STOP=1 -U postgres -d postgres >"$backend_test_tmp/template-a.out" 2>&1 <<'SQL' &
set application_name='brisk-template-create-a';
begin;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select brisk_api.create_project_from_template('30000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002',
 (select id from brisk.studio_brief_template_revisions where studio_id='30000000-0000-0000-0000-000000000001'),
 'Concurrent template project',3,'concurrent-template-create-01');
select pg_sleep(5);
commit;
SQL
template_a_pid=$!

template_lock_seen=0
for _ in $(seq 1 50); do
  if [ "$(docker --host=unix:///var/run/docker.sock exec "$container_name" psql --set ON_ERROR_STOP=1 -U postgres -d postgres -Atc "select count(*) from pg_stat_activity where application_name='brisk-template-create-a' and wait_event='PgSleep'")" = "1" ]; then
    template_lock_seen=1
    break
  fi
  sleep 0.1
done
[ "$template_lock_seen" = "1" ] || { echo 'First template transaction not observed' >&2; exit 1; }

docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
  psql --set ON_ERROR_STOP=1 -U postgres -d postgres >"$backend_test_tmp/template-b.out" 2>&1 <<'SQL' &
set application_name='brisk-template-create-b';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select brisk_api.create_project_from_template('30000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002',
 (select id from brisk.studio_brief_template_revisions where studio_id='30000000-0000-0000-0000-000000000001'),
 'Concurrent template project',3,'concurrent-template-create-01');
SQL
template_b_pid=$!
template_wait_seen=0
for _ in $(seq 1 40); do
  if [ "$(docker --host=unix:///var/run/docker.sock exec "$container_name" psql --set ON_ERROR_STOP=1 -U postgres -d postgres -Atc "select count(*) from pg_stat_activity where application_name='brisk-template-create-b' and wait_event_type='Lock'")" = "1" ]; then
    template_wait_seen=1
    break
  fi
  sleep 0.1
done
[ "$template_wait_seen" = "1" ] || { echo 'Concurrent template retry did not demonstrably wait' >&2; exit 1; }
wait "$template_a_pid" || { sed -n '1,100p' "$backend_test_tmp/template-a.out" >&2; exit 1; }
wait "$template_b_pid" || { sed -n '1,100p' "$backend_test_tmp/template-b.out" >&2; exit 1; }
docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
  psql --set ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
select test.assert_true((select count(*)=1 from brisk.projects where name='Concurrent template project'),'concurrent create duplicated project');
select test.assert_true((select count(*)=1 from brisk.project_initial_snapshots where studio_id='30000000-0000-0000-0000-000000000001'),'concurrent create duplicated snapshot');
select test.assert_true((select count(*)=1 from brisk.operations where idempotency_key='concurrent-template-create-01' and completed_at is not null),'concurrent create duplicated operation');
select test.assert_true((select count(*)=2 from brisk.audit_events where project_id in (select id from brisk.projects where name='Concurrent template project')),'concurrent create duplicated or missed project/Brief audits');
select test.assert_true((select count(*)=1 from brisk.brief_revisions where project_id in (select id from brisk.projects where name='Concurrent template project')),'concurrent create duplicated Brief');
SQL
echo 'concurrent template creation replay passed (second session observed waiting)'

# Different operation keys do not bypass the Studio expected-revision lock.
# Hold one creation open, then concurrently try another creation and a template
# replacement with the old revision. Both must wait and fail, not partially write.
docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
 psql --set ON_ERROR_STOP=1 -U postgres -d postgres >"$backend_test_tmp/race-a.out" 2>&1 <<'SQL' &
set application_name='brisk-template-race-a';
begin;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select brisk_api.create_project_from_template('30000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002',
 (select id from brisk.studio_brief_template_revisions where studio_id='30000000-0000-0000-0000-000000000001'),
 'Different-key winner',4,'different-key-create-a-01');
select pg_sleep(5);
commit;
SQL
race_a_pid=$!
race_lock_seen=0
for _ in $(seq 1 50); do
 if [ "$(docker --host=unix:///var/run/docker.sock exec "$container_name" psql --set ON_ERROR_STOP=1 -U postgres -d postgres -Atc "select count(*) from pg_stat_activity where application_name='brisk-template-race-a' and wait_event='PgSleep'")" = "1" ]; then race_lock_seen=1; break; fi
 sleep 0.1
done
[ "$race_lock_seen" = "1" ] || { echo 'Race creation transaction not observed' >&2; exit 1; }
docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
 psql --set ON_ERROR_STOP=1 -U postgres -d postgres >"$backend_test_tmp/race-b.out" 2>&1 <<'SQL' &
set application_name='brisk-template-race-b';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select brisk_api.create_project_from_template('30000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002',
 (select id from brisk.studio_brief_template_revisions where studio_id='30000000-0000-0000-0000-000000000001'),
 'Different-key loser',4,'different-key-create-b-01');
SQL
race_b_pid=$!
docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
 psql --set ON_ERROR_STOP=1 -U postgres -d postgres >"$backend_test_tmp/race-c.out" 2>&1 <<'SQL' &
set application_name='brisk-template-race-c';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select brisk_api.save_studio_brief_template('30000000-0000-0000-0000-000000000001',
 jsonb_set(test.project_template_fixture(),'{name}','"Concurrent replacement"'),4,'concurrent-replace-template-01');
SQL
race_c_pid=$!
race_wait_seen=0
for _ in $(seq 1 40); do
 if [ "$(docker --host=unix:///var/run/docker.sock exec "$container_name" psql --set ON_ERROR_STOP=1 -U postgres -d postgres -Atc "select count(*) from pg_stat_activity where application_name in ('brisk-template-race-b','brisk-template-race-c') and wait_event_type='Lock'")" = "2" ]; then race_wait_seen=1; break; fi
 sleep 0.1
done
[ "$race_wait_seen" = "1" ] || { echo 'Competing creation/template update did not demonstrably wait' >&2; exit 1; }
wait "$race_a_pid" || { sed -n '1,100p' "$backend_test_tmp/race-a.out" >&2; exit 1; }
if wait "$race_b_pid"; then echo 'Different-key stale creation unexpectedly succeeded' >&2; exit 1; fi
if wait "$race_c_pid"; then echo 'Concurrent stale template replacement unexpectedly succeeded' >&2; exit 1; fi
if ! rg --fixed-strings 'Stale Studio revision' "$backend_test_tmp/race-b.out" >/dev/null; then
 sed -n '1,100p' "$backend_test_tmp/race-b.out" >&2; exit 1
fi
if ! rg --fixed-strings 'Stale Studio revision' "$backend_test_tmp/race-c.out" >/dev/null; then
 sed -n '1,100p' "$backend_test_tmp/race-c.out" >&2; exit 1
fi
docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
 psql --set ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
select test.assert_true((select count(*)=1 from brisk.projects where name='Different-key winner'),'race winner missing');
select test.assert_true((select count(*)=0 from brisk.projects where name='Different-key loser'),'stale competing creation persisted');
select test.assert_true((select count(*)=0 from brisk.operations where idempotency_key in ('different-key-create-b-01','concurrent-replace-template-01')),'failed competing operations persisted');
select test.assert_true((select count(*)=1 from brisk.studio_brief_template_revisions where studio_id='30000000-0000-0000-0000-000000000001'),'stale template update persisted');
select test.assert_true((select revision=5 from brisk.studios where id='30000000-0000-0000-0000-000000000001'),'race revision incorrect');
select test.assert_true((select count(*)=2 from brisk.audit_events where project_id in (select id from brisk.projects where name='Different-key winner')),'race winner audits incorrect');
SQL
echo 'different-key creation and concurrent template replacement passed (both contenders observed waiting)'
