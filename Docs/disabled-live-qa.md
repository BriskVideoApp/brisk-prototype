# Temporary disabled live-route acceptance

20 November 2026. The initial local proposal/tests were followed by an explicitly authorised isolated build and one temporary protected preview update. Dot subsequently verified all three hosted checks as PASS. Temporary QA source is now removed and the canonical alias restored to the clean disabled deployment; authenticated canonical 404 confirmation remains with Dot. No activation, provider request, provider-key read, migration, database write or protection change. See the publication receipt below.

## Why this is needed

Dot's browser can click ordinary controls but cannot send bare POSTs. This executor has no authenticated browser tool. Existing live controls are correctly hidden in the disabled preview; the simulated Ask has a different purpose and must not consume another allowance. There is no existing UI action for these three disabled route checks.

Use a temporary, unlinked first-party page at `/test-connection/disabled-qa`. It reuses the connected Brief layout, `BriefAssistantPanel` and the actual DS Button. It has no project editor, content reader, Supabase client or sign-in flow. Normal Vercel Authentication still protects it. No Brisk app login is needed to check this pre-authentication disabled gate. This does not replace the later signed-in Studio/Client visibility acceptance.

## Exact local changes

- `src/app/test-connection/disabled-qa/page.tsx`: dynamic server page, 404 unless the explicit temporary flag, exact preview branch/host/synthetic configuration, explicit live-disabled flag and absent contract all match.
- `src/backend/disabled-live-qa.ts`: pure gate plus three fixed same-origin empty requests; no bearer, SDK, key, storage or provider code. Uses the browser's existing normal Vercel session without inspecting cookies.
- `src/components/test-connection/DisabledLiveQaPanel.tsx`: one button, fixed method/status results, no content display or logging. Sends each request once in sequence, stops at the first unexpected result, rejects redirects, aborts after 30 seconds or navigation, and disables further clicks.
- Adjacent backend/page and component tests, plus three stale-tab cases in `src/backend/live-brief-api.test.ts`.

The request order is `POST count`, `POST generation`, `GET status`, under `/api/test/projects/d31eaa64-c2e8-4002-bd9c-8d16ee1bb415/live-brief/`. Passing requires 503 and `{ok:false,code:"not_ready"}` from every route. The harness does not manufacture the API response. It invokes the existing handlers unchanged.

The absence of an app bearer is intentional. If a tab survives an alias change to an enabled deployment, the existing live API returns 401 before constructing a database client, looking up a key or calling the provider. The temporary page itself also returns 404 when live is enabled or any contract setting is present. Tests prove both boundaries locally. No extra permission, migration, provider allowance or reusable QA API is added.

## Reviewed publication sequence (now published; browser acceptance pending)

1. Review this diff and test receipt. Run an approved isolated build and verify its exact source manifest. No running development output may be overwritten.
2. Publish only the existing protected synthetic Brisk Preview from `codex/backend-foundation`. Set `BRISK_TEST_DISABLED_QA=enabled` in this deployment only, `BRISK_TEST_LIVE_AI=disabled`, no contract marker/timestamps. Keep both database phases disabled/unused; no database change. Preserve protection, branch key binding, other aliases and rollback `dpl_82n7ymVfxF6Dgpq5fYeZMyvFJVXS` (also retain earlier rollback `dpl_65L3hJybzFa5M4xLWiYxaq5e5uJv`). No shared environment edits or Git push.
3. Verify READY, target/source/branch/protection and move only the existing canonical preview alias. The unique deployment URL is outside the canonical host gate and is expected to return 404 for this page.
4. Dot opens the canonical `/test-connection/disabled-qa` in a fresh cloud tab using ordinary Vercel access. Preserve all old tabs/drafts. If Vercel login is required, stop for normal secure access; no Brisk account login, DevTools or copied tokens. Click **Run disabled checks once**. Observe at most 35 seconds. Expect all three 503/not_ready/PASS rows and the overall PASS message. Stop after success or any unexpected result; no retry.
5. Read back only durable allowance metadata to confirm no claims changed. This checks the disabled HTTP gate, not enabled app authentication, source visibility or real provider compatibility.

## Removal and failure cleanup

Before activation, remove the temporary page, panel and helper (and their two dedicated test files) from the activation source/manifest; retain the API stale-tab regression cases. Remove the deployment-only QA flag. Verify the activation build contains no QA route, has no QA imports and returns 404 at the old QA path. Do not merely hide the button. This removal is part of a separately reviewed activation deployment, not permission to activate now.

