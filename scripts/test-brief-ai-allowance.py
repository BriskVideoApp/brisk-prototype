#!/usr/bin/env python3
"""Exact migration 011 and bounded two-connection proof; cached local DB only."""
import json, os, subprocess, time, uuid
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
DOCKER=['/usr/local/bin/docker','--host=unix:///var/run/docker.sock']
ENV={'PATH':'/usr/local/bin:/usr/bin:/bin'}
NAME='brisk-allowance-'+uuid.uuid4().hex[:12]
P='d31eaa64-c2e8-4002-bd9c-8d16ee1bb415'; S='62f440e0-dc70-43c0-8692-8cb381e0540b'; C='52abad1d-26e5-443b-93b1-7cde780ed41e'; B='95ac11f1-5a34-4666-89de-c487ad74ba7c'
A='00000000-0000-0000-0000-000000000001'; STAFF='00000000-0000-0000-0000-000000000002'; CLIENT='00000000-0000-0000-0000-000000000003'
PSQL=DOCKER+['exec','-i',NAME,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres']
CALL=f"select brisk_test_api.reserve_fake_brief_ai_attempt('{P}',1,'{B}');"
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
 migration=ROOT/'supabase/migrations/202611200011_brief_ai_test_allowance.sql'
 for f in sorted((ROOT/'supabase/migrations').glob('*.sql')):
  if f.name<migration.name:sql(f.read_text())
 sql((ROOT/'supabase/tests/foundation_test.sql').read_text().split('insert into auth.users',1)[0])
 sql(f"""insert into auth.users(id,email) values ('{A}','admin@synthetic.test'),('{STAFF}','staff@synthetic.test'),('{CLIENT}','client@synthetic.test');
 insert into brisk.studios(id,name) values ('{S}','Synthetic Studio');
 insert into brisk.studio_memberships(studio_id,user_id,access_level) values ('{S}','{A}','studio_admin'),('{S}','{STAFF}','studio_staff');
 insert into brisk.client_companies(id,studio_id,name) values ('{C}','{S}','Synthetic Client');
 insert into brisk.projects(id,studio_id,client_company_id,name,project_code,created_by) values ('{P}','{S}','{C}','dogs','chopc003','{A}');
 insert into brisk.briefs(id,studio_id,project_id) values ('10000000-0000-0000-0000-000000000001','{S}','{P}');
 insert into brisk.brief_revisions(id,brief_id,project_id,revision_number,content,created_by) values ('{B}','10000000-0000-0000-0000-000000000001','{P}',10,test.valid_brief_content('Synthetic allowance proof'),'{A}');""")
 before=business(); old=funcs();sql(migration.read_text());new=funcs()
 assert business()==before
 assert all(new[k]==v for k,v in old.items())
 assert set(new)-set(old)=={'brisk_test_api.reserve_fake_brief_ai_attempt(uuid,bigint,uuid)'}
 sql("""select test.assert_true((select relrowsecurity from pg_class where oid='brisk_private.brief_ai_test_allowance'::regclass),'RLS enabled');
 select test.assert_true(not has_table_privilege(r,'brisk_private.brief_ai_test_allowance','SELECT,INSERT,UPDATE,DELETE'),'no direct table rights') from unnest(array['anon','authenticated','service_role']) r;
 select test.assert_true(not has_function_privilege(r,'brisk_test_api.reserve_fake_brief_ai_attempt(uuid,bigint,uuid)','EXECUTE'),'no other role execution') from unnest(array['anon','service_role']) r;
 select test.assert_true(has_function_privilege('authenticated','brisk_test_api.reserve_fake_brief_ai_attempt(uuid,bigint,uuid)','EXECUTE'),'checked RPC available');""")
 for actor in [A,STAFF]:
  assert '"claimed": true' in sql('begin;'+identity(actor)+CALL+'rollback;')
 sql(identity(CLIENT)+f"select test.expect_error($q${CALL}$q$,'42501','Client has no Studio allowance');")
 sql(identity(A)+f"select test.expect_error($q$select brisk_test_api.reserve_fake_brief_ai_attempt('{P}',2,'{B}');$q$,'PT409','stale revision rejected');")
 for assignment in ["disabled_at=clock_timestamp()","expires_at=clock_timestamp()-interval '1 second'"]:
  assert '"claimed": false' in sql('begin;update brisk_private.brief_ai_test_allowance set '+assignment+';'+identity(A)+CALL+'rollback;')
 assert sql('select consumed_at is null from brisk_private.brief_ai_test_allowance;')=='t'
 print('Exact migration: existing functions/data unchanged; Admin/Staff, Client, stale, disabled, expired and ACL checks passed.',flush=True)
 a=subprocess.Popen(PSQL,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,env=ENV)
 a.stdin.write("begin;set application_name='allowance_worker_a';"+identity(A)+CALL+"\n");a.stdin.flush()
 wait("select exists(select 1 from pg_stat_activity where application_name='allowance_worker_a' and state='idle in transaction');")
 b=subprocess.Popen(PSQL,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,env=ENV)
 b.stdin.write("set application_name='allowance_worker_b';"+identity(STAFF)+CALL);b.stdin.close();b.stdin=None
 wait("select exists(select 1 from pg_stat_activity where application_name='allowance_worker_b' and cardinality(pg_blocking_pids(pid))>0);")
 a.stdin.write('commit;\n');a.stdin.close();a.stdin=None
 ao,ae=a.communicate(timeout=10);bo,be=b.communicate(timeout=10)
 assert a.returncode==b.returncode==0,(ae,be)
 assert json.loads(ao)['claimed'] is True and json.loads(bo)['claimed'] is False,(ao,bo)
 assert '"claimed": false' in sql(identity(A)+CALL)
 run(DOCKER+['restart',NAME]);ready()
 assert '"claimed": false' in sql(identity(STAFF)+CALL)
 assert business()==before
 assert sql('select reserved_nano_usd=614400 and consumed_at is not null from brisk_private.brief_ai_test_allowance;')=='t'
 rollback=ROOT/'supabase/tests/fixtures/brief-ai-disable-rollback.sql'
 sql(rollback.read_text())
 assert sql('select disabled_at is not null and consumed_at is not null from brisk_private.brief_ai_test_allowance;')=='t'
 assert sql("select not has_function_privilege('authenticated','brisk_test_api.reserve_fake_brief_ai_attempt(uuid,bigint,uuid)','EXECUTE');")=='t'
 print('Two workers: lock wait observed, exactly one claim; fresh connection and database restart denied; business rows unchanged; disabling rollback preserves consumption.',flush=True)
finally:
 if created:
  run(DOCKER+['rm','-f','-v',NAME]);print('Disposable container and volume removed.',flush=True)
