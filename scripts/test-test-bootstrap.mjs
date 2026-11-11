import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { renderTestBootstrap } from './render-test-bootstrap.mjs';

// Disposable local PostgreSQL17 only. No hosted URL/credentials accepted.
const container = `brisk-bootstrap-test-${process.pid}-${Date.now()}`;
const dockerEnv = { ...process.env };
for (const key of ['DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH']) delete dockerEnv[key];
function docker(args, input) {
  return spawnSync('docker', ['--host=unix:///var/run/docker.sock', ...args],
    { input, encoding:'utf8', env:dockerEnv, timeout:60000, maxBuffer:8*1024*1024 });
}
function sql(query, { database='postgres', fails=false }={}) {
  const result=docker(['exec','-i',container,'psql','-X','-v','ON_ERROR_STOP=1','-qAt','-U','postgres','-d',database],query);
  if (fails) {
    assert.notEqual(result.status,0,'Expected SQL failure');
    return result.stderr;
  }
  assert.equal(result.status,0,result.stderr || result.error?.message);
  return result.stdout.trim();
}
const admin='8b5e4e4b-c137-4e43-8280-3154f2af94d5';
const owner='a1ff1abd-1281-4eab-ba33-2cbfec38c3c0';
const seed=renderTestBootstrap();
const claims=(id)=>`select set_config('request.jwt.claim.sub','',true); select set_config('request.jwt.claims','{"sub":"${id}","role":"authenticated"}',true);`;
const counts=`select json_build_array((select count(*) from brisk.studios),(select count(*) from brisk.client_companies),
 (select count(*) from brisk.studio_memberships),(select count(*) from brisk.client_memberships),
 (select count(*) from brisk.studio_brief_template_revisions),(select count(*) from brisk.projects),
 (select count(*) from brisk.audit_events),(select count(*) from brisk.operations));`;
