#!/usr/bin/env bash
set -euo pipefail

# Local disposable engines only; never accept a hosted database URL.
postgres_major="${BRISK_TEST_POSTGRES_MAJOR:-16}"
case "$postgres_major" in
  16|17) ;;
  *) echo 'BRISK_TEST_POSTGRES_MAJOR must be 16 or 17' >&2; exit 2 ;;
esac

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
container_name="brisk-postgres-test-${RANDOM}-$$"
backend_test_tmp="$(mktemp -d /tmp/brisk-backend-test-XXXXXX)"

cleanup() {
  docker --host=unix:///var/run/docker.sock rm -f "$container_name" >/dev/null 2>&1 || true
  rm -rf "$backend_test_tmp"
}
trap cleanup EXIT

docker --host=unix:///var/run/docker.sock run --detach --rm \
  --pull never --network none --name "$container_name" \
  --env POSTGRES_HOST_AUTH_METHOD=trust \
  "postgres:${postgres_major}-alpine" >/dev/null

for _ in $(seq 1 30); do
  if docker --host=unix:///var/run/docker.sock exec "$container_name" pg_isready -U postgres >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

docker --host=unix:///var/run/docker.sock exec "$container_name" pg_isready -U postgres >/dev/null
docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
  psql --set ON_ERROR_STOP=1 --username postgres --dbname postgres < "$repo_root/supabase/tests/bootstrap.sql"
for migration_file in "$repo_root"/supabase/migrations/20261{030,110}*.sql; do
  docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
    psql --set ON_ERROR_STOP=1 --username postgres --dbname postgres < "$migration_file"
done
sed -n '1,$p' \
  "$repo_root/supabase/tests/foundation_test.sql" \
  "$repo_root/supabase/tests/offline_contracts_test.sql" \
  "$repo_root/supabase/tests/brief_integration_test.sql" \
  "$repo_root/supabase/tests/project_creation_test.sql" \
  | docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
      psql --set ON_ERROR_STOP=1 --set "first_slice_template=$(< "$repo_root/supabase/tests/fixtures/first-slice-template.json")" --username postgres --dbname postgres

# Two sessions submit the same project-creation command. The first holds its
# transaction open after completion; the second must wait and then replay the
# stored result without adding a project or audit event.
docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
  psql --set ON_ERROR_STOP=1 --username postgres --dbname postgres <<'SQL'
insert into brisk.studios(id, name)
values ('30000000-0000-0000-0000-000000000001', 'Concurrent Replay Studio');
insert into brisk.studio_memberships(studio_id, user_id, access_level)
values ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'studio_admin');
insert into brisk.client_companies(id, studio_id, name)
values ('30000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'Concurrent Replay Client');
SQL

docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
  psql --set ON_ERROR_STOP=1 --username postgres --dbname postgres \
  >"$backend_test_tmp/replay-a.out" 2>&1 <<'SQL' &
begin;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select brisk_api.create_project(
  '30000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000002',
  'Concurrent Replay Project', 'CONCURRENT-REPLAY', 1,
  'concurrent-project-create-0001'
);
select pg_sleep(2);
commit;
SQL
replay_a_pid=$!

replay_lock_seen=0
for _ in $(seq 1 50); do
  replay_advisory_lock_count="$(
    docker --host=unix:///var/run/docker.sock exec "$container_name" \
    psql --set ON_ERROR_STOP=1 --username postgres --dbname postgres --tuples-only --no-align \
    --command "select count(*) from pg_locks where locktype = 'advisory' and granted"
  )"
  if [ "$replay_advisory_lock_count" -ge 1 ]; then
    replay_lock_seen=1
    break
  fi
  sleep 0.1
done
if [ "$replay_lock_seen" -ne 1 ]; then
  wait "$replay_a_pid" || true
  echo "Concurrent replay test did not observe the in-flight operation." >&2
  exit 1
fi

docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
  psql --set ON_ERROR_STOP=1 --username postgres --dbname postgres \
  >"$backend_test_tmp/replay-b.out" 2>&1 <<'SQL' &
