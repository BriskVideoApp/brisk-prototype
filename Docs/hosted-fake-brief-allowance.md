# Hosted fake-only Brief allowance

20 November 2026 (Australia/Sydney). Tom approved the isolated hosted fake proof via Dot, Sentinel `5fbe23dd46448191bd65a2a2662fc845`.

## Scope

Only the existing synthetic dogs project `d31eaa64-c2e8-4002-bd9c-8d16ee1bb415` and saved Brief `95ac11f1-5a34-4666-89de-c487ad74ba7c` may consume this allowance. The deployment flag `BRISK_TEST_DURABLE_AI_FAKE=enabled` changes the existing simulated endpoint to same-origin POST only, requiring Vercel Preview. With that flag, the previous GET cannot evaluate a fake answer. The browser sends revision identifiers, never editor text or an arbitrary prompt.

The same authorised saved-Brief reader verifies Studio access and exact revision first. Then the caller-authenticated RPC commits one atomic allowance claim. Only a confirmed `claimed: true, provider_mode: fake` permits the deterministic fake projection. Aborted, lost, malformed or rejected reservations cannot evaluate an answer or grant a retry. All calls have the existing 30-second deadline and no automatic retries. The browser disables its attempt after one click; the database, not the browser, enforces the shared limit.

No live provider adapter, SDK, key lookup or content logging exists in this path. A configured external key is unused. This proof authorises no live request and does not prove live token accounting or provider behaviour.

## Database and rollback

Migration `202611200011_brief_ai_test_allowance.sql` adds only a private allowance table and one narrowly checked RPC on synthetic Supabase `ujfxeoyfpobxvvhdxqnu`. RLS is enabled with no direct role table grants or policies. Only authenticated callers may execute the RPC, which independently requires active Studio Admin/Staff membership and the exact project/Studio/company/Brief tuple. Clients and Freelancers cannot claim. Existing functions, role grants, project permissions and business rows remain unchanged.

One allowance expires 24 hours after migration. It records consumption and actor before fake evaluation, with no refill, refund, reset or generic replayable receipt. The numerical reservation is 614400 nano-USD within a 10000000 nano-USD ceiling (USD 0.0006144 within USD 0.01), using 1024 input/output ceilings for the recorded model estimate. Actual fake-provider charge is zero. This does not yet measure live input tokens or authorise a real model.

Disabling rollback: apply only `supabase/tests/fixtures/brief-ai-disable-rollback.sql` to disable the row and revoke the new RPC, retaining its consumption record. Restore only the canonical test alias to the recorded prior deployment `dpl_GnaT86tfwd4qtm9nahZ5iVtuCf5m` if needed. Never delete/reseed the allowance or rewrite migration history.

## Evidence and remaining browser check

411 ordinary automated tests, TypeScript and an isolated production build passed. `python scripts/test-brief-ai-allowance.py` applied the exact migration in a disposable cached PostgreSQL 17 container, with no network or published port. It verified Admin/Staff, Client exclusion, stale revision, disabled/expired allowance, table/RPC grants, unchanged existing functions and business rows. Two independent connections contended on the row: one claim committed, one was denied; fresh connections and a database restart remained denied. The disabling rollback preserved consumption. The container and its volume were removed.

Execution receipts, source manifest, local logs, hosted migration and deployment outcomes are under `/workspace/shared/brisk-hosted-fake-guard-20261120`. Consult those receipts for actual publication status; local proof alone does not establish hosted acceptance.

After verified deployment/alias cutover, Dot uses two fresh normally authenticated Studio cloud tabs. Preserve all previous tabs and drafts. Both reopen dogs with the pinned saved revision and no edits. A clicks Ask about saved Brief once: expect the fake answer and exact source. B clicks once: expect the consumed-allowance message and no answer. Each observation is bounded to 35 seconds. Stop on any mismatch, login barrier, timeout or unexpected mutation; do not retry, save, send, approve or reset. A new clean tab may perform one separately coordinated denial check only if needed; no automatic repeat. The authoritative saved Brief and its approval must remain unchanged.

## Publication receipt

Migration 011 applied and verified on the approved synthetic Supabase project. All 27 existing business tables and existing functions were unchanged. The new allowance was unused at post-deployment verification.

Vercel deployment `dpl_J7GB3DU42Xnnd4Je3ciLdAfbujn7` is READY, nonproduction, unique URL `https://brisk-prototype-n6glrblaw-brisk1.vercel.app`. Published source manifest: `f12d5d1b93147ab04ef9d916688b48babe216d4ee600c444e5dc3ba9f85b4443`, based on `96d1bef2d66cdda632de0c695414cfa7861907bc` plus the tested unpublished changes on `codex/backend-foundation`.

Only the canonical synthetic preview alias was moved: `https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app/test-connection`. Prior deployment remains READY for rollback. Protection settings were not changed; Dot's existing Require Log In / Standard Protection verification remains the evidence, without fetching any environment-value endpoint. Hosted UI acceptance is pending Dot's bounded two-tab check, specified in the rollout folder's `BROWSER-CHECK.md`. No OpenAI key lookup or model call occurred.

## Empty-POST compatibility correction

Tom approved the bounded correction via Dot, Sentinel `8d6cbddf78508191a792585e8de80829`. The first hosted Ask returned a generic failure; read-only inspection confirmed the allowance remained unconsumed and its pinned revisions matched. The installed Next.js Node adapter demonstrated that an ordinary empty POST has a non-null stream containing zero bytes, while the original unit fixture used a null body. The old body-presence check rejected that stream before authentication/database work. This explains a concrete defect; the original browser HTTP status was not retained as proof of its exact response.

The correction checks for zero actual bytes, within the existing request deadline and before reads or the allowance claim. Actual content is rejected without buffering; pending streams are cancelled on expiry. Origins, roles, revision checks, the fake provider and the database allowance remain unchanged. A regression now uses Next.js's actual Node adapter. Forty focused tests, TypeScript and an isolated build passed. The publishable artefact differs from the previous deployment in exactly `src/backend/simulated-brief-api.ts`; the regression stays in the workspace. No migration or reset accompanies this correction.

New rollout receipts and retest instructions: `/workspace/shared/brisk-empty-post-fix-20261120`. Consult its alias-cutover/rollout receipts for completion, not this plan alone. Preserve failed tab 12. Unused Studio tab 14 may be reused because browser code is unchanged; a second clean Studio tab must be normally signed in before either Ask click. If unavailable, wait for secure user sign-in. No session copying or UI-state reset.

Correction deployment `dpl_65L3hJybzFa5M4xLWiYxaq5e5uJv` reached READY and the canonical test alias was moved to it. Unique URL: `https://brisk-prototype-ja9d7dhy3-brisk1.vercel.app`. Source manifest `26708d0e0061b889e966435ee3d8224559f3eab3af39417c1b7f913d5b5c2641`. Prior deployment `dpl_J7GB3DU42Xnnd4Je3ciLdAfbujn7` remains the rollback target. Hosted two-tab acceptance remains pending Dot; no success claim should be inferred from the deployment receipt.
