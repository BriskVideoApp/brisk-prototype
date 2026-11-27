# Mock-only one-use Brief spending guard

20 November 2026, Australia/Sydney. Original managed Codex Cloud workspace only.

`src/backend/mock-brief-spend-guard.ts` is an unmounted test-only rehearsal. It is disabled unless explicitly enabled and `NODE_ENV` is `test`. No application route imports it. It creates no provider adapter, requests no credentials and makes no network calls. Existing simulated preview behaviour and existing work are preserved.

One existing disposable directory represents one test allowance. Exclusive file creation claims the attempt across guard instances sharing that directory. The marker and parent directory are synchronised before the injected fake operation starts. Marker presence, even incomplete content, permanently consumes the allowance. Failure, timeout, late completion and creating a new guard do not refund it. Storage errors prevent the fake operation from starting. Only disposable test teardown removes markers.

The fixed mock envelope uses `gpt-6-luna`, at most 1,024 input tokens and 1,024 output tokens, no retries, and a USD 0.01 ceiling. Coordinator-supplied advisory prices of USD 0.10 / 0.50 per million input/output tokens give a maximum reservation of 614,400 nano-USD (USD 0.0006144). Integer arithmetic avoids rounding down the reservation. This is a rehearsal of proposed prices, not independent current pricing verification or authorisation to spend.

Token counts are synthetic fixture inputs. A future real adapter must count the entire encoded request, including instructions and formatting, itself; it must not trust browser counts. The selected API must enforce the output ceiling including reasoning tokens. No tools, fallback, automatic retries or paid service-tier upgrades are included. The marker stores only consumption state, model, counts and reserved amount, never source text, answer or credentials. The fake operation has a bounded deadline; abort is cooperative and cannot undo already-started work.

## Limits before live use

The local fixture tests persistence across guard recreation, concurrent ordinary double submission, failure and timeout. This file is NOT a shared persistent Vercel quota store and is not suitable for serverless instances or independent directories. Host restart/power-loss recovery and live token metering are not claimed. A future hosted implementation needs one atomic allowance shared by every authorised instance; that store and any hosted mutation require an exact separate rollout review. An OpenAI project hard limit is supplementary because enforcement can lag.

No database migration, hosted request, key access, setting change, dependency install, build or deployment is part of this change. Use the existing full Vitest regression and TypeScript checks. No browser acceptance is needed for an unmounted Node-only fixture; this does not replace later live-provider acceptance.

Verified in the existing managed cloud workspace: `npm test -- --maxWorkers=1` passed **399 tests in 30 files**, including 14 new spending-guard cases (94.21 seconds). `./node_modules/.bin/tsc --noEmit --incremental false` exited 0. `git diff --check` passed, and an import search confirmed the guard is referenced only by its test. No build or database suite was rerun because this change adds only an unmounted test fixture and documentation; no application or SQL behaviour changed.

## Credential routing: exact remaining verification

Current-task route: environment status identifies the original running managed cloud and only Vercel/Supabase secret bindings, with no OpenAI destination. Runtime guidance supports a running-chat settings update when offered, but `cloud_environment.request_changes` is absent from this task's tools. A non-secret inspection must establish that this chat exposes a current-machine vault-reference binding control, distinct from publishing future-task configuration. Do not create a key or change settings to discover this. A staged binding would not itself allow OpenAI traffic; that network change remains separately scoped.

Vercel fallback: the recorded deployment `dpl_GnaT86tfwd4qtm9nahZ5iVtuCf5m` belongs to project `prj_jUwkUIb6NIr6n0sRx6IAX625dr9C`, team `team_rO5NdJyRMb8UrSCJIqxtDKGc`. Its upload request has explicit files and deployment variables but no Git source/ref. The manually assigned canonical alias is not evidence of a branch association. Neither the checkout branch nor the alias name may be used to guess a secret scope.

Before secure entry, verify the supported deployment mechanism can bind the exact uploaded source to an explicit preview branch and inherit that branch's environment variables. Verify the secure variable would have `target: preview` and the exact matching branch, with no production, development or all-preview scope. Do not retrieve values. A branch scope applies to matching deployments, not one deployment ID; review which deployments would receive it. A future approved credential-free canary deployment with the real provider disabled can prove scope/inheritance if metadata alone is insufficient. That deployment is not authorised or performed by this task.

