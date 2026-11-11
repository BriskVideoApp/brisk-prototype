# First frontend integration preparation

**Historical v8 checkpoint.** The incomplete project/default work described below has now been implemented. Use the [current project-creation review](backend-project-creation-review.md) and [isolated setup approvals](isolated-supabase-test-setup.md) for current status. This file preserves the earlier evidence and is not the latest rollout instruction.

Date: 10 November 2026 (Sydney), 9 November 2026 UTC.

## Outcome

This is an offline preparation checkpoint, **not a connected frontend release**. The approved prototype UI remains unchanged and mock-backed. No sign-in service, credentials, external database, email, Shade or Mux connection has been created. No commit, push, PR, deployment or account/execution-setting change was made.

The existing cloud task continues in `/workspace/brisk-prototype` on `codex/unified-brisk-prototype`. The checkout was locally fast-forwarded from `4440f3ccc25678564bfede56315075c820ac57ef` to Tom's approved frontend `264549972f400d5b9d7869d4ac1eec2035a35c69`, preserving the uncommitted v7 foundation. No new branch or merge commit was created. The original v7 archive remains preserved locally, SHA-256 `3168f2b340ed4ca5464192a566f0cbf09c216be9bfb0783cc4b7264c4b668978`.

Cloud verification returned provider `cloud`, current observations, `running` and `connected`, without failure. Actual commands returned Linux, hostname `d24f32dcc9e9`, the repository path/branch/SHA above, and Docker server `28.4.0`. Execution is in the managed cloud container, not Tom's laptop. This confirms laptop independence for this task, not an indefinite background-worker or uptime guarantee.

## Acceptance assessment

| Requested behaviour | Evidence and remaining boundary |
| --- | --- |
| Sign in and require active membership | Database identity/membership checks pass with the Auth stub. Real sign-in is blocked: no configured isolated Auth endpoint, runtime variables or secrets are available. No login UI/session middleware was wired. |
| Create a Studio-owned project with correct defaults and safe retry | Existing `create_project` and concurrent duplicate tests pass: one project, one creation audit and one completed operation. Full approved template/default persistence is still incomplete, as detailed below. |
| Save partial Brief with logline and deliverables, reopen in fresh session | New RPC/adapter and SQL tests save both, retain empty unanswered fields and read identical content through a genuinely new PostgreSQL connection using standard JSON claims. This is not a real signed-in browser session. |
| Deny pending/revoked/other Client/other Studio access | New read/save tests pass for pending invitations, revoked Client grants, revoked Staff base membership, a different Client in the same Studio, a different Studio and missing identity. Existing cross-tenant/direct-write/adversarial suites also pass. |
| Draft/invite never releases; reject stale saves | Tests prove no release after save, retry, invitation or acceptance; stale/missing revisions fail without operation/revision residue. Explicit release and revocation are tested separately: only the released target becomes readable, and revocation hides it again. |
| Deadline path | Excluded, not fixed. The dedicated first-slice RPC rejects non-empty deadline values, nested deliverable dates and `usesProjectDeadline: true`. No deadline handler is connected. The existing mock editor and broader foundation append API remain unchanged. |

## Changes in this continuation

- `supabase/migrations/202611100004_brief_integration_boundary.sql`: two explicit, least-privilege **security-invoker** functions. `read_brief_draft` returns the project revision and latest visible Brief in one database statement/snapshot; RLS remains in force. `save_brief_draft` rejects timing data and malformed deliverable rows, then delegates to the existing revision/schema/authorisation/idempotency/audit command. Neither function can release work. No new private security-definer helper is introduced.
- `src/backend/brief-draft-boundary.ts`: dependency-free, currently unimported by application components. Parses version-1 responses, preserves partial content and prepares one immutable save payload for retries. The caller supplies one idempotency key per deliberate save; retry does not fetch a newer revision or silently overwrite a conflict. Backend errors propagate unchanged. Read calls never substitute cached content after access disappears.
- `src/backend/brief-draft-boundary.test.ts`: 15 focused checks for immutable retry payloads, failed-response retries, unchanged authorisation/stale errors, fresh reads, response validation, safe revisions and deadline exclusion.
- `supabase/tests/brief_integration_test.sql`: one synthetic Studio/Client and template-shaped draft, additional negative identities only, new-connection persistence, release visibility and all-function grant inventory. PUBLIC/anon/service_role have no executable foundation functions; authenticated is limited to the enumerated APIs and the existing eight private RLS predicates.
- `scripts/test-backend-foundation.sh`: includes the new SQL suite. All existing tests are retained.
- This review and the foundation document link the current checkpoint to v7.

The adapter accepts an injected RPC transport returning data or throwing an error. There is deliberately no provider implementation, Auth token handling, fabricated session or service-role key. Its first future consumer must use verified Auth sessions and the `brisk_api` schema, never the prototype's Test mode identity. SQL remains the permission boundary; TypeScript validation is not security.

## Defaults reconciliation before connecting project creation

