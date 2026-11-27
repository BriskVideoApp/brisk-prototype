# ChopChop AI: offline saved-Brief pilot

19 November 2026, Australia/Sydney. Local fixture harness only; no application route imports it. No hosted rollout, model API, account, grant or integration change.

## Foundation and plan admission

The original managed Codex Cloud Linux workspace `/workspace/brisk-prototype` was verified before work. Base remains `96d1bef2d66cdda632de0c695414cfa7861907bc` with the existing PT409 and timeout work preserved. Tom's latest instruction authorises this bounded offline pilot after foundation acceptance, not a live AI rollout.

There is no current repository `PLAN.md`. Current guides are `AGENTS.md`, `README.md`, `backend-test-foundation.md` and `cloud-continuation-handoff.md`. Archived rollout PLAN documents describe earlier Brief rollout steps and are historical. The current architecture directs future AI through the existing authorised operations; the approved Ask Brisk design supports read-only project questions with source references. This pilot follows those seams without connecting the wider mock assistant.

Foundation evidence: 356 existing tests and applicable isolated database regressions passed. Coordinating root verified hosted PT409 conflict handling, preserved losing draft and winning save; then verified Client load, explicit Studio Send, explicit Client approval and independent Studio reread of the same approved revision. These hosted observations were supplied by root, not rerun here. Membership invitation/email, audit-view and Script/video release UI remain outside the connected test slice.

## What runs

One fixed question: **What is the saved Brief, and what should I review next?**

One disposable synthetic project: `60000000-0000-0000-0000-000000000001`. This is the existing automated fixture identifier, not hosted dogs. The fixture saves JSON to a temporary local file and supplies the existing server's test-port interface. It is not a real Supabase Auth/PostgREST integration or database persistence test.

`src/backend/offline-brief-pilot.ts` invokes the unchanged `createHttpTestApi` GET handler in process, so existing caller/project/Studio/company checks and Studio membership rechecks remain in the path. The adapter additionally limits the pilot to Studio reads and only allows the three existing read operations. It constructs no SDK client and has no default live port. Execution requires `NODE_ENV=test`. Configuration uses literal synthetic placeholders; no environment credentials or tokens are read.

The deterministic fake provider receives only project and Brief revision identifiers, revision numbers and saved logline. It receives no other Brief fields, unsaved editor content, free-form user prompt, comments, files or account details. There is no model, tool execution, network call, stored conversation, mutation or automatic follow-up. Each answer obtains a new authorised snapshot. A failed read rejects the answer instead of returning a cached one.

The answer cites the exact saved Brief revision and identifies what it cannot know: Send, approval, deadlines and later production stages are absent from the existing HTTP read response. It recommends reviewing the saved Brief or completing a missing logline; it does not infer that the project is ready to send or approved.

The coordinating root additionally verified roadmap ticket `3ecabf184ca980f3ab15fa49f4cfd9f5` and spec `3751d65aeb704bfba820e91776534e49`: single-project first, existing Client/internal separation, sources on important answers with timestamps where available, and honest insufficient-evidence responses. These requirements are applied within this fixture only. The existing Brief read response supplies no saved timestamp, so the answer explicitly reports it unavailable (`savedAt: null`); it does not substitute generation time. The only provider content is the already-authorised saved logline; no private comments or other sources are added. No Client-facing route or multi-role UI is introduced. Root also reported read-only logs corroborating hosted save 200, stale 409 and both transitions 200; browser evidence remains the basis for exact approved revision acceptance. No rerun was performed for that historical observation.

`src/components/test-connection/OfflineBriefAnswer.tsx` reuses the existing `AskBriskInsight` composition and text classes. It is rendered in the offline component test only, with no new page, composer, CSS, controls, live session storage or changes to the connected Brief editor. This demonstrates answer/source rendering, not browser visual acceptance or an interactive deployed assistant.

## Verification

Run the pilot with existing dependencies:

```bash
env -i PATH="$PATH" NODE_ENV=test ./node_modules/.bin/vitest run src/backend/offline-brief-pilot.test.tsx --maxWorkers=1
env -i PATH="$PATH" ./node_modules/.bin/tsc --noEmit --incremental false
```

Four ordinary fixture tests cover persisted-source answer/rendering/citation; rereading a changed saved revision and excluding an unsaved copy; empty or absent saved content without invented status; and failed-read behaviour. They verify the persisted file remains unchanged during reads, only read operations occur and global fetch is never called. Temporary files are removed after every case. No new security/adversarial tests or hosted traffic were run. Retained final run evidence is in `/workspace/shared/brisk-offline-ai-20261119/`.

No production build is necessary for this unused offline harness, and none was run. Existing deployed application files and database migration are unchanged. No full foundation rerun is needed for unchanged implementation paths; their prior receipts remain historical evidence.

## Before any live AI

1. Choose the precise live question and answer fields. For Send/approval answers, compose the existing authorised workflow read into a server snapshot; do not infer that state from logline or initial project defaults.
2. Review an explicit Studio-only test entry point with the existing UI, caller identity, project scope, draft preservation and clearing on session change. This offline renderer has no live lifecycle and must not be wired directly into a session without that work.
3. Keep retrieval caller-authorised, data limited to the selected question, and citations tied to exact saved revisions. Preserve source freshness and refusal when reads cannot be verified. Test the actual configured read path before treating fixture coverage as live acceptance.
4. Separately select and authorise a real provider, permitted content, retention, budget and operational limits. No provider credentials or external prompt transmission are part of this pilot. AI writes, cross-project retrieval and Client-facing rollout remain separate scope.

## Before Shade or Mux

- Shade: agree a controlled synthetic-file proof covering assigned project locations, original-file ownership, version handling and independent backup/recovery before connecting editing originals. Existing Brief access is not evidence of file access or backup behaviour.
- Mux: agree a separate synthetic playback proof with exact media-version identity, permitted viewer access and explicit Studio release. Keep original storage separate from playback. Existing Brief approval must not imply approval or release of a video version.
- For both: review existing service setup and cost before any connection; no new accounts, credentials, paid resources, provider calls or integrations were created here.

These are next-scope prerequisites, not failed tests or permission requests in this turn.
