#!/usr/bin/env python3
"""Replacement slot proof; network-none disposable local DB, fake provider only."""
import json, os, subprocess, time, uuid, datetime, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
DOCKER=['/usr/local/bin/docker','--host=unix:///var/run/docker.sock']
ENV={'PATH':'/usr/local/bin:/usr/bin:/bin'}
NAME='brisk-replacement-proof-'+uuid.uuid4().hex[:12]
P='d31eaa64-c2e8-4002-bd9c-8d16ee1bb415'; S='62f440e0-dc70-43c0-8692-8cb381e0540b'; C='52abad1d-26e5-443b-93b1-7cde780ed41e'; B='95ac11f1-5a34-4666-89de-c487ad74ba7c'
A='00000000-0000-0000-0000-000000000001'; STAFF='00000000-0000-0000-0000-000000000002'; CLIENT='00000000-0000-0000-0000-000000000003'
PSQL=DOCKER+['exec','-i',NAME,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres']
FAKE_CALL=f"select brisk_test_api.reserve_fake_brief_ai_attempt('{P}',1,'{B}');"
PAYLOAD='0528a24664a993886806feb85cef1dd63310ef8064785cd2e0cc09f2c6752743'
INPUT='69b05e718e853221123c490ff518d88aec01288538e4dd8099dff218d419e1c8'
PIN=f"'{P}',13,'{B}','{PAYLOAD}','{INPUT}'"
CALL=f"select brisk_test_api.reserve_brief_ai_count({PIN});"
PROOF='a'*64 # Fixture proof only. Cryptographic authentication is tested by the server TS tests.
def generation(nonce):return f"select brisk_test_api.reserve_brief_ai_generation({PIN},'{nonce}','{PROOF}');"
def record(nonce,tokens=100):return f"select brisk_test_api.record_brief_ai_count({PIN},'{nonce}',{tokens},'{PROOF}');"
def claimed(result):return json.loads(result)['claimed']
def compete(call):
 a=subprocess.Popen(PSQL,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,env=ENV)
 a.stdin.write("begin;set application_name='allowance_worker_a';"+identity(A)+call+"\n");a.stdin.flush()
 wait("select exists(select 1 from pg_stat_activity where application_name='allowance_worker_a' and state='idle in transaction');")
 b=subprocess.Popen(PSQL,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,env=ENV)
 b.stdin.write("set application_name='allowance_worker_b';"+identity(A)+call);b.stdin.close();b.stdin=None
 wait("select exists(select 1 from pg_stat_activity where application_name='allowance_worker_b' and cardinality(pg_blocking_pids(pid))>0);")
 a.stdin.write('commit;\n');a.stdin.close();a.stdin=None
 ao,ae=a.communicate(timeout=10);bo,be=b.communicate(timeout=10)
 assert a.returncode==b.returncode==0,(ae,be)
 assert claimed(ao) and not claimed(bo),(ao,bo)
 return json.loads(ao)

def run(args,data=None):
 r=subprocess.run(args,input=data,text=True,capture_output=True,env=ENV,timeout=40)
 if r.returncode:raise RuntimeError(r.stderr or r.stdout)
 return r.stdout.strip()
def sql(s):return run(PSQL,s)
def identity(actor):return f"set role authenticated; set request.jwt.claim.sub='{actor}';"
def wait(query):
 for _ in range(60):
  if sql(query)=='t':return
  time.sleep(.1)
 raise AssertionError('Expected bounded database state not observed')
def ready():
 for _ in range(60):
  r=subprocess.run(DOCKER+['exec',NAME,'sh','-c','read -r p < /proc/1/comm; [ "$p" = postgres ] && pg_isready -U postgres'],capture_output=True,env=ENV)
  if r.returncode==0:return
  time.sleep(.2)
 raise AssertionError('Postgres not ready')
def business():
 return sql("select jsonb_object_agg(c.relname,query_to_xml(format('select * from brisk.%I t order by to_jsonb(t)::text',c.relname),false,true,'')::text) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='brisk' and c.relkind='r';")
def funcs():
 return json.loads(sql("select jsonb_object_agg(p.oid::regprocedure::text,jsonb_build_object('definition',pg_get_functiondef(p.oid),'acl',p.proacl,'owner',p.proowner)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('brisk_private','brisk_api','brisk_test_api');"))
created=False
try:
 run(DOCKER+['run','--detach','--pull','never','--network','none','--name',NAME,'--env','POSTGRES_HOST_AUTH_METHOD=trust','postgres:17-alpine']);created=True;ready()
 sql((ROOT/'supabase/tests/bootstrap.sql').read_text())
 migration=ROOT/'supabase/migrations/202611200012_brief_ai_live_allowance.sql'
 for f in sorted((ROOT/'supabase/migrations').glob('*.sql')):
  if f.name<'202611200011_brief_ai_test_allowance.sql':sql(f.read_text())
 sql((ROOT/'supabase/tests/foundation_test.sql').read_text().split('insert into auth.users',1)[0])
 sql(f"""insert into auth.users(id,email) values ('{A}','admin@synthetic.test'),('{STAFF}','staff@synthetic.test'),('{CLIENT}','client@synthetic.test');
 insert into brisk.studios(id,name) values ('{S}','Synthetic Studio');
 insert into brisk.studio_memberships(studio_id,user_id,access_level) values ('{S}','{A}','studio_admin'),('{S}','{STAFF}','studio_staff');
 insert into brisk.client_companies(id,studio_id,name) values ('{C}','{S}','Synthetic Client');
 insert into brisk.projects(id,studio_id,client_company_id,name,project_code,created_by) values ('{P}','{S}','{C}','dogs','chopc003','{A}');
 insert into brisk.briefs(id,studio_id,project_id) values ('10000000-0000-0000-0000-000000000001','{S}','{P}');
 insert into brisk.brief_revisions(id,brief_id,project_id,revision_number,content,created_by) values ('{B}','10000000-0000-0000-0000-000000000001','{P}',10,test.valid_brief_content('Dogs playing at the beach — hosted conflict QA A'),'{A}');""")
 sql((ROOT/'supabase/migrations/202611200011_brief_ai_test_allowance.sql').read_text())
 assert '"claimed": true' in sql(identity(A)+FAKE_CALL)
 fake_before=sql('select to_jsonb(a)::text from brisk_private.brief_ai_test_allowance a;')
 sql(f"update brisk.projects set revision=13 where id='{P}';")
 before=business();sql(migration.read_text())
 followup=ROOT/'supabase/migrations/202611200014_brief_ai_replacement_allowance.sql'
 # The migration must refuse an unused original slot rather than silently grant another count.
 try:sql(followup.read_text())
 except RuntimeError:pass
 else:raise AssertionError('Migration accepted missing failed original claim')
 assert sql("select to_regclass('brisk_private.brief_ai_live_replacement_allowance') is null;")=='t'
 sql("update brisk_private.brief_ai_live_allowance set disabled_at=null,count_enabled=true,contract_verified_at=statement_timestamp(),expires_at=statement_timestamp()+interval '1 hour';")
 original_claim=json.loads(sql(identity(A)+CALL));assert original_claim['claimed']
 # Simulate the already-observed failed count without any network/provider call.
 sql("update brisk_private.brief_ai_live_allowance set disabled_at=clock_timestamp(),count_enabled=false,generation_enabled=false,contract_verified_at='2026-11-20 03:21:16+00',expires_at='2026-11-20 04:21:16+00';")
 original_before=sql('select to_jsonb(a)::text from brisk_private.brief_ai_live_allowance a;')
 # Reproduce the second consumed failed count using only the local RPC and fixture data.
 sql((ROOT/'supabase/migrations/202611200013_brief_ai_followup_allowance.sql').read_text())
 try:sql(followup.read_text())
 except RuntimeError:pass
 else:raise AssertionError('014 accepted unused follow-up allowance')
 assert sql("select to_regclass('brisk_private.brief_ai_live_replacement_allowance') is null;")=='t'
 sql("update brisk_private.brief_ai_live_followup_allowance set disabled_at=null,count_enabled=true,contract_verified_at=statement_timestamp(),expires_at=statement_timestamp()+interval '1 hour';")
 followup_claim=json.loads(sql(identity(A)+CALL));assert followup_claim['claimed']
 sql("update brisk_private.brief_ai_live_followup_allowance set disabled_at=clock_timestamp(),count_enabled=false,generation_enabled=false,contract_verified_at='2026-11-20 04:39:48+00',expires_at='2026-11-20 05:39:48+00';")
 followup_before=sql('select to_jsonb(a)::text from brisk_private.brief_ai_live_followup_allowance a;')
 old=funcs();sql(followup.read_text());new=funcs()
 assert set(new)==set(old)
 changed={k for k in old if old[k]!=new[k]}
 assert changed=={'brisk_test_api.reserve_brief_ai_count(uuid,bigint,uuid,text,text)',
  'brisk_test_api.record_brief_ai_count(uuid,bigint,uuid,text,text,uuid,integer,text)',
  'brisk_test_api.read_brief_ai_count(uuid,bigint,uuid,text,text)',
  'brisk_test_api.reserve_brief_ai_generation(uuid,bigint,uuid,text,text,uuid,text)'}
 assert all(old[k]['acl']==new[k]['acl'] and old[k]['owner']==new[k]['owner'] for k in old)
 assert business()==before
 assert sql('select to_jsonb(a)::text from brisk_private.brief_ai_live_allowance a;')==original_before
 assert sql('select to_jsonb(a)::text from brisk_private.brief_ai_live_followup_allowance a;')==followup_before
 assert sql('select to_jsonb(a)::text from brisk_private.brief_ai_test_allowance a;')==fake_before
 assert sql("select relrowsecurity from pg_class where oid='brisk_private.brief_ai_live_replacement_allowance'::regclass;")=='t'
 for role in ['anon','authenticated','service_role']:
  assert sql(f"select not has_table_privilege('{role}','brisk_private.brief_ai_live_replacement_allowance','SELECT,INSERT,UPDATE,DELETE');")=='t'
 assert sql('select disabled_at is not null and not count_enabled and not generation_enabled and count_started_at is null and generation_started_at is null and contract_verified_at is null from brisk_private.brief_ai_live_replacement_allowance;')=='t'
 assert not claimed(sql(identity(A)+CALL))
 assert not claimed(sql(identity(A)+generation(original_claim['claim_id'])))
 assert not claimed(sql(identity(A)+generation(followup_claim['claim_id'])))
 assert sql(identity(A)+f"select brisk_test_api.read_brief_ai_count({PIN});")==''
 print('Exact 014: rejected unconsumed baseline; both failed and fake rows byte-for-byte preserved; new slot disabled/unused; only four RPC definitions changed; all existing ACLs/owners unchanged.',flush=True)
 # Local-only activation. Fresh fixed slot, no reset of original or fake consumption.
 window=datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)
 activation=(ROOT/'supabase/tests/fixtures/brief-ai-replacement-count-enable.sql.template').read_text().replace('__T__',window.isoformat()).replace('__EXPIRY__',(window+datetime.timedelta(hours=1)).isoformat())
 sql(activation)
 try:sql(activation)
 except RuntimeError:pass
 else:raise AssertionError('Activation unexpectedly accepted a previously armed row')
 for actor in [A,STAFF]:assert claimed(sql('begin;'+identity(actor)+CALL+'rollback;'))
 for assignment in ["disabled_at=clock_timestamp()","count_enabled=false","expires_at=clock_timestamp()-interval '1 second'","expires_at=contract_verified_at+interval '2 hours'"]:
  assert not claimed(sql('begin;update brisk_private.brief_ai_live_replacement_allowance set '+assignment+';'+identity(A)+CALL+'rollback;'))
 count_claim=compete(CALL); nonce=count_claim['claim_id'];assert nonce not in [original_claim['claim_id'],followup_claim['claim_id']]
 assert not claimed(sql(identity(A)+CALL))
 run(DOCKER+['restart',NAME]);ready()
 assert not claimed(sql(identity(A)+CALL))
 assert json.loads(sql(identity(A)+record(original_claim['claim_id'])))['recorded'] is False
 assert json.loads(sql(identity(A)+record(followup_claim['claim_id'])))['recorded'] is False
 assert json.loads(sql(identity(STAFF)+record(nonce)))['recorded'] is False
 assert json.loads(sql(identity(A)+record(nonce)))['recorded'] is True
 assert json.loads(sql(identity(A)+record(nonce,99)))['recorded'] is False
 receipt=json.loads(sql(identity(A)+f"select brisk_test_api.read_brief_ai_count({PIN});"))
 assert receipt['claim_id']==nonce and receipt['input_tokens']==100 and not receipt['generation_available']
 assert not claimed(sql(identity(A)+generation(nonce)))
 sql((ROOT/'supabase/tests/fixtures/brief-ai-replacement-generation-enable.sql.template').read_text().replace('__CLAIM_ID__',nonce))
 # A generation recorded in the original slot forbids one in the replacement slot.
 sql("begin;update brisk_private.brief_ai_live_allowance set count_recorded_at=clock_timestamp(),counted_input_tokens=100,count_proof=repeat('b',64),generation_started_at=clock_timestamp(),generation_actor_id=count_actor_id,reserved_nano_usd=640000;"+identity(A)+f"select test.expect_error($q${generation(nonce)}$q$,'PT409','original generation already consumed');rollback;")
 sql("begin;update brisk_private.brief_ai_live_followup_allowance set count_recorded_at=clock_timestamp(),counted_input_tokens=100,count_proof=repeat('b',64),generation_started_at=clock_timestamp(),generation_actor_id=count_actor_id,reserved_nano_usd=640000;"+identity(A)+f"select test.expect_error($q${generation(nonce)}$q$,'PT409','follow-up generation already consumed');rollback;")
 assert not claimed(sql(identity(A)+generation(original_claim['claim_id'])))
 assert not claimed(sql(identity(A)+generation(followup_claim['claim_id'])))
 for assignment in ["count_started_at=clock_timestamp()-interval '16 minutes'","counted_input_tokens=1025","generation_enabled=false"]:
  assert not claimed(sql('begin;update brisk_private.brief_ai_live_replacement_allowance set '+assignment+';'+identity(A)+generation(nonce)+'rollback;'))
 gen_claim=compete(generation(nonce));assert gen_claim['reserved_nano_usd']==640000
 run(DOCKER+['restart',NAME]);ready()
 assert not claimed(sql(identity(A)+CALL)) and not claimed(sql(identity(A)+generation(nonce)))
 assert sql('select count(*) from brisk_private.brief_ai_live_replacement_allowance;')=='1'
 assert sql('select count(*) from (select generation_started_at from brisk_private.brief_ai_live_allowance union all select generation_started_at from brisk_private.brief_ai_live_followup_allowance union all select generation_started_at from brisk_private.brief_ai_live_replacement_allowance) x where generation_started_at is not null;')=='1'
 preserved=sql("select (to_jsonb(a)-'disabled_at'-'count_enabled'-'generation_enabled')::text from brisk_private.brief_ai_live_replacement_allowance a;")
 sql((ROOT/'supabase/tests/fixtures/brief-ai-replacement-disable.sql').read_text())
 assert sql('select disabled_at is not null and not count_enabled and not generation_enabled from brisk_private.brief_ai_live_replacement_allowance;')=='t'
 assert sql("select (to_jsonb(a)-'disabled_at'-'count_enabled'-'generation_enabled')::text from brisk_private.brief_ai_live_replacement_allowance a;")==preserved
 assert not claimed(sql(identity(A)+CALL)) and not claimed(sql(identity(A)+generation(nonce)))
 assert sql('select to_jsonb(a)::text from brisk_private.brief_ai_live_allowance a;')==original_before
 assert sql('select to_jsonb(a)::text from brisk_private.brief_ai_live_followup_allowance a;')==followup_before
 assert sql('select to_jsonb(a)::text from brisk_private.brief_ai_test_allowance a;')==fake_before
 assert funcs()==new and business()==before
 print('Two workers with observed lock contention: exactly one fresh count and one total generation. Old nonce cannot record/consume fresh allowance; fresh sessions and two DB restarts preserve caps.',flush=True)
 print('Original-generation gate, separate activation, one-hour expiry, 15-minute receipt freshness, 1024-token ceiling, 640000 nano-USD reservation and row-only disabling rollback passed. All original/follow-up/fake claims and business data preserved.',flush=True)
 if '--status-trial' in sys.argv:
  from project_status_allowance_proof import verify
  verify(globals())
finally:
 if created:
  run(DOCKER+['rm','-f','-v',NAME]);print('Disposable container and volume removed.',flush=True)