function prepare(database) {
  if(database!=='postgres') sql(`create database ${database};`);
  const run=(q)=>sql(q,{database});
  let fixture=readFileSync(new URL('../supabase/tests/bootstrap.sql',import.meta.url),'utf8');
  // Roles belong to the cluster, not each database; preserve the first setup.
  if(database!=='postgres') fixture=fixture.replace(/^create role (anon|authenticated|service_role).*;\n/gm,'');
  run(fixture);
  const dir=new URL('../supabase/migrations/',import.meta.url);
  for(const file of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()) run(readFileSync(new URL(file,dir),'utf8'));
  run(`insert into auth.users(id,email) values('${admin}','admin-a@example.test'),('${owner}','owner-a@example.test');`);
  return run;
}
try {
  const started=docker(['run','--detach','--rm','--name',container,'--env','POSTGRES_HOST_AUTH_METHOD=trust','postgres:17-alpine']);
  assert.equal(started.status,0,started.stderr);
  let ready=false;
  for(let i=0;i<30;i++) {
    if(docker(['exec',container,'pg_isready','-U','postgres']).status===0){ready=true;break;}
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  assert(ready,'Disposable PostgreSQL did not become ready');
  prepare('postgres');
  assert.match(sql(`set role authenticated;\n${seed}`,{fails:true}),/Operator-only bootstrap/);
  assert.deepEqual(JSON.parse(sql(counts)),[0,0,0,0,0,0,0,0]);
  console.log('PASS application role cannot execute operator bootstrap');
  sql(`update auth.users set email_confirmed_at=null where id='${owner}';`);
  assert.match(sql(seed,{fails:true}),/Expected confirmed synthetic identities/);
  sql(`update auth.users set email_confirmed_at=clock_timestamp() where id='${owner}';`);
  assert.deepEqual(JSON.parse(sql(counts)),[0,0,0,0,0,0,0,0]);
  console.log('PASS unconfirmed identity rejected without writes');
  const first=JSON.parse(sql(seed));
  assert.deepEqual(JSON.parse(sql(counts)),[1,1,1,1,1,0,7,4]);
  const snapshotQuery=`select jsonb_build_object('audits',(select jsonb_agg(to_jsonb(a) order by a.id) from brisk.audit_events a),
   'operations',(select jsonb_agg(to_jsonb(o) order by o.id) from brisk.operations o),'profiles',(select jsonb_agg(to_jsonb(p) order by p.user_id) from brisk.profiles p));`;
  const before=sql(snapshotQuery);
  assert.deepEqual(JSON.parse(sql(seed)),first);
  assert.equal(sql(snapshotQuery),before);
  console.log('PASS first setup and exact stable replay with no duplicate mutations/audits');
  const template=JSON.parse(readFileSync(new URL('../supabase/tests/fixtures/first-slice-template.json',import.meta.url),'utf8'));
  assert.deepEqual(JSON.parse(sql('select template from brisk.studio_brief_template_revisions;')),template);
  assert.equal(sql("select production_defaults->>'deadlineEditingEnabled' from brisk.studio_brief_template_revisions;"),'false');
  assert.equal(sql("select production_defaults->>'videoLengthSeconds' from brisk.studio_brief_template_revisions;"),'60');
  console.log('PASS exact approved template and deadline-excluded production defaults');
  sql(`begin; set local role authenticated; ${claims(owner)}
   do $$ begin
    if (select count(*) from brisk.studios)<>1 or (select count(*) from brisk.client_companies)<>1
     or (select count(*) from brisk.studio_brief_template_revisions)<>0
     or brisk_test_api.read_creation_context('${first.studio_id}') is not null then raise exception 'Owner visibility failed'; end if;
    if jsonb_array_length(brisk_test_api.read_session_access()->'client_memberships')<>1
     or jsonb_array_length(brisk_test_api.read_session_access()->'studio_memberships')<>0 then raise exception 'Owner role failed'; end if;
    begin
     perform brisk_test_api.save_studio_brief_template('${first.studio_id}','{}',3,'owner-forbidden-template-save');
     raise exception 'Owner template write allowed';
    exception when insufficient_privilege then null; end;
   end $$; rollback;`);
  sql(`begin; set local role authenticated; ${claims(admin)}
   do $$ begin if brisk_test_api.read_creation_context('${first.studio_id}')->'template'->'template_revision_id' is null
    or jsonb_array_length(brisk_test_api.read_session_access()->'studio_memberships')<>1
    then raise exception 'Admin access failed'; end if; end $$; rollback;`);
  console.log('PASS Owner/Admin RLS/session-access and forbidden Owner template write');
  sql(`update brisk.client_memberships set state='revoked',revoked_at=clock_timestamp() where user_id='${owner}';`);
  assert.match(sql(seed,{fails:true}),/membership changed/);
  assert.equal(sql(`select state from brisk.client_memberships where user_id='${owner}';`),'revoked');
  console.log('PASS replay cannot restore revoked membership');
  const rollbackRun=prepare('rollback_probe');
  const injected=seed.replace("perform brisk_private.write_audit(v_studio,null,v_admin,'test.fixture_bootstrapped'", "perform 1/0;\n  perform brisk_private.write_audit(v_studio,null,v_admin,'test.fixture_bootstrapped'");
  assert.match(sql(injected,{database:'rollback_probe',fails:true}),/division by zero/);
  assert.deepEqual(JSON.parse(rollbackRun(counts)),[0,0,0,0,0,0,0,0]);
  assert.equal(rollbackRun(`select display_name from brisk.profiles where user_id='${admin}';`),'admin-a');
  assert.equal(rollbackRun(`select display_name from brisk.profiles where user_id='${owner}';`),'owner-a');
  rollbackRun(seed);
  console.log('PASS late failure rolls back all business writes, names, audits and operation receipts; same-key retry succeeds');
  console.log('ALL SYNTHETIC BOOTSTRAP TESTS PASSED');
} finally {
  const removed=docker(['rm','-f',container]);
  if(removed.status!==0) console.error('Disposable container cleanup failed:',removed.stderr);
}
