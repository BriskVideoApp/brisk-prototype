-- UNAPPLIED: replacement-key fixed count; preserves both failed counts and one generation total.
-- Only synthetic ujfxeoyfpobxvvhdxqnu / dogs. No activation or reset.
begin;
set local lock_timeout='5s';
set local statement_timeout='15s';
-- Drain earlier allowance transactions before replacing their checked RPCs.
lock table brisk_private.brief_ai_live_allowance in access exclusive mode;
lock table brisk_private.brief_ai_live_followup_allowance in access exclusive mode;
do $$
begin
 if not exists (select 1 from brisk_private.brief_ai_live_allowance where id=1
   and project_id='d31eaa64-c2e8-4002-bd9c-8d16ee1bb415' and expected_project_revision=13
   and brief_revision_id='95ac11f1-5a34-4666-89de-c487ad74ba7c'
   and priced_model='gpt-6-luna'
   and payload_sha256='0528a24664a993886806feb85cef1dd63310ef8064785cd2e0cc09f2c6752743'
   and input_sha256='69b05e718e853221123c490ff518d88aec01288538e4dd8099dff218d419e1c8'
   and disabled_at is not null and not count_enabled and not generation_enabled
   and count_started_at is not null and count_claim_id is not null
   and count_recorded_at is null and counted_input_tokens is null and count_proof is null
   and generation_started_at is null and generation_actor_id is null and reserved_nano_usd is null
   and expires_at=timestamptz '2026-11-20 04:21:16+00') then
   raise exception 'Expected disabled failed count and unused generation; stop' using errcode='PT409';
 end if;
 if not exists (select 1 from brisk_private.brief_ai_live_followup_allowance where id=1
   and project_id='d31eaa64-c2e8-4002-bd9c-8d16ee1bb415' and expected_project_revision=13
   and brief_revision_id='95ac11f1-5a34-4666-89de-c487ad74ba7c'
   and priced_model='gpt-6-luna'
   and payload_sha256='0528a24664a993886806feb85cef1dd63310ef8064785cd2e0cc09f2c6752743'
   and input_sha256='69b05e718e853221123c490ff518d88aec01288538e4dd8099dff218d419e1c8'
   and disabled_at is not null and not count_enabled and not generation_enabled
   and count_started_at is not null and count_claim_id is not null
   and count_recorded_at is null and counted_input_tokens is null and count_proof is null
   and generation_started_at is null and generation_actor_id is null and reserved_nano_usd is null
   and expires_at=timestamptz '2026-11-20 05:39:48+00') then
   raise exception 'Expected disabled failed follow-up count and unused generation; stop' using errcode='PT409';
 end if;
 if not exists (select 1 from brisk.projects p where p.id='d31eaa64-c2e8-4002-bd9c-8d16ee1bb415'
   and p.revision=13 and p.studio_id='62f440e0-dc70-43c0-8692-8cb381e0540b'
   and p.client_company_id='52abad1d-26e5-443b-93b1-7cde780ed41e'
   and (select id from brisk.brief_revisions where project_id=p.id order by revision_number desc limit 1)
     ='95ac11f1-5a34-4666-89de-c487ad74ba7c'::uuid) then
   raise exception 'Pinned fixture changed; stop' using errcode='PT409';
 end if;
