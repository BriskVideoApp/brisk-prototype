# Test-only project creation - completed offline checkpoint

10 November 2026. Repository `BriskVideoApp/brisk-prototype`, existing branch `codex/unified-brisk-prototype`, approved frontend HEAD `264549972f400d5b9d7869d4ac1eec2035a35c69`.

## Outcome

The remaining **offline project-creation work is implemented**. A Studio Admin can save an immutable, versioned synthetic Brief template. Studio Admin/Staff can create a project that transactionally stores its selected template revision, initial Brief, production defaults, audit records and replay receipt. Later template edits cannot change that snapshot.

The frontend is unchanged and mock-backed. These are prepared SQL RPCs and dependency-free TypeScript boundaries, not a deployed or Auth-connected UI. The managed cloud executor is running/connected and independent of Tom's laptop. No credentials, hosted project, account/configuration change, commit, push, PR or deployment was created. No real Clients, confidential content, storage, footage, Shade or Mux are involved.

The exact proposed isolated setup and separate approvals are in [isolated Supabase test setup](isolated-supabase-test-setup.md). This checkpoint supersedes the incomplete project-default mapping in the earlier [v8 preparation report](backend-first-slice-review.md).

## Implemented contract

- **Template persistence:** stable Studio template identity and immutable numbered revisions store all 14 approved Brief fields, field order/options/visibility configuration, supported video-type list and explicit empty custom-type configuration. Admin-only administration; active Staff may read the Studio template for creation. A Studio aggregate revision and actor-scoped idempotency key are mandatory.
- **Atomic creation:** one selected, current same-Studio template revision; same-Studio Client; trimmed project name; server-allocated project code; project row; initial immutable Brief revision; immutable template/default snapshot; project and Brief audit events; one completed operation receipt. All commit together or all roll back.
- **Defaults from the approved source:** live action, 60 seconds, empty deadline, not critical, first Client project `In Production` and later projects `Queued`, Brief `Not sent`; Brief stage in progress with Studio assignment/input required, remaining stage states not started. The effective ordered flow is Brief, Script, Shoot, Edit, Masters; Media stays outside that order. Empty hidden-stage locations and an **explicitly configured empty synthetic default team** are captured, not inferred later from a panel mount. No mock people, accepted assignments, demo approvals or unrelated customer counters are copied.
- **Code allocation:** approved lower-case Client-name prefix format, minimum three-digit suffix, Studio-scoped scan and serialisation. Clients with the same derived prefix share the Studio code namespace. The one synthetic Client uses the derived prefix, not a custom configured prefix.
- **Retry/stale handling:** immutable request payload/key; current role checked before replay; original successful result replays after later template changes. A new request with an old template or aggregate revision conflicts. Reusing a key with different content conflicts. No automatic rebasing.
- **Persistence and access:** RLS/composite ownership constraints, immutable template/initial snapshots and explicit function grants. Unreleased template snapshots are Studio Staff-only; Clients read only permitted Brief revisions through existing revision visibility rules. Pending/revoked/other-tenant identities do not gain access through session context or new RPCs.
- **Deadlines remain excluded:** the template accepts no deadline/deliverable date defaults; the exposed Brief save rejects top-level and nested dates. Original template field configuration is preserved, while `productionDefaults.deadlineEditingEnabled=false` is an explicit first-slice capability. A future UI must respect that capability even if its stored template has `showClientDeliveryDates=true`. No deadline handler was changed or connected.

This is deliberately one supported live-action template profile with empty default team/custom types, not an implementation of arbitrary Studio production settings. Other profile/team/custom-prefix/flow-edit contracts remain deferred without removing the existing frontend features. The stored state is the **initial immutable snapshot**, not a new mutable production-status engine. Relative display ages are derived from actual timestamps rather than copying the prototype's fixed date.

## Independent review and corrections

A separate read-only review agent checked the approved source, migrations005/006, tests and adapters. It independently ran the boundary tests: **23 passed**. It did not edit files, start another database or access hosted resources.

The review found a rollout restriction: older internal APIs still permit bare project creation and broad Brief append. A browser allowlist would not prevent their direct use. Migration006 therefore introduces **`brisk_test_api`**, exactly seven authenticated-only, security-invoker RPCs. Hosted configuration must expose **only this schema**; the broader schemas stay unexposed. Re-review found no concrete defect in that proposed surface. Actual HTTP-header/schema escape attempts remain a mandatory hosted verification gate.

A new deterministic race test then reproduced a genuine deadlock: operation insertion acquired a Studio foreign-key reference lock before concurrent requests upgraded to the Studio write lock. Both new creation/template commands now lock the Studio **before** claiming the operation and recheck the role under that lock. The reviewer checked the fix and replay ordering. The completed regression observes competing requests waiting, then requires stale-revision errors rather than accepting any failure. The before-fix deadlock log is retained with the bundle.

That review did not identify further defects in the bounded paths at the time. Subsequent hosted preflight found the extension compatibility defect recorded below. This is an independent **agent code review**, not external security/privacy certification. Older unexposed foundation commands retain their previous lock ordering; this result is not a universal deadlock-freedom claim and they must be reviewed before any wider API exposure.