begin;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select brisk_api.create_project(
  '30000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000002',
  'Concurrent Replay Project', 'CONCURRENT-REPLAY', 1,
  'concurrent-project-create-0001'
);
commit;
SQL
replay_b_pid=$!

if ! wait "$replay_a_pid"; then
  sed -n '1,120p' "$backend_test_tmp/replay-a.out" >&2
  exit 1
fi
if ! wait "$replay_b_pid"; then
  sed -n '1,120p' "$backend_test_tmp/replay-b.out" >&2
  exit 1
fi

replay_counts="$(
  docker --host=unix:///var/run/docker.sock exec "$container_name" \
  psql --set ON_ERROR_STOP=1 --username postgres --dbname postgres --tuples-only --no-align \
  --field-separator=, --command "
    select
      (select count(*) from brisk.projects where project_code = 'CONCURRENT-REPLAY'),
      (select count(*) from brisk.audit_events where action = 'project.created' and project_id in
        (select id from brisk.projects where project_code = 'CONCURRENT-REPLAY')),
      (select count(*) from brisk.operations where idempotency_key = 'concurrent-project-create-0001' and completed_at is not null)"
)"
if [ "$replay_counts" != "1,1,1" ]; then
  echo "Concurrent replay counts were $replay_counts instead of 1,1,1." >&2
  exit 1
fi
echo "concurrent project idempotency replay passed"

# Deterministically hold one Admin demotion open while a second session tries
# to demote the remaining Admin. The second transaction must fail after waiting
# for the Studio-scoped transaction lock, leaving exactly one active Admin.
docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
  psql --set ON_ERROR_STOP=1 --username postgres --dbname postgres <<'SQL'
insert into brisk.studios(id, name)
values ('20000000-0000-0000-0000-000000000001', 'Concurrent Admin Test Studio');
insert into brisk.studio_memberships(studio_id, user_id, access_level) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'studio_admin'),
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'studio_admin');
SQL

docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
  psql --set ON_ERROR_STOP=1 --username postgres --dbname postgres \
  >"$backend_test_tmp/admin-a.out" 2>&1 <<'SQL' &
begin;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select brisk_api.set_studio_membership_access(
  '20000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000001',
  'studio_staff', 1, 'concurrent-admin-demote-a'
);
select pg_sleep(2);
commit;
SQL
admin_a_pid=$!

lock_seen=0
for _ in $(seq 1 50); do
  advisory_lock_count="$(
    docker --host=unix:///var/run/docker.sock exec "$container_name" \
    psql --set ON_ERROR_STOP=1 --username postgres --dbname postgres --tuples-only --no-align \
    --command "select count(*) from pg_locks where locktype = 'advisory' and granted"
  )"
  if [ "$advisory_lock_count" -ge 1 ]; then
    lock_seen=1
    break
  fi
  sleep 0.1
done

if [ "$lock_seen" -ne 1 ]; then
  wait "$admin_a_pid" || true
  echo "Concurrent Admin test did not observe the transaction lock." >&2
  exit 1
fi

set +e
docker --host=unix:///var/run/docker.sock exec -i "$container_name" \
  psql --set ON_ERROR_STOP=1 --username postgres --dbname postgres \
  >"$backend_test_tmp/admin-b.out" 2>&1 <<'SQL'
begin;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select brisk_api.set_studio_membership_access(
  '20000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002',
  'studio_staff',
  2,
  'concurrent-admin-demote-b'
);
commit;
SQL
admin_b_status=$?
set -e

if ! wait "$admin_a_pid"; then
  sed -n '1,120p' "$backend_test_tmp/admin-a.out" >&2
  exit 1
fi
if [ "$admin_b_status" -eq 0 ]; then
  echo "Concurrent last-Admin demotion unexpectedly succeeded." >&2
  exit 1
fi
if ! rg --fixed-strings "A Studio must retain at least one active Studio Admin" "$backend_test_tmp/admin-b.out" >/dev/null; then
  sed -n '1,120p' "$backend_test_tmp/admin-b.out" >&2
  exit 1
