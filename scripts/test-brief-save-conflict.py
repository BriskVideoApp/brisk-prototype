#!/usr/bin/env python3
"""Bounded ordinary Brief regressions on cached, network-isolated PostgreSQL 17.

No remote URL, image pull, hosted credentials, or unrelated test suites.
PostgREST is not emulated: this runner verifies SQL, not its HTTP retry policy.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
DOCKER = [shutil.which('docker') or 'docker', '--host=unix:///var/run/docker.sock']
ENV = {'PATH': os.defpath}
CONTAINER = 'brisk-pt409-' + uuid.uuid4().hex[:12]
PROJECT = '73000000-0000-0000-0000-000000000001'
ACTOR = '00000000-0000-0000-0000-000000000001'
MIGRATION = ROOT / 'supabase/migrations/202611190010_brief_save_conflict.sql'
PSQL = DOCKER + ['exec', '-i', CONTAINER, 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-At']


def run(args, data=None, timeout=30):
    result = subprocess.run(args, input=data, text=True, capture_output=True, env=ENV, timeout=timeout)
    if result.returncode:
        raise RuntimeError(result.stderr or result.stdout)
    return result.stdout.strip()


def sql(statement):
    return run(PSQL, statement)


def snapshot():
    return json.loads(sql("""select jsonb_build_object(
      'functions',(select jsonb_object_agg(p.oid::regprocedure::text,jsonb_build_object(
        'definition',pg_get_functiondef(p.oid),'owner',p.proowner,'acl',p.proacl,'config',p.proconfig,'security_definer',p.prosecdef))
        from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('brisk_private','brisk_api','brisk_test_api')),
      'data',(select jsonb_object_agg(c.relname,query_to_xml(format('select * from brisk.%I t order by to_jsonb(t)::text',c.relname),false,true,'' )::text)
        from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='brisk' and c.relkind='r'));
    """))


def await_condition(query, label):
    end = time.monotonic() + 8
    while time.monotonic() < end:
        if sql(query) == 't':
            return
        time.sleep(0.1)
    raise AssertionError(label)


created = False
try:
    run(DOCKER + ['run', '--detach', '--rm', '--pull', 'never', '--network', 'none', '--name', CONTAINER,
                  '--env', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:17-alpine'])
    created = True
    for attempt in range(30):
        ready = subprocess.run(DOCKER + ['exec', CONTAINER, 'pg_isready', '-U', 'postgres'],
                               capture_output=True, env=ENV, timeout=5)
        if ready.returncode == 0:
            break
        time.sleep(0.2)
    else:
        raise RuntimeError('Disposable PostgreSQL did not become ready')
    sql((ROOT / 'supabase/tests/bootstrap.sql').read_text())
    for path in sorted((ROOT / 'supabase/migrations').glob('*.sql')):
        if path.name < MIGRATION.name:
            sql(path.read_text())
    # Reuse only helper definitions, not the broader historical test suite.
    helpers = (ROOT / 'supabase/tests/foundation_test.sql').read_text().split('insert into auth.users', 1)[0]
    sql(helpers)
    fixture, checks = (ROOT / 'supabase/tests/brief_save_conflict_test.sql').read_text().split('set role authenticated;', 1)
    sql(fixture)
    before = snapshot()
    sql(MIGRATION.read_text())
    after = snapshot()
    assert before['data'] == after['data'], 'Migration changed fixture rows'
    assert before['functions'].keys() == after['functions'].keys(), 'Migration added/removed a function'
    changed = [key for key in before['functions'] if before['functions'][key] != after['functions'][key]]
    assert changed == ['brisk_test_api.save_brief_draft(uuid,jsonb,bigint,uuid,text)'], changed
    for field in ['owner', 'acl', 'config', 'security_definer']:
        assert before['functions'][changed[0]][field] == after['functions'][changed[0]][field], field
    print('Migration changes only Brief save definition; owner, grants, configuration and fixture rows preserved.', flush=True)
    print(sql("\\set p '" + PROJECT + "'\nset role authenticated;" + checks), flush=True)

    # Two bounded writers: A retains its transaction until B is observed waiting
    # on A. Then commit A and require B's original base to fail exactly PT409.
    base = sql(f"select id from brisk.brief_revisions where project_id='{PROJECT}' order by revision_number desc limit 1;")
    with tempfile.TemporaryDirectory(prefix='brisk-pt409-') as temporary:
        a_log = open(Path(temporary) / 'a.log', 'w+')
        b_log = open(Path(temporary) / 'b.log', 'w+')
        a = subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=a_log, stderr=a_log, text=True, env=ENV)
        a.stdin.write(f"""begin;
set application_name='brisk_pt409_writer_a';
set role authenticated;
select set_config('request.jwt.claim.sub','{ACTOR}',false);
select brisk_test_api.save_brief_draft('{PROJECT}',test.valid_brief_content('Concurrent A'),3,'{base}','conflict-concurrent-a');
""")
        a.stdin.flush()
        await_condition("select exists(select 1 from pg_stat_activity where application_name='brisk_pt409_writer_a' and state='idle in transaction');", 'Writer A did not retain its transaction')
        b = subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=b_log, stderr=b_log, text=True, env=ENV)
        b.stdin.write(f"""begin;
set application_name='brisk_pt409_writer_b';
set role authenticated;
select set_config('request.jwt.claim.sub','{ACTOR}',false);
select test.expect_error($q$select brisk_test_api.save_brief_draft('{PROJECT}',test.valid_brief_content('Concurrent B'),3,'{base}','conflict-concurrent-b')$q$,'PT409','second writer must conflict');
commit;
""")
        b.stdin.close()
        await_condition("select exists(select 1 from pg_stat_activity where application_name='brisk_pt409_writer_b' and cardinality(pg_blocking_pids(pid))>0);", 'Writer B did not wait for the project lock')
        a.stdin.write('commit;\n'); a.stdin.close()
        a.wait(timeout=10); b.wait(timeout=10)
        a_log.seek(0); b_log.seek(0)
        assert a.returncode == 0, a_log.read()
        assert b.returncode == 0, b_log.read()
        a_log.close(); b_log.close()
    sql(f"""select test.assert_true((select revision=4 from brisk.projects where id='{PROJECT}'),'one concurrent revision advance');
select test.assert_true((select count(*)=3 from brisk.brief_revisions where project_id='{PROJECT}'),'one concurrent append');
select test.assert_true((select content->>'logline'='Concurrent A' from brisk.brief_revisions where project_id='{PROJECT}' order by revision_number desc limit 1),'concurrent winner retained');
select test.assert_true((select count(*)=3 from brisk.audit_events where project_id='{PROJECT}' and action='brief.revision_created'),'one concurrent audit event');
select test.assert_true((select count(*)=6 from brisk.operations),'no losing operation receipt');
""")
    print('Bounded two-writer check passed: lock wait observed, one commit, one PT409, no losing write/audit/receipt.', flush=True)
finally:
    if created:
        run(DOCKER + ['rm', '-f', CONTAINER])
        print('Disposable network-isolated PostgreSQL container removed.', flush=True)
