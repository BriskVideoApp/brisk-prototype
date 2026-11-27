\set ON_ERROR_STOP on
-- Run against a disposable database with Storage and the Brisk migrations.
begin;
select gen_random_uuid() as studio, gen_random_uuid() as staff, gen_random_uuid() as owner,
       gen_random_uuid() as outsider, gen_random_uuid() as budget, gen_random_uuid() as hold \gset
select :'studio' || '/' || gen_random_uuid() || '.webm' as path \gset
insert into auth.users(id,email) select id,id::text||'@fixture.invalid'
  from unnest(array[:'staff',:'owner',:'outsider']::uuid[]) id;
insert into brisk.studios(id,name) values (:'studio','Reference upload fixture');
insert into brisk.studio_memberships(studio_id,user_id,access_level)
  values (:'studio',:'owner','studio_admin'),(:'studio',:'staff','studio_staff');
insert into brisk_private.ask_brisk_preview_budgets(id,studio_id,actor_id,expires_at,limit_nano_usd)
  values (:'budget',:'studio',:'owner',now()+interval '1 day',1000);

create function pg_temp.require(ok boolean, detail text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception '%',detail; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub',:'staff',true);
insert into storage.objects(bucket_id,name) values ('studio-reference-videos',:'path');
select pg_temp.require((brisk_test_api.reference_analysis_budget(:'studio',:'budget','reserve',:'hold',600)->>'remaining_nano_usd')::int=400,'Staff reserve');
select brisk_test_api.reference_library(:'studio','create',jsonb_build_object(
  'url','https://ujfxeoyfpobxvvhdxqnu.supabase.co/storage/v1/object/authenticated/studio-reference-videos/'||:'path',
  'title','Upload','featured',false,'notes','[{"aspect":"Other","note":"Warm colours","moments":[]}]'::jsonb));
select pg_temp.require(not brisk_private.can_access_reference_video(:'path',true),'Keep the file while a reference uses it');

select set_config('request.jwt.claim.sub',:'owner',true);
select pg_temp.require(exists(select from storage.objects where bucket_id='studio-reference-videos' and name=:'path'),'Owner sees Staff upload');
select pg_temp.require(brisk_test_api.reference_analysis_budget(:'studio',:'budget','settle',:'hold',100) is null,'Another caller cannot settle');
select set_config('request.jwt.claim.sub',:'staff',true);
select pg_temp.require((brisk_test_api.reference_analysis_budget(:'studio',:'budget','settle',:'hold',100)->>'remaining_nano_usd')::int=900,'Charge actual cost once');
select pg_temp.require(brisk_test_api.reference_analysis_budget(:'studio',:'budget','settle',:'hold',0) is null,'Settling again cannot refund the charge');

select set_config('request.jwt.claim.sub',:'outsider',true);
select pg_temp.require(not exists(select from storage.objects where bucket_id='studio-reference-videos' and name=:'path'),'Other users cannot see the file');
select pg_temp.require(not brisk_private.can_access_reference_video(:'path'),'Other users cannot upload to this Studio');
rollback;
