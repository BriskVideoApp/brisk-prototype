# Connected test continuation checkpoint

**11 November 2026 supersession:** the user has approved a publicly reachable,
synthetic-only Vercel test deployment. The private-preview requirement below is
historical. See [public test deployment](public-test-deployment.md) for the
current gate and access blockers. Other test-only, hosted-state and credential
boundaries remain in force.

**Later UI checkpoint:** see [connected test UI](connected-test-ui.md) for the
subsequent gated route, 197-test result and working local Chromium verification.
The details below preserve the earlier transport-only checkpoint.

10 November 2026, Australia/Sydney. This continues the restored test build in
the existing managed cloud workspace. Nothing has been published or deployed.

## Restoration and execution

All 39 archived source files still match their manifest SHA-256 values. The
branch is `codex/unified-brisk-prototype`, HEAD
`264549972f400d5b9d7869d4ac1eec2035a35c69`. The new files described below are
additions to that restored work, not replacements for it.

Current environment status identifies provider `cloud`, running, with current
observations and enforced restricted networking. A fresh ordinary HTTPS request
to `https://ujfxeoyfpobxvvhdxqnu.supabase.co/rest/v1/` returned the expected
unauthenticated HTTP 401 with successful TLS verification. This establishes
reachability, not authentication or hosted application permissions.

## Independent implementation

`src/backend/test-session.ts` adds an official Supabase SDK adapter and a
session-bound transport for the existing project-creation and Brief boundaries.
It is not yet imported by any application screen. The ordinary mock workflow
and all UI source are unchanged.

- Client creation is explicitly opt-in and restricted to the exact isolated
  project URL and modern publishable-key format. Disabled configuration creates
  no client. No key or environment value was added. The SDK keeps its session in
  memory, disables URL-session detection and manages token refresh itself.
- `getUser` verifies identity; `read_session_access` checks current active Studio
  Admin/Staff membership before and after operations. Database permissions
  remain authoritative. No caller-supplied identity or mock role is accepted.
- A session generation binds every returned scope and its retry handles.
  Sign-out/account changes, lost access and disposal invalidate those handles
  and notify the future consumer to clear its editor. Late responses are rejected.
  The consumer must call `clear()` before awaiting sign-out or a new sign-in.
- Prepared creation and Brief-save commands retain their original payload,
  revision and retry key. The transport neither retries automatically nor rebases
  a stale save. Auth/network errors do not establish success.
- Only session/context reads, project creation/snapshot reads and Brief read/save
  commands are allowed. Template mutation, invitations and releases are excluded
  from this transport. The existing deadline rejection remains in the Brief boundary.

These are transport building blocks, not a completed connected UI. Creation
context and initial-snapshot responses still need their screen mapping and
validation when the existing UI is wired. No password entry has been enabled.

## Fresh verification and limits

- Full Vitest: 179 passing tests in 16 files, including 13 new transport cases.
  The archive's 166 passing tests are historical evidence; they were also
  included in this fresh run. The new transport tests use controlled fake Auth/RPC
  responses, not hosted sessions. A test-table typing issue found by TypeScript
  was corrected before the final rerun.
- `npx tsc --noEmit`: passed after that correction.
- Disposable PostgreSQL 17 suite: passed via `scripts/test-backend-foundation.sh`,
  including permission/isolation, invitation/non-release, stale-operation,
  rollback and deterministic concurrency assertions. It used local Auth stubs,
  not the hosted database. Its disposable container was removed by the runner.
- `/studio-onboard` and `/active-videos`: HTTP 200 on the loopback development
  server. No production build was run.
- Desktop Chromium screenshot attempt timed out after 25 seconds without
  producing an image. Its log contains D-Bus errors; the cause of the timeout
  is not established. Browser interaction and visual verification are incomplete.

## Remaining blockers

Tool discovery exposes no private-preview/port-forwarding or desktop-control
tool. Environment status reports remote desktop enabled with unknown state;
that does not verify a private preview origin accessible to the user. A local
loopback server also does not establish such an origin. Verify a supported
private preview before accepting any password.

The environment has no public Supabase configuration attached, and no Supabase
management connector is exposed to retrieve the existing publishable key.
The archive intentionally contains no credentials or environment files.
Use only the existing public URL/key through the approved configuration route;
do not generate credentials or request passwords or privileged keys in chat.

Real sign-in, hosted active-membership proof, template/default UI mapping,
project creation and partial Brief persistence across fresh signed-in browser
sessions remain unverified. UI implementation must finish the repository's
existing-screen-first browser preflight; no new visual pattern is approved here.

No hosted resources, bootstrap, migrations, security settings or memberships
were changed. Migration-history reconciliation remains a separate gate before
any further hosted migration. Deadline editing, Shade/Mux, real Clients and
confidential content remain excluded. Independent security and privacy review
remain mandatory before real-world use.
