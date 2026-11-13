# Brisk test-only backend foundation

## Current permission decisions from Tom

These decisions were confirmed in the main Brisk build chat after reviewing the two 30 October backend PDFs. They override conflicting recommendations in those PDFs and the historical foundation description below. This is an update to the product plan only; it does not claim that the code, database or deployed app has been changed.

- **Brief always visible, 13 November 2026:** Tom deferred the Make private option. Every active project Client can see the current Brief, regardless of who started it; there is no Staff privacy toggle. “Public” means the permitted project audience, never anonymous internet access. The local mock ignores older private flags. Local migration 009 supersedes 008 privacy, disables the privacy command and preserves earlier private revision history and internal Studio comments. No hosted database change is authorised. Save, Send and approval remain separate.
- **Studio Staff can see all financial information in their own Studio for now**, including project budgets, freelancer costs and profit. The Studio's own subscription and billing settings remain Admin-only. Those settings concern paying for Brisk, not project finances. Tom may change this rule later; narrower financial access is not part of the current plan.
- **Studio Staff can invite staff, freelancers and clients.** Invitations are not restricted to Admins or to freelancer/client project invitations. Admin and Staff otherwise share non-billing permissions within their own Studio.
- **Client team members can approve videos**, just like Client Owners, on projects and released versions they are allowed to access. Approval still belongs to the exact version approved; a replacement video does not inherit it.
- Tom's direction is that Client Owners and ordinary client team members otherwise share non-financial permissions within their permitted company/projects. **Which client financial information or billing settings remain Owner-only is still unanswered.** The Studio Staff decision above does not answer that separate question.
- These changes do not give anyone access to another Studio or another client's projects, expose private Studio comments to clients, or widen freelancer access. Invited people receive access appropriate to their role and company/project. Script/video release remains a deliberate Studio action; the Brief is always visible to active project Clients.

### Work needed before these rules are implemented

1. Compare the existing screens, invitation commands, membership rules and tests with these decisions. The historical implementation below still reserves elevated Studio membership changes for Admins and cannot invite Studio Staff through project invitations; do not present that restriction as the newly approved product rule.
2. Plan Staff invitations and shared non-billing administration while preserving the Admin-only subscription/billing rule. Resolve how assigning Admin status is protected before implementing that action, because it grants billing access. Keep protection against removing the last Admin.
3. Check that Staff can see project finances but cannot open or change Studio subscription/billing settings, including through direct requests. Check Staff invitations, both client levels' video approvals, and continued separation between Studios and clients.
4. Confirm the remaining client-finance question before changing that part. Implement and test only in an authorised local/test scope; this document does not authorise hosted permission changes, migrations or deployment.

The remaining sections record the earlier foundation and its verification. Their role restrictions describe that implementation, not a reversal of the decisions above.

## Current architecture and implementation

The authoritative working source is now this repository. The reviewed shared-Brief and HTTP candidate has been consolidated without replacing the original design documents or unrelated work. Tom approved saving this complete working state as a local checkpoint on `codex/backend-foundation`, without pushing. See [setup and checks](../README.md) and [current checkpoint](cloud-continuation-handoff.md).

| Part | What exists now | Limit |
| --- | --- | --- |
| Ordinary product screens | Next.js/React prototype, typed mock data and browser state | No claim of shared database persistence |
| `/test-connection` | Synthetic project creation and shared-Brief UI using shared commands | Local browser wiring uses HTTP for create/load/save; Auth, access/setup reads and Send/approval retain their scoped SDK path |
| `/api/test/projects` and `/api/test/projects/{projectId}/brief` | TypeScript HTTP routes for create, load and save | Browser wiring verified locally with synthetic replies; hosted activation and acceptance remain outstanding |
| `src/backend/` | Input validation, verified-user sessions, access checks, revision checks and safe retry handling | Fixed synthetic Studio/Client scope, not general onboarding |
| `supabase/migrations/` | Nine ordered migrations, constraints, row access rules, audited commands and immutable revisions | Hosted evidence covers 001–006 only; 007, 008 and 009 remain local |
| Local tests | Vitest plus disposable PostgreSQL and simultaneous-save tests | Hosted Auth and provider behaviour require separate acceptance checks |

The intended boundary is one modular TypeScript backend: a signed-in caller sends a business command; shared checks validate it; a database transaction checks current membership and ownership, saves the change and audit record together. The new HTTP routes preserve the caller's identity and use the same restricted database operations. There is no service-role bypass for ordinary users and no direct table-write API. Future AI should use these same approved operations, not unrestricted database or provider access.

Reads and writes recheck access. Saving requires the project revision and exact Brief revision the editor read. Repeating an uncertain request preserves the same request key and contents; a stale save requires the user to reconcile their text with the newer version. Temporary access-verification failure hides and preserves the in-memory draft; confirmed sign-out, identity change or revoked access clears it. No other account may see that draft. See the [HTTP contract](test-http-api.md) for exact paths, errors and configuration.

