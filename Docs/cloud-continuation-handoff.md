# Brisk current state and next steps

Checkpoint: 12 November 2026, Australia/Sydney. This is the main build chat's local consolidation, not a release. Read [AGENTS](../AGENTS.md), [setup and checks](../README.md), then [architecture and product decisions](backend-test-foundation.md). The older transfer instructions in previous archives are historical: do not create a replacement workspace or follow old environment-repair instructions.

## Latest change - 13 November 2026

**User review:** Tom approved the published always-visible Brief preview on 13 November, then approved a local Git recovery checkpoint and local browser-to-HTTP wiring for test project creation and Brief open/save. No push, hosted migration, deployment or backend activation is authorised by this next step.

Tom deferred Make private: the current Brief stays visible to all active project Clients. Mock and test screens remove privacy controls; local migration 009 prevents private state, closes the old RPC, preserves older private history and aborts on unsupported legacy head fields. Review migrations 007–009 together before any hosted rollout; the older 007/008 plan below cannot be executed alone. No hosted migration, commit or push was made for this change.

Immediately beforehand, Tom authorised and we published protected mock Preview `dpl_AfyAmDXf6DVSpteYTuuYCtAT4xGf` at `https://brisk-prototype-1497ee9g2-brisk1.vercel.app`, with the backend disabled. Its build passed and the existing canonical alias/project settings/protection were unchanged. That published source still has the now-deferred privacy option; it is not the updated always-visible working tree. Evidence: `/workspace/shared/brisk-visibility-preview-20261113`. The current local change passed type checks, the final 332-test coverage, the full disposable PostgreSQL 17 runner and desktop browser checks for both Client roles and old stored privacy flags. See the shared Brief contract for exact scope and evidence. Tom subsequently approved publishing the updated mock Preview: `https://brisk-prototype-8dmii8nne-brisk1.vercel.app` (`dpl_ETCyRMU9hqHeMuMbNY5ikkrZrGhp`), now READY with backend disabled. The old Preview, canonical alias, protection and project settings are unchanged. Evidence: `/workspace/shared/brisk-always-visible-preview-20261113`. No hosted migration or Git push was performed.

## Source of truth and preservation

