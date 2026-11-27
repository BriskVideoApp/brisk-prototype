#!/usr/bin/env python3
"""Bounded fake-provider proof on cached, disposable, network-isolated Postgres.

No hosted URLs, credentials, image pulls or application migrations. Independent
worker processes commit the reservation before a fake call in a fresh connection.
"""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
DOCKER = [shutil.which('docker') or 'docker', '--host=unix:///var/run/docker.sock']
ENV = {'PATH': os.pathsep.join([str(Path(DOCKER[0]).parent), os.defpath])}
IMAGE = 'postgres:17-alpine'


def run(args, data=None, timeout=30):
    p = subprocess.run(args, input=data, text=True, capture_output=True, env=ENV, timeout=timeout)
    if p.returncode:
        raise RuntimeError(p.stderr or p.stdout)
    return p.stdout.strip()


def psql(container):
    assert re.fullmatch(r'brisk-spend-proof-[0-9a-f]{12}', container)
    return DOCKER + ['exec', '-i', container, 'psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres']


def sql(container, text):
    return run(psql(container), text)


def await_condition(predicate, label, seconds=10):
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        if predicate():
            return
        time.sleep(0.1)
    raise AssertionError(label)


def ready(container):
    # The image briefly starts a bootstrap server before replacing PID 1 with
    # the final server. Do not mistake that temporary socket for readiness.
    check = 'read -r process_name < /proc/1/comm; [ "$process_name" = postgres ] && pg_isready -U postgres'
    await_condition(lambda: subprocess.run(DOCKER + ['exec', container, 'sh', '-c', check],
        capture_output=True, env=ENV, timeout=5).returncode == 0, 'Local Postgres not ready')


def worker(container, name, label, gate, crash):
    assert name in ('race', 'crash') and label in ('a', 'b', 'c', 'd', 'e', 'f')
    claim = f"select spend_proof.consume('{name}',1024,1024);"
    if gate != '-':
        # Worker A holds the row lock until the parent sees B waiting on it.
        p = subprocess.Popen(psql(container), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, text=True, env=ENV)
        try:
            p.stdin.write("begin; set application_name='spend_proof_a';\n" + claim + '\n')
            p.stdin.flush()
            await_condition(lambda: Path(gate).is_file(), 'Release gate not received')
            p.stdin.write('commit;\n'); p.stdin.flush()
            output, errors = p.communicate(timeout=10)
            assert p.returncode == 0, errors
        finally:
            if p.poll() is None:
                p.kill(); p.communicate()
    else:
        # This separate process/connection either commits the claim or gets no row.
        output = sql(container, f"set application_name='spend_proof_{label}';\n" + claim)
    if output.strip() != '614400':
        assert output.strip() == '', output
        print(json.dumps({'worker': label, 'allowance': name, 'consumed': False, 'fake_calls': 0}), flush=True)
        return
    if crash:
        # Simulate a worker dying after COMMIT, before any provider operation.
        os._exit(17)
    # A fresh connection must observe the committed reservation before the fake call.
    observed = sql(container, f"select reserved_nano_usd from spend_proof.allowances where name='{name}' and consumed_at is not null;")
    assert observed == '614400', 'Fake call preceded durable reservation'
    sql(container, f"insert into spend_proof.fake_calls values ('{name}','{label}',{observed});")
    print(json.dumps({'worker': label, 'allowance': name, 'consumed': True,
                      'reserved_nano_usd': int(observed), 'fake_calls': 1}), flush=True)


