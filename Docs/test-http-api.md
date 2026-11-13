# Isolated test HTTP API

The server adapter is included in the published mock Preview, with its backend feature gate disabled. The later local browser wiring is not deployed. See [current checkpoint](cloud-continuation-handoff.md) for verification and preservation. No hosted migration, permission change or enabled HTTP backend rollout has been performed. The API depends on migration 007's restricted `brisk_test_api.read_project_access` and exact Brief-base save contract. The later local visibility correction is documented in [the shared Brief contract](shared-working-brief.md); 008 changes the database access predicates used by these same load/save routes; 009 makes the current Brief always visible to active project Clients and disables the deferred privacy command. All three remain unapplied to the hosted database.

## Architecture and provenance

The supplied [backend decision brief](References/Brisk_backend_decision_brief.pdf), page 3, recommends: one modular TypeScript backend, authenticated HTTP endpoints, validated commands/queries, database transactions, shared permissions, RLS/constraints, restricted raw writes, audit, retry protection and expected revisions. The PDF is now retained in this repository and has been read; it is a planning proposal, not evidence of individual design sign-off. Next.js route handlers, paths below, bearer authentication and the response envelope are implementation choices, not individually Jon-approved details.

Routes call shared command validators and `createTestSession`; only scoped `brisk_test_api` RPCs reach PostgREST. The existing SQL owns transactions, permission predicates, immutable revisions, idempotency and audit. No parallel business rules or raw table writes are introduced. Browser operations and future HTTP consumers use the same command boundaries and SQL operations.

### Browser wiring - 13 November 2026

`ConnectedTestScreen` now constructs `connectedHttpWorkflow` from `src/backend/http-test-client.ts`. Only project creation and Brief load/save move through HTTP. Supabase sign-in, live membership checks, template/initial-snapshot reads and existing Share/Send/approval commands retain their restricted SDK path. Ordinary mock screens are unchanged. A full migration of every operation to HTTP is outside this slice.

The browser reads the current in-memory SDK bearer for each request and binds it to the signed-in identity. It sends only to the exact configured application origin, with redirects blocked and caching disabled. Same-origin cookies are retained for the outer Vercel protection; the API still requires and independently verifies the bearer token. No service-role key, stored browser token, automatic mutation retry or direct-RPC fallback is added. Shared command parsers validate returned receipts and snapshots.

Unknown writes retain the same captured body/revisions/key. A post-submission access error suspends the editor and preserves its in-memory request until the same identity and membership are verified. Confirmed identity/access loss clears it. Stale saves keep the text for explicit comparison and reconciliation, and Save never performs Send or approval.

Each HTTP request creates a fresh Supabase SDK client using the existing public client configuration. Auth verifies the supplied caller token with `getUser(token)`; the same bearer reaches PostgREST. No service-role key, cookie authentication, session persistence, refresh flow, password endpoint or caller-supplied role/user identity is accepted. Live user and membership checks run before and after the command, with no response cache. These repeated checks cost extra upstream reads; retaining the established safeguards is intentional for this thin test slice.

## Contract

All routes are under `/api/test`. Successful responses are `{ "data": receiptOrSnapshot }`. Existing command boundaries define camelCase receipts and Brief snapshots; all writes require an `Idempotency-Key` header (16–200 printable, non-space ASCII characters). Maximum JSON body: 128 KiB. Unknown request properties are rejected. No identity or tenant fields are accepted; the existing synthetic Studio and Client are fixed server-side.

| HTTP operation | Body | Result |
| --- | --- | --- |
| POST `/api/test/projects` | `name`, `templateRevisionId`, `expectedStudioRevision` | 201 creation receipt, including captured template and initial Brief revision |
| GET `/api/test/projects/{projectId}/brief` | none | 200 latest authorised Brief snapshot |
| PUT `/api/test/projects/{projectId}/brief` | `content`, `expectedProjectRevision`, `expectedBriefRevisionId` (UUID or explicit null) | 200 immutable Brief revision receipt |

`content` uses the existing complete Brief field structure; individual field values may remain empty while saving a partial draft. The deadline field remains empty and deliverable deadlines remain excluded. Extra internal-note fields are rejected, including on an upstream read response. Save does not Send, share, approve, invite or change responsibility. Those HTTP commands are absent.

