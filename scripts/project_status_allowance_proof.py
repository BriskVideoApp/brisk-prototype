"""Extends the existing network-none disposable fixture. Never connects hosted DB."""
import datetime

def verify(c):
    sql, root, identity = c['sql'], c['ROOT'], c['identity']
    actor = c['A']
    tables = ['brief_ai_test_allowance', 'brief_ai_live_allowance',
              'brief_ai_live_followup_allowance', 'brief_ai_live_replacement_allowance']
    previous = {t: sql(f'select to_jsonb(a)::text from brisk_private.{t} a;') for t in tables}
    old_functions = c['funcs']()
    business = c['business']()
    sql((root/'supabase/migrations/202611210015_project_status_ai_allowance.sql').read_text())
    functions = c['funcs']()
    assert all(functions[k] == v for k, v in old_functions.items())
    assert len(functions) == len(old_functions) + 5
    for role in ['anon', 'authenticated', 'service_role']:
        assert sql(f"select not has_table_privilege('{role}','brisk_private.project_status_ai_allowance','SELECT,INSERT,UPDATE,DELETE');") == 't'
    pin = f"'{c['P']}',13,'{c['B']}','39d4760adda672b2835148ee29b3019b554476186f4a5a44fbf9bf2215f38bce','17bd792ee9eb49358034ce893f09c39bf6b2b6c367dd62fdb6baa4da6b0dddf3'"
    count = f'select brisk_test_api.reserve_project_status_ai_count({pin});'
    assert not c['claimed'](sql(identity(actor)+count))
    assert sql('select count_started_at is null and generation_started_at is null and not count_enabled and not generation_enabled and disabled_at is not null from brisk_private.project_status_ai_allowance;') == 't'
    window = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)
    activation = (root/'supabase/tests/fixtures/project-status-ai-count-enable.sql.template').read_text().replace('__T__',window.isoformat()).replace('__EXPIRY__',(window+datetime.timedelta(hours=1)).isoformat())
    sql(activation)
    try: sql(activation)
    except RuntimeError: pass
    else: raise AssertionError('Count activation accepted twice')
    for role_actor in [actor, c['STAFF']]:
        assert c['claimed'](sql('begin;'+identity(role_actor)+count+'rollback;'))
    # Ordinary Client access is refused; the new RPC does not broaden roles.
    sql('begin;'+identity(c['CLIENT'])+f"select test.expect_error($q${count}$q$,'42501','Client unavailable');rollback;")
    claimed = c['compete'](count)
    nonce = claimed['claim_id']
    proof = c['PROOF']  # Offline stand-in only; server HMAC is tested in TypeScript.
    record = f"select brisk_test_api.record_project_status_ai_count({pin},'{nonce}',500,'{proof}');"
    generate = f"select brisk_test_api.reserve_project_status_ai_generation({pin},'{nonce}','{proof}');"
    c['run'](c['DOCKER']+['restart', c['NAME']]); c['ready']()
    assert not c['claimed'](sql(identity(actor)+count))
    assert '"recorded": true' in sql(identity(actor)+record)
    assert not c['claimed'](sql(identity(actor)+generate))
    activation = (root/'supabase/tests/fixtures/project-status-ai-generation-enable.sql.template').read_text().replace('__CLAIM_ID__',nonce).replace('__INPUT_TOKENS__','500')
    sql(activation)
    try: sql(activation)
    except RuntimeError: pass
    else: raise AssertionError('Generation activation accepted twice')
    for assignment in ["count_started_at=clock_timestamp()-interval '16 minutes'", 'counted_input_tokens=1025', "expires_at=clock_timestamp()-interval '1 second'"]:
        assert not c['claimed'](sql('begin;update brisk_private.project_status_ai_allowance set '+assignment+';'+identity(actor)+generate+'rollback;'))
    assert c['compete'](generate)['reserved_nano_usd'] == 640000
    c['run'](c['DOCKER']+['restart', c['NAME']]); c['ready']()
    assert not c['claimed'](sql(identity(actor)+generate))
    preserved = sql("select (to_jsonb(a)-'disabled_at'-'count_enabled'-'generation_enabled')::text from brisk_private.project_status_ai_allowance a;")
    sql((root/'supabase/tests/fixtures/project-status-ai-disable.sql').read_text())
    assert preserved == sql("select (to_jsonb(a)-'disabled_at'-'count_enabled'-'generation_enabled')::text from brisk_private.project_status_ai_allowance a;")
    assert not c['claimed'](sql(identity(actor)+count))
    assert not c['claimed'](sql(identity(actor)+generate))
    assert sql('select disabled_at is not null and not count_enabled and not generation_enabled from brisk_private.project_status_ai_allowance;') == 't'
    assert all(sql(f'select to_jsonb(a)::text from brisk_private.{t} a;') == value for t, value in previous.items())
    assert c['business']() == business
    print('015 PASS: old functions/ACLs and all prior claims/business data unchanged; private RLS table; disabled defaults; Studio roles only; two workers, one count and one generation; restart/expiry/token ceiling/rollback preserve consumption. Fake provider only.', flush=True)