No verified credential destination exists yet. The next smallest action is a read-only inspection of current-task settings controls or Vercel's deployment/branch metadata and supported API contract, without saving changes or reading secret values. Only after that should the secure destination be agreed and key creation requested.

## Subsequent verified routing and durable database proof

20 November 2026, Australia/Sydney. The routing blocker above was subsequently resolved by two approved, protected credential-free canaries. The Preview-only marker scoped to `codex/backend-foundation` appeared in the positive uploaded deployment and was absent from the no-branch control. Both full builds passed; Dot verified both runtime endpoints returned `{"pass":true}` through normal authenticated cloud access. Both deployments and the marker were removed and removal verified. The canonical Brisk alias was unchanged. Receipts: `/workspace/shared/brisk-branch-canary-20261120/RESULT.md`. No OpenAI key or call was involved.

The next authorised local proof is `python scripts/test-brief-spend-durable.py`, using only `supabase/tests/fixtures/brief-spend-proof.sql`. This is a standalone fixture, not an application migration. It uses the already-cached `postgres:17-alpine` image, the local Docker socket, `--pull never`, `--network none`, no published ports and no inherited credentials. PostgreSQL `fsync` and `synchronous_commit` were both verified on.

Actual final run exited 0 and proved:

1. Two independent worker processes competed for one allowance. B was observed waiting on A's row lock. A committed the 614,400 nano-USD reservation before the fake operation; B was denied. Exactly one fake call was recorded.
2. A newly started worker could not reclaim the consumed allowance.
3. After restarting the disposable PostgreSQL container, another fresh worker was still denied; the fake-call count remained one.
4. In a separate fixture case, a worker exited immediately after committing its reservation and before the fake operation. Its replacement was denied and no fake call was recorded. The reservation remained consumed.

Cleanup removed only the generated disposable container and its anonymous data volume; absence of the container was checked. Two initial harness attempts stopped before proving the race: a temporary bootstrap server was mistaken for readiness, then a child process lacked Docker on its deliberately minimal PATH. Both were corrected and their containers cleaned up before the passing run. No application or hosted behaviour was changed. Existing Vitest/TypeScript evidence remains 399 passing tests and a passing type check; those unaffected suites were not rerun for this standalone Python/SQL fixture.

This proves the atomic reservation and persistence pattern in PostgreSQL. It does not prove an authenticated Supabase RPC, PostgREST retry handling, a Vercel multi-instance adapter, real token counting, provider billing or a live spending cap. The fixture uses a local database owner and must not be copied to a hosted service as-is.

### Proposed hosted change, not created or applied

Target only the existing synthetic `brisk-foundation-test` project, reference `ujfxeoyfpobxvvhdxqnu`, and existing dogs project `d31eaa64-c2e8-4002-bd9c-8d16ee1bb415`.

Propose a reviewed migration named `202611200011_brief_ai_test_allowance.sql`: one private allowance table and one narrowly callable reservation operation, with one fixed test allowance pinned to the synthetic project and its verified saved revision. The server selects the allowance; the browser cannot create one, choose a new ID, reset it or increase limits. The operation reuses existing verified Studio Admin/Staff and project checks and gives no direct table access. Review the new operation's exact execute grant; do not alter existing roles, RLS policies or membership rules.

Atomically consume the allowance and reserve the full bounded cost before returning permission to the server adapter. Only the first claim returns permission; do not reuse a generic idempotency receipt that could return an earlier successful claim to a second invocation. Commit before any provider operation. A lost reply, failed operation or timeout leaves it consumed. No refund, reset or retry is part of this one-shot test.

After separately approved implementation and rollout, prove the same single-winner behaviour through the actual shared store and protected Preview adapter with a fake provider, still with the real provider disabled. Any migration, hosted fixture row, new RPC execute grant and preview deployment remain proposed external changes requiring explicit approval. Real calls remain blocked until server-side full-request token accounting, fixed model/output ceiling, retention and the numeric cost envelope have been verified.