fi

active_admin_count="$(
  docker --host=unix:///var/run/docker.sock exec "$container_name" \
  psql --set ON_ERROR_STOP=1 --username postgres --dbname postgres --tuples-only --no-align \
  --command "select count(*) from brisk.studio_memberships where studio_id = '20000000-0000-0000-0000-000000000001' and access_level = 'studio_admin' and state = 'active'"
)"
if [ "$active_admin_count" -ne 1 ]; then
  echo "Concurrent Admin test left $active_admin_count active Admins instead of 1." >&2
  exit 1
fi

echo "concurrent last-Admin regression passed"

# Uses this same disposable database; no second implementation/test service.
source "$repo_root/scripts/test-project-creation-concurrency.sh"

# The new contract is tested after unchanged historical migration regressions.
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/migrations/202611110007_shared_working_brief.sql"
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/tests/shared_working_brief_test.sql"

source "$repo_root/scripts/test-shared-brief-concurrency.sh"

docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/tests/shared_brief_review_regressions.sql"

source "$repo_root/scripts/test-shared-handoff-concurrency.sh"
source "$repo_root/scripts/test-shared-handoff-role-race.sh"

# Preserve 007 regression evidence before testing its explicitly superseding contract.
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/migrations/202611120008_brief_visibility.sql"
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/tests/brief_visibility_test.sql"
source "$repo_root/scripts/test-brief-privacy-concurrency.sh"

# Privacy is deferred; retain historical 008 evidence before checking the current rule.
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/migrations/202611130009_brief_always_visible.sql"
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/tests/brief_always_visible_test.sql"

# 016 depends on the foundation only. The separate AI experiments stay out of this fixture.
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/migrations/202611230016_internal_project_chat.sql"
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/tests/internal_project_chat_test.sql"
echo "Internal project chat acceptance passed"

docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/migrations/202611230017_internal_cut_review.sql"
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/tests/internal_cut_review_test.sql"
echo "Internal cut review acceptance passed"

docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/migrations/202611250019_shade_project_folders.sql"
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/tests/shade_project_folders_test.sql"
echo "Shade project folder binding acceptance passed"

docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/migrations/20261125054827_google_studio_onboarding.sql"
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/tests/google_studio_onboarding_test.sql"
echo "Google Studio onboarding acceptance passed"

docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/migrations/20261126010642_studio_onboarding_owner_name.sql"
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/tests/studio_onboarding_owner_name_test.sql"
echo "Studio onboarding owner name acceptance passed"

docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/migrations/20261126013405_complete_studio_onboarding.sql"
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/tests/complete_studio_onboarding_test.sql"
echo "Complete Studio onboarding acceptance passed"

docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/migrations/20261126025751_ask_brisk_preview_budget.sql"
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/tests/brief_ai_draft_reservation_test.sql"
echo "Ask Brisk draft reservation acceptance passed"

docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/migrations/202611270001_studio_references.sql"
docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/supabase/tests/studio_references_test.sql"
echo "Shared Studio references acceptance passed"

for file in supabase/migrations/202611290001_shared_studio_work.sql \
  supabase/migrations/20261129091702_work_project_invitations.sql \
  supabase/migrations/20261129094721_client_project_chat.sql \
  supabase/migrations/20261129095322_invitation_email_delivery.sql supabase/tests/work_invitations_test.sql; do
  docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/$file"
done
echo "Studio invitations and Client Chat acceptance passed"

for file in supabase/migrations/20261129100121_shared_work_scripts.sql supabase/tests/shared_work_scripts_test.sql; do
  docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/$file"
done
echo "Shared Script and release acceptance passed"

for file in supabase/migrations/20261129213150_shared_work_edits.sql supabase/tests/shared_work_edits_test.sql; do
  docker --host=unix:///var/run/docker.sock exec -i "$container_name" psql -v ON_ERROR_STOP=1 -U postgres < "$repo_root/$file"
done
echo "Shared Edit and release acceptance passed"
