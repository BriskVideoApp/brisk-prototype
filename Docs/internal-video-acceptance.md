# ChopChop internal video acceptance

The first milestone is one Studio project from Brief through an internal cut
review. Client onboarding, invitations, email and Client releases are deferred.
The existing protected synthetic preview is the acceptance environment. The
hosted Brief acceptance and prior AI test receipts are recorded separately.

## Studio project chat

The local change adds one plain-text conversation per synthetic project inside
`/test-connection`. It reuses the connected workspace section, Button and
Textarea. Admin and Staff can send, then refresh to see the latest 50 messages.
These roles have access to projects in their Studio. For the first pass,
Freelancers and Clients are outside the conversation, including an assigned
Freelancer. Assignment-based chat can follow if ChopChop needs it.

`202611230016_internal_project_chat.sql` adds a private RLS table, one private
scope check and two caller-scoped RPCs in the existing test API schema. The
scope check verifies the active Studio membership, project and test company in
the same transaction. Send preserves its request ID for an explicit retry.
The audit records actor, project and message ID. The body stays in the private
message table. Chat leaves Brief revisions, Client permissions and AI inputs
untouched.

The existing ordinary Chat page remains the mock prototype. The new section
ships behind the deployment-scoped `BRISK_TEST_INTERNAL_CHAT=enabled` flag for
the protected Preview branch only. The test route retains its existing origin,
Supabase project and authentication checks.

For hosted acceptance, first restore the existing Supabase management binding.
Check the exact migration against the isolated `ujfxeoyfpobxvvhdxqnu` project.
Verify the existing canonical preview and rollback target, and apply only the
reviewed chat slice. Migration 015 belongs to the separate AI evaluation.
Publish the reviewed preview with the chat flag scoped to that deployment.

Open one synthetic project using separate Studio Admin and Staff sessions.
Send one note as the Admin. Refresh as Staff, check the exact message and
author, reply once, then refresh as Admin. Open another synthetic project and
check its conversation is separate. In an existing synthetic Client or
Freelancer session, the chat section should be absent. Verify the saved Brief
is unchanged. If the UI needs rolling back, restore the previous protected
preview. If database chat must also be disabled, revoke EXECUTE on the two new
chat RPCs from authenticated. Preserve the message table and audit records.

## Private playback and Studio review

Use the existing **ChopChop → Development** Mux environment. The first proof
uses the prepared eight-second synthetic MP4. Create one Mux Video test asset
with `test: true`, `playback_policies: ["signed"]` and a static rendition such
as `static_renditions: [{"resolution":"highest"}]`. Confirm the asset and its
static rendition are ready and use the exact returned MP4 filename. Mux's
published SDK describes test assets as watermarked, limited to ten seconds and
deleted after 24 hours. Confirm current terms and rendition availability before
uploading. The test window should fit the asset's lifetime.

Use the Development Video API access token for ingest if the dashboard does
not expose these settings. Store the Development playback signing key directly
in Vercel as Sensitive `BRISK_TEST_MUX_PRIVATE_KEY`, with its key ID at
`BRISK_TEST_MUX_SIGNING_KEY_ID`. Both bindings are scoped to Preview branch
`codex/backend-foundation`. The Brisk playback server uses only the signing
credentials. It signs an RS256 video token for ten minutes after checking the
signed-in Studio identity and exact cut in Supabase. Mux playback URLs remain in
the page's memory.

The local review slice is disabled by default. Unapplied migration 017 adds a
private note table and three narrowly scoped test commands. The hosted proof
needs one separately reviewed synthetic media version under `dogs`. Bind its
immutable storage reference to the exact signed playback ID and rendition as
`synthetic:mux-review-cut-v1:<playback-id>:<rendition>`. Notes retain their
millisecond timecode and exact cut ID. The existing Brief, project chat and
approval flows are separate.

After the exact asset and secure bindings are verified, review the migration,
one fixture row pair and preview scope before hosted changes. Keep the current
chat preview as rollback and enable `BRISK_TEST_INTERNAL_REVIEW` only on the
approved protected test deployment. Studio Admin opens **Studio cut review**,
plays and seeks the clip, saves one timestamped note, then reopens and uses its
timecode to seek to the same point. Verify one note, one audit record and the
unchanged Brief. Leave the note and audit intact on rollback.

