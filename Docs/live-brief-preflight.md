# One count, then one answer: disabled live Brief preflight

20 November 2026 (Australia/Sydney). This supersedes the earlier local-tokeniser proposal. Tom authorised one free provider count and, separately, one generated answer for the same fixed synthetic Brief, with combined provider usage at most USD 0.01. The reviewed implementation is now **published with the live path disabled**. Migration 012 is applied with both claims unused and disabled. Hosted authenticated visibility/503 acceptance remains with Dot; activation and provider requests have not occurred. See the disabled-rollout receipt below.

## What is prepared

- `src/backend/live-brief-preflight.ts`: server-only `count()`, `generate()` and first-party `status()` operations, fixed transport and authenticated count-receipt codec.
- `src/backend/live-brief-api.ts` and `src/app/api/test/projects/[projectId]/live-brief/[action]/route.ts`: disabled handlers using the existing caller-scoped SDK and authorised Brief reader. `POST count`, `POST generation` and `GET status` only, no query/body input. Server key binding is lazy and resolves only within an enabled, verified runtime request.
- `src/components/test-connection/LiveBriefPanel.tsx`: explicit count, read-only availability check and separate generation action. Uses the shared existing Brief assistant section and DS Button. Browser requests contain no prompt, count, receipt, model or source content. Clients/Freelancers see no entry.
- `src/backend/live-brief-preflight.test.ts`: mocked provider and fixture signing secret only. No API contact.
- `supabase/migrations/202611200012_brief_ai_live_allowance.sql`: **applied at the reviewed hash below**, one disabled private row with independent irreversible count and generation claims. Its historical UNAPPLIED file comment is retained to preserve the exact reviewed/ledger bytes; do not modify or reapply this migration.
- `scripts/test-brief-ai-live-preflight.py`: exact SQL rehearsal on cached Postgres 17, `--network none`, no ports, disposable container and volume. Local fixture activation only.
- `supabase/tests/fixtures/brief-ai-live-disable-rollback.sql`: disable both phases and revoke only the four new public RPCs. Retain both consumption records and the existing fake row.

Existing fake consumption, business data and existing permissions are unchanged. Current disabled protected preview: `dpl_82n7ymVfxF6Dgpq5fYeZMyvFJVXS`. Retained READY rollback: `dpl_65L3hJybzFa5M4xLWiYxaq5e5uJv`. Only the four new checked RPCs receive authenticated execution.

## Fixed scope and accounting

The only project is dogs/chopc003, `d31eaa64-c2e8-4002-bd9c-8d16ee1bb415`, in synthetic Supabase `ujfxeoyfpobxvvhdxqnu`. Aggregate revision is exactly 13. Saved Brief is revision 10, UUID `95ac11f1-5a34-4666-89de-c487ad74ba7c`, logline `Dogs playing at the beach — hosted conflict QA A`. Only an active Studio Admin/Staff member can proceed. The same actor must count and generate. Clients have no entry or allowance access.

Both operations re-read existing authorised persisted project state and require the exact source. Neither uses editor text or a caller's prompt/token count. The fixed question is “What is the saved Brief, and what should I review next?” Instructions limit the answer to the supplied logline and require honest insufficient-evidence handling. Only the question, instructions, logline and revision number reach the provider; no project identity, account details, approval data, chat, other projects, attachments or tools are transmitted.

Generation uses `gpt-6-luna`, `store:false`, `max_output_tokens:1024`, `service_tier:default`, `truncation:disabled`. Count contains exactly the same `model`, `instructions` and `input` values. Neither request has `tools`, `tool_choice`, `previous_response_id` or `conversation`; no tool is configured. Count excludes generation-only output/storage/service-tier fields. Generation disables truncation, so the fixed input is not changed. A successful count never starts generation.

- Complete generation body SHA-256: `0528a24664a993886806feb85cef1dd63310ef8064785cd2e0cc09f2c6752743`.
- Count projection SHA-256: `69b05e718e853221123c490ff518d88aec01288538e4dd8099dff218d419e1c8`.
- Provider count must be a positive integer, at most 1024 before generation.
- Maximum generation output: 1024 tokens, including reasoning under the reviewed provider contract.
- Count reservation: zero. Conservative generation reservation: **640000 nano-USD = USD 0.00064**, using USD 0.125/M input (cache-write upper rate) plus USD 0.50/M output. Overall ceiling: **10000000 nano-USD = USD 0.01**.
- No tool charges, fast tier, retries, fallback model or automatic follow-up. One application HTTP invocation per phase, redirect rejection, 30-second deadline, 64 KiB response cap. Count/generation claims are committed before their HTTP invocation. Any rejection, timeout, lost response or validation failure burns that phase; there is no reset/refund/replay operation.

