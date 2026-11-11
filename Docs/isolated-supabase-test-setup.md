# Isolated Supabase test setup - approval proposal only

Current status: resource creation, six reviewed migrations, restricted API exposure, operator-created synthetic accounts and the explicitly approved Studio/Client/template bootstrap are complete. See [hosted synthetic bootstrap](hosted-synthetic-bootstrap.md). The proposals below remain the integration approval checklist, not a claim that preview configuration, real-session testing or migration-history reconciliation is complete.

10 November 2026. Tom created the standalone Free test project in the Brisk organisation, Sydney region, and confirmed control of the account and recovery. He subsequently approved and manually installed the six version10 migrations after the plugin's confirmation loop blocked direct application. Read-only plugin verification confirms the installation. See [hosted migration status](hosted-test-migration-status.md). The agent has not created credentials or changed hosted Auth/API configuration. Migration-history reconciliation remains outstanding; the configuration, account and integration steps below remain proposals.

## Proposed target

Use a **new standalone test project**, proposed name `brisk-foundation-test`, in Tom's approved Supabase organisation. Do not link to, branch from, clone, inspect or reuse production resources. Proposed region: Sydney (`ap-southeast-2`), which Supabase lists as available. Confirm the organisation, region and plan/spending limit before creating the project. [Supabase regions](https://supabase.com/docs/guides/platform/regions)

Selected target: `brisk-foundation-test`, project reference `ujfxeoyfpobxvvhdxqnu`, in organisation Brisk, region Sydney (`ap-southeast-2`), Free plan, standard Postgres. The dashboard URL and project URL identify this reference. Confirm the exact reference again before any hosted write. Private preview origin and database endpoint remain unassigned; no cloud Supabase secrets/runtime variables or network access have been configured.

Tom's read-only SQL screenshot records PostgreSQL **17.11**, SQL Editor role **postgres**, pgcrypto in **extensions**, no existing `brisk`, `brisk_api`, `brisk_private` or `brisk_test_api` schemas, **0 Auth users** and **0 storage buckets**. These observations establish only those checks, not a general proof of an empty database or migration-role compatibility. Current Data API exposure still includes `public`/`graphql_public`; automatic table exposure is off. Leave that unchanged until the restricted custom schema exists and the exact configuration change is approved.

The extension layout exposed a compatibility defect in migration002. The offline correction uses qualified PostgreSQL built-in SHA-256 over UTF-8 bytes for invitation and operation hashes, without moving the hosted extension or broadening search paths. The former Library v9 package is superseded and must not be applied. The next read-only preflight checks the real Auth column types and the SQL Editor role's necessary privileges; actual hosted Auth, trigger execution and gateway behaviour remain unverified.

Primary dataset: one synthetic Studio, one synthetic Client, one versioned live-action Brief template, one first project, 60-second video default and an explicitly empty default team. Additional synthetic identities/Studio/Client are solely denial-test fixtures. No billing details beyond synthetic placeholders, files, footage, storage buckets, email deliveries, external providers, Shade or Mux.

## Separate approvals required

| Gate | Exact approval requested | Still prohibited |
| --- | --- | --- |
| A. Isolated resource and test credentials | Confirm organisation, project name, Sydney or chosen region, cost limit and who creates the test project. Authorise synthetic Auth accounts/test passwords and the strictly test-only database/bootstrap credentials needed below. | Production resources, real users, production secrets, organisation-role changes, key rotation on existing services. |
| B. Test configuration | Approve the exact new project's password Auth/test-account approach, `brisk_test_api`-only API exposure, exact private preview origin, required cloud outbound host allowlist and secret/runtime-variable entries. Review the before/after list before applying. | Broad host wildcards, exposing internal schemas, disabling TLS/JWT checks, making service credentials public, altering existing production settings. |
| C. Hosted migrations and fixture bootstrap | After A/B and a read-only target preflight, approve the six reviewed migration files by checksum for the **recorded test project reference only**, followed by the reviewed synthetic fixture bootstrap. | `supabase/tests/bootstrap.sql`, test harness DDL, local trust authentication, production migrations, Git pushes, automatic deployment. |
| D. First connected verification | Approve connecting only this test resource to the bounded existing UI/session transport and running independent browser/accounts against synthetic data. Any new Auth SDK dependency must be named/version-pinned and separately accepted under repository rules. | Deadline editing, new UI design, general frontend cleanup, invitation email providers, real Clients/content, Shade or Mux. |