The approved source is `createProjectFromStudioTemplateState` in `src/data/prototype-state.ts`, not older main/Notion assumptions. It snapshots fields and configuration from the Studio Brief template, plus source-template identity and custom video types. It sets the current Studio and Client, trims the name, generates a Client-prefixed project code, defaults to live action and 60 seconds, leaves the deadline empty, starts Brief in progress with `briefStatus: "Not sent"`, leaves later stages not started and initial membership/team/file/time lists empty. Its current first-project status is `In Production`, otherwise `Queued`.

The SQL `projects` table currently stores identity, ownership, name, code, actor, timestamps, archive state and aggregate revision. It does **not** store source-template/version/configuration, custom video types, video length/type or the full approved stage/status/team snapshot. The SQL fixture's complete 14-field shape is not proof of template-default persistence. The existing test failure about activation/invites also must not be used to redefine current approved UI behaviour.

Before connecting the create screen, implement/review a transactional server-owned snapshot of the **one selected synthetic template** and the approved defaults. Capture the template identity/version with the project and persist the initial Brief in the same retry-safe operation; retries must replay that original snapshot even if the template later changes. Reuse the existing name/code and production-flow rules, including optional Storyboard/Animation, rather than constructing a competing frontend default set. Do not automatically release a Brief or create Client access because a project was created or an invitation was issued.

This mapping is identified, not implemented in this checkpoint. It is remaining in-scope engineering work and requires no new permission by itself; it must be completed and reviewed before the create flow is enabled. No consequential product choice is being silently filled in.

## Verification actually run

- `./scripts/test-backend-foundation.sh`: pass on a fresh, unexposed PostgreSQL 16 container. Includes all v7 adversarial tests, new Brief boundary tests, deterministic concurrent project replay and last-Admin demotion tests. Every psql process uses `ON_ERROR_STOP=1`; container removed after exit.
- Temporary invalid-migration copy: inserted `THIS IS DELIBERATELY INVALID SQL;` only under `/tmp/brisk-invalid-migration-uGsdCV`, ran its copied runner, observed SQL syntax failure and exit **3**, then removed the injected file. No invalid migration is in the repository.
- `npx vitest run src/backend/brief-draft-boundary.test.ts`: **15 passed**.
- `npx tsc --noEmit`: pass before and after the changes.
- Full `npx vitest run` on pristine `git archive 2645499` at `/tmp/brisk-baseline-264549-TBEmoL`: **31 failed, 108 passed**, 5 failing files. Dependencies reused through a node_modules symlink; no branch switch or baseline source edits.
- Full changed checkout: **31 failed, 123 passed**, same 31 failing test names, plus 15 new passes. Sorted failure-name comparison is identical. The older seven-failure count applies only to `4440f3c`, not this new frontend baseline. Exact baseline/changed logs accompany the review bundle.
- No production build: repository instructions require a separate explicit request. No lint script exists in package.json. No real authenticated browser test has been run.
- Baseline route smoke checks: `/active-videos` and `/projects/fluff-ball/stages/brief` returned HTTP **200** from the cloud dev server. The first probe used `/videos`, which does not exist and returned 404; the actual routes above were then verified. These checks are not browser interaction or role-visibility evidence. No existing screen, component or stylesheet was edited.

## Security, privacy and next gates

1. Finish and review the transactional project/template/default snapshot above before enabling creation. Review the exact new RPCs/adapter with the existing v7 schema and tests. Existing baseline frontend failures are preserved, not weakened or broadly repaired.
2. **Smallest external approval needed:** identify/authorise one isolated test Supabase/Auth resource and its synthetic test users, and explicitly authorise any required test-only credential provisioning/configuration, migration application and API-schema exposure. Alternatively, approve a full local isolated Auth stack with synthetic credentials. None of these actions was performed. Supply secrets only through the approved secret mechanism, never chat or browser code; do not reuse production credentials or resources.
3. Validate actual Supabase Auth schema/hooks, verified-identity binding, migration-role permissions and trusted JWT issuance. Claims manually set by the disposable test fixture do not prove provider authentication. Pending invitation is not an active membership; revoked membership must block every fresh read/write.
4. Wire only the approved existing Studio/Brief UI after those gates. Separate mock/test-provider state, check active membership after login/refresh, retain original operation payloads on uncertain network retries, and show stale-save conflicts without automatic rebasing. Do not persist user sessions or copy test-mode roles into trusted claims. Read/sign-out/revocation must not redisplay another user's cached draft.
5. Use two genuinely independent authenticated browsers/accounts and refresh to prove persistence and tenant denial. Include session expiry/revocation, invitation verification, duplicate create, stale save and draft/invite non-release. Deadline editing remains disabled until its known stale-write path is repaired and tested separately.
6. Review this slice before any Shade/Mux integration. Independent security and privacy review, retention/access/logging checks and production readiness approval remain mandatory before real Clients, confidential content or footage.

No request to create credentials or change external security/execution settings was attempted or denied. Real Auth integration is blocked pending the target/approval above. The current prototype is still usable with its approved mock data and UI.