Access and any provider resource or spend need a concrete test target before
rollout. Shade access to editing originals is a separate step when an editor
needs it. Real ChopChop footage needs a dedicated internal workspace before use.

## One-workspace internal pilot prepared in Cloud

The isolated `/internal-review` entry opens the configured project after
Studio sign-in. Draft migration 018 adds one private selection for the project,
immutable media version and duration in milliseconds. The selected version
uses `internal:mux-review-cut-v1:<playback-id>:<rendition>`. Changing the
selection opens the new cut on the next sign-in. Notes stay with their original
cut, while chat stays with the project.

The route is disabled by default. A later reviewed rollout would use the exact
protected HTTPS origin with `BRISK_INTERNAL_REVIEW_ENABLED`,
`BRISK_INTERNAL_REVIEW_ORIGIN` and `BRISK_INTERNAL_SUPABASE_PUBLISHABLE_KEY`.
The server playback handler has separate signing bindings for the Mux
**Brisk Internal** environment. Confirm an eligible business host and review the
synthetic retirement and recovery plan before activating the existing Supabase
project for internal use.

### Cutover preparation

The pilot targets the existing Sydney Supabase project `brisk-foundation-test`
(`ujfxeoyfpobxvvhdxqnu`). Keep `brisk1/brisk-prototype` on its current Hobby
plan while preparing the cutover. Confirm that the intended internal use fits
the hosting terms before scheduling the rollout.

The read-only inventory on 24 November found two Auth accounts, one active
Studio Admin, one active Client Owner, one active project grant and no pending
invitations. The four test projects are `chopc001` through `chopc004`. The
database contains one Studio chat message and one cut note. The latest applied
migration is `202611230017`.