For failed QA, stop and restore only the canonical alias to retained disabled deployment `dpl_82n7ymVfxF6Dgpq5fYeZMyvFJVXS` if that rollback is approved with publication. Database flags and claims are untouched. Preserve diagnostic evidence; do not reset, delete business data, weaken protection or retry provider operations. No new secret or Tom sign-in request is needed unless ordinary Vercel access itself is unavailable.

Local DOM/interaction and actual Next-handler tests are not hosted or desktop visual acceptance. The subsequent approved isolated build passed. Compiled local HTTP checks passed; a headless Chromium rendering attempt timed out, so no local visual acceptance is claimed. Detailed test logs and source hashes are in `/workspace/shared/brisk-disabled-qa-ui-20261120/`.

## Temporary publication receipt

Original managed cloud, same branch and reviewed source. Isolated build passed. Deployment `dpl_F9iK5XfhzvzquDvJDKw5T4LM3stV` is READY at `brisk-prototype-qi8sw801k-brisk1.vercel.app`; only the existing canonical alias moved. Source manifest SHA-256: `9b78ae8ac98c5dd08de53e7b32d166dc02e055211835d94d11d8cbac7fe80824`. Only the reviewed three runtime files, two tests and one test amendment differ from the preceding deployed source.

Per-deployment QA flag enabled, live flag explicitly disabled, no contract settings supplied. No inherited environment values or provider key retrieved. Anonymous canonical QA page access redirects to Vercel login. Rollback `dpl_82n7ymVfxF6Dgpq5fYeZMyvFJVXS` and original `dpl_65L3hJybzFa5M4xLWiYxaq5e5uJv` remain READY, with source manifests preserved; all other aliases unchanged. Post-cutover read-only SQL matches the previous baseline: both phases disabled/unused, contract/receipt absent, fake consumption and all 27 business tables/functions/grants/history unchanged.

Compiled local QA page returned HTTP 200 with its guarded client component reference; actual count POST, generation POST and status GET returned 503/not_ready. The existing shell hydrates before showing this nested page. Headless browser timeouts leave visual acceptance with Dot, not inferred from the HTTP response.

Dot's exact URL: `https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app/test-connection/disabled-qa`. Button: **Run disabled checks once**. Expect three 503/not_ready/PASS rows and overall PASS; observe at most 35 seconds, stop without retry. Preserve the page until that evidence is collected; removal/404 verification remains proposed for the next reviewed deployment before either live phase is armed.

Receipts and instructions: `/workspace/shared/brisk-disabled-qa-rollout-20261120/ROLLOUT.json` and `BROWSER-CHECK.md`.

## Hosted pass and cleanup

Dot reported one click in cloud tab 18 on `dpl_F9iK5XfhzvzquDvJDKw5T4LM3stV`: count POST, generation POST and status GET all 503/not_ready/PASS. No Brisk login, retry or edit. This is recorded browser evidence supplied by Dot, not a claim of a browser run by this executor.

Removed the three temporary runtime files and their two dedicated tests from active source after verifying their reviewed hashes and archiving them in `/workspace/shared/brisk-disabled-qa-closeout-20261120/removed-source`. No other source file changed. Retained the three stale-tab API regressions; 32 API tests and TypeScript passed. No QA flag/import remains in active `src`. Clean retained deployment's compiled route inventory contains no QA page; its runtime matches current clean source. Only the extra test cases differ from that older source manifest.

Restored only canonical alias to existing READY `dpl_82n7ymVfxF6Dgpq5fYeZMyvFJVXS`, manifest `3f913907f4fb8422d42d23726af4ed5af9bb779a92c62be61531e127eb80f170`. Alias API HTTP 200, request `sfo1::trf5x-1795144450513-595f7ef94c9c`, followed by metadata verification. No new deployment. Temporary QA deployment and original rollback remain READY and preserved; other aliases unchanged. The temporary flag existed only in the archived QA deployment, not shared settings; restoring the clean deployment removes it from the active preview without any environment/credential change.

Normal unauthenticated QA navigation still redirects to Vercel login. Dot should open a fresh normally authenticated tab at the canonical `/test-connection/disabled-qa`, expect 404 and no QA button, and stop. This exact hosted 404 remains pending; do not infer it from metadata. No provider call or activation occurred. Both live claims and their contract/receipt state remain disabled/unused/absent by read-only verification; business data, fake consumption and grants/history are unchanged.

Exact proposed count-only deployment parameters, not applied: `/workspace/shared/brisk-disabled-qa-closeout-20261120/COUNT-ONLY-PARAMETERS.json`. Deploy with reviewed contract while SQL stays disabled; verify the clean route and normal Studio first-party status; only a separate reviewed update may enable count. Generation remains false throughout that step. No count or generation click is part of this closeout.
