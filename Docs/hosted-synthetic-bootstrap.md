# Hosted synthetic bootstrap checkpoint

10 November 2026. Tom explicitly approved the two display names, one synthetic Studio/Client/template, and the two application roles. Target: `brisk-foundation-test`, `ujfxeoyfpobxvvhdxqnu`, Sydney. No other project was written.

## Applied and verified

| Record | Value |
| --- | --- |
| Studio | ChopChop Test, `62f440e0-dc70-43c0-8692-8cb381e0540b`, revision3 |
| Client | ChopChop Internal Test, `52abad1d-26e5-443b-93b1-7cde780ed41e` |
| Admin | Studio Admin 1, `admin-a@example.test`, Auth ID `8b5e4e4b-c137-4e43-8280-3154f2af94d5` |
| Owner | Client Owner 1, `owner-a@example.test`, Auth ID `a1ff1abd-1281-4eab-ba33-2cbfec38c3c0` |
| Template | Synthetic Studio Brief, `e2f866ec-ac23-40c6-a851-1a9535b33791` |
| Immutable template revision | `45ee35c5-2473-4512-ab14-5a967ef68476`, revision1 |

Admin has exactly one active `studio_admin` membership and no Client membership. Owner has exactly one active `client_owner` membership and no Studio membership. No project grants were created. Company ownership does not grant access to all projects.

The template is the existing reviewed `supabase/tests/fixtures/first-slice-template.json`. Its defaults are live action, 60 seconds, empty default team, Brief/Script/Shoot/Edit/Masters flow and deadline editing disabled. Hosted SHA256 of PostgreSQL's `template::text` is `1eef6a03b0bee5abdb4b21df73a8d25f3c31967388d78a7f4aa6ff9c00ca55a4` (JSONB canonical representation, not the source file bytes).

Postconditions: one Studio, one Client, one template revision, seven immutable audits and four completed operation receipts. Zero projects, project invitations or client releases. Display names changed only in `brisk.profiles`; Auth emails, IDs, passwords, metadata and confirmation status were not modified. No email sent, credentials created, platform permissions changed or frontend wired.

## Execution and tests

Source: `supabase/setup/chopchop-test-bootstrap.sql`. Renderer: `node scripts/render-test-bootstrap.mjs`. Rendered SQL SHA256: `a09a5e3b283b5ed4eee86398bb278a3e694aa729d8eca3ea554f089e96e3ae1f`.

The renderer embeds the reviewed JSON fixture verbatim in meaning, without credentials or network access. The operator-only script is a data transaction, not a migration or new API. It verifies both previously observed UUID/email pairs and confirmed identities, rejects a non-empty initial business dataset, serialises bootstrap attempts, and uses the existing audited/idempotent Studio, Client and template commands. Initial Client ownership and display names are explicitly audited operator seed writes because no project/invitation exists yet. A final audit records operator provenance and explicitly states this is not real-user sign-in. A stable bootstrap receipt prevents duplicate writes and refuses replay after membership revocation. No public/private function grants were changed.

`node scripts/test-test-bootstrap.mjs` passed on a fresh disposable PostgreSQL17 container:

- Application role rejected from the operator bootstrap.
- Unconfirmed synthetic identity rejected with no business writes.
- Exact initial records, seven audits and four receipts; identical replay leaves receipts/audits/profiles unchanged.
- Template equality and production defaults, with deadline editing excluded.
- Admin creation-context access; Owner own Studio/Client read access but no template or creation context; Owner template write denied.
- Replay after revocation refuses to restore membership.
- Injected late SQL failure rolls back Studio, Client, memberships, template, both display-name changes, audits and operation receipts. Retrying the valid script with the same keys then succeeds.

The first test-run attempt failed only because the second disposable database tried to recreate cluster-global stub roles. The harness now creates these once per cluster. The complete rerun passed; SQL errors remain fatal. Both containers were removed. No synthetic Auth stubs or test failure injections were applied to the hosted project.

One hosted data-write call succeeded. Independent subsequent read-only queries verified names, defaults, counts and memberships, and SQL JSONB equality confirmed the stored template exactly matches the reviewed fixture. Hosted `SET LOCAL ROLE authenticated` checks with synthetic subject settings showed Owner sees one Studio/Client and zero templates, with denied creation context; Admin sees the saved template. These are database/RLS checks through privileged management access, NOT real signed-in Auth sessions or PostgREST/browser proofs.

Cloud execution was reverified: managed provider cloud, running/connected, Linux, `/workspace/brisk-prototype`, `codex/unified-brisk-prototype`, HEAD `264549972f400d5b9d7869d4ac1eec2035a35c69`. All six migration checksums remain identical to reviewed version10. No tracked frontend changes, commits, pushes or deployment.

Repository checks: `npx tsc --noEmit` passed and the existing `/active-videos` route returned HTTP200. An initial probe used the nonexistent `/videos` route and returned404; no code was changed for that incorrect URL. No production build or full frontend Vitest rerun was needed for this data/bootstrap-only change. The previously recorded baseline frontend failures remain separate. No visual/browser sign-off is claimed.

## Remaining gates

1. Private test sign-in/frontend transport requires the exact preview origin, browser-safe publishable configuration, approval for the exact Auth SDK dependency if added, and approved cloud outbound access to this project's API hostname. No privileged key belongs in the browser or chat. Current cloud policy has no Supabase project hostname and no runtime credentials/configuration attached.
2. Prove real Auth sign-in, active membership, first project creation, retries/stale saves, partial Brief persistence across fresh sessions, and denial cases for pending/revoked/other-tenant identities. Existing offline tests do not substitute for this connected proof.
3. Reconcile the manually applied six migrations with Supabase migration history before applying future migrations. Do not rerun the original schema installation.
4. Keep deadline editing, Shade/Mux, external emails, real Clients/content and production use excluded. Independent security and privacy review remains required before real-world use.

This checkpoint completes only the approved hosted synthetic setup, not the connected workflow.