The amount is a bound under the reviewed provider pricing/request contract, not an independent guarantee about a provider changing its terms. Uncertainty keeps the contract disabled. Dashboard limits are additional protection, not this cap's enforcement mechanism.

## Official evidence and remaining contract review

Dot supplied current official-document evidence from:

- [Free count endpoint](https://help.openai.com/en/articles/4936856-understanding-and-counting-tokens): `POST /v1/responses/input_tokens` is free and does not consume normal inference quota.
- [Equivalent complete-input counting](https://developers.openai.com/api/docs/guides/token-counting): includes formatting for equivalent Responses input; local estimates are insufficient.
- [Model and prices](https://developers.openai.com/api/docs/models/gpt-6-luna): Responses support, Standard USD 0.10/M input, USD 0.50/M output and USD 0.125/M cache write.
- [Output cap](https://developers.openai.com/api/reference/resources/responses/methods/create): includes reasoning and visible output.
- [Data controls](https://developers.openai.com/api/docs/guides/your-data): `store:false` concerns application state; standard abuse-monitoring logs may retain content for up to 30 days, subject to exceptions. Counting has no separately established zero-retention assurance. Tom accepted this for the synthetic test.

These are coordinator-verified excerpts. Dot subsequently confirmed review of the official free count endpoint schema and authorised local wiring. The count response expects `{object:"response.input_tokens", input_tokens:integer}`. The exact minimal projection is tested against the generation input. Direct official-document access from this executor was previously blocked by a tunnel 403; no bypass or network change was attempted. Mocks do not establish live key eligibility or actual provider success. No provider request has been made.

## Trusted count receipt: material review point

SQL cannot determine whether an authenticated caller's integer came from OpenAI. The proposed server therefore signs only a directly received, validated provider count. Generation verifies the signed receipt before even requesting its generation claim.

The receipt binds the random durable count claim UUID, its normalised creation timestamp, actor UUID, project and both revisions, model, both payload hashes and token count. It is HMAC-SHA256 authenticated with domain-separated HKDF material derived from the **existing server-only Brisk provider key** (`brisk-synthetic-count-v1` / `count-receipt-only`). No new secret or permission is introduced. Neither the provider key nor derived signing material goes into SQL, the browser, logs or test artefacts. Tests use a literal fixture secret only. The route supplies a lazy `BRISK_OPENAI_API_KEY` callback, never a value in source, page props or test artefacts. The disabled route never evaluates it. No purpose-specific signing-secret binding was found in the existing source; no secret inventory or values were inspected. Key rotation makes an old receipt invalid and stops generation.

**This follows Dot's explicit approval to use server-only HKDF/HMAC if an existing purpose-specific binding is unavailable.** The database can store a caller-submitted proof but cannot verify its HMAC: server verification is mandatory, and no direct RPC response is enough to authorise a provider request. The receipt is never accepted from a browser at all. HTTP requests must have an empty body and no query string. Generation reads the stored receipt and verifies it in constant time before requesting its atomic claim. Freshness is checked in both SQL and the server: at most 15 minutes from count claim, with at most five seconds of future clock skew accepted by the server. Changing an integer, actor, hash, nonce or proof invalidates it. An authorised actor can burn their own tiny test allowance by submitting unusable data; they cannot thereby make the server send an unverified generation request. Do not replace this with a bare caller integer if the signing design is not accepted.

## Exact schema and privileges

Migration 012 creates only the private live allowance table, one private scope helper and these four RPCs:

```sql
brisk_test_api.reserve_brief_ai_count(uuid,bigint,uuid,text,text)
brisk_test_api.record_brief_ai_count(uuid,bigint,uuid,text,text,uuid,integer,text)
brisk_test_api.read_brief_ai_count(uuid,bigint,uuid,text,text)
brisk_test_api.reserve_brief_ai_generation(uuid,bigint,uuid,text,text,uuid,text)
```

The first five arguments always pin project, project revision, Brief UUID, generation hash and count-input hash. Recording adds the count claim UUID, direct provider count and server proof. Generation adds only the claim UUID/proof, **not a caller token integer**.

The table has RLS enabled, no policies and no direct `public`, `anon`, `authenticated` or `service_role` table privileges. Only `authenticated` receives execute on these four checked RPCs. The private helper has no execute grant to those roles. Each SECURITY DEFINER function fixes `search_path=pg_catalog`, fully qualifies application objects, and checks active Studio Admin/Staff membership, exact project/Studio/company and current saved revision under locks. Existing functions, grants, memberships and RLS stay unchanged.

Important row fields and defaults:

```sql
disabled_at timestamptz default clock_timestamp(),
count_enabled boolean not null default false,
generation_enabled boolean not null default false,
contract_verified_at timestamptz, expires_at timestamptz,
count_started_at timestamptz, count_actor_id uuid, count_claim_id uuid,
count_recorded_at timestamptz, counted_input_tokens integer, count_proof text,
generation_started_at timestamptz, generation_actor_id uuid,
reserved_nano_usd bigint -- exactly 640000 once generation claimed
```

Count and generation each use an atomic `UPDATE ... WHERE <phase>_started_at IS NULL RETURNING ...`; no replayed success receipt exists. Count records are write-once for the winning actor and claim. Global contract validity is at most 24 hours; a count receipt is usable for only 15 minutes from its claim. Generation additionally needs `generation_enabled`, a valid current count, the same actor/claim/proof and remaining global validity. Clearing `disabled_at` alone permits nothing. There is no public activation/reset RPC.

Migration seeding refuses anything except the exact current synthetic project revision 13 and pinned Brief head. It does not silently adopt a later revision. A changed fixture needs review, not an automatic pin update.

## Local proof and limits

Current wiring evidence: `/workspace/shared/brisk-live-wiring-20261120/`. Earlier unmounted preflight evidence remains in `/workspace/shared/brisk-count-generation-preflight-20261120/`. Tests cover separate explicit steps, shared cap across adapter instances, actor/role/source gating, immutable request hashes, altered count receipts, key rotation, lost responses, timeout and late replies, bounded transport and output validation. The SQL runner uses two independent connections per phase and observes actual lock contention, one winning claim, immutable result storage, default/phase-disabled denial, expiry, oversized count denial, restart durability, exact ACLs and disabling rollback. All original business-table rows, existing function definitions/ACLs and the consumed fake allowance are compared and preserved. It deletes only its disposable local container and volume.

SQL tests use a clearly marked dummy proof; TypeScript tests separately prove HMAC verification. This is not a hosted PostgREST, browser, provider compatibility or live billing test. The server-to-RPC mapping, signed-in browser workflow, actual Next.js empty-POST adapter and UI actions are now covered by mocks. The final server rechecks authorised saved evidence before exposing a count/answer after the provider returns; changed source or access withholds the result without refund or retry. See the current receipt for full-suite and final focused-test totals. The subsequent authorised isolated build passed. Hosted desktop visual/browser verification remains Dot's acceptance; local compiled HTTP results do not replace it.

## Key eligibility without secret access

Known: the prior dummy canary proved branch-scoped preview inheritance; Tom reported saving `BRISK_OPENAI_API_KEY` for Preview / `codex/backend-foundation`. Unknown: current key validity, Responses/count endpoint permissions, project/model access and balance. These cannot be independently proved by the allowed no-secret/no-provider inspection. Do not inspect or test the key now, reuse Hybrid Week's key, or change its permissions. The later explicitly approved count request can establish whether that endpoint works for the existing binding. If it returns 401/403/other error, stop with the count attempt consumed; no reset, alternate credential or permission change is implied.

## Reviewed rollout sequence (disabled publication completed; hosted browser acceptance pending)

Migration SHA-256: `e34ed9812bb1dacdbf72c3aa81f11bf192327ec2a080ee5a1f818c970b8e00d4`.

1. Review this exact source, schema hash and the two request fingerprints. Confirm the existing synthetic target and source pins, and preserve rollback deployment `dpl_65L3hJybzFa5M4xLWiYxaq5e5uJv`. No production Git publication or shared environment change is part of this plan.
2. Before any publication, run an approved isolated build of this exact source. Do not overwrite the development checkout's `.next`. The earlier wiring turn ran tests/TypeScript; the subsequent authorised isolated build passed before publication.
3. Once the hosted step is reviewed, apply **only 012** to `ujfxeoyfpobxvvhdxqnu`. Verify one fixed private row, `disabled_at IS NOT NULL`, both phase flags false, both starts null, contract/expiry null, the exact new ACLs and unchanged consumed fake row. No activation in this step.
4. Deploy only the existing protected Brisk Preview with `BRISK_TEST_LIVE_AI` absent or `disabled`; leave the contract marker/timestamps absent. Retain the existing branch-only key without looking it up or changing it. Use truthful `codex/backend-foundation` metadata; require `VERCEL_ENV=preview` and the canonical origin. Verify project `prj_jUwkUIb6NIr6n0sRx6IAX625dr9C`, team `team_rO5NdJyRMb8UrSCJIqxtDKGc`, protected Preview status, exact source/alias and prior rollback target. No other alias/protection/environment change.
5. Disabled verification: Studio and Client screens show no live controls; `POST /api/test/projects/d31eaa64-c2e8-4002-bd9c-8d16ee1bb415/live-brief/count` and `/generation`, plus `GET /status`, return 503 without an SDK/provider/key call. Local route mocks already prove this; any eventual hosted check remains Dot's bounded ordinary acceptance. Read-only SQL confirms neither claim changed.
6. Report those receipts and stop before activation. Later, separately reviewed app activation requires per-deployment `BRISK_TEST_LIVE_AI=enabled`, `BRISK_TEST_LIVE_AI_CONTRACT=luna-count-v1`, `BRISK_TEST_LIVE_AI_VERIFIED_AT` and `BRISK_TEST_LIVE_AI_EXPIRES_AT` (ISO timestamps, at most 24 hours apart), correct branch/origin/runtime and the existing server-only key binding. Both SQL phase flags remain false while that compatible deployment is verified. Vercel configuration is deployment-bound; a configuration change must be accompanied by a verified new deployment, not assumed to affect an old one.
7. Count activation may update only row 1 for the exact project/revision/hashes, with neither claim consumed: reviewed contract/expiry, `disabled_at=NULL`, `count_enabled=true`, **generation_enabled=false**. Dot runs one count click. Only after its trusted result is <=1024 and still fresh may a separately reviewed update set `generation_enabled=true` for that exact actor/receipt and unconsumed generation. Never clear/replace starts, actor, nonce, proof or count. If the 15-minute window expires, stop; no recount or extension is implied.
8. After acceptance or failure, the supplied rollback sets `disabled_at`, makes both flags false and revokes authenticated execution on only the four new RPCs. Preserve all consumption and the fake row. Disable the app gate/revert to the retained compatible preview if the reviewed rollback requires it; no table drop, re-arm or reset.

The earlier wiring task did not publish. The subsequent authorised rollout applied only 012 and published the disabled preview; it did not activate, inspect the provider key or call the provider. Existing key validity/endpoint permissions/model access/balance remain unknown; an error on the eventual single approved count burns that attempt and requires a stop, not a key change or retry.

## Exact browser acceptance after the future readiness receipt

Dot owns browser acceptance. Preserve existing tabs/drafts and use a clean, normally authenticated Studio Admin/Staff tab on the verified canonical `/test-connection`. Require dogs/chopc003, pinned Brief revision 10/UUID, project revision 13, original beach QA logline, Client responsibility, approved state and no unsaved edits. Stop for a mismatch, login problem or unexpected mode.

1. After count-only activation, click **Count fixed test input** once. Observe at most 35 seconds. Expect **Confirmed input: N of 1,024 tokens**, an explicit expiry and “No answer has been requested”. Generation stays disabled. No Brief changes. Any timeout/error/over-limit result: stop, no retry or other-tab transmission.
2. After Dot's reviewed generation activation, within the 15-minute window, click **Check generation availability** once. This is `GET status` to Brisk only, verifies the persisted count signature and never contacts the provider. It must show the same precise count and enable the separate generation button. A clean same-actor tab can use this read to restore the count without recounting. If unavailable/expired, stop.
3. Click **Generate one test answer** once. Observe at most 35 seconds. Expect a short answer grounded only in the fixed logline with server source `Saved Brief revision 10 (95ac11f1-5a34-4666-89de-c487ad74ba7c)` and an honest unavailable timestamp. No inferred access to other content. Brief/logline/responsibility/approval must stay unchanged. Any error or unconfirmed outcome: stop, never retry.
4. Inspect only bounded durable metadata read-only: one count claim and one generation claim, reservation 640000 nano-USD, same nonce/actor/source; unchanged business data and fake consumption. No second generation click is needed to repeat an already proven cap test. Disable the path using the reviewed rollback, preserving records.

No app payload/response logging, real data, stored model conversation, chat history, tools, Shade/Mux or permission changes are included. `store:false` does not erase standard provider abuse monitoring. These are the only two approved synthetic transmissions, contingent on the pending rollout review.

## 20 November disabled rollout receipt

Original managed cloud, Linux, `/workspace/brisk-prototype`, `codex/backend-foundation`, base HEAD `96d1bef2d66cdda632de0c695414cfa7861907bc` plus reviewed unpublished patch. Exact isolated source manifest: `3f913907f4fb8422d42d23726af4ed5af9bb779a92c62be61531e127eb80f170`. Build passed. Only migration 012 at the SHA above was applied to synthetic `ujfxeoyfpobxvvhdxqnu`; installed definitions and stored migration bytes match. Both claims unused/disabled, no count receipt or contract. All 27 business tables, prior functions/grants/schema ACLs and consumed fake row match their preflight fingerprints.

Deployment `dpl_82n7ymVfxF6Dgpq5fYeZMyvFJVXS` is READY at `brisk-prototype-pax6j4qtz-brisk1.vercel.app`. Only canonical alias `brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app` moved; other aliases and READY rollback were preserved. Per-deployment live flag is disabled; no contract settings were supplied. Inherited environment values were not retrieved. Anonymous canonical access redirects to Vercel login, with no bypass used.

Isolated compiled runtime: initial page HTTP 200 with no live controls in initial HTML; count POST, generation POST and status GET each returned 503/not_ready. Authenticated hosted visibility and the three hosted statuses remain pending Dot. Receipts and exact bounded instructions: `/workspace/shared/brisk-disabled-live-rollout-20261120/ROLLOUT.json` and `BROWSER-CHECK.md`.

Next proposal only: verify a new same-source protected deployment with the reviewed per-deployment contract while SQL remains disabled; then arm only count for the exact unused pinned row and a short expiry, leaving generation false. Dot makes one explicit count request and stops. No reset, automatic generation or extension. Activation is outside this completed rollout.

## 20 November: count failure diagnostic, local only

The first hosted count attempt consumed its claim but stored no receipt. Dot's authenticated Vercel dashboard observation identifies request `jgq5w-1795145865460-15af4ce6c3f0` on `dpl_591UgzixB41XKok3aTzf1YGaa9wk`: inbound POST at 03:37:45.460 UTC, 503 after 8.44 seconds, with an outgoing count-endpoint POST after reservation. This establishes an outbound attempt, not provider receipt or upstream status. It does not establish a bad key. Both phases were subsequently disabled, claims preserved, and canonical restored to clean disabled `dpl_82n7ymVfxF6Dgpq5fYeZMyvFJVXS`. Detailed receipts remain in `/workspace/shared/brisk-count-failure-closeout-20261120/`.

The approved local diagnostic adds one terminal server-side event on an unconfirmed count. Its exact fields are `stage` (fixed enum), `status` (HTTP integer 100-599 or null) and `elapsed_ms` (monotonic elapsed time, rounded down and clamped to 0-60000). Stages distinguish preflight/reservation, transport, upstream HTTP rejection, response read/parse, response validation, receipt signing, receipt recording and final authorised read. Status is known only after the transport returns a response; null is not evidence of no dispatch. Parsing includes bounded stream/UTF-8/JSON failures. A recording failure does not itself prove a database rollback.

No exception, error text/stack, body, header, token, signature, identity, prompt or answer is passed to the logger. The logger reconstructs the three primitive fields, emits no browser log, catches sink failures without a fallback, and cannot retry or restore an allowance. Generation and normal UI responses are unchanged. Controlled unavailable/disabled responses and successful counts emit no failure event. A timed-out task emits once; a late result cannot add a second event or receipt.

### Separate review before publication or another count

1. Review the exact diagnostic diff and mock/type evidence. An isolated production build and any protected-preview publication are separate steps; neither is executed by this local change. No migration is required merely to deploy the diagnostic. Publish disabled with existing protection and retain clean rollback, all current claims and both disabled phases.
2. A new provider count is NOT enabled by that deployment. Migration 012 is a singleton (`id=1`) with a consumed count. Toggling its flag cannot authorise a second attempt. A separately reviewed durable new-attempt design/SQL and explicit approval for one additional count are required; preserve the original claim as history, never clear or refund it. Do not edit or reapply migration 012. Keep generation disabled.
3. Only after that review: revalidate fixed payload/model/cost contract and short expiry, verify source/alias/protection and normal Studio access while disabled, then coordinate exactly one new count with Dot. Stop on its first outcome, inspect only the bounded diagnostic and sanitised receipt metadata, and disable/restore as reviewed. No automatic generation or retry.

Without another provider request, existing request metadata and local mocks can establish control flow and diagnostic coverage only. This change cannot recover the previous upstream status. No upgrade, replacement key, credential read or provider probe is justified by the current evidence.

The separately authorised follow-up slot is now prepared locally. See [exact design and pending rollout review](followup-brief-count.md). Migration 013 and its templates remain unapplied; the original consumed claim is preserved.
