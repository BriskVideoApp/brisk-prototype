# Shared working Brief - reviewed local contract, 11 November 2026

Now consolidated into the main repository. See [current checkpoint](cloud-continuation-handoff.md) for current source, permissions, preservation and verification. Historical counts and statements below refer to the original review checkpoints.

Prepared in the existing managed cloud task from the verified 662-file session-fix candidate (archive SHA-256 `cd76fef1f7d64dd39d4a32942b64fc53102ef26cb2277e772fb6c7b635714f0c`). Original checkout and both prior recovery archives remain unchanged. This is new local work, not a deployment or hosted migration.

## Current decision: always visible - 13 November 2026

Tom deferred **Make private**. The current Brief is always visible to every active project Client, regardless of its author. “Public” never means anonymous access. Project/company/Studio membership checks, internal Studio comments and exact-revision approval remain separate.

The local mock and synthetic test screens remove the privacy control. Old browser `briefIsPrivate` values are ignored by mock Brief viewing, actions and search. The existing Share control copies a link for project clients; it does not grant membership, send or approve. The main browser remains unwired to the HTTP API.

Local migration `202611130009_brief_always_visible.sql` supersedes 008 without editing historical migrations. It makes previously private current heads visible, advances those project revisions to invalidate stale editors, retains the current-head boundary for earlier private history, adds a constraint preventing private state, and revokes the former privacy RPC from all ordinary caller roles. Unsupported extra fields in an affected legacy head abort the whole migration for explicit review, rather than exposing or deleting those fields. This backfill widens current-head visibility and requires separate hosted approval, refreshed recovery evidence and a compatible frontend. No hosted migration has been run.

Tom approved a separate updated mock Preview on 13 November 2026: `https://brisk-prototype-8dmii8nne-brisk1.vercel.app` (`dpl_ETCyRMU9hqHeMuMbNY5ikkrZrGhp`). Its remote build passed and it is READY with the backend disabled. The previous Preview and canonical alias remain unchanged. Local desktop behaviour is verified; the protected hosted page still needs user inspection. No hosted database migration was run. Prior working source is preserved outside the repo at `/workspace/shared/brisk-always-visible-20261113/before-change.tar.gz`.

### Local verification for the always-visible change

TypeScript passed. The 23-file Vitest run passed 330 tests and identified two obsolete privacy expectations; after updating those expectations, both affected files passed all 42 tests, covering the final 332-test set. The full disposable PostgreSQL 17 runner passed, including historical 001–008 regressions and the new 009 access, old-private-state, internal-comment, stale-save, exact-approval and disabled-command assertions. Desktop Chromium checks passed for both Client roles, old saved private flags, reloads, removed controls and project-client link wording, with no page errors. The disabled HTTP route returned 503. Source review and screenshots confirm the existing header/Share design is retained. The subsequent separately approved Preview deployment passed its remote production build; no local production build was run.

Evidence is outside the repository at `/workspace/shared/brisk-always-visible-20261113`. Migration 009 SHA-256: `febd89a21d95e6c7abaf2df2eb204781d56a0ef498462af095e8c1fab5b042d5`. Migrations 007/008 and earlier reviewed archives are unchanged. This is local verification, not hosted permission verification or a new clean-checkout certification.

## New visibility decision after checkpoint 884f4af

**Historical 008 decision, superseded by the always-visible rule above.** Its tests and implementation below record the earlier checkpoint, not the current product requirement.

Tom corrected the default: a client with project access can see the Brief regardless of who started it. Studio Admin/Staff can choose **Make private** in the Brief overflow menu. Sharing the private Brief with clients makes it visible again. "Public" is project-client visibility, not an anonymous/public link. Private Studio comments remain protected separately; Save, Send and approval remain distinct.

Tom confirmed the audience: **every client with active access to that project**, including both Client levels. The local working tree now implements this with `202611120008_brief_visibility.sql`, shared session commands and the prototype/test screens. Migration 007 and immutable archives are unchanged. This is not deployed.

- New projects need no separate Brief invitation or share. Staff can make the Brief private in its overflow menu. Clients then lose read/save/comment/approval access, including to their own earlier revisions. Assigned Freelancers retain preparation access but cannot change visibility or approve.
- Sharing restores project-wide Client access to the saved head. It does not invite people, send email, hand over responsibility or approve. Private intermediate revisions and internal comments stay hidden. A later active project member receives the same visible Brief without a separate collaborator record.
- Save, visibility changes and handoffs use the project lock, expected project/Brief revisions, audit and original retry key. A queued Client save cannot cross a committed privacy change. Already downloaded content cannot be recalled; access is checked on subsequent requests, not through a new real-time revocation service.
- **Upgrade safeguard:** projects already present before 008 retain private preparation if they have no active 007 collaborator. Previously shared projects become visible to all their active project clients from the latest saved revision. Staff must explicitly share retained private projects. This backfill and its wider audience require review as part of any hosted rollout, not silent publication of old private drafts.
- The mock screen stores its demonstration state locally and hides private Brief fields from search. The synthetic test screen uses the real database commands. The HTTP create/load/save routes inherit the database visibility checks, but the browser remains unwired to HTTP and there are still no HTTP visibility/Send/approval endpoints.

