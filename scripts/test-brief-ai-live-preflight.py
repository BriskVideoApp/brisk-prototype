#!/usr/bin/env python3
"""Independent count/generation durability proof; network-none disposable local DB, no provider."""
import json, os, subprocess, time, uuid
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
DOCKER=['/usr/local/bin/docker','--host=unix:///var/run/docker.sock']
ENV={'PATH':'/usr/local/bin:/usr/bin:/bin'}
NAME='brisk-live-preflight-'+uuid.uuid4().hex[:12]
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
 insert into brisk.brief_revisions(id,brief_id,project_id,revision_number,content,created_by) values ('{B}','10000000-0000-0000-0000-000000000001','{P}',10,test.valid_brief_content('Synthetic allowance proof'),'{A}');""")
 sql((ROOT/'supabase/migrations/202611200011_brief_ai_test_allowance.sql').read_text())
 assert '"claimed": true' in sql(identity(A)+FAKE_CALL)
 fake_before=sql('select to_jsonb(a)::text from brisk_private.brief_ai_test_allowance a;')
 sql(f"update brisk.projects set revision=13 where id='{P}';")
 before=business(); old=funcs();sql(migration.read_text());new=funcs()
 assert business()==before
 assert all(new[k]==v for k,v in old.items())
 assert set(new)-set(old)=={
  'brisk_private.check_live_brief_ai_scope(uuid,bigint,uuid,text,text)',
  'brisk_test_api.reserve_brief_ai_count(uuid,bigint,uuid,text,text)',
  'brisk_test_api.record_brief_ai_count(uuid,bigint,uuid,text,text,uuid,integer,text)',
  'brisk_test_api.read_brief_ai_count(uuid,bigint,uuid,text,text)',
  'brisk_test_api.reserve_brief_ai_generation(uuid,bigint,uuid,text,text,uuid,text)'}
 sql("""select test.assert_true((select relrowsecurity from pg_class where oid='brisk_private.brief_ai_live_allowance'::regclass),'RLS enabled');
 select test.assert_true(not has_table_privilege(r,'brisk_private.brief_ai_live_allowance','SELECT,INSERT,UPDATE,DELETE'),'no direct table rights') from unnest(array['anon','authenticated','service_role']) r;""")
 for fn in set(new)-set(old):
  for role in ['anon','service_role']+(['authenticated'] if fn.startswith('brisk_private.') else []):
   assert sql(f"select not has_function_privilege('{role}','{fn}','EXECUTE');")=='t'
  if fn.startswith('brisk_test_api.'):
   assert sql(f"select has_function_privilege('authenticated','{fn}','EXECUTE');")=='t'
 assert not claimed(sql(identity(A)+CALL))
 sql('update brisk_private.brief_ai_live_allowance set disabled_at=null,count_enabled=true;')
 assert not claimed(sql(identity(A)+CALL))
 # Local fixture activation only. Never execute this runner against a hosted service.
 sql("update brisk_private.brief_ai_live_allowance set contract_verified_at=clock_timestamp(),expires_at=clock_timestamp()+interval '1 hour';")
 for actor in [A,STAFF]:assert claimed(sql('begin;'+identity(actor)+CALL+'rollback;'))
 sql(identity(CLIENT)+f"select test.expect_error($q${CALL}$q$,'42501','Client has no Studio allowance');")
 stale=CALL.replace(',13,',',14,')
 sql(identity(A)+f"select test.expect_error($q${stale}$q$,'PT409','stale revision rejected');")
 for assignment in ["disabled_at=clock_timestamp()","expires_at=clock_timestamp()-interval '1 second'","count_enabled=false"]:
  assert not claimed(sql('begin;update brisk_private.brief_ai_live_allowance set '+assignment+';'+identity(A)+CALL+'rollback;'))
 assert not claimed(sql(identity(A)+generation('00000000-0000-0000-0000-000000000099')))
 print('Exact disabled migration: unchanged business data/functions; narrow RPC ACLs/RLS; Studio/Client, stale, expiry and count-first checks passed.',flush=True)
 count_claim=compete(CALL); nonce=count_claim['claim_id']
 assert not claimed(sql(identity(A)+CALL))
 run(DOCKER+['restart',NAME]);ready()
 assert not claimed(sql(identity(A)+CALL))
 # Only the original actor can record/read a receipt, and only once.
 assert json.loads(sql(identity(STAFF)+record(nonce)))['recorded'] is False
 assert json.loads(sql(identity(A)+record(nonce)))['recorded'] is True
 assert json.loads(sql(identity(A)+record(nonce,99)))['recorded'] is False
 receipt=json.loads(sql(identity(A)+f"select brisk_test_api.read_brief_ai_count({PIN});"))
 assert receipt['input_tokens']==100 and receipt['claim_id']==nonce
 assert sql(identity(STAFF)+f"select brisk_test_api.read_brief_ai_count({PIN});")==''
 assert not claimed(sql(identity(A)+generation(nonce))) # generation still explicitly disabled
 sql('update brisk_private.brief_ai_live_allowance set generation_enabled=true;')
 for assignment in ["count_started_at=clock_timestamp()-interval '16 minutes'","counted_input_tokens=1025","expires_at=clock_timestamp()-interval '1 second'"]:
  assert not claimed(sql('begin;update brisk_private.brief_ai_live_allowance set '+assignment+';'+identity(A)+generation(nonce)+'rollback;'))
 assert not claimed(sql(identity(STAFF)+generation(nonce)))
 gen_claim=compete(generation(nonce));assert gen_claim['reserved_nano_usd']==640000
 assert not claimed(sql(identity(A)+generation(nonce)))
 run(DOCKER+['restart',NAME]);ready()
 assert not claimed(sql(identity(A)+CALL)) and not claimed(sql(identity(A)+generation(nonce)))
 assert business()==before
 assert sql('select reserved_nano_usd=640000 and count_started_at is not null and generation_started_at is not null from brisk_private.brief_ai_live_allowance;')=='t'
 sql((ROOT/'supabase/tests/fixtures/brief-ai-live-disable-rollback.sql').read_text())
 assert sql('select disabled_at is not null and not count_enabled and not generation_enabled and count_started_at is not null and generation_started_at is not null from brisk_private.brief_ai_live_allowance;')=='t'
 for fn in set(new)-set(old):assert sql(f"select not has_function_privilege('authenticated','{fn}','EXECUTE');")=='t'
 assert sql('select to_jsonb(a)::text from brisk_private.brief_ai_test_allowance a;')==fake_before
 print('Count AND generation: two independent workers, observed row-lock contention, exactly one claim each; fresh connections/database restarts cannot restore either allowance.',flush=True)
 print('Immutable actor-bound count; explicit generation activation; oversized/expired receipt rejected; 640000 nano-USD reserved; business rows/fake consumption unchanged; disabling rollback preserves both claims.',flush=True)

finally:
 if created:
  run(DOCKER+['rm','-f','-v',NAME]);print('Disposable container and volume removed.',flush=True)
