#!/usr/bin/env bash
# Sourced by the disposable-container runner after shared fixtures.
# Observe the first writer's held transaction lock before racing the Client.
shared_base="$(docker --host=unix:///var/run/docker.sock exec "$container_name" psql -U postgres -Atc "select id from brisk.brief_revisions where project_id='73000000-0000-0000-0000-000000000001' order by revision_number desc limit 1")"
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -v base="$shared_base" -U postgres > "$backend_test_tmp/shared-a.out" 2>&1 <<'SQL' &
begin;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select brisk_test_api.save_brief_draft('73000000-0000-0000-0000-000000000001',test.valid_brief_content('Race winner'),10,:'base','shared-concurrent-a01');
select pg_sleep(2);
commit;
SQL
shared_a_pid=$!
for _ in $(seq 1 100); do
 shared_lock="$(docker --host=unix:///var/run/docker.sock exec "$container_name" psql -U postgres -Atc "select count(*) from pg_locks where locktype='advisory' and granted")"
 [ "$shared_lock" -gt 0 ] && break
 sleep 0.05
done
[ "$shared_lock" -gt 0 ] || { echo 'Writer lock not observed'; exit 1; }
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -v base="$shared_base" -U postgres > "$backend_test_tmp/shared-b.out" 2>&1 <<'SQL' &
begin;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select test.expect_error(format('select brisk_test_api.save_brief_draft(''73000000-0000-0000-0000-000000000001'',test.valid_brief_content(''Race loser''),10,%L,''shared-concurrent-b01'')',:'base'),'40001','concurrent stale writer must fail');

commit;
SQL
shared_b_pid=$!
wait "$shared_a_pid" || { cat "$backend_test_tmp/shared-a.out"; exit 1; }
wait "$shared_b_pid" || { cat "$backend_test_tmp/shared-b.out"; exit 1; }
shared_count="$(docker --host=unix:///var/run/docker.sock exec "$container_name" psql -U postgres -Atc "select count(*) from brisk.brief_revisions where project_id='73000000-0000-0000-0000-000000000001'")"
[ "$shared_count" = 5 ] || { echo 'Concurrent writer appended an extra revision'; exit 1; }
echo 'shared Brief concurrent Staff/Client stale writer passed (lock observed, one new revision)'