### Shared Brief and private comments

Clients with active project access can read/save the current Brief regardless of who started it. Make private is deferred. Assigned active Freelancers retain preparation access without Send or approval powers. Earlier private revision history and internal notes stay protected. The [current Brief contract](shared-working-brief.md#current-decision-always-visible---13-november-2026) describes local migration 009, its legacy-field review guard and the required hosted rollout approval. Historical migrations and reviewed archives are preserved.

Save creates an immutable revision. Sharing copies a link within existing project access; it is not required to make the Brief visible. Send hands the current saved revision to the other side. Approval identifies the exact Studio-sent revision. These are separate actions; Save never sends, shares or approves. Sending the same revision safely reuses the appropriate active release without duplicating the Brief. Script/video releases remain manual. Internal Brief comments stay Staff-private; client-facing responses must never include private comment bodies or related attachments/counts. The broader privacy requirement also applies to future search, notifications, exports and AI.

The prototype's fuller invitation screens and client-created-video flows remain design references. The current test slice shares only with existing active project clients, sends no email and creates projects as Studio Admin/Staff only. The new Staff invitation decisions above still need implementation; do not remove these differences by silently expanding a migration.

### Media and other product decisions

- Shade is the chosen direction for remote editing and editing originals. Editors should receive only their permitted project location. Safe upload, assigned-root access, revocation and independent original backup still need a controlled proof.
- Mux is the chosen direction for in-app playback. Playback is separate from original-file storage and approval history. Shade-to-Mux ingest is a proposed integration, not a verified built-in connection.
- The PDFs propose private R2 storage for WIP/master originals, Resend for email (SendGrid remains an alternative), and a Postgres job queue with one worker. These services and implementation work are not approved merely by appearing in the proposal.
- Keep the adaptable production flow, optional Storyboard, Edit/Animation, pinned Media and approved desktop design. The narrow test template excludes deadline editing; this does not remove deadlines from the product plan.
- No permanent deletion or automatic Bubble import is approved. Learn business requirements from ChopChop without copying its database design. Resolve retention/recovery targets and Client financial visibility before implementing the affected work.

### Original sources and decision precedence

The supplied [backend decision brief](References/Brisk_backend_decision_brief.pdf) and [database architecture review](References/Brisk_database_architecture_review.pdf) are retained here unchanged. Both are dated 30 October 2026 and labelled proposals. The database review expressly replaces the brief's three-role model with five access levels. The later decisions from Tom at the top of this document take precedence, including both Client levels approving and Staff financial/invitation access.

The brief supports the shared TypeScript business API; its wording is not evidence that Jon approved individual HTTP paths, bearer-token choices or response fields. Those are documented implementation choices. The referenced `Brisk_backend_technical_appendix.pdf` is not supplied in this checkout. Notion/Bubble evidence is not currently available through this chat's tools; do not pretend those sources were rechecked. Targeted source review can inform later slices without blocking the completed local foundation.

## Historical foundation review

The sections below preserve the earlier local implementation and review evidence. In particular, Admin-only membership management and Owner-only company administration describe older code, not the updated product decision. Earlier offline-only statements are historical; use the checkpoint for the latest reported hosted state. Neither old test results nor coordinator-supplied hosted observations are fresh production verification.

## Static review corrections

The 30 October foundation review found and corrected five test-foundation defects before any hosted rollout:

- Studio and Client-company RLS policies now qualify the outer table identifiers in correlated membership/project subqueries. Regression coverage proves Client Owner, Client User and assigned Freelancer access to their own Studio/company while retaining other-tenant denial.
- Elevated Studio membership changes now take a Studio-scoped transaction advisory lock before rechecking the caller's Admin access and the last-active-Admin invariant. A deterministic two-session regression holds one demotion transaction open while the second attempts to demote the remaining Admin, which must fail and leave one Admin.
- The authenticated subject helper resolves the legacy individual claim setting and the standard JSON `request.jwt.claims.sub` setting used by current PostgREST/Supabase. Claims-only and missing-identity cases are covered. See the [PostgREST transaction settings](https://postgrest.org/en/stable/references/transactions.html#request-headers-cookies-and-jwt-claims) and [Supabase Auth `uid()` migration](https://github.com/supabase/auth/blob/master/migrations/20220224000811_update_auth_functions.up.sql).
- Every `psql` process in the disposable runner now enables `ON_ERROR_STOP`, so a failed bootstrap, migration or test statement makes the runner fail. This was separately checked with a temporary invalid migration copy and no invalid SQL remains in the repository.
- Client Owners can invite or revoke Client Users only within projects the Owner is explicitly permitted to access. Company ownership alone does not reveal or grant administration over every company project.

A subsequent independent review produced five further offline corrections:

- Brief and Script validators now return a strict boolean and fail closed for missing top-level keys, missing nested members, wrong types, unsupported schema versions and malformed numeric values. Both public APIs and table constraints cover the malformed-content cases.
- Every update command requiring an aggregate revision rejects a missing expected revision. Project creation checks this before claiming an operation, and regression coverage proves a rejected NULL revision leaves no project, audit or operation row.
- A cached idempotent result is returned only after current command scope is re-authorised. Revoked project actors, demoted Studio Staff and changed verified invitation identities cannot retrieve mutation-command receipts. This is an authorization policy for command responses—not a claim that the earlier receipt replay repeated a mutation or created a privilege-escalation write. A separately permissioned historical-receipt API could be reviewed later if required.
- Comment reads and writes are target-aware. Client-shared Staff comments require an active release; Clients may comment only on targets they can currently read, including their own authored content where the revision policy permits it. Release revocation immediately hides target comments from Clients.
- Project grants reference the stable base-membership identity, tenant and user rather than mutable access level. Authorized Freelancer promotion/demotion no longer breaks the FK; the existing assignment regains effect on demotion, and later revocation retains the historical grant row.
- PostgreSQL grants new functions global `PUBLIC EXECUTE` unless it is explicitly revoked; schema-scoped default privilege changes do not remove that global default. Each migration boundary now revokes every `brisk_private` function from PUBLIC, anon, authenticated and service_role, then grants authenticated only the eight read-only predicates referenced by RLS. Catalog-driven tests inventory every private function and direct negative calls cover cross-tenant row-returning and mutating helpers. See [PostgreSQL 16 `ALTER DEFAULT PRIVILEGES`](https://www.postgresql.org/docs/16/sql-alterdefaultprivileges.html).

## Historical implemented access model

The database uses five access levels:

| Database access level | Prototype label | Compatibility group | Foundation scope |
| --- | --- | --- | --- |
| `studio_admin` | Studio Admin | Studio Staff | All Studio projects and costs; Studio administration and elevated Studio role assignment |
| `studio_staff` | Studio Staff | Studio Staff | All Studio projects and costs; project creation, invitations and manual Client releases |
| `studio_freelancer` | Studio Freelancer | Studio Freelancer | Assigned projects and the freelancer's own commercial scope |
| `client_owner` | Client Owner | Customer | Invited projects, permitted approvals, own company details, billing details and Client User access |
| `client_user` | Client Teammate in the current prototype UI | Customer | Invited projects and permitted approvals |

`client_user` is the canonical backend term. Renaming the current prototype label is a separate terminology change and does not change permissions. Job titles are not stored as access grants.

Studio Admin is the only access level that can assign or change elevated Studio membership. The last active Studio Admin cannot be demoted. Project invitations cannot create Studio Admin or Studio Staff access and cannot change an existing base access level.

## Relational and authorisation design

- Supabase Auth users are mirrored into `brisk.profiles` by an `auth.users` insert trigger. Database authorisation uses the authenticated JWT subject, not a client-supplied user identifier.
- Studio and Client memberships are separate from project memberships. Studio Admin and Studio Staff see all projects in their Studio. Freelancers and Clients require an active project membership and an active matching base membership.
- Project and Client foreign keys include the Studio boundary so a project cannot be attached to a Client from another Studio.
- Authenticated application roles receive `SELECT` plus the bounded `brisk_api` functions. They receive no direct insert, update or delete grants on foundation tables.
- Row-level security applies to every application table. Clients cannot read Studio-internal comments, project costs, unreleased Staff revisions or unreleased Staff media versions. Freelancers can read only their assigned projects and their own project costs.
- State changes use transaction-scoped `security definer` functions with a fixed search path. Each successful state-changing operation writes an audit event in the same transaction.
- Audit events and Brief, Script and media revision/version rows are immutable. Update and delete triggers also reject changes made by the table owner.
- Project access revocation takes effect in the access helper used by policies and functions. It does not delete historical audit or approval records.

## Release and approval invariants

Brief revisions, Script revisions and media versions are append-only. Each releasable item has a typed approval target containing exactly one revision or version foreign key.

Only authorised Studio Admin or Studio Staff users can manually release or revoke a release. Client Owner and Client User approvals reference both the release and the exact target through a composite foreign key. A later revision or version receives a different target and cannot inherit an earlier approval.

The foundation deliberately does not include an automatic "latest revision" release path. A database insert into the release or approval tables is unavailable to the authenticated application role.

## Offline command and content contracts

- Every authenticated state-changing foundation command requires an idempotency key. The operation scope is the authenticated actor, Studio (where one exists), operation kind and key. A retry with the same canonical payload replays the stored JSON result; reuse with different input is rejected. The operation row, business mutation and audit record commit in one transaction.
- Studio, Client-company and project aggregates carry monotonic revisions. Commands require the caller's expected revision, lock the aggregate row and reject stale writes. Project creation has deterministic concurrent coverage proving two identical simultaneous commands produce one project, one audit event and one completed operation result.
- Invitations persist only a SHA-256 token digest, never expose that digest to authenticated sessions, expire after seven days, and support audited cancellation. Acceptance locks the invitation, requires it to remain pending and unexpired, and binds it transactionally to the authenticated Auth user whose verified email exactly matches the invitation. Tests use synthetic tokens and a minimal Auth stub; random-token generation, email delivery and hosted Auth verification are deliberately outside this checkpoint.
- Brief and Script revisions store `schema_version`. Version 1 validation follows the current repository's `BriefDraft` field map and Script row structure; unsupported versions, missing Brief fields and invalid Script element types are rejected. A new product shape requires a reviewed schema version rather than silently accepting arbitrary JSON.
- Each project grant binds to exactly one matching active Studio Freelancer membership or Client membership. Composite foreign keys and binding triggers reject wrong-tenant, wrong-company and wrong-membership tuples instead of silently rewriting caller-supplied scope.
- Each implemented comment targets exactly one immutable Brief revision, Script revision or media version. Composite `(target_id, project_id)` foreign keys reject cross-project targets. The audience policy remains `studio_internal` or `client_shared`; no unreviewed stage-comment target was invented.

## Local verification

Run the isolated backend suite from the repository root:

```bash
./scripts/test-backend-foundation.sh
```

The script starts an unexposed `postgres:16-alpine` container using local trust authentication, applies `supabase/tests/bootstrap.sql`, applies every ordered migration, runs the synthetic adversarial and concurrent-session suites, then removes the container. It creates no account, service credential, persistent database volume or remote resource. Every `psql` process uses fail-fast error handling.

The suite covers:

- cross-Studio read and write isolation;
- forbidden Studio role escalation and last-Admin protection;
- deterministic concurrent last-Admin demotion protection;
- invitation ownership and Client Owner versus Client User administration;
- scoped Studio/Client-company reads and other-tenant denial for Owner, User and Freelancer;
- standard JSON JWT subject resolution, legacy compatibility and missing identity;
- direct-write bypass attempts;
- Client exclusion from internal comments, costs and unreleased work;
- freelancer project and commercial scope;
- mandatory audit categories and audit immutability;
- manual release and release revocation;
- exact Brief, Script and media approval targets with no inherited approval;
- revision immutability; and
- immediate project access revocation.
- token-digest confidentiality, wrong-token rejection, verified-email binding, expiry and cancellation;
- idempotency replay, payload mismatch conflicts, stale revisions and concurrent duplicate project creation;
- repository-derived Brief/Script schema validation;
- exact membership/composite tenant binding, including wrong-membership and wrong-tenant direct attacks; and
- exact same-project comment targets.
- strict fail-closed content validation through APIs and table constraints;
- missing expected-revision atomic failure with no project, audit or operation residue;
- current-scope authorization for cached command receipts after revocation, role change and verified-identity change;
- unreleased, released and revoked comment-target visibility; and
- existing-grant Freelancer promotion, demotion and revocation history.
- complete private-function grant inventory, including zero executable helpers for PUBLIC/anon/service_role, an eight-predicate authenticated whitelist, and denied cross-tenant direct private-helper reads/writes.

## Deferred integration and review gate

Before this migration is applied anywhere outside a disposable local database:

1. Review the schema, RLS policies, grants, security-definer functions and synthetic tests independently.
2. Confirm the target is a genuinely isolated Supabase test project with test-only users and no production storage or credentials.
3. Validate the migration against that test project's actual Supabase Auth schema and migration role.
4. Add environment-specific rollback and backup procedures without weakening the append-only audit and revision guarantees.

The local `auth.users` table in `supabase/tests/bootstrap.sql` is a deliberately minimal compatibility stub. It validates the profile trigger and JWT-setting behaviour used by this migration, but it does not reproduce or validate the complete hosted Supabase Auth service, schemas, hooks or migration-role behaviour.

This checkpoint does not implement cryptographically secure token generation, email delivery, hosted Auth/provider callbacks, provider outbox/jobs, UI wiring or the two-account browser-refresh gate. Those remain explicit later integration and review work, not implied capabilities of this offline foundation. The Auth stub proves the database-side verified-email contract only; the exact hosted Supabase `auth.users` compatibility and migration-role permissions remain unverified until an isolated test project is authorised.

Shade and Mux are intentionally absent. A later, separately authorised proof must keep Shade access restricted and revocable and keep every Mux playback private. That proof must not reuse production footage or credentials. Real Clients, confidential content and production footage remain blocked pending an independent security review.
