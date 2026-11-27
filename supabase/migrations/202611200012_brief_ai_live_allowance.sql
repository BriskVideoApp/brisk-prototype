-- UNAPPLIED REVIEW DRAFT: separate count/generation caps, disabled by default.
-- Synthetic brisk-foundation-test / ujfxeoyfpobxvvhdxqnu ONLY.
-- No activation, reset, credential, provider call or change to consumed fake row.
begin;
create table brisk_private.brief_ai_live_allowance (
 id smallint primary key check (id=1),
 project_id uuid not null references brisk.projects(id) check(project_id='d31eaa64-c2e8-4002-bd9c-8d16ee1bb415'),
 expected_project_revision bigint not null check(expected_project_revision=13),
 brief_revision_id uuid not null check(brief_revision_id='95ac11f1-5a34-4666-89de-c487ad74ba7c'),
 foreign key(brief_revision_id,project_id) references brisk.brief_revisions(id,project_id),
 priced_model text not null check(priced_model='gpt-6-luna'),
 payload_sha256 text not null check(payload_sha256='0528a24664a993886806feb85cef1dd63310ef8064785cd2e0cc09f2c6752743'),
 input_sha256 text not null check(input_sha256='69b05e718e853221123c490ff518d88aec01288538e4dd8099dff218d419e1c8'),
 input_token_ceiling integer not null default 1024 check(input_token_ceiling=1024),
 output_token_ceiling integer not null default 1024 check(output_token_ceiling=1024),
 ceiling_nano_usd bigint not null default 10000000 check(ceiling_nano_usd=10000000),
 contract_verified_at timestamptz, expires_at timestamptz,
 disabled_at timestamptz default clock_timestamp(),
 count_enabled boolean not null default false,
 generation_enabled boolean not null default false,
 count_started_at timestamptz, count_actor_id uuid references auth.users(id), count_claim_id uuid unique,
 count_recorded_at timestamptz, counted_input_tokens integer, count_proof text,
 generation_started_at timestamptz, generation_actor_id uuid references auth.users(id), reserved_nano_usd bigint,
 check((count_started_at is null and count_actor_id is null and count_claim_id is null)
    or (count_started_at is not null and count_actor_id is not null and count_claim_id is not null)),
 check((count_recorded_at is null and counted_input_tokens is null and count_proof is null)
    or (count_started_at is not null and count_recorded_at is not null and counted_input_tokens is not null and counted_input_tokens>0
        and count_proof is not null and count_proof ~ '^[a-f0-9]{64}$')),
 check((generation_started_at is null and generation_actor_id is null and reserved_nano_usd is null)
    or (generation_started_at is not null and generation_actor_id is not null
        and generation_actor_id=count_actor_id and count_recorded_at is not null
        and counted_input_tokens between 1 and 1024 and reserved_nano_usd is not null
        and reserved_nano_usd=640000 and reserved_nano_usd<=ceiling_nano_usd))
);
alter table brisk_private.brief_ai_live_allowance enable row level security;
revoke all on table brisk_private.brief_ai_live_allowance from public,anon,authenticated,service_role;
-- Refuse an altered fixture rather than silently moving the allowance to a new revision.
do $$
begin
 if not exists(select 1 from brisk.projects p where p.id='d31eaa64-c2e8-4002-bd9c-8d16ee1bb415'
   and p.revision=13 and p.studio_id='62f440e0-dc70-43c0-8692-8cb381e0540b'
   and p.client_company_id='52abad1d-26e5-443b-93b1-7cde780ed41e'
   and (select id from brisk.brief_revisions where project_id=p.id order by revision_number desc limit 1)
       ='95ac11f1-5a34-4666-89de-c487ad74ba7c'::uuid) then
   raise exception 'Pinned synthetic fixture changed; review required' using errcode='PT409';
 end if;
 insert into brisk_private.brief_ai_live_allowance(id,project_id,expected_project_revision,brief_revision_id,priced_model,payload_sha256,input_sha256)
 values(1,'d31eaa64-c2e8-4002-bd9c-8d16ee1bb415',13,'95ac11f1-5a34-4666-89de-c487ad74ba7c','gpt-6-luna','0528a24664a993886806feb85cef1dd63310ef8064785cd2e0cc09f2c6752743','69b05e718e853221123c490ff518d88aec01288538e4dd8099dff218d419e1c8');
end $$;

-- Private helper, not exposed. Locks existing project/membership for each RPC transaction.
create function brisk_private.check_live_brief_ai_scope(p_project_id uuid,p_expected_project_revision bigint,
 p_expected_brief_revision_id uuid,p_payload_sha256 text,p_input_sha256 text)