def main():
    container = 'brisk-spend-proof-' + uuid.uuid4().hex[:12]
    created = False
    children = []
    checks = []
    def launch(name, label, gate='-', crash=False):
        args = [sys.executable, str(Path(__file__).resolve()), '--worker', container, name, label,
                str(gate), 'crash' if crash else 'normal']
        p = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=ENV)
        children.append(p)
        return p
    def finish(p, expected=0):
        out, err = p.communicate(timeout=15)
        assert p.returncode == expected, err
        return json.loads(out) if out.strip() else None
    try:
        run(DOCKER + ['image', 'inspect', IMAGE, '--format', '{{.Id}}'])
        run(DOCKER + ['run', '--detach', '--pull', 'never', '--network', 'none', '--name', container,
                     '--env', 'POSTGRES_HOST_AUTH_METHOD=trust', IMAGE])
        created = True; ready(container)
        config = json.loads(run(DOCKER + ['inspect', container, '--format', '{{json .HostConfig}}']))
        assert config['NetworkMode'] == 'none' and not config.get('PortBindings')
        assert sql(container, 'show fsync; show synchronous_commit;') == 'on\non'
        sql(container, (ROOT / 'supabase/tests/fixtures/brief-spend-proof.sql').read_text())

        with tempfile.TemporaryDirectory(prefix='brisk-spend-gate-') as tmp:
            gate = Path(tmp) / 'release'
            a = launch('race', 'a', gate)
            def a_holds_claim():
                if a.poll() is not None:
                    out, err = a.communicate()
                    raise AssertionError('Worker A exited before holding claim: ' + (err or out))
                return sql(container, "select exists(select 1 from pg_stat_activity where application_name='spend_proof_a' and state='idle in transaction');") == 't'
            await_condition(a_holds_claim, 'A not holding claim')
            b = launch('race', 'b')
            await_condition(lambda: sql(container, "select exists(select 1 from pg_stat_activity where application_name='spend_proof_b' and cardinality(pg_blocking_pids(pid))>0);") == 't', 'B did not wait on A')
            gate.write_text('release')
            outcomes = [finish(a), finish(b)]
            assert sum(x['consumed'] for x in outcomes) == 1
            assert sum(x['fake_calls'] for x in outcomes) == 1
            checks.append({'check': 'two_independent_workers', 'lock_wait_observed': True, 'outcomes': outcomes})

        assert sql(container, "select count(*) from spend_proof.fake_calls where allowance_name='race';") == '1'
        c = finish(launch('race', 'c')); assert not c['consumed']
        checks.append({'check': 'fresh_process_retry_denied', 'outcome': c})

        run(DOCKER + ['restart', container], timeout=30); ready(container)
        d = finish(launch('race', 'd')); assert not d['consumed']
        assert sql(container, "select count(*) from spend_proof.fake_calls where allowance_name='race';") == '1'
        checks.append({'check': 'database_restart_and_fresh_process_retry_denied', 'outcome': d})

        finish(launch('crash', 'e', crash=True), expected=17)
        f = finish(launch('crash', 'f')); assert not f['consumed']
        assert sql(container, "select reserved_nano_usd from spend_proof.allowances where name='crash';") == '614400'
        assert sql(container, "select count(*) from spend_proof.fake_calls where allowance_name='crash';") == '0'
        checks.append({'check': 'worker_exit_after_commit_does_not_refund', 'outcome': f, 'fake_calls': 0})
        print(json.dumps({'passed': True, 'database': 'PostgreSQL 17', 'network': 'none',
                          'ports_published': False, 'checks': checks}, indent=2), flush=True)
    finally:
        for p in children:
            if p.poll() is None:
                p.kill(); p.communicate()
        if created:
            # Only this task's disposable container and its anonymous data volume.
            run(DOCKER + ['rm', '-f', '-v', container])
            remaining = run(DOCKER + ['ps', '-aq', '--filter', 'name=^/' + container + '$'])
            assert not remaining
            print('Cleanup verified: disposable container and anonymous data volume removed.', flush=True)


if __name__ == '__main__':
    if len(sys.argv) == 7 and sys.argv[1] == '--worker':
        worker(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5], sys.argv[6] == 'crash')
    elif len(sys.argv) == 1:
        main()
    else:
        raise SystemExit('Local fixture runner accepts no hosted configuration')