### Local verification for 008

Verified locally: 332 Vitest tests across 23 files; TypeScript; the full disposable PostgreSQL 17 runner, including an observed queued Client save versus Make private; and desktop Chromium checks for both Client roles, reload persistence, Staff resharing and keyboard focus. Browser checks reported no page errors and blocked external sample-logo requests. No production build was run. See `/workspace/shared/brisk-brief-visibility-check` for logs, screenshots and `verification.json`. The earlier review and test counts below belong to 007. They are not an independent review of 008. No hosted verification, migration, deployment or new commit has been performed for this correction.

## Implemented behaviour at checkpoint 884f4af

Studio Admin/Staff prepare a private Brief. Sharing explicitly names an existing active Client project collaborator; it never creates an invitation, membership or email. Both Client Owner and Client Teammate can then read and save the latest working Brief. Sharing begins at the current saved revision, leaving earlier private history inaccessible to that newly shared collaborator. An invitation alone grants no Brief access.

Save appends an immutable revision and advances the project revision. It never shares, sends or approves. Send records a handoff of the current saved revision to the other side without copying the Brief. Existing Client approval authority is retained: approval binds the exact immutable revision last sent by Studio. A subsequent save does not inherit approval, and must be sent for approval separately. Both sides can save regardless of which side holds responsibility. Scripts and edits retain their existing behavior.

Internal notes stay in the existing separately protected comment records. Shared content has only the supported Brief envelope, with no internal-note fields. Deadline editing remains excluded, including nested deliverable dates.

## Local migration and transport

`supabase/migrations/202611110007_shared_working_brief.sql` is **not applied to Supabase**. It adds named Brief shares and immutable handoffs; narrows Brief RLS; adds restricted project access, sharing/workflow reads and explicit actions. It revokes the old save/raw append entry points for authenticated callers. The new save requires both `p_expected_project_revision` and the exact nullable `p_expected_brief_revision_id` read by the editor. Only an actually empty Brief accepts a null base. The row lock serializes competing writes; retries retain their original idempotency key, payload and base.

Legacy release/approval commands are guarded only for Brief targets, directing them through the new exact-revision workflow. Existing Script/media command implementations are otherwise retained. Existing template creation still creates the first private Brief snapshot.

The project session scope binds live Auth identity, Studio, Client company and project. It permits only project access, Brief read/save/workflow and explicit send/approve commands, with checks before and after each RPC. It cannot request Studio setup/templates, create projects, share access, invite, or select another project. Database authorization is authoritative.

Assigned active Studio Freelancers retain their existing project-bound Brief read/save authority within Studio preparation, including before Client sharing. They cannot Share, Send or approve. Unassigned or revoked Freelancers have no access. Internal Brief notes are Staff-only; other stage permissions are unchanged.

The local connected test UI reuses `StudioEntryCard`, DS `Input`/`Textarea`/`Button`, the existing Brief section/footer composition and `BriefDeliverablesTable`. Ordinary mock routes and styling are untouched. Clients and assigned Freelancers supply a project ID at test sign-in. The Studio sharing control accepts an existing collaborator user ID, suitable only for this synthetic test slice; no people directory or invitation flow is added.

## Conflicts

A stale save leaves text in the editor. Reload retrieves a separate latest snapshot, without replacing the local draft or enabling another save. The user reviews latest content and chooses either to discard local edits or use their edits on that version. The latter retains changed local fields (including overlapping changes) and adopts remote changes to untouched fields. Saving remains a separate explicit action, with another concurrency check. A newer collaborator save between commit and read-back also enters reconciliation instead of replacing local text. Actual loss of authorization clears protected content.

## Verification and gates

Run `node_modules/.bin/vitest run --maxWorkers=1` and `node_modules/.bin/tsc --noEmit` in this candidate. Run `BRISK_TEST_POSTGRES_MAJOR=17 bash scripts/test-backend-foundation.sh` with the local Docker socket and cached `postgres:17-alpine`. The runner creates a disposable no-network container with no published ports, tests the unchanged first six migrations, then applies only the local seventh migration and shared Brief tests, including two real concurrent Staff/Client connections. It never accepts a hosted connection URL.

Desktop testing uses an isolated source copy with an in-memory fixture route. That fixture is evidence only, not part of the deliverable application source or a gate bypass. No hosted sign-in or database write is part of these checks. Production build was not requested; preserve the active development-server rules in AGENTS.md.

The supplied rollback-only hosted observation (Client reading revision 2 with `brief:null`, then saving revision 3) motivated this change. It is historical evidence supplied by the coordinator, not a hosted test rerun here.

