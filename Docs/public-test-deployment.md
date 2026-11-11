# Public synthetic test deployment

11 November 2026, Australia/Sydney. Tom explicitly approved a publicly reachable,
synthetic-only Vercel Preview deployment from this latest workspace, never
Production. This supersedes the
private-preview condition in older handoffs. It does not authorise commits,
pushes, use of production data, privileged browser keys, Shade/Mux or changes to
unrelated deployment protection.

## Current source and activation

Repository `BriskVideoApp/brisk-prototype`, branch
`codex/unified-brisk-prototype`, baseline
`264549972f400d5b9d7869d4ac1eec2035a35c69`, plus ALL current uncommitted work.
Deploying the remote branch alone would omit the preserved backend/UI changes.
The existing continuation archives predate this public-test change and remain
intact; do not restore them over newer work.

The connected route is `/test-connection`. Ordinary mock entry remains
`/studio-onboard`. Public reachability does not grant project access. The
existing real password Auth, active Studio membership checks, restricted
`brisk_test_api` transport, RLS/RPC permissions, template/default validation,
immutable retries, stale-save rejection and session clearing remain unchanged.
Deadline editing, invitations and Client releases remain excluded from this UI.

The application now requires these values on the selected synthetic deployment:

| Setting | Required value |
| --- | --- |
| `NEXT_PUBLIC_BRISK_TEST_ENABLED` | `true` |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://ujfxeoyfpobxvvhdxqnu.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The existing publishable key for that project; no new key |
| `BRISK_TEST_DEPLOYMENT_MODE` | `public-synthetic-test` |
| `BRISK_TEST_PUBLIC_ORIGIN` | Exact approved HTTPS origin of this deployment; unresolved |

Origin values are canonical origins without a trailing slash, path, query,
fragment, embedded credentials or wildcard. Alternate origins remain gated,
including other deployment aliases. Choose the intended canonical test origin
after inspecting the actual Vercel target. Do not derive it from a Host header
or automatically trust all `*.vercel.app` hosts. The old
`BRISK_TEST_VERIFIED_PREVIEW_ORIGIN` setting is ignored and cannot activate this
configuration. The UI explicitly says Public test and publicly reachable.

Next's public environment values are included during the build. Supply the
selected deployment's required values at build time as well as its runtime scope;
do not assume changing a later environment setting edits an existing deployment.
No values, account settings or keys have been configured in this step.

## Exact target inspection: blocked

Tom supplied this existing prototype URL as the target-identification reference:
`https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app/today`.
Its hostname is not verified evidence of a team or project identifier. Inspect
the actual Vercel alias/deployment metadata and owning project/team before
linking or uploading. The authorised deployment environment is Preview only.

| Item inspected | Observed result |
| --- | --- |
| Vercel connector/tools | None exposed in this session |
| Vercel CLI | Not installed |
| `.vercel/project.json` | Absent |
| Vercel project/team IDs in runtime config | Absent |
| Standard Vercel CLI Auth files / `VERCEL_TOKEN` binding | Absent; no credential values read |
| `https://api.vercel.com/v9/projects` | Fresh ordinary HTTPS probe failed at proxy CONNECT 403; no Vercel response |
| Supplied existing Preview URL | Fresh ordinary HTTPS probe also failed at proxy CONNECT 403; no Vercel response |
| Existing Supabase publishable key | Not configured; no connected Supabase management tool to retrieve it |

Therefore the exact Vercel team, project ID, project name, canonical hostname for
the new deployment and protection settings are UNKNOWN. Project permissions
cannot be assessed until network and authentication are available; no Vercel
permission denial has been observed. No target is inferred from the GitHub
repository name or supplied hostname. No Vercel deployment, project creation, linking,
environment write or protection change was attempted.

Continuing deployment requires authenticated Vercel access through a supported
connector/CLI setup, network access to the required Vercel endpoints, the exact
intended synthetic project/team, and the existing Supabase publishable-key
configuration. Use supported secure configuration for authentication; do not
paste privileged tokens or user passwords into chat. These prerequisites do not
require a duplicate task or another chat. The public-test approval is already
given and does not need to be repeated.

The smallest next action is to allow `api.vercel.com` and the exact supplied
Preview hostname in this cloud environment's network settings, and make existing
Vercel authentication available through supported secure configuration. Keep
network access scoped; add any further required deployment hosts only when
identified. Then verify the alias's owning team/project and Preview permissions,
and reuse its existing Supabase publishable-key configuration. No network-policy
change, new credential or protection change was made during this inspection.

## Prepared deployment scope

`.vercelignore` excludes local credentials/environment files, Git metadata,
caches/dependencies, documentation, audit screenshots/logs, design exports and
hosted SQL/setup scripts from a CLI upload. Runtime code, DS components, approved
public assets, package/lockfile and the small synthetic template JSON fixture
needed by existing TypeScript imports remain available. This does not alter the
mock runtime or dependencies.

Once access is available, inspect the exact linked project/team and its configured
root, Next.js framework, Node version (the SDK requires Node 22 or newer), build
commands, selected environment, domains and effective protection before uploading.
Use the latest local working tree; no Git commit/push is required for a CLI
deployment. Do not silently create/link a similarly named project or deploy a
clean remote checkout instead.

Use a Preview deployment on the verified target. Production is excluded. If public reachability
requires a protection adjustment, inspect its exact impact first and limit it to
that authorised synthetic target. Do not disable team-wide protection, change
unrelated deployments or use `--prod` merely to evade Preview protection. The
word Production in Vercel settings must never be taken as permission to target
an unrelated real production service.

After target/configuration resolution, run the deployment build with these exact
settings, inspect the generated deployment URL and verify public HTTPS access and
the origin gate. Then perform existing synthetic-user sign-in and hosted workflow
checks. No hosted migration/bootstrap, Auth setting, data resource or new
credential is needed for this gate replacement. Migration-history reconciliation
remains a separate gate before any future hosted migration.

## Verification in this step

Full Vitest: 203 passing tests in 18 files. Added coverage rejects missing or
wrong deployment mode, legacy private config, wrong/HTTP/wildcard/path/query/
credential-bearing origins, alternate Supabase projects and privileged/legacy
key formats. UI tests assert that invalid config never creates the client or
shows a password form, and valid config is labelled publicly reachable and
synthetic-only. Existing membership, retry, stale-save, session, deadline and
mock-workflow tests also passed. TypeScript and diff checks passed.

Local Chromium desktop verification also passed at 1440 x 1000: the gated route
displays Public test, no password input and the existing shared Studio card.
The ordinary mock entry responds with HTTP 200. This uses loopback CDP and no
hosted authentication. Evidence is in `audits/public-test-deployment-2026-11-11/`.

No production build or upload has run. The exact deployment target/configuration
is unresolved; this is source/test preparation, not a successful deployment or
proof of hosted authentication. The previous 197-test evidence remains a dated
checkpoint. Independent security/privacy review is still required before any
real-world use.