Dot verified a completed, restorable physical backup for
`brisk-foundation-test` (Brisk Pro, `main`) at **24 November 2026 05:09:58 AEDT**
(23 November 18:09:58 UTC). The dashboard lists database contents and Storage
metadata as covered. Storage API object bytes are excluded, so deleted media
objects cannot be recovered from this backup. The restore itself has not been
exercised. Recheck the recovery point and intended restore owner before
cutover. [Supabase Backups dashboard](https://supabase.com/dashboard/project/ujfxeoyfpobxvvhdxqnu/database/backups/scheduled)

For the separately approved cutover:

1. Record the recovery point, restore owner, active preview and exact fixture
   scope. Pause the old synthetic entry before replacing its access.
2. Establish a named internal Studio Admin and verify their access before
   retiring the final synthetic Admin. Disable synthetic sign-ins, revoke their
   sessions and grants, and archive the test projects while retaining audit
   history. Confirm the account and project list before applying this step.
3. Apply reviewed migration 018 and select one internal project and cut.
   Verify the protected entry and Studio membership with synthetic material
   before the first signed clip from Mux `bf32mm`.

If a post-cutover check fails, disable internal review and keep the old synthetic
entry closed. Review the effects of restoring the recovery point before any
restore, since it can discard later writes and revive synthetic access.

### Prepared Preview source

Tom selected the existing Vercel Hobby plan. The private pilot source is
staged locally against protected Preview `dpl_EG2a2Yws8dMyKJSxRPELFHken8p3`.
The stage includes the internal review route and its regression checks. The
separate AI status trial is outside this package. Deployment settings are
pending the cutover, with internal review disabled by default.

The exact source inventory and the separately staged migration 018 are in
`/workspace/shared/brisk-internal-pilot-stage-20261124/`. Before activation,
record the named Studio Admin and Staff reviewer and confirm approval for
the same-project database changes, synthetic retirement and protected
Preview cutover.

Vercel Authentication supports one external signed-in reviewer on Hobby via
**Deployment Protection → Access requests**, if the account's slot is unused.
Check that slot for the named Staff reviewer. Use Vercel Authentication and the
separate Brisk Studio sign-in for the hosted dummy check.
[Vercel Authentication](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication#access-requests)

### Admin-only disabled Preview

The Studio Admin can complete the first review in two fresh sessions. A Staff
reviewer can be added later if needed. The isolated build and local disabled
route checks passed. Vercel reports `dpl_GH4pcjBmGnGAYa9x62i5V8WiKSNC` READY with
internal review disabled and all existing aliases preserved. The unique host
was unreachable directly from managed Cloud. Dot then opened it in Tom's
existing signed-in Vercel browser and verified **Internal review unavailable**.
There was no Brisk sign-in, upload, chat or playback control. A read-only
Vercel metadata check confirmed the exact hostname, READY status and the
existing synthetic alias still pointing to `dpl_EG2a2Yws8dMyKJSxRPELFHken8p3`.
[Disabled Preview](https://brisk-prototype-etqh7qgx4-brisk1.vercel.app/internal-review)

Read-only Supabase verification still shows migration 017, two Auth accounts,
one synthetic cut note and one chat message. The disabled Preview does not
activate migration 018, select a cut or change sign-in access.

The next hosted proof uses the existing synthetic Studio Admin and one
disposable signed dummy cut in Mux `bf32mm`. Review the exact migration 018,
fixture selection, signing setup and temporary Preview enablement separately
before applying them. Keep real footage and account retirement for the later
internal cutover.

### Hosted dummy review preflight

The exact 018 hash is
`3b3f670c4e3945c13fea7573413db471dac75e4cbc8d54fad630ef6d4fb0423b`.
The existing Supabase backend is at 017 and has one active synthetic Studio
Admin. The disposable project `chopc004`
(`eee04cc3-a07f-4404-8cc0-55b3528c5050`) is at revision 2 and has zero media
versions, notes, chat messages and client releases. Keep that Brief revision
and the other test projects intact.

The local asset `brisk-internal-dummy-9p5s.mp4` is a 9.500-second,
640×360 H.264 test pattern at 24 fps. Its SHA-256 is
`5303dfa9d78eeedb9b4a302022a4b9ecf1cf886a20349d8278bcd8f7fa0f0353`.
Target one Mux test-mode asset in `bf32mm`, signed playback and one ready
static rendition. The published Mux Node SDK 15.5.0 describes `test: true`
as free, limited to ten seconds and deleted after 24 hours.
[Mux Node SDK](https://www.npmjs.com/package/@mux/mux-node/v/15.5.0)

The disabled Vercel Preview is the fallback. Vercel environment changes only
take effect on a new deployment. An enabled rehearsal needs a separate
protected Preview URL, configured as the exact app origin, plus a secure
server-only binding for the signing key from `bf32mm`. Confirm that destination
before creating the asset, applying 018 or enabling any route.
[Vercel environment variables](https://vercel.com/docs/environment-variables)

For the browser check, the Admin plays the dummy cut and saves one note near
0:08.625. In a fresh session, the same Admin opens the same cut and clicks
the saved timecode. Confirm that exactly one note and its audit persist and
that project revision and release count do not change. Close the rehearsal
by clearing only its matched single pilot selection and taking the temporary
enabled Preview out of use. Keep the original disabled Preview and canonical
synthetic alias. No hosted setup has been applied as of this preflight.

### Dedicated staging environment

Vercel reports one custom environment slot on `brisk1/brisk-prototype`.
The team billing endpoint returned HTTP 403 to the scoped management client.
Using the available slot, Vercel created `brisk-internal-staging`
(`env_PdIiDyiLP7rqpyysCjOCZzVIkszF`) with no branch tracking, domains or imported
environment variables. Both the canonical synthetic Preview and the disabled
fallback are still in place. Database migration 018 remains unapplied.
Confirm the team plan and remaining included build usage in Billing before
the activation build. Keep the signing key ID and private key confined to this
custom environment using the secure dashboard entry.
[Staging settings](https://vercel.com/brisk1/brisk-prototype/settings/environments)

Dot confirmed Pro Trial through 8 December 2026, with US$0.00 of US$20.00
included credit used and a US$20.00 upcoming invoice. The Secret form accepted
only `brisk-internal-staging` selected. No value was entered. Managed Cloud
has no Mux Video upload binding or Mux egress, and this chat cannot control
the shared desktop. Use the signed-in Mux dashboard in `bf32mm` for the single
free test upload. Keep the signing dialog and direct Vercel Secret entry under
private operator control. Report the saved names, scope and asset metadata.