returns uuid language plpgsql volatile security definer set search_path=pg_catalog as $$
declare v_actor uuid:=brisk_private.current_user_id(); v_project brisk.projects%rowtype; v_head uuid;
begin
 if p_payload_sha256 is distinct from '0528a24664a993886806feb85cef1dd63310ef8064785cd2e0cc09f2c6752743' or p_input_sha256 is distinct from '69b05e718e853221123c490ff518d88aec01288538e4dd8099dff218d419e1c8' then
   raise exception 'Pinned request required' using errcode='22023';
 end if;
  if v_actor is null or p_project_id is distinct from 'd31eaa64-c2e8-4002-bd9c-8d16ee1bb415'::uuid then
    raise exception 'Approved Studio project access required' using errcode = '42501';
  end if;
  select * into v_project from brisk.projects
    where id = p_project_id and studio_id = '62f440e0-dc70-43c0-8692-8cb381e0540b'
      and client_company_id = '52abad1d-26e5-443b-93b1-7cde780ed41e'
    for share;
  if not found then raise exception 'Approved Studio project access required' using errcode = '42501'; end if;
  -- Authenticated is a database role shared by Clients and Studio users.
  -- Enforce the application role here, not merely in the browser or EXECUTE grant.
  if not brisk_private.is_studio_staff(v_project.studio_id, v_actor) then
    raise exception 'Active Studio Admin or Staff required' using errcode = '42501';
  end if;
  perform 1 from brisk.studio_memberships
    where studio_id = v_project.studio_id and user_id = v_actor
      and access_level in ('studio_admin', 'studio_staff') and state = 'active' and revoked_at is null
    for share;
  if not found then raise exception 'Active Studio Admin or Staff required' using errcode = '42501'; end if;
  select id into v_head from brisk.brief_revisions where project_id = p_project_id
    order by revision_number desc limit 1;
  if p_expected_project_revision is distinct from v_project.revision
    or p_expected_brief_revision_id is distinct from v_head
    or v_head is distinct from '95ac11f1-5a34-4666-89de-c487ad74ba7c'::uuid then
    raise exception 'Saved Brief changed; review required' using errcode = 'PT409';
  end if;

 return v_actor;
end $$;
revoke all on function brisk_private.check_live_brief_ai_scope(uuid,bigint,uuid,text,text) from public,anon,authenticated,service_role;

create function brisk_test_api.reserve_brief_ai_count(p_project_id uuid,p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_payload_sha256 text,p_input_sha256 text) returns jsonb
 language plpgsql volatile security definer set search_path=pg_catalog as $$
 declare v_actor uuid; v_row brisk_private.brief_ai_live_allowance%rowtype;
 begin
 v_actor:=brisk_private.check_live_brief_ai_scope(p_project_id,p_expected_project_revision,p_expected_brief_revision_id,p_payload_sha256,p_input_sha256);
 update brisk_private.brief_ai_live_allowance
 set count_started_at=clock_timestamp(),count_actor_id=v_actor,count_claim_id=gen_random_uuid()
 where id=1 and project_id=p_project_id and expected_project_revision=p_expected_project_revision
 and brief_revision_id=p_expected_brief_revision_id and payload_sha256=p_payload_sha256 and input_sha256=p_input_sha256
 and disabled_at is null and contract_verified_at<=clock_timestamp() and expires_at>clock_timestamp()
 and expires_at<=contract_verified_at+interval '24 hours'  and count_enabled and count_started_at is null returning * into v_row;
 return jsonb_build_object('claimed',v_row.id is not null,'phase','count','claim_id',v_row.count_claim_id,'count_started_at',v_row.count_started_at,'actor_id',v_actor,'payload_sha256',p_payload_sha256,'input_sha256',p_input_sha256,'reserved_nano_usd',0);
 end $$;