### Subsequent extension compatibility correction

Tom's read-only target result shows PostgreSQL17.11 with pgcrypto in `extensions`. Reproducing that layout in the disposable fixture made the old migration002 fail with SQLSTATE42883 (`function digest(text, unknown) does not exist`), runner exit3. Two later function bodies also referred explicitly to `public.digest` and would have failed when invoked.

All three migration002 hash expressions now use `pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(value, 'UTF8')), 'hex')`. This preserves SHA-256/UTF-8 values without relying on the extension's location or modifying hosted extension configuration. Fixtures create pgcrypto in `extensions` before migrations, assert that `public.digest` is absent, verify the standard `abc` known answer and compare a Unicode/backslash payload against the extension's digest. Existing invitation acceptance, payload-mismatch, replay, audit, permissions and concurrency tests still run. [PostgreSQL binary-string functions](https://www.postgresql.org/docs/17/functions-binarystring.html)

Fresh full database suites passed on both `postgres:16-alpine` and `postgres:17-alpine` with this layout. The latter is a stock PostgreSQL17 engine, not the actual hosted Supabase17.11 platform. Commands: `./scripts/test-backend-foundation.sh` and `BRISK_TEST_POSTGRES_MAJOR=17 ./scripts/test-backend-foundation.sh`. The runner permits only major16 or17 and accepts no hosted connection string. Logs: `brisk-extensions-before.log`, `brisk-extensions-pg16.log`, `brisk-extensions-pg17.log`. TypeScript and the23 focused boundary tests passed again; `/active-videos` returned200. The prior full frontend baseline comparison remains the recorded result, not a new full-suite run.

These edits have local regression evidence; the earlier independent agent review predates them. No hosted migrations/configuration or UI changes were made. The updated package supersedes Libraryv9; use its new migration hashes for any later approval.

## Files added/extended

- `supabase/migrations/202611100005_project_template_snapshot.sql`
- `supabase/migrations/202611100006_restricted_test_api.sql`
- `supabase/tests/project_creation_test.sql`
- `supabase/tests/fixtures/first-slice-template.json`
- `scripts/test-project-creation-concurrency.sh`
- `src/backend/project-creation-boundary.ts` and its test
- Existing runner/grant inventory and Brief adapter schema guidance extended; earlier adversarial tests retained.
- This review, the setup proposal and historical-report links.

No approved application component, route, stylesheet, mock dataset, dependency or lockfile was edited. New boundary modules remain unimported by application components.

## Verification

- `./scripts/test-backend-foundation.sh`: fresh PostgreSQL 16 container, all ordered migrations and old/new SQL suites pass. All psql invocations fail fast. No exposed database port/persistent volume or hosted connection; container removed after completion.
- A disposable copy with an injected invalid migration after all six valid migrations exited **3** at the syntax error. The invalid file was removed; no invalid migration remains in the repository or probe copy.
- Coverage includes actual pending/active Client Owner visibility; forbidden Staff template administration, Freelancer/Client project creation, cross-Studio Client/template misuse, revoked Staff receipt replay, exact template/config/default snapshots, immutable revisions, partial save after reconnect, no implicit release, malformed/deadline templates, stale requests and key-payload conflicts.
- Rollback probe fails the **second** creation audit after project/Brief/snapshot and the earlier project audit were written. Tests require rollback of all those rows, the Studio revision, operation receipt and allocated code; retry then succeeds with the unconsumed next code.
- Concurrent duplicate creation: second session demonstrably waits; one project, one initial Brief/snapshot, two audits and one completed operation result.
- Concurrent different-key creation plus template replacement: both contenders demonstrably wait behind the winner; both reject stale revision; no loser project, template version or operation persists.
- `npx vitest run src/backend`: **23 passed**. Fixture equality tests use the actual approved `createInitialBriefFields`, recommended configuration and project-creation function. They also check scripted flow constants, replay snapshots and unchanged error propagation.
- `npx tsc --noEmit`: pass. Full Vitest: **31 failed, 131 passed**, versus pristine approved frontend **31 failed, 108 passed**. The exact same 31 failing test names were compared, with 23 new passing checks; no tests were weakened or deleted. The older seven-failure result belongs to `4440f3c`, not this baseline.
- Cloud dev route smoke checks: `/active-videos` and `/projects/fluff-ball/stages/brief` returned 200. No changed screen/browser interaction is claimed. No production build was requested; package.json has no lint command.
- Review patch checks against a pristine archive, whitespace checks, file hashes and exact source/test logs accompany the bundle.

## What still requires approval or proof

The offline snapshot/default work is no longer the blocker. The next boundary is the [isolated setup approval proposal](isolated-supabase-test-setup.md): exact project/organisation/region/budget, test credential handling, restricted API/Auth/network configuration, and checksum-pinned migrations on that exact test project.

Real Auth issuance/expiry, actual Supabase schema/migration-role compatibility, trusted gateway schema exposure, login/transport wiring, session/cache behaviour and two-browser refresh/isolation remain **unverified**. No first connected browser workflow is claimed complete before those gates. Review that connected slice before Shade/Mux; independent security/privacy review remains mandatory before real-world use.