Before any hosted application: reconcile migration history, independently review security/privacy and the Brief-only policy changes, approve the migration and deployment separately, and run synthetic hosted acceptance tests. Review reactivation semantics: an explicit share remains attached to the same project membership record; access is denied while either project or company membership is revoked. No new sharing is inferred for a different membership record. No claim of production readiness or completed hosted integration is made.

## Historical first shared-Brief checkpoint (before review fixes)

- 246/246 Vitest tests passed in 21 files with one worker. An earlier parallel run had two unrelated five-second timeouts; the serial full rerun passed without extending timeouts or changing those tests.
- Explicit TypeScript `--noEmit` passed after code and test changes.
- Local PostgreSQL 17: unchanged historical foundation, offline, Brief integration, template/project creation and concurrency checks passed before migration 007. New sharing, both Client roles, exact base/stale saves, handoff/approval separation, internal notes, pending/revoked/tenant-denial and privilege tests passed afterward. The final two-connection Staff/Client race observed the first writer's lock and accepted exactly one new revision.
- 1440×1000 desktop in-memory fixture: local text survived stale save and reload; deliberate reconciliation, save/share/send/Client approval all exercised. No external request or browser exception. Mock onboarding text and element layout/font metrics matched the preserved reference. Screenshots reviewed; this is not Tom's visual sign-off.
- Original 78 source hashes/modes, original branch/HEAD, and both older archive checksums reverified unchanged.

No hosted Auth, Supabase mutation, Vercel call, deployment, Git write or environment configuration action occurred. The supplied historical hosted probe and the earlier 217-test reconstruction remain distinct from these fresh local results.

## Independent-review fixes

The initial independent review requested four fixes. The prior archive and its review remain unchanged; this candidate supersedes them only for future review.

1. **Repeat handoff:** under the project lock, Studio Send reuses an active release for the exact immutable revision. A revoked release is never revived; a new release requires new approval. Re-handoff does not append a Brief. Same-operation retries replay the same receipt; a repeat approval by the same actor reuses an effective approval for that release. Effective approval status excludes revoked approvals/releases (older still-effective approvals can remain historical and are never presented as approval of a different current revision).
2. **Known rejection versus uncertainty:** input validation stays editable. Confirmed SQL/PostgREST rejection releases the prepared attempt, while network uncertainty or unavailable write confirmation retains the exact key/payload. A share target denial rechecks the actor's actual membership instead of treating every target error as loss of Studio access. An unparseable post-submission receipt is uncertain, not a validation error.
3. **Assigned Freelancer:** the existing active Studio membership and unrevoked project assignment authorize Brief reads/saves within Studio preparation, not Client exposure. The restricted project route identifies this side explicitly and excludes sharing/handoff/approval commands. Brief-only internal comment reads/writes are Staff-only; legacy Script/media paths are unchanged.
4. **Temporary verification failure:** temporary Auth or membership lookup failure suspends requests, hides the editor, and retains its in-memory draft/reconciliation/pending-operation state. Explicit recovery verifies the same live identity and current membership before showing the draft. It does not automatically retry a write, advance the Brief base or reload over unsaved text. Genuine sign-out, identity change or revocation clears protected state immediately. No localStorage/disk recovery or cross-identity draft transfer is added.

Fresh review-fix results are recorded in the accompanying evidence and final independent review. The earlier 246-test result above is historical for the first candidate, not the final fix count. The duplicate-release failure was reproduced locally before the SQL correction. No hosted history reconciliation, hosted migration or deployment has been performed.

## Final local verification after review fixes

- 277/277 Vitest tests in 22 files passed with one worker. Explicit TypeScript `--noEmit` exited 0.
- The complete disposable PostgreSQL runner exited 0: historical migration checks, shared-Brief assertions, both Client roles, assigned Freelancer scope, internal-note/legacy-path guards, concurrent Staff/Client saves, identical Send replay, and queued Send after a role downgrade. The latter observed a lock wait and denied the newly assigned Freelancer without advancing the project or creating an operation/handoff.
- The independent reviewer also identified two edges now covered: a failed authority read after a committed write retains the original retry, and handoff authority is rechecked after acquiring the project lock. The same reviewer inspected the final source and found no remaining blocking findings; that is local code review, not hosted security/privacy certification.
- Desktop checks at 1440×1000 passed using only an in-memory fixture: conflict/reconciliation text preservation, invalid-input and known-rejection recovery, hidden draft during unavailable access, same-account recovery, identity-change clearing, repeated handoffs, Client approval and Freelancer save without action controls. Mock onboarding text and layout/font metrics matched the preserved reference. No external requests or browser errors occurred. Screenshots were inspected; this is not user visual sign-off.
- Original branch/HEAD and all 78 preserved source hashes/modes passed verification. Prior archive checksums remain unchanged. No production build was run in this change; explicit type, test, database and desktop verification are the fresh evidence.

Persistence is separate: the new archive includes full source, review patch, evidence and a restore verifier. Available tools in this executor expose no Library upload or supported cross-workspace byte-transfer route. A local archive path is not a Library attachment; no upload identity/version is claimed.