revoke all on function brisk_test_api.reserve_brief_ai_count(uuid,bigint,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.reserve_brief_ai_count(uuid,bigint,uuid,text,text) to authenticated;

create function brisk_test_api.record_brief_ai_count(p_project_id uuid,p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_payload_sha256 text,p_input_sha256 text,p_count_claim_id uuid,p_input_tokens integer,p_count_proof text) returns jsonb
 language plpgsql volatile security definer set search_path=pg_catalog as $$
 declare v_actor uuid; v_row brisk_private.brief_ai_live_allowance%rowtype;
 begin
 v_actor:=brisk_private.check_live_brief_ai_scope(p_project_id,p_expected_project_revision,p_expected_brief_revision_id,p_payload_sha256,p_input_sha256);
 -- This receipt is NOT authenticated by SQL. Server must verify its HMAC before generation.
 if p_input_tokens is null or p_input_tokens<1 or p_count_proof is null or p_count_proof !~ '^[a-f0-9]{64}$' then
 raise exception 'Count receipt required' using errcode='22023'; end if;
 update brisk_private.brief_ai_live_allowance set count_recorded_at=clock_timestamp(),counted_input_tokens=p_input_tokens,count_proof=p_count_proof
 where id=1 and project_id=p_project_id and expected_project_revision=p_expected_project_revision
 and brief_revision_id=p_expected_brief_revision_id and payload_sha256=p_payload_sha256 and input_sha256=p_input_sha256
 and disabled_at is null and contract_verified_at<=clock_timestamp() and expires_at>clock_timestamp()
 and expires_at<=contract_verified_at+interval '24 hours'  and count_enabled and count_claim_id=p_count_claim_id and count_actor_id=v_actor
 and count_started_at>clock_timestamp()-interval '15 minutes' and count_recorded_at is null returning * into v_row;
 return jsonb_build_object('recorded',v_row.id is not null);
 end $$;
revoke all on function brisk_test_api.record_brief_ai_count(uuid,bigint,uuid,text,text,uuid,integer,text) from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.record_brief_ai_count(uuid,bigint,uuid,text,text,uuid,integer,text) to authenticated;

create function brisk_test_api.read_brief_ai_count(p_project_id uuid,p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_payload_sha256 text,p_input_sha256 text) returns jsonb
 language plpgsql volatile security definer set search_path=pg_catalog as $$
 declare v_actor uuid; v_row brisk_private.brief_ai_live_allowance%rowtype;
 begin
 v_actor:=brisk_private.check_live_brief_ai_scope(p_project_id,p_expected_project_revision,p_expected_brief_revision_id,p_payload_sha256,p_input_sha256);
 select * into v_row from brisk_private.brief_ai_live_allowance
 where id=1 and project_id=p_project_id and expected_project_revision=p_expected_project_revision
 and brief_revision_id=p_expected_brief_revision_id and payload_sha256=p_payload_sha256 and input_sha256=p_input_sha256
 and disabled_at is null and contract_verified_at<=clock_timestamp() and expires_at>clock_timestamp()
 and expires_at<=contract_verified_at+interval '24 hours'  and count_actor_id=v_actor and count_recorded_at is not null
 and count_started_at>clock_timestamp()-interval '15 minutes';
 if v_row.id is null then return null; end if;
 return jsonb_build_object('claim_id',v_row.count_claim_id,'count_started_at',v_row.count_started_at,'actor_id',v_actor,'project_id',v_row.project_id,
 'project_revision',v_row.expected_project_revision,'brief_revision_id',v_row.brief_revision_id,'model',v_row.priced_model,
 'payload_sha256',v_row.payload_sha256,'input_sha256',v_row.input_sha256,'input_tokens',v_row.counted_input_tokens,'proof',v_row.count_proof,
 'generation_available',v_row.generation_enabled and v_row.generation_started_at is null,
 'generation_consumed',v_row.generation_started_at is not null);
 end $$;
revoke all on function brisk_test_api.read_brief_ai_count(uuid,bigint,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.read_brief_ai_count(uuid,bigint,uuid,text,text) to authenticated;

create function brisk_test_api.reserve_brief_ai_generation(p_project_id uuid,p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_payload_sha256 text,p_input_sha256 text,p_count_claim_id uuid,p_count_proof text) returns jsonb
 language plpgsql volatile security definer set search_path=pg_catalog as $$
 declare v_actor uuid; v_row brisk_private.brief_ai_live_allowance%rowtype;
 begin
 v_actor:=brisk_private.check_live_brief_ai_scope(p_project_id,p_expected_project_revision,p_expected_brief_revision_id,p_payload_sha256,p_input_sha256);
 -- No caller token integer. Claim only the immutable recorded count after SERVER proof verification.
 update brisk_private.brief_ai_live_allowance set generation_started_at=clock_timestamp(),generation_actor_id=v_actor,reserved_nano_usd=640000
 where id=1 and project_id=p_project_id and expected_project_revision=p_expected_project_revision
 and brief_revision_id=p_expected_brief_revision_id and payload_sha256=p_payload_sha256 and input_sha256=p_input_sha256
 and disabled_at is null and contract_verified_at<=clock_timestamp() and expires_at>clock_timestamp()
 and expires_at<=contract_verified_at+interval '24 hours'  and generation_enabled and generation_started_at is null
 and count_actor_id=v_actor and count_claim_id=p_count_claim_id and count_proof=p_count_proof
 and count_recorded_at is not null and counted_input_tokens between 1 and 1024
 and count_started_at>clock_timestamp()-interval '15 minutes' returning * into v_row;
 return jsonb_build_object('claimed',v_row.id is not null,'phase','generation','actor_id',v_actor,'payload_sha256',p_payload_sha256,'input_sha256',p_input_sha256,'reserved_nano_usd',640000);
 end $$;
revoke all on function brisk_test_api.reserve_brief_ai_generation(uuid,bigint,uuid,text,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.reserve_brief_ai_generation(uuid,bigint,uuid,text,text,uuid,text) to authenticated;
-- No replay/refund/reset/activation RPC. Burn each claim before its one external request.
notify pgrst,'reload schema';
commit;