- Repository: `BriskVideoApp/brisk-prototype`, working path `/workspace/brisk-prototype`, approved checkpoint branch `codex/backend-foundation`.
- Base commit: `264549972f400d5b9d7869d4ac1eec2035a35c69`; the original prototype branch remains there. Tom subsequently approved a new `codex/backend-foundation` branch and a local commit of the complete working state, including existing UI changes. Use `git log -1` and `git status --short` for the actual checkpoint and later changes. The two bounded mock Preview deployments were separately authorised and are recorded above. No Git push, hosted database change or general deployment authority is granted.
- The reviewed shared-Brief/HTTP source is now reconciled into this working copy: 10 reviewed replacements and 23 additions; the other 658 candidate files already matched. Original design guidance, unrelated edits and files omitted from the small export were preserved. All application, database, test and font files match the reviewed candidate. Documentation now includes later decisions and this consolidation.
- The full pre-consolidation working source (4,629 files, including existing uncommitted work) was preserved and every archived file hash checked. Local evidence and recovery files are in `/workspace/shared/brisk-consolidation-20261112/`. These paths are local recovery aids, not prerequisites for running the repository and not evidence of a new external upload.
- The two original PDF proposals are retained in `Docs/References/`. [Architecture](backend-test-foundation.md#original-sources-and-decision-precedence) identifies what they supersede and what is still unavailable. Do not call all their recommendations approved.

## Reviewed input archives

| Archive | Exact bytes | SHA-256 |
| --- | --- | --- |
| `brisk-http-api-20261112.tar.gz` | 3,928,074 | `b0a042f6b434d7fdad9be3a979126b3e6fde19a586392eb2393240b242c11382` |
| `brisk-shared-working-brief-reviewed-fixes-20261111.tar.gz` | 4,361,573 | `e8289cf203f4e7aed7a8302193069ca76aca483952fff21976d0261a063804be` |

Both remain unchanged under `/workspace/shared/`. The HTTP bundle verifier checks 701 bundle checksums and 691 source file hashes, sizes and modes. Tom's attached HTTP archive was independently downloaded, hash-checked and safely restored in this executor before consolidation. That verifies the uploaded copy. A separate reported Library object was not independently retrieved: do not claim a Library receipt verification. These older archives do not include the new consolidated documentation, and neither is a database backup.

## What works, and what has not been checked

The mock app, connected test workflow, shared-Brief migration and HTTP create/load/save routes are present locally. [Shared Brief](shared-working-brief.md) and [HTTP API](test-http-api.md) describe the contracts and prior independent review. The browser still uses shared commands through the Supabase SDK; it has not been connected to the new HTTP routes. The HTTP route code is included in the published mock Preview but is disabled. It has not been enabled or accepted against the hosted database.

Fresh verification uses a temporary complete source copy with no borrowed dependencies, build output, environment files or Git settings. Node 24.19.0/npm 11.9.0 installed 166 packages from the lockfile. The first install failed because the default npm cache was read-only; a writable temporary cache resolved it without changing dependencies.

- 328 tests passed across 23 Vitest files, with one worker.
- TypeScript `--noEmit --incremental false` passed.
- The PostgreSQL 17 disposable runner passed historical 001–006 tests, 007 shared-Brief tests, concurrent creation/save/Send and queued role-downgrade tests. No hosted database was contacted.
- Desktop Chromium checks passed for the rendered mock homepage and disabled test screen; the unconfigured Brief API returned 503. No browser errors or external requests occurred. The first home capture was taken before rendering finished; an explicit content wait and inspected screenshot confirmed the page. TypeScript passed again after Next generated route types.
- All 689 non-document candidate files remain byte-identical; no original files were deleted. Current guide links and the exact PDF copies were checked. See the [verification record](../audits/consolidation-2026-11-12/verification.json).

The results above describe the pre-commit **source-copy** verification. The subsequent local checkpoint approval includes verification from a clean checkout of the new commit; do not relabel these earlier results as that run. Keep the new run tied to its exact commit in the workspace evidence. No production build, fresh hosted Auth test, new independent reviewer pass, provider integration test or production-readiness claim is included. The prior candidate's independent code review and desktop fixture checks remain historical evidence.

## Permission decisions and remaining questions

[Current permission decisions](backend-test-foundation.md#current-permission-decisions-from-tom) are authoritative. Staff see project finances; Studio subscription/billing settings remain Admin-only. Staff can invite staff, freelancers and clients. Both Client levels may approve permitted released videos. The code still contains older Admin-only membership and Owner-only company administration restrictions; those need a separate implementation change, not a silent edit to a reviewed migration.

Still to settle before the affected work: Client financial visibility; how assigning Admin status is protected while Staff share non-billing administration; retention/recovery targets; Shade upload/access proof. Notion/Bubble can provide business examples later. Their current absence does not require rebuilding this foundation or copying Bubble's schema.

## Hosted state: reported evidence, not freshly rechecked here

- Isolated Supabase test project: `ujfxeoyfpobxvvhdxqnu` (`brisk-foundation-test`). Migrations 001–006 are represented in its schema, but migration history was still empty at the last coordinator check. Never rerun them blindly. Migration 007 is local only.
- The coordinator's supplied read-only comparisons matched 001–006 definitions, policies, indexes/triggers, effective grants and the final named structural checks (171 constraints, 195 columns, 25 relations, no non-function routines), allowing documented PostgreSQL/platform differences. This consolidation did not independently rerun hosted queries; refresh the evidence if state has changed.
- Data API enabled, only `brisk_test_api` exposed. `brisk`, `brisk_api`, `brisk_private`, `public` and `graphql_public` stay unexposed. Grants and schema exposure are different controls. The migration role's ownership/create and Auth reference prerequisites were reported verified.
- Latest recorded Preview: `dpl_3C4RrX8dgWg51QUNMSNNy7VKvn6e`, older 662-file source. Canonical test origin: `https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app`. Vercel Authentication remained enabled; a login redirect does not prove the app works.
- Vercel project `prj_jUwkUIb6NIr6n0sRx6IAX625dr9C`, team `team_rO5NdJyRMb8UrSCJIqxtDKGc`. Preview only; no Production approval. Do not replay old deployment requests.
- Pro physical backup reported at **11 November 2026 18:10:06 UTC**, covering all observed audit/operation/Brief/Auth-user changes at that observation. It has not been restore-tested. The earlier Free-plan/no-backup claim is obsolete; current recovery coverage still needs refreshing before changes.

## Release safeguards and failure response

This is a plan, not authority to execute it. Current migration 009 SHA-256 is `febd89a21d95e6c7abaf2df2eb204781d56a0ef498462af095e8c1fab5b042d5`. The local 008 visibility migration currently has SHA-256 `02aeb8fae347626a1a5b87a4eb5277ecc3f241190c3200eda351b5f5f5bac6d6`; recheck it before presenting any rollout approval. Before any hosted action, present the exact proposed files, hashes, target, verification and recovery steps to Tom.

1. Preserve the final source externally and verify a restore. Recheck the hosted backup ID/completion/retention, current data coverage, restore operator/access, procedure and downtime. Agree any loss window and any untested restoration limit explicitly. Database backup and source/media backup are separate. Do not export Auth secrets or assume PITR exists.
2. Reconcile history with the supported Supabase CLI `migration repair --status applied` for exactly `202610300001`, `202610300002`, `202610300003`, `202611100004`, `202611100005`, `202611100006`. Before approval, verify the installed command/version, secure target binding and exact non-secret invocation. This mechanism is proposed, not tested/executed here. No improvised ledger INSERT, reset, fake migration or blind `db push`; do not mark 007 applied early. Check history and unchanged schema after any approved repair, including partial outcomes.
3. Build the compatible source in an isolated copy when approved. Stage a protected Preview without moving the canonical alias; verify the supported no-auto-alias method before submitting. Use the five existing deployment-specific settings from the HTTP guide; do not change project-wide settings or print key values. Require READY, exact source/target and unchanged protection before migration.
4. **The 007-only rollout below is superseded by local 008 and 009. Do not execute it as written.** Review and fingerprint 007, 008 and 009 together with the compatible frontend. 008 adds a protected visibility table, all-project-client predicates, audited Staff-only privacy/share commands, revokes selected-person sharing and preserves private history. Its existing-project backfill must be included in approval. Pause synthetic users, preserve unsaved drafts and drain requests. Apply exactly `202611110007_shared_working_brief.sql`, SHA-256 `1681b18d488db56fd994470b22cd22f193444018c39eac99f2339abc5e753929`, with reviewed atomic migration/history recording. Confirm that execution mechanism before approval. Its permission changes require explicit approval: two new RLS tables; named Client sharing and assigned-Freelancer Brief access; five guarded test RPCs; scoped private predicates; revocation of old save/raw append access; Brief-only legacy release/approval/comment protections. It does not implement the newer Staff invitation decision.
5. Verify exact function signatures, policies, grants and schema-cache visibility; keep private schemas unexposed. Only then move the existing canonical alias to the compatible READY Preview. Refresh sessions and run separately approved synthetic create/save/reopen, stale-save, retry, sharing, approval and privacy checks. Do not create accounts/memberships or use real client data to obtain coverage without approval.
6. If build or pre-commit migration fails, keep the old alias and inspect the actual outcome. If a request outcome is uncertain, read back state before retrying. **After 007 commits, the old frontend cannot safely save.** Keep testing paused if alias/acceptance fails; prefer an approved forward fix. Do not simply switch back to the old app or regrant legacy saves. A database restore or reversal needs its own reviewed approval and loss/downtime assessment.

## Next small steps

**Current local change:** Briefs are always visible to active project Clients. Privacy is deferred, including its RPC and old mock flags. See [the current contract](shared-working-brief.md#current-decision-always-visible---13-november-2026). The approved always-visible Preview above contains this correction; the original consolidation checkpoint predates it.

1. Save the approved always-visible work as the authorised local recovery checkpoint. The original checkpoint's clean-checkout verification remains historical; do not claim a new clean-checkout verification without running it.
2. Connect only the existing test project-create and Brief load/save screen to the HTTP API. Keep Save, Share, Send and approval separate and preserve the approved design.
3. Check two-user behaviour, conflicts and access isolation locally before proposing any hosted rollout. Record unresolved business questions only where they affect this slice.

The project does not need a full Loom or complete Notion migration to proceed. Record accepted answers in the architecture document, keep this handover short and current, and keep detailed historical evidence clearly labelled.