These are proposals, not an instruction to grant credentials in chat. Tom can choose to perform project/account setup and migrations himself instead of authorising agent-held privileged credentials.

## Credentials and runtime values

- Browser-safe configuration: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, from this new test project only. These identify the application/project; they do not substitute for a signed-in user's JWT. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)
- Privileged migration connection: a dedicated test-project connection string/password in the approved secret store, used only for migration/preflight/bootstrap. Never put it in a `NEXT_PUBLIC_` value, source file, Library bundle or browser. Prefer an operator-run migration if that avoids giving the task a database secret.
- Optional one-time Auth bootstrap key: a test-project server secret/Admin API credential, only if Tom authorises agent-run account creation. Do not load it into the app runtime; remove its runtime attachment after provisioning, under the approved credential-handling procedure. Operator-created accounts avoid this requirement.
- Synthetic account passwords: unique test-only credentials generated only after A, held in approved test-secret storage, never logged or put in fixtures. SQL fixture UUIDs are not login credentials and must not be copied as if they were real Auth users.
- Network proposal: allow only the actual project API hostname and, if agent-run migrations are chosen, its actual approved TLS database/pooler endpoint. Verify the environment supports that connection path. No guessed hostnames, broad `*.supabase.co` access, proxy bypass, raw TCP workaround or execution-setting changes without approval.

## Auth configuration proposal

Use password-based Auth with pre-provisioned synthetic accounts for this first proof. No OAuth, SMS, anonymous sign-ins, invitation email or SMTP integration. Keep public self-signup disabled in this new test project; provision the named fixtures administratively. Do not weaken email-change confirmation, JWT verification or other default security controls.

Proposed users are `admin-a`, `staff-a`, `freelancer-a`, `owner-a`, `user-a`, `other-client-owner`, `admin-b`, `pending-member` and `revoked-member`, each under reserved `example.test`. Record the Auth-generated UUIDs when they exist. For the no-email proof, explicitly approve administrative confirmation of synthetic addresses. Supabase's server-only create-user operation supports this. This tests verified-state binding, **not real mailbox ownership or email delivery**. Include a separately unconfirmed fixture when testing invitation rejection. [Supabase createUser](https://supabase.com/docs/reference/javascript/auth-admin-createuser)

Use only the exact private cloud-preview origin for site/redirect configuration; do not invent its current URL or add wildcard redirects. Review session expiry, refresh and sign-out using actual Auth tokens. Membership status is separate from successful sign-in: `read_session_access` must be checked, and every RPC retains backend authorisation. Revocation must deny access even while a JWT remains unexpired.

## API exposure - mandatory restriction

