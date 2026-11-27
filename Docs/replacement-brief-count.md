# Replacement-key Brief count: local review candidate

20 November 2026. Prepared only in the original managed cloud. Nothing in this
proposal has been applied to a hosted service. No provider request or key read.

## Scope and preservation

Migration `202611200014_brief_ai_replacement_allowance.sql` creates one private
singleton `brisk_private.brief_ai_live_replacement_allowance`, with RLS enabled
and no direct public/anon/authenticated/service-role grants. It replaces only
the bodies of the four existing count/read/receipt/generation RPCs, retaining
their signatures, owners and grants. The existing Studio membership/project
scope helper and server HMAC receipt verification remain unchanged.

Both earlier live rows must be disabled, have consumed counts without receipts,
and have unused generation, matching their recorded expiry times. The migration
does not update them or the consumed fake allowance. It seeds the new row with
both phases disabled, no contract, claim or receipt. Every RPC checks both prior
rows remain closed and generation unused, in a consistent lock order. Only the
new slot is eligible; callers cannot choose an older slot.

Pins remain dogs/chopc003, project `d31eaa64-c2e8-4002-bd9c-8d16ee1bb415`, project
revision 13, saved Brief `95ac11f1-5a34-4666-89de-c487ad74ba7c` / revision 10,
and the existing fixed payload/model hashes. Input and output ceilings remain
1,024 tokens each. The one live generation reservation remains 640,000 nanoUSD
(USD 0.00064) within the unchanged USD 0.01 cap. No new retry/fallback path.

## Local evidence

`python scripts/test-brief-ai-replacement.py` uses the existing cached
PostgreSQL 17 image, an ephemeral container with `--network none`, no published
ports and fixture identities only. It verifies exact migration execution,
rejection of an unused earlier slot, disabled defaults, narrow table privileges,
unchanged owners/grants and business data, two-worker count and generation
contention, two database restarts, independent claim identifiers, rejection of
either old receipt identifier, one generation across all three live slots,
expiry/freshness/token/cost checks and claim-preserving disabling rollback.
Local generation activation is a fixture-only proof of the existing global cap;
no hosted generation activation is proposed.

The existing API, preflight, diagnostic and UI mocked suites passed 98 tests.
They include timed-out reservations, provider timeouts, late responses, no
automatic retries, receipt validation and bounded redacted diagnostics. No app
runtime file changed, so the prior 515-test/full build evidence remains relevant;
it was not rerun or represented as a fresh full-suite result. The runtime manifest
remains `81e07721fb96ea52b4a10e72f4716a58842786247b87d9aa80dda78fe33faa6b`.

Exact hashes and logs: `/workspace/shared/brisk-replacement-count-local-20261120/`.

## Proposed rollout, requires later review and authorisation

1. Verify migration/source hashes and current synthetic pins, earlier claims,
   function owners/grants and business data. Apply only reviewed migration 014
   to `ujfxeoyfpobxvvhdxqnu`, atomically with its migration-ledger entry. Verify
   only the new table and four function bodies changed; both phases remain off.
2. Prepare one protected Preview on `codex/backend-foundation`, same reviewed
   runtime, inheriting the existing branch-scoped key without inspecting it.
   Use deployment-only live flag `enabled`, contract `luna-count-v1`, exact
   reviewed UTC T and T+1h; simulated/fake AI disabled, QA flag absent. SQL stays
   disabled throughout deployment. Do not reuse an expired contract.
3. Once READY and protected, move only the canonical test alias if authorised.
   Preserve clean disabled fallback `dpl_82n7ymVfxF6Dgpq5fYeZMyvFJVXS` and the
   staged disabled preview `dpl_AUtgYtNTUgTt26Y2JU9CpyjPQoUg`. Unique deployment
   hosts do not satisfy the app's canonical-origin gate; do not weaken it.
4. Dot verifies a fresh normal Studio session, exact saved dogs Brief and
   approved state, no draft edits, generation unavailable. Fill and review
   `brief-ai-replacement-count-enable.sql.template` for the same T/expiry.
   Its guarded update enables count only on exactly one untouched new slot.
5. After explicit go-ahead, Dot clicks **Count fixed test input** once. Allow
   30 seconds plus a short UI observation margin (maximum 40 seconds). Stop on
   any error, uncertainty or unexpected state. No retry, reload, draft change,
   or Generate click. Success requires the trusted exact count at most 1,024;
   this does not itself authorise generation.

The proposed generation template exists for isolated cap verification and a
later separate review only. No automatic generation follows a confirmed count.
Receipt freshness is 15 minutes; do not stretch it or reset a claim to make a
later test work. Recheck official provider eligibility/pricing before activation
if the reviewed contract is no longer current; do not infer eligibility from
key metadata alone.

On failure, apply only the reviewed replacement-slot disable SQL (three gate
fields; no claim/receipt reset) and restore the canonical disabled fallback if
authorised. Keep all evidence, both previous claims and the new consumed claim.
No provider request, new credential, settings/grant change or production work
is authorised by this document.