end $$;
create table brisk_private.brief_ai_live_replacement_allowance (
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
 contract_verified_at timestamptz check (contract_verified_at >= timestamptz '2026-11-20 05:39:48+00'), expires_at timestamptz,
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
alter table brisk_private.brief_ai_live_replacement_allowance enable row level security;
revoke all on table brisk_private.brief_ai_live_replacement_allowance from public,anon,authenticated,service_role;

-- Copy only immutable pins. Every claim/receipt/contract remains empty; disabled defaults apply.
insert into brisk_private.brief_ai_live_replacement_allowance
 (id,project_id,expected_project_revision,brief_revision_id,priced_model,payload_sha256,input_sha256)
 select id,project_id,expected_project_revision,brief_revision_id,priced_model,payload_sha256,input_sha256
 from brisk_private.brief_ai_live_allowance where id=1;
create or replace function brisk_test_api.reserve_brief_ai_count(p_project_id uuid,p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_payload_sha256 text,p_input_sha256 text) returns jsonb
 language plpgsql volatile security definer set search_path=pg_catalog as $$
 declare v_actor uuid; v_row brisk_private.brief_ai_live_replacement_allowance%rowtype;
 begin
 v_actor:=brisk_private.check_live_brief_ai_scope(p_project_id,p_expected_project_revision,p_expected_brief_revision_id,p_payload_sha256,p_input_sha256);
 -- Global generation gate: both previous slots must remain closed and generation unused.
 -- Lock order: project/membership, original, follow-up, replacement allowance.
 perform 1 from brisk_private.brief_ai_live_allowance where id=1
   and disabled_at is not null and not count_enabled and not generation_enabled
   and generation_started_at is null and generation_actor_id is null and reserved_nano_usd is null
   for update;
 if not found then raise exception 'Original allowance must remain closed and generation unused' using errcode='PT409'; end if;
 perform 1 from brisk_private.brief_ai_live_followup_allowance where id=1
   and disabled_at is not null and not count_enabled and not generation_enabled
   and generation_started_at is null and generation_actor_id is null and reserved_nano_usd is null
   for update;
 if not found then raise exception 'Follow-up allowance must remain closed and generation unused' using errcode='PT409'; end if;

 update brisk_private.brief_ai_live_replacement_allowance
 set count_started_at=clock_timestamp(),count_actor_id=v_actor,count_claim_id=gen_random_uuid()
 where id=1 and project_id=p_project_id and expected_project_revision=p_expected_project_revision
 and brief_revision_id=p_expected_brief_revision_id and payload_sha256=p_payload_sha256 and input_sha256=p_input_sha256
 and disabled_at is null and contract_verified_at<=clock_timestamp() and expires_at>clock_timestamp()
 and expires_at<=contract_verified_at+interval '1 hour'  and count_enabled and count_started_at is null returning * into v_row;
 return jsonb_build_object('claimed',v_row.id is not null,'phase','count','claim_id',v_row.count_claim_id,'count_started_at',v_row.count_started_at,'actor_id',v_actor,'payload_sha256',p_payload_sha256,'input_sha256',p_input_sha256,'reserved_nano_usd',0);
 end $$;

create or replace function brisk_test_api.record_brief_ai_count(p_project_id uuid,p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_payload_sha256 text,p_input_sha256 text,p_count_claim_id uuid,p_input_tokens integer,p_count_proof text) returns jsonb
 language plpgsql volatile security definer set search_path=pg_catalog as $$
 declare v_actor uuid; v_row brisk_private.brief_ai_live_replacement_allowance%rowtype;
 begin
 v_actor:=brisk_private.check_live_brief_ai_scope(p_project_id,p_expected_project_revision,p_expected_brief_revision_id,p_payload_sha256,p_input_sha256);
 -- Global generation gate: both previous slots must remain closed and generation unused.
 -- Lock order: project/membership, original, follow-up, replacement allowance.
 perform 1 from brisk_private.brief_ai_live_allowance where id=1
   and disabled_at is not null and not count_enabled and not generation_enabled
   and generation_started_at is null and generation_actor_id is null and reserved_nano_usd is null
   for update;
 if not found then raise exception 'Original allowance must remain closed and generation unused' using errcode='PT409'; end if;
 perform 1 from brisk_private.brief_ai_live_followup_allowance where id=1
   and disabled_at is not null and not count_enabled and not generation_enabled
   and generation_started_at is null and generation_actor_id is null and reserved_nano_usd is null
   for update;
 if not found then raise exception 'Follow-up allowance must remain closed and generation unused' using errcode='PT409'; end if;

 -- This receipt is NOT authenticated by SQL. Server must verify its HMAC before generation.
 if p_input_tokens is null or p_input_tokens<1 or p_count_proof is null or p_count_proof !~ '^[a-f0-9]{64}$' then
 raise exception 'Count receipt required' using errcode='22023'; end if;
 update brisk_private.brief_ai_live_replacement_allowance set count_recorded_at=clock_timestamp(),counted_input_tokens=p_input_tokens,count_proof=p_count_proof
 where id=1 and project_id=p_project_id and expected_project_revision=p_expected_project_revision
 and brief_revision_id=p_expected_brief_revision_id and payload_sha256=p_payload_sha256 and input_sha256=p_input_sha256
 and disabled_at is null and contract_verified_at<=clock_timestamp() and expires_at>clock_timestamp()
 and expires_at<=contract_verified_at+interval '1 hour'  and count_enabled and count_claim_id=p_count_claim_id and count_actor_id=v_actor
 and count_started_at>clock_timestamp()-interval '15 minutes' and count_recorded_at is null returning * into v_row;
 return jsonb_build_object('recorded',v_row.id is not null);
 end $$;

create or replace function brisk_test_api.read_brief_ai_count(p_project_id uuid,p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_payload_sha256 text,p_input_sha256 text) returns jsonb
 language plpgsql volatile security definer set search_path=pg_catalog as $$
 declare v_actor uuid; v_row brisk_private.brief_ai_live_replacement_allowance%rowtype;
 begin
 v_actor:=brisk_private.check_live_brief_ai_scope(p_project_id,p_expected_project_revision,p_expected_brief_revision_id,p_payload_sha256,p_input_sha256);
 -- Global generation gate: both previous slots must remain closed and generation unused.
 -- Lock order: project/membership, original, follow-up, replacement allowance.
 perform 1 from brisk_private.brief_ai_live_allowance where id=1
   and disabled_at is not null and not count_enabled and not generation_enabled
   and generation_started_at is null and generation_actor_id is null and reserved_nano_usd is null
   for update;
 if not found then raise exception 'Original allowance must remain closed and generation unused' using errcode='PT409'; end if;
 perform 1 from brisk_private.brief_ai_live_followup_allowance where id=1
   and disabled_at is not null and not count_enabled and not generation_enabled
   and generation_started_at is null and generation_actor_id is null and reserved_nano_usd is null
   for update;
 if not found then raise exception 'Follow-up allowance must remain closed and generation unused' using errcode='PT409'; end if;

 select * into v_row from brisk_private.brief_ai_live_replacement_allowance
 where id=1 and project_id=p_project_id and expected_project_revision=p_expected_project_revision
 and brief_revision_id=p_expected_brief_revision_id and payload_sha256=p_payload_sha256 and input_sha256=p_input_sha256
 and disabled_at is null and contract_verified_at<=clock_timestamp() and expires_at>clock_timestamp()
 and expires_at<=contract_verified_at+interval '1 hour'  and count_actor_id=v_actor and count_recorded_at is not null
 and count_started_at>clock_timestamp()-interval '15 minutes';
 if v_row.id is null then return null; end if;
 return jsonb_build_object('claim_id',v_row.count_claim_id,'count_started_at',v_row.count_started_at,'actor_id',v_actor,'project_id',v_row.project_id,
 'project_revision',v_row.expected_project_revision,'brief_revision_id',v_row.brief_revision_id,'model',v_row.priced_model,
 'payload_sha256',v_row.payload_sha256,'input_sha256',v_row.input_sha256,'input_tokens',v_row.counted_input_tokens,'proof',v_row.count_proof,
 'generation_available',v_row.generation_enabled and v_row.generation_started_at is null,
 'generation_consumed',v_row.generation_started_at is not null);
 end $$;

create or replace function brisk_test_api.reserve_brief_ai_generation(p_project_id uuid,p_expected_project_revision bigint,p_expected_brief_revision_id uuid,p_payload_sha256 text,p_input_sha256 text,p_count_claim_id uuid,p_count_proof text) returns jsonb
 language plpgsql volatile security definer set search_path=pg_catalog as $$
 declare v_actor uuid; v_row brisk_private.brief_ai_live_replacement_allowance%rowtype;
 begin
 v_actor:=brisk_private.check_live_brief_ai_scope(p_project_id,p_expected_project_revision,p_expected_brief_revision_id,p_payload_sha256,p_input_sha256);
 -- Global generation gate: both previous slots must remain closed and generation unused.
 -- Lock order: project/membership, original, follow-up, replacement allowance.
 perform 1 from brisk_private.brief_ai_live_allowance where id=1
   and disabled_at is not null and not count_enabled and not generation_enabled
   and generation_started_at is null and generation_actor_id is null and reserved_nano_usd is null
   for update;
 if not found then raise exception 'Original allowance must remain closed and generation unused' using errcode='PT409'; end if;
 perform 1 from brisk_private.brief_ai_live_followup_allowance where id=1
   and disabled_at is not null and not count_enabled and not generation_enabled
   and generation_started_at is null and generation_actor_id is null and reserved_nano_usd is null
   for update;
 if not found then raise exception 'Follow-up allowance must remain closed and generation unused' using errcode='PT409'; end if;

 -- No caller token integer. Claim only the immutable recorded count after SERVER proof verification.
 update brisk_private.brief_ai_live_replacement_allowance set generation_started_at=clock_timestamp(),generation_actor_id=v_actor,reserved_nano_usd=640000
 where id=1 and project_id=p_project_id and expected_project_revision=p_expected_project_revision
 and brief_revision_id=p_expected_brief_revision_id and payload_sha256=p_payload_sha256 and input_sha256=p_input_sha256
 and disabled_at is null and contract_verified_at<=clock_timestamp() and expires_at>clock_timestamp()
 and expires_at<=contract_verified_at+interval '1 hour'  and generation_enabled and generation_started_at is null
 and count_actor_id=v_actor and count_claim_id=p_count_claim_id and count_proof=p_count_proof
 and count_recorded_at is not null and counted_input_tokens between 1 and 1024
 and count_started_at>clock_timestamp()-interval '15 minutes' returning * into v_row;
 return jsonb_build_object('claimed',v_row.id is not null,'phase','generation','actor_id',v_actor,'payload_sha256',p_payload_sha256,'input_sha256',p_input_sha256,'reserved_nano_usd',640000);
 end $$;
-- CREATE OR REPLACE preserves the four existing function owners and ACLs.
-- No new application grants, RLS policies, helper or activation/reset RPC.
notify pgrst,'reload schema';
commit;