Studio Admin and Staff may create projects. Studio users, assigned Studio Freelancers, and active Client Owner/Client User project members while the Brief is visible may load/save as permitted by the existing database predicates. HTTP role tests simulate authoritative RPC replies; they are not evidence of hosted RLS execution. The reviewed SQL tests remain the evidence for actual local database role behaviour.

GET allows a client to reopen the latest saved Brief, but must never silently replace unsaved text. The existing test editor owns its local buffer and deliberate reconciliation UI. The HTTP transport preserves those controls without changing their appearance.

## Origin and configuration

Use the five existing deployment-specific app variables: `NEXT_PUBLIC_BRISK_TEST_ENABLED`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `BRISK_TEST_DEPLOYMENT_MODE`, `BRISK_TEST_PUBLIC_ORIGIN`. No additional key or environment setting is required. The isolated Supabase project remains `ujfxeoyfpobxvvhdxqnu`; the canonical test origin remains `https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app` in deployment configuration.

The shared gate requires enabled public-synthetic-test mode, the exact isolated project URL, a modern publishable key and an exact configured HTTPS origin. The request URL origin must match; supplied browser Origin must match and cross-site Fetch Metadata is denied. Forwarded origin headers are not trusted by this adapter. No CORS allow headers are emitted. Programmatic callers may omit Origin but still need their own verified bearer. Cookies alone cannot authorise anything. Vercel Authentication remains a separate outer protection, and would still apply on Preview. No bypass is provided.

The SDK fetch is restricted to the configured Supabase origin, Auth user verification and five allowlisted RPC paths, with redirect following prohibited. Mutation retries are disabled in the SDK and handler. No HTTP write was sent to Supabase during local tests.

## Errors and uncertain writes

Errors use `{ "error": { "code", "retry", "outcome", "message" } }`. Responses are private/no-store and contain no upstream body, bearer or key. `outcome` describes this HTTP attempt's mutation submission only, not whether an earlier identical attempt committed.

- `not_submitted`: this attempt did not call the write RPC.
- `rejected`: this attempt received a structured database/PostgREST rejection.
- `unknown`: a write was submitted but no trustworthy, authorised success could be returned (including lost response, malformed receipt, or failed post-write authority check).

400/413/415/422 indicate invalid input; 401 requires verified identity; 403 denies scope/access; 409 with code `40001` requires reconciliation; idempotency conflict `23505` is 409; unavailable/unverifiable access is 503. Private/inaccessible projects are not distinguished from absence by the access route.

`retry` is guidance, never automatic execution. `same_request` means retain exactly the same body, captured revisions and key, and retry only after appropriate revalidation. `revalidate_then_same_request` means access/identity failed after a submitted write: preserve the pending command, revalidate the original identity, then reconcile/retry that exact command. Never expose one identity's draft to another identity. `reconcile` means preserve unsaved text, read the current version and require deliberate resolution; do not automatically replace expected revisions. `none` does not mean an earlier request was rolled back. No adapter automatically invents a new idempotency key, fetches a newer base or resubmits.

## Verification and rollout limits

The browser wiring passed 345 tests across 25 files, including the actual screen factory and browser-workflow-to-real-handler tests with synthetic database replies. Desktop Chromium exercised the actual screen and browser SDK with all Auth/RPC/HTTP traffic intercepted: Staff creation/save, Client stale-save preservation, explicit reconciliation, sign-out/reopen and revoked-access clearing. No hosted request was made. This is not a hosted Auth/RLS acceptance test. Type checks and the final unconfigured route check are recorded in the handover. The database migrations are unchanged from the prior full PostgreSQL 17 run; that evidence is not a fresh database run for this transport change.

Before rollout, review and preserve the exact final source, complete migration-history reconciliation without rerunning 001–006, and review migrations 007–009 with a compatible Preview. The older 007-only plan is superseded. Provider backup coverage has been reported, but current coverage and database restoration remain unverified. The original HTTP archive uploaded by Tom has been independently verified; the newer work still needs an externally preserved checkpoint. No new production build, clean-checkout certification or hosted integration is claimed for this wiring.