Set the new project's exposed Data API schemas to **`brisk_test_api` only**. Keep `brisk`, `brisk_api`, `brisk_private` and `auth` unexposed. Do not copy the generic documentation's broad `GRANT ALL` examples: the reviewed migrations already grant the narrow required access. Custom schemas require explicit API exposure in addition to PostgreSQL privileges. [Supabase custom schemas](https://supabase.com/docs/guides/api/using-custom-schemas)

The only callable first-slice RPCs are:

1. `read_session_access()`
2. `read_creation_context(studio)`
3. `save_studio_brief_template(studio, template, expectedStudioRevision, key)` - Admin only
4. `create_project_from_template(studio, client, templateRevision, name, expectedStudioRevision, key)` - Admin/Staff
5. `read_project_initial_snapshot(project)` - Studio Staff scope, not Client template disclosure
6. `read_brief_draft(project)` - existing project/revision visibility rules
7. `save_brief_draft(project, content, expectedProjectRevision, key)` - existing write permission, no deadlines

The broader internal API retains legacy commands for foundation compatibility. Neither the browser nor synthetic users receive direct SQL credentials. A frontend command allowlist is **not** enough to enforce this exposure boundary. No release, approval, generic Brief append, bare project creation or invitation-delivery endpoint is exposed in the first slice.

## Migration plan after approval

First record: test project reference/URL, organisation, region, server version, current database/migration role, empty application schemas, absence of live users/data/storage and available backup/reset procedure. Verify the real `auth.users` schema/profile trigger assumptions and migration-role privileges. If the actual target differs from the approved reference or is not empty/test-only, stop.

Apply only these migrations, in order, with fatal-on-error handling:

1. `202610300001_brisk_test_foundation.sql`
2. `202610300002_offline_contracts.sql`
3. `202610300003_command_contracts.sql`
4. `202611100004_brief_integration_boundary.sql`
5. `202611100005_project_template_snapshot.sql`
6. `202611100006_restricted_test_api.sql`

The review bundle includes their exact hashes. Use a migration transaction/history mechanism appropriate to the actual test project; do not run a generic `db push` against an unverified linked target. Never apply the disposable `bootstrap.sql`: it creates stub Auth tables/roles and is not a hosted migration. Likewise, do not run the test runner against a hosted database; it owns only its disposable local container. [Supabase migration workflow](https://supabase.com/docs/guides/local-development/database-migrations)

Bootstrap the one synthetic Studio/Client/template using the confirmed synthetic Auth UUIDs and audited commands from a privileged, reviewed seed operation. Do not invent trusted user identity from browser data. Store the approved JSON fixture through `save_studio_brief_template`; do not bypass immutable revision/audit policies with direct business writes. The first project is then created via the actual signed-in Staff RPC, not seeded directly.

On a migration/fixture failure: stop, retain the exact error and verify whether the transaction rolled back before retrying. Do not weaken constraints or delete immutable audits. For a completely disposable test target, rebuild/reset only with separate approval of that exact target. Do not change/delete any other project.

## Required connected proof before accepting the slice

- Two independent browser profiles/accounts, not the prototype Test mode switcher. Sign in, verify active membership, create once, retry the same operation, save a partial logline/deliverable draft, sign out and reopen through a fresh signed-in session.
- Confirm exact source template version, 60-second live-action defaults, scripted stage ordering, no generated team invitations, empty deadline, `Not sent` Brief and immutable old snapshots after template edits.
- Verify pending/revoked users, both other-Client and other-Studio accounts cannot read or mutate forbidden data; Clients cannot read unreleased template snapshots. Verify malformed, expired and absent JWTs are denied.
- Send crafted `Accept-Profile` / `Content-Profile` headers naming `brisk_api`, `brisk`, `brisk_private`, `auth` and qualified RPC names. All internal-schema/direct-table requests must fail. Confirm generic create/append/release endpoints cannot be reached through `brisk_test_api`. Do not infer this from SQL tests alone.
- Lose a response after commit, retry the original key/payload and verify one project/snapshot/initial Brief, two creation audit events and one operation. Different payload with the same key conflicts; stale saves do not auto-rebase.
- Deadline edits, including nested deliverable dates, must be rejected by the exposed save command. No save, creation, invitation or retry may release work. Actual invitation delivery and a release UI are not connected in this slice.
- Check logout/revocation clears cached content; do not log passwords, tokens or confidential Brief content. Establish test-data retention/deletion ownership and review provider logging before any real-world use.

Independent code review has been performed; hosted Auth/API configuration and browser behaviour remain unverified. Independent security **and privacy** checks remain gates before real Clients, confidential content or footage. No Shade or Mux work begins at this checkpoint.
