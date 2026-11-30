# Brisk current state and next steps

Updated 26 November 2026, Australia/Sydney. This is the main build chat's continuation record. Read [AGENTS](../AGENTS.md), [setup and checks](../README.md), then [architecture and product decisions](backend-test-foundation.md). The older transfer instructions in previous archives are historical.

## Ask Brisk across production stages · 27 November 2026

Protected Studio preview `dpl_4D9hjD8CfaFohmzyQePuoyN2955S` adds model-backed chat in Script, Storyboard, Shoot, Edit/Animation and Masters. The stage screen supplies visible, version-labelled excerpts. Visual review can use four sampled frames of the selected locally uploaded cut. The assistant offers editable proposals and source links. Replacing the current Script words requires confirmation. Timeline editing and external sending are outside this release.

The endpoint verifies the signed-in account, reserves the existing preview AI budget and settles reported usage. For hosted project IDs it checks project access and reads the shared Brief through the user's restricted database functions. Preview-only projects contribute on-screen excerpts after Studio membership is verified. They remain in the open app session. The Ask Brisk composer now uses a labelled, circular send arrow.

Desktop checks with synthetic authentication and model responses exercised all five stages as Studio and Client, the Script replacement confirmation, keyboard sending and the Brief reference upload. TypeScript and 68 focused tests passed. Hosted model output quality still needs a signed-in acceptance run. Rollback deployment `dpl_9Xarr5EK3TSctq1R6LbDEFKpqXP1`.

## Studio guidance in the Brief assistant · 27 November 2026

Protected preview `dpl_9Xarr5EK3TSctq1R6LbDEFKpqXP1` connects the Studio AI Playbook to project Brief requests. The starter uses the Studio’s configured video types and production model. Studio edits are scoped to the current workspace in browser storage. Older unscoped browser settings remain in storage and are not sent to the model. Client preview uses starter guidance. Both Brief surfaces show one question at a time and can answer common project-status questions from visible stage records without adding them to draft notes. Desktop checks used simulated provider responses for Studio and Client. TypeScript and 41 focused tests passed. Rollback deployment `dpl_B2bBcAmCk8B5rRUSVbAtMzJG1SHJ`.

## Ask Brisk follow-up replies · 27 November 2026

Protected preview `dpl_B2bBcAmCk8B5rRUSVbAtMzJG1SHJ` tracks the questions left to answer and uses the same progress feedback in the Brief and the Ask Brisk panel. An explicitly deferred decision can stay open when drafting. Desktop checks with simulated AI replies covered a partial audience answer, a deferred call to action, reference clip processing and opening the cached draft on request. TypeScript and 38 focused tests passed. A hosted model conversation was not exercised. Rollback deployment `dpl_2QoohbnkFN4vPhj6BdkWBGNt46Eb`.

## Undo and redo project Brief edits · 27 November 2026

Protected preview `dpl_2QoohbnkFN4vPhj6BdkWBGNt46Eb` adds Undo and Redo to the project Brief header throughout the form and Summary. The open Brief keeps up to 100 edits. History restores the affected fields and their confirmation status. Studio and Client desktop browser checks covered grouped typing, shortcuts, bulk confirmation, custom purpose and audience, reference links, brand kit, production choices, removing versions, cross-step navigation and clearing Redo after a new edit. TypeScript passed. Rollback deployment `dpl_JCArt8wpAa4GpFJRdhhL5fASjMQU`.

## Brand kit field label · 27 November 2026

Protected preview `dpl_JCArt8wpAa4GpFJRdhhL5fASjMQU` removes Optional beside the guided Brand kit question. The browser check covered the picker and Next without a selection. TypeScript passed. Rollback deployment `dpl_CshGr6Wz5kuGi1PXJytaMGo7w3qn`.

## Purpose picker alignment · 27 November 2026

Protected preview `dpl_CshGr6Wz5kuGi1PXJytaMGo7w3qn` uses the audience picker design for Purpose. Desktop verification covered matching trigger widths, plain menu labels, editable preset wording, existing custom values and Undo across steps. TypeScript passed. Rollback deployment `dpl_2ySD32mmj4qTiSmCBiRGDRDF2VwH`.

## Undo purpose selection · 27 November 2026

Protected preview `dpl_2ySD32mmj4qTiSmCBiRGDRDF2VwH` adds Undo purpose change to the guided Brief. Selection history belongs to the open project Brief. Browser verification covered restoring an AI suggestion and a manually edited custom value, multiple preset changes and navigating away from the step and back. TypeScript passed. Rollback deployment `dpl_E8Nd2cM4ewzweuXe2Vpe8j83nFuX`.

## Brief Description helper · 27 November 2026

Protected preview `dpl_E8Nd2cM4ewzweuXe2Vpe8j83nFuX` removes the helper sentence below the guided Description heading. TypeScript and a desktop browser check passed for the heading, editable field and suggestion confirmation. Rollback deployment `dpl_9KS6Btn2JCvtK4cVcTrTcnuaNQNE`.

## Brief Add source menu · 27 November 2026

Protected preview `dpl_9KS6Btn2JCvtK4cVcTrTcnuaNQNE` shows two left-aligned icon rows in the project Brief attachment menu. TypeScript and desktop browser checks passed for placement above and below the trigger, URL field focus and attachment, the native file picker, and Escape returning focus. Rollback deployment `dpl_vRogbGtURooQf2Qbhy2pGsijuB13`.

## Footage and voiceover choice cards · 27 November 2026

Protected preview `dpl_vRogbGtURooQf2Qbhy2pGsijuB13` aligns the voiceover radio choices with footage source cards in the guided Brief. Desktop verification covered equal card dimensions, keyboard selection, conditional sound options and independent footage checkboxes. TypeScript passed. Rollback deployment `dpl_8pmT4N1Vfdt8Bb2pM2qjbhhDV8Lw`.

## Brief drafting shortcut · 27 November 2026

Protected preview `dpl_8pmT4N1Vfdt8Bb2pM2qjbhhDV8Lw` removes the early Draft Brief now shortcut during follow-up questions. Studio and Client browser checks verified that drafting is available at the ready reply and opens on click. TypeScript passed. Rollback deployment `dpl_N4zxBWYJez1muCLN9mEiMDaArYGZ`.

## Brief attachment image preview · 27 November 2026

Protected preview `dpl_N4zxBWYJez1muCLN9mEiMDaArYGZ` adds clickable thumbnails for images pasted, dropped or selected in the project Brief. The in-memory original also supports the sent-message preview. Earlier filename-only attachments need reattaching. TypeScript and desktop browser checks passed for clipboard and file input, two same-name images, removal, full preview, Escape and focus restoration, and reopening after sending. Rollback deployment `dpl_8GXZACCmCRLQ7363MK261Bt8eUze`.

## Draft action in the Brief chat · 27 November 2026

READY deployment `dpl_8GXZACCmCRLQ7363MK261Bt8eUze` puts Draft Brief now below the latest Ask Brisk reply and promotes it when Brisk has enough to draft. The composer contains Add source and Continue, and the helper text stays above the chat. Studio and Client browser checks covered both states and the early draft shortcut with simulated AI. TypeScript passed. Rollback deployment `dpl_SuX2m5HG2o7M9Ex7th7FUPviiMYj`.

## Deliverables field label · 27 November 2026

READY deployment `dpl_SuX2m5HG2o7M9Ex7th7FUPviiMYj` removes the redundant What versions do you need? label from the project Deliverables step. Studio and Client browser checks covered the table, Add version control and navigation to Summary. TypeScript passed. Rollback deployment `dpl_F7rkRPPFCNHhT8nARiE8Mih4tX59`.

## Similar videos heading · 27 November 2026

READY deployment `dpl_F7rkRPPFCNHhT8nARiE8Mih4tX59` removes Optional above Similar videos in the project Brief. Studio and Client browser checks confirmed Next works without a reference. TypeScript passed. Rollback deployment `dpl_HJqnPzrfnpzTzGijLSocN5AfGQnm`.

## Similar videos field label · 27 November 2026

READY deployment `dpl_HJqnPzrfnpzTzGijLSocN5AfGQnm` removes the duplicate field question from the project's Similar videos step. Studio and Client browser checks covered the heading, accessible link control, Upload video and adding a reference link. TypeScript passed. Rollback deployment `dpl_2QKvDA5H3G88KXVVjSvsNWaqPBBL`.

## Shared Brief composer · 27 November 2026

READY deployment `dpl_2QKvDA5H3G88KXVVjSvsNWaqPBBL` uses the same composer for the opening and follow-up chat. The opening helper text remains visible. The standalone Description step removes the repeated label and retains the text area's accessible name and its status control. Studio and Client desktop checks covered the composer layout, source attachment, follow-up and Description. TypeScript passed. Rollback deployment `dpl_A85kPR4mx1X8dBPuqJRHEfongvaP`.

## Brief opening actions · 27 November 2026

READY deployment `dpl_A85kPR4mx1X8dBPuqJRHEfongvaP` removes Fill manually from the opening composer. Studio and Client desktop checks verified Continue and opening the form through step 1. TypeScript passed. Rollback deployment `dpl_CA4Eb2pbGRX5hqjbxtS6BGqhALgX`.

## Start video links in new tabs · 27 November 2026

READY deployment `dpl_CA4Eb2pbGRX5hqjbxtS6BGqhALgX` routes Start video through the verified Studio workspace in the protected preview. A valid Client opens the naming form, a stale Studio Client link returns to Videos, and a tab without a verified Studio opens the Studio entry. Browser checks with simulated Google covered the signed-out entry, new-tab session reuse, creating a synthetic video and recovering from the old link. TypeScript and 35 focused tests passed. Rollback deployment `dpl_3m4xj3GFVDHn5UR6XTwWt59RkYVS`.

## Direct edits from Brief Summary · 27 November 2026

READY deployment `dpl_3m4xj3GFVDHn5UR6XTwWt59RkYVS` replaces the Summary edit popovers with named links into the original Brief steps. Those steps show Back to Summary and support confirming suggestions in place. Studio and Client desktop checks verified all seven destinations, an updated description on Summary, review navigation and the role-specific actions. TypeScript passed. Rollback deployment `dpl_CbJxK8FFs4RC4TFV966Sx6FtKpwG`.

## Guided Brief suggestion confirmation · 27 November 2026

READY deployment `dpl_CbJxK8FFs4RC4TFV966Sx6FtKpwG` shows a checkmark next to AI suggestion, a Confirm suggestion tooltip on hover and keyboard focus, and a quiet Confirmed status during the review. The heading shows the number of pending suggestions on the current step when there are two or more. Chromium Studio and Client checks covered hover, keyboard activation and focus, bulk confirmation, auto-advance and unanswered questions with a synthetic draft. TypeScript passed. Rollback deployment `dpl_B95kLmcW3fGSfL9kGKg51YGNhhQm`.

## Brief Summary footer divider · 27 November 2026

READY deployment `dpl_B95kLmcW3fGSfL9kGKg51YGNhhQm` moves the Summary divider below the numbered steps and adds spacing above and below the line. Studio and Client desktop checks covered the divider, question-step navigation and review actions. TypeScript passed. Rollback deployment `dpl_51hyYHW1Km3ChHJDEymfsgQCqiiQ`.

## Studio video types in the project Brief · 27 November 2026

The protected Studio alias now serves READY deployment `dpl_51hyYHW1Km3ChHJDEymfsgQCqiiQ`. The project Brief picker uses the project's Studio setup, including custom names and icons, and respects the Brief's option exclusions. Ask Brisk uses the same choices for drafting. Studio and Client preview browser checks covered picking a configured preset and custom type, excluding an unsupported simulated AI suggestion, and reviewing the result on Summary. TypeScript and eight Ask Brisk tests passed. Rollback deployment `dpl_Gh46AuEwJqLb3GDopt71QHyHRUZ5`.

## Studio sign-in across visits · 27 November 2026

The protected Studio alias now serves READY deployment `dpl_Gh46AuEwJqLb3GDopt71QHyHRUZ5`. The preview retains its renewable Brisk session on the permanent origin across tabs and browser restarts, strips Google provider tokens before storage, and imports the previous session when its tab is reopened. Completed Studio owners go through one authenticated Studio read after the Google code exchange. Opening Brisk appears during verification. Chromium with simulated Google verified restart, a new tab and sign-out across both tabs. Eleven focused tests and the release type-check passed. Live Google latency was not measured. Rollback deployment `dpl_BVmGdnbp1rMfx87Eq4xWS9CnsAxx`.

## Numbered Brief footer · 27 November 2026

The protected Studio preview points to READY deployment `dpl_BVmGdnbp1rMfx87Eq4xWS9CnsAxx`. The numbered tracker sits between Back and Next on question steps. On Summary it occupies its own row above the review actions. Studio and Client browser checks of the isolated release covered layout at desktop widths, navigation and the role-specific actions. TypeScript passed. The rollback deployment is `dpl_EejVXNyKyRsjUoQg6Zo1c55w49Ff`.

## Confirm all Brief suggestions · 27 November 2026

The protected Studio preview points to READY deployment `dpl_EejVXNyKyRsjUoQg6Zo1c55w49Ff`. The guided Brief shows Confirm all suggestions beside the heading when at least two suggestions can be confirmed on the current step. Local Studio and Client browser checks covered batch confirmation, unanswered questions, auto-advance and Summary. TypeScript passed. The rollback deployment is `dpl_CsNibE2jSruayYa9gj8JgRkpWhSs`.

## Purpose picker · 27 November 2026

The protected Studio preview points to READY deployment `dpl_CsNibE2jSruayYa9gj8JgRkpWhSs`. A custom Purpose displays in the answer field below its own compact Choose a preset control in the form. Selecting Write your own purpose opens an empty field. Local Studio and Client browser checks covered preset selection, editing a custom answer and displaying it on Summary. TypeScript passed. The rollback deployment is `dpl_HhBu845r8mdUbDSuLc5BrzKd52pp`.

## Project Brief review layout · 26 November 2026

The protected Studio preview points to READY deployment `dpl_HhBu845r8mdUbDSuLc5BrzKd52pp`. The project Brief uses the approved review rows, with the progress tracker above the questions and Back and Next below. Studio and Client browser checks of the release used synthetic fixtures, including section editing, review navigation and saved version display. TypeScript and 16 focused tests passed. Rollback deployment `dpl_CkfLTCjQZeHhy1qpZFLhtNnhihEH`. Candidate and release receipts are in `/tmp/brisk-review-layout-preview`.

## Brief review actions on Summary — 26 November 2026

The [permanent Studio preview](https://brisk-studio-preview-brisk1.vercel.app/studio-onboard) points to READY deployment `dpl_CkfLTCjQZeHhy1qpZFLhtNnhihEH`. The Brief question footer uses Back, primary Next and the numbered tracker. Role-specific Send and Approve actions appear on Summary. Browser tests of the exact release passed in Studio and Client views with synthetic responses. Vercel confirmed the alias and protection. The rollback deployment is `dpl_4GWeHsNe5hJAn9H1fYkc3pXMLQJw`.

## Advance after the final Brief confirmation — 26 November 2026

The [permanent Studio preview](https://brisk-studio-preview-brisk1.vercel.app/studio-onboard) points to READY deployment `dpl_4GWeHsNe5hJAn9H1fYkc3pXMLQJw`. Confirming the last open answer on a guided Brief screen advances to the next applicable step. The primary Next action lets clients continue after edits or defer a question. Browser tests of the exact release passed with synthetic responses in the Brief and Ask Brisk sidebar. Vercel confirmed the alias and protection. The rollback deployment is `dpl_8TGTzNCfMKuxh8JpXTLZSQRi9RcH`.

## Guided review after drafting — 26 November 2026

The [permanent Studio preview](https://brisk-studio-preview-brisk1.vercel.app/studio-onboard) points to READY deployment `dpl_8TGTzNCfMKuxh8JpXTLZSQRi9RcH`. Draft Brief now takes the client through the configured Brief sections with missing details or suggestions to confirm. Deliverables calls out a missing due date when the viewer can enter it. Next advances through the remaining steps, and Review Brief opens the Summary with any deferred details still unresolved. The exact release passed local browser checks in the Brief and Ask Brisk sidebar with synthetic responses. Vercel confirmed the alias and protection. The rollback deployment is `dpl_6hsPLoh8uEYDUHmXXZLaoyJWoYvU`.

## Draft confirmation in Brief chat — 26 November 2026

The [permanent Studio preview](https://brisk-studio-preview-brisk1.vercel.app/studio-onboard) points to READY deployment `dpl_6hsPLoh8uEYDUHmXXZLaoyJWoYvU`. Continue stays in chat and shows follow-up questions or asks whether to draft. Draft Brief now applies the prepared result and opens the Summary. Local browser tests of the exact release passed in the Brief and Ask Brisk sidebar with synthetic responses. Vercel confirmed the alias and protection. The rollback deployment is `dpl_C2nHWvFnfLSC5xLgdajThWFiAA8K`.

## Brief chat progress on the stable preview — 26 November 2026

The [permanent Studio preview](https://brisk-studio-preview-brisk1.vercel.app/studio-onboard) points to READY deployment `dpl_C2nHWvFnfLSC5xLgdajThWFiAA8K`. The Brief uses the Ask Brisk composer and shows progress in the thread during reference preparation, review and drafting. Follow-up questions share a compact reply. Browser tests of the exact candidate used synthetic responses. Vercel confirmed the alias and protection. The rollback deployment is `dpl_3V4cFYWjr4dQQvERubRfYfjBsnzb`.

Tom granted standing approval to deploy requested changes to this protected preview after verification. [AGENTS](../AGENTS.md) records the release scope.

## Same-tab Studio sign-in on the stable preview — 26 November 2026

Tom approved publishing the session fix. The [permanent Studio preview](https://brisk-studio-preview-brisk1.vercel.app/studio-onboard) now points to READY deployment `dpl_3V4cFYWjr4dQQvERubRfYfjBsnzb`, with `dpl_7xBweF8otPyQsAkbVNcAJeQaofJY` available for rollback. The preview retains the Supabase session in the tab across reloads and rechecks Studio access before restoring the workspace. Sign out clears the session. Vercel Authentication still protects the preview.

The exact release source passed a local browser check with a synthetic sign-in, a dashboard reload, a return through Studio entry, Brief access and sign-out. Vercel's API confirmed the permanent alias and protection. A hosted Google sign-in and reload remain unverified.

## Continue and Draft Brief now on the stable preview — 26 November 2026

Tom approved publishing the Brief flow to the protected Studio preview. The permanent URL now points to READY deployment `dpl_7xBweF8otPyQsAkbVNcAJeQaofJY`. Follow-up questions appear in chat. Continue submits answers, and Draft Brief now can skip directly to the existing Summary. The draft review modal is removed. The Client Owner test view shows this same Brief flow and omits the Studio budget display.

Both actions passed a local desktop browser check as Client Owner with synthetic responses. Vercel protection and the permanent alias were checked. Rabbit Video's first hosted check of this release is pending. The previous deployment `dpl_EAp4E8moJxT8ZpouVnUXtnJBVTkp` is the rollback point.

## Draft-first Brief on the stable preview — 26 November 2026

The approved protected Studio preview now points to READY deployment `dpl_EAp4E8moJxT8ZpouVnUXtnJBVTkp`. Its build lets Studio users draft from a description, review up to two model-written follow-up questions, and use the draft to open the existing Summary. An optional reference clip supplies four sampled visual frames. The user can save linked videos as references. The app sends frames only for a clip available in the current tab. The Draft Brief screen and MCP use the same budgeted operation. The existing Supabase redirect was reverified.

Local verification used a synthetic sign-in, notes, uploaded test clip and simulated model responses on the existing Brief screen. The protected deployment and alias were verified. A live model draft from the updated preview is pending. Verified rollback is `dpl_F65KLzq1o6v5kFftgREn2mywQhvP`.

## Stable protected Studio preview — 26 November 2026

Tom approved a dedicated test address for the signed-in Studio workflow. Bookmark [the Studio preview](https://brisk-studio-preview-brisk1.vercel.app/studio-onboard). Vercel has assigned it to READY Preview `dpl_F65KLzq1o6v5kFftgREn2mywQhvP` in the existing Brisk project with Vercel Authentication. The reference prototype alias still points to its previous deployment. The build reuses the same Brief drafting code, GPT-6.2 Sol credential and US$10 Harbour Test Studio budget.

For Studio preview releases, set `BRISK_TEST_PUBLIC_ORIGIN=https://brisk-studio-preview-brisk1.vercel.app` for the build and runtime. Verify the new Preview before moving this alias to it. Supabase needs the exact `https://brisk-studio-preview-brisk1.vercel.app/studio-onboard` redirect once in the isolated test project `ujfxeoyfpobxvvhdxqnu`. Tom added the redirect in the dashboard. A fresh Supabase probe confirmed the exact stable callback is accepted. An interactive sign-in and live Sol draft were pending at this checkpoint. The original Google callback is the Supabase project callback.

## Protected simulated-provider Preview - 19 November 2026

Tom approved the private simulated-model preview and requested an 80/20 path toward AI, Shade and Mux. A minimal Studio-only dogs panel and authenticated read-only simulation route now reuse the existing reader, fake answer projection and bounds. The flag is deployment-scoped, not a shared environment change. No real provider or integration is connected. Client/Freelancer controls remain absent and server checks refuse those roles. Browser checks revalidate before/after, abort on scope/edit changes and preserve the Brief workflow.

385 tests / 29 files and the isolated full build passed. Vercel Preview `dpl_GnaT86tfwd4qtm9nahZ5iVtuCf5m` is READY at generated URL `https://brisk-prototype-kh0o5d1rw-brisk1.vercel.app`; use the canonical test URL for application QA because its exact-origin gate is retained. Exact source, configuration/protection verification, final alias receipt and the one bounded UI test for Dot are in `/workspace/shared/brisk-simulated-preview-20261119/DEPLOYMENT.md`. No hosted UI result is inferred from build success. No migration, data write, permissions change, new credential, production deployment or Git push occurred. Codex leads the next test from Dot's actual observation.

The offline-only statements below are historical where superseded by this explicitly approved protected simulation; the fake provider and one-project/read-only limits remain.

## Disabled offline Studio AI entry prepared - 19 November 2026

Following Tom's scoped “Go for it”, a new offline callable entry wraps the preserved pilot and existing authorised GET reader. It requires an exact saved project/Brief revision, permits only active Studio Admin/Staff, is disabled by default and unavailable outside the fixture runner. It limits input/output bytes, concurrent work, attempts and reads; no automatic retries, content logging or answer cache. It adds no live route, public flag, model adapter or permissions. Details and proposed separately approved live synthetic protocol: [Studio entry](studio-brief-ai-entry.md). Its per-instance limits are not durable quotas or hard monetary controls; provider, retention and cost prerequisites remain unresolved before any real call. Existing Brief acceptance and offline pilot evidence below remain intact.

## Connected Brief passed; offline AI fixture pilot - 19 November 2026

Coordinating root subsequently verified the existing Client loaded A's winning logline, Studio explicitly sent that saved revision, Client explicitly approved it, and an independent Studio reload showed the same text and approved state. The losing forest draft and old tabs were untouched. Connected Brief acceptance is **passed**, including Send and exact-revision approval. This supersedes the remaining Client acceptance item below. It is root-supplied browser evidence, not a new run here.

Tom then authorised a small offline read-only AI pilot. The local harness reuses the existing authorised server GET handler and `AskBriskInsight` renderer for one disposable synthetic fixture and one fixed saved-Brief question. It uses a deterministic fake provider, includes the saved revision source, and reads a persisted temporary fixture file. It has no live route, SDK default, model/network calls, credentials, writes or client-facing rollout. No existing application implementation or deployment was changed. Details, run commands and remaining live AI / Shade / Mux prerequisites: [offline pilot](offline-brief-ai-pilot.md). Do not describe this fixture harness as a live model or full Supabase integration.

## Hosted save-conflict acceptance passed - 19 November 2026

Coordinating root verified the deployed correction using two fresh managed-cloud browser tabs, the same existing synthetic Studio account and dogs / chopc003. Both reopened the saved baseline. A saved `Dogs playing at the beach — hosted conflict QA A` with explicit `Brief saved. No handoff or approval was made.` B saved its different forest text once against the older base and received `This work changed. Your text is preserved. Load the latest saved Brief and resolve the differences before saving again.` B's draft remained intact. Reload in A confirmed its beach value as Latest saved logline. No retry or reconciliation option was selected; all old tabs were untouched. This is coordinator-verified browser evidence, not an independent rerun or an audit/latency measurement.

Hosted single-winner persistence, stale-save conflict handling, unsaved-draft preservation, fresh Studio session access and existing-project reopen now pass. The prior hosted conflict blocker below is closed. Exact receipt: `/workspace/shared/brisk-pt409-rollout-20261119/HOSTED-CONFLICT-QA.md`.

Remaining available acceptance: existing Client load and explicit Studio Send / Client approval of the exact saved revision using clean authorised sessions, while preserving the conflict tabs. New-project creation/reopen has historical hosted and current automated coverage; a fresh deployment-wide check is optional. Hosted audit inspection has not been reported and there is no connected audit viewer. Invitations/email and Script/video release UI are not connected in this test slice; these are implementation gaps, not failed tests. No additional app changes, deployment, migration or duplicate QA were performed to record this result.

## Save-conflict correction deployed; automated foundation regressions passed - 19 November 2026, 16:10 Sydney

Tom's verified 05:03 UTC approval, relayed by the coordinating root, superseded the earlier stop-before-publication checkpoint. Execution stayed in the original managed Codex Cloud Linux workspace. Full automated regressions passed: 356 tests / 25 files, historical foundation SQL/concurrency through 009, dedicated 010 SQL/catalog/replay/concurrency checks, synthetic bootstrap and three dependency functional checks. Existing TypeScript and isolated build evidence remained valid on unchanged source hashes; the new configured provider build also passed. Disposable cached PostgreSQL fixtures were isolated and removed. No PostgREST binary/image or complete approved loopback stack was available; none was installed.

The canonical test alias `https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app/test-connection` now points to READY nonproduction Preview **`dpl_BogeFdgep2ZLcnzX37BqziYcvADP`**, independently verified at 05:10:16 UTC. Source is `96d1bef2d66cdda632de0c695414cfa7861907bc` plus the retained timeout recovery and compatible PT409 mapping. Only `src/backend/test-session.ts` differs from the previous timeout deployment. Manifest SHA256: `e0b9ec112f483aa49f34a2fea73aa1a1a64721302ca3112a5073efcf3e67bf47`. Existing protection and settings are unchanged.

Only **`202611190010_brief_save_conflict.sql`** was then applied to existing synthetic `brisk-foundation-test` (`ujfxeoyfpobxvvhdxqnu`). Migration SHA256: `65d743b9a67dd14b3450493140f5dcfd42a51e16d50f56fcaa19523d99d7d132`. Independent verification at 05:10:41 UTC confirms exact history 001–010, exact migration statements, only the intended Brief-save function definition changed, owner/grants/configuration unchanged, all other function definitions unchanged and all 27 Brisk table fingerprints unchanged. No prior history repair or additional migration/bootstrap occurred. Do not repeat deployment or migration.

**Remaining gap: hosted two-tab acceptance.** This cloud has no callable browser-control tool or usable signed-in browser; only defunct Chromium processes were present. No hosted UI retest, account/credential workaround or Mac operation was performed. Old user tabs and unsaved forest drafts remain untouched. Local tests establish the conflict contract and single winner, but do not establish actual hosted PostgREST/browser behaviour. Resume one bounded fresh two-tab check only when authorised cloud browser access is usable; do not count the previous timeout screens as a conflict pass.

Exact receipts, coverage, remaining checks and recovery constraints: `/workspace/shared/brisk-pt409-rollout-20261119/ROLLOUT-REPORT.md`. Full-run logs: `/workspace/shared/brisk-foundation-full-20261119/`. Work remains uncommitted; no Git stage/commit/push, production, new resource, credential, grant, membership or access-setting change occurred. Keep the compatible app after 010; the prior timeout-only Preview lacks PT409 mapping, so do not roll back the alias alone. Prior function is retained for review, not automatically restored.

The sections below describe earlier checkpoints and are superseded where they say the PT409 correction is unpublished or migration 010 is unapplied.

## Brief stale-save correction prepared locally - 19 November 2026

Following Tom's explicit approval relayed by the coordinating root, the original managed Linux cloud workspace now contains a new **unpublished, hosted-unapplied** migration `202611190010_brief_save_conflict.sql` and compatible `test-session.ts` handling. Only intentional stale project/Brief-base checks in the restricted Brief-save function emit PT409. The transaction-held row lock, access recheck, idempotency ordering, validation, append and audit remain; shared helpers and other commands are unchanged. PT409 maps to the existing internal conflict/UI contract. Existing timeout and draft-preservation work is retained; no UI component or style implementation changed.

Root's latest hosted QA reports A's beach retest remained latest after B's save and one retry timed out. The later reported Supabase diagnostics show two roughly 126-second 504s and repeated explicit 40001 raises from the stale-project check. This strongly supports the documented PostgREST retry mechanism but was not independently correlated here. The new local correction has not been tested against hosted services.

Local evidence: `/workspace/shared/brisk-pt409-20261119/REVIEW.md`, exact incremental patch, source hashes and test logs. Scoped functional tests passed (17 cases), plus one loopback HTTP case showing 200 then 409, one saved write and preserved unsaved text. Disposable network-isolated PostgreSQL 17 verifies PT409 for stale project/base, rollback/no extra receipts or audits, exact retry and one-winner concurrency. Catalogue/fixture comparison verifies only the intended function definition changed, with metadata and rows preserved. Container removed. Isolated unconfigured build passed; see retained TypeScript logs for whole-worktree checks. No cached PostgREST binary/image exists, so actual PostgREST retry behaviour remains a coverage gap; nothing was downloaded.

Stop before publication. Proposed separately approved rollout: compatible application deployment first, verify Preview/alias; then only reviewed migration 010 on the existing synthetic test database; then a bounded fresh two-tab check and read-only diagnostic confirmation. Do not repeat migrations 001-009, change memberships/settings/credentials, increase timeouts, or automatically restore the problematic old SQL definition. No hosted traffic, database change, deployment, Git stage/commit/push or Mac operation was performed for this local correction.

## Timeout recovery published - 19 November 2026, 13:40 Sydney

Tom explicitly approved the existing timeout fix's managed-cloud build and deployment at 02:34 UTC via the coordinating task. The isolated build passed, and Vercel Preview `dpl_D3WC2GFAW4AMn5q5Uw3RzKw2Kwzk` reached READY. The existing canonical test alias was independently verified pointing to it at 02:40:51 UTC. Source is base `96d1bef2d66cdda632de0c695414cfa7861907bc` plus only the three existing runtime timeout changes; manifest SHA-256 `e4fdc80d1b2851a5cd740c5ff735aa4393eedfebc37bf29d0033349578f2e7ce`. No commit/push, database, credentials, membership, project-setting or Production changes. Unrelated work remains local. This supersedes the earlier unpublished-fix status below.

Evidence: `/workspace/shared/brisk-timeout-deploy-20261119/DEPLOYMENT-EVIDENCE.md`, build result, verification and alias-cutover receipts. Existing open tabs can still contain old JavaScript. Coordinating root handles preserving unsaved text and loading the new deployment before ordinary two-tab QA; no browser retest was performed here. Last reported test had Tab A's midday beach saved, Tab B's forest retry busy and no confirmed conflict outcome. Hosted conflict handling remains pending. Do not repeat the deployment or infer success from the local tests.

## Latest acceptance checkpoint - 19 November 2026, Australia/Sydney

Tom supplied a screenshot after the instruction to sign in as the existing Studio Admin and reopen dogs. It shows the Studio-side `Send to Client` control, `Brief loaded from the test workspace`, and the Client's saved sunset logline. Together with the prior independently verified Client-authored database revision, this passes the Studio-to-Client-to-Studio shared-save check. The screenshot does not expose the account identity or network trace; it is user-operated browser evidence, not an automated identity assertion.

Next: two-tab stale-save check on this disposable dogs project, keeping the same Admin session in both tabs. Open the project in both tabs before saving either. Save a distinct logline in tab A, then try saving a different logline from the older tab B without reloading it. Expect rejection with the newer saved text preserved. Actual stale-save rejection and exact-key retry remain unverified in the hosted browser. No Send/approval test, additional membership change or deployment is included.

### Stalled Tab B and local recovery fix - 19 November 2026

Tab A saved `Dogs playing at the beach at sunrise`; independent read-only DB checks confirm project revision 6 / Brief revision 5, zero handoffs and approvals. Tab B's park save remained busy for several minutes, then entered Verify access. Tom clicked Verify access again; the latest screenshot says access verified and preserves park text with Retry draft save available. He has been instructed to click that once. Hosted stale-write rejection remains pending; do not count the prior busy or access-recovery screens as a conflict pass.

A local fix adds 30-second per-request deadlines to the test session/HTTP paths, preserving original retry data and preventing a late token lookup from submitting a delayed write. Existing UI recovery controls are reused with no component/style changes. Exact stalled live request remains unknown. Verification: 351 tests / 25 files, TypeScript and diff checks passed; actual Chromium screen with intercepted synthetic Auth/RPC/HTTP recovered from a stalled response and retried without a duplicate write, then passed stale-save reconciliation and revocation clearing. Evidence and limitations: `/workspace/shared/brisk-stalled-save-20261119/verification.md`. The temporary browser fixture was restored and test server stopped. Source changes are local, uncommitted and unpublished; no production build, deployment or hosted mutation was performed for this fix. Publishing requires separate scoped approval.

## Live test state - 14 November 2026, 11:25 Sydney time

Tom ran the explicitly approved CLI push from his Mac after the exact commit and three SHA-256 checks matched. His screenshot reports 007, 008 and 009 applied successfully. Independent cloud read-only checks now confirm **all nine exact migration versions**, core catalog and effective access attributes matching the successful local 001-009 rehearsal by names and attributes, and all 24 original tables' row fingerprints preserved apart from the intended project revision increase (2 to 3). The database has 27 RLS-protected Brisk tables, no private current Briefs, correct history floors, validated always-visible constraint, no direct application grants on the three new tables, old save/raw append/selected-person share/privacy calls closed and current save/project-wide share allowed. This verifies the captured categories, not every hosted behaviour.

PostgREST rejects the five checked private/unrelated schemas with HTTP 406 / PGRST106. Anonymous new read/save-signature probes in `brisk_test_api` were denied (401 / 42501); no data writes were attempted. API-root documentation requires a secret key, so that route was not used to infer exposure or request a stronger credential. No explicit cache reload was performed. Signed-in RPC execution and cache behaviour remain acceptance checks.

After those checks, the authorised canonical alias move succeeded and was independently verified: `https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app` now points to READY protected Preview **`dpl_7ZpGZGKLyE9SjVnL3fwKoBvbV3qq`**. Vercel Authentication remains `all_except_custom_domains`. Unauthenticated canonical page and API requests both redirect to Vercel sign-in; they do not test the app behind that protection. Source remains the approved `96d1bef` runtime. No new deployment, project-setting change, account creation, reset, restore, Git commit or push was performed during cutover.

**Initial live acceptance passed:** Tom signed in with the existing synthetic Studio Admin account, created/opened the `dogs` project (`d31eaa64-c2e8-4002-bd9c-8d16ee1bb415`), saved the supplied synthetic logline and reopened it by ID after refreshing the entire browser. His final screenshot and explicit confirmation show the sentence reloaded with `Brief loaded from the test workspace`. A separate read-only database query confirmed the expected logline in the latest revision and zero handoffs/approvals. Browser refresh currently returns this test harness to its project picker; it does not erase the saved Brief. This is user-operated browser evidence plus an independent database read, not an agent-captured network trace. See `/workspace/shared/brisk-resume-20261114/dogs-save-verification.json` and `dogs-browser-acceptance.md`.

**Client save verified:** after the approved dogs-only membership setup, Tom opened the Brief as Client Owner, changed the logline to “A short film about dogs playing at the beach at sunset”, saved and used Reload saved Brief. Independent DB reads confirm Client-authored Brief revision 4 / project revision 5, with no handoff or approval. The reload review panel is always shown by this harness and does not establish a stale-save conflict. Evidence: `/workspace/shared/brisk-resume-20261114/dogs-client-save-verification.json`. The Studio reopen confirmation subsequently passed as recorded above.

**Earlier negative Client check (before the approved membership setup):** the existing `owner-a@example.test` account had no assigned projects. Tom attempted to sign in with the dogs Project ID; the UI kept the Brief hidden and showed a generic rejection. A read-only Auth query confirmed a successful Owner sign-in about a minute earlier. These observations are consistent with the expected project-access block, but no browser network trace was captured. The password field clears on submit by implementation; an empty field in the screenshot is not evidence of a missing password. The generic error conflates authentication, validation and access failures and is a usability issue, not yet an approved UI change.

The prepared Client fixture passed its isolated PostgreSQL 17 checks: role denial, wrong-project and late-failure rollback, exact scoped changes, safe replay and refusal to restore revoked access. The other 23 Brisk tables remained unchanged and the container was removed. Evidence: `/workspace/shared/brisk-resume-20261114/client-grant-rehearsal.json`.

Tom asked to proceed with testing a Client who has access. Tom subsequently explicitly approved the exact dogs-only Owner membership with “Yes”; its local checks and fresh post-approval read-only preflight passed. Execution and independent postchecks are now complete. Tom explicitly authorised organisation-scoped Database read-write access and saved the replacement token. Using that token, the exact rehearsed SQL was submitted once to the approved test project. The Owner now has one active project membership, dogs only; dogs revision is 4. One audit and completed operation were added, all Brief tables and the other 23 Brisk tables were unchanged. Evidence: `/workspace/shared/brisk-resume-20261114/client-grant-hosted-verification.json`. Client browser open/save subsequently passed as recorded above. The one-project fixture change is recorded in `/workspace/shared/brisk-resume-20261114/CLIENT-ACCESS-APPROVAL-PLAN.md`; it has now been run against the hosted database and verified. Scope: existing Client Owner, dogs only, recorded operator test setup, no real invitation flow or email. The old rollout approval excluded membership changes. Stale-save/retry handling, both Client roles and cross-account/internal-comment boundaries remain incomplete. Do not repeat migrations or revert only the website: the earlier save contract is now incompatible. Rollout evidence is in `/workspace/shared/brisk-resume-20261114/post-migration-verification.json`, `post-migration-*.json`, `api-postcheck-summary.json`, `exposed-schema-check.json`, `alias-cutover.json` and `canonical-unauthenticated-checks.json`. The previous checkpoint below is historical where it says execution is pending or the old alias is unchanged.

## Resume checkpoint - 14 November 2026 (before database update)

This checkpoint supersedes the older pending-access, missing-history and missing-external-copy statements below. Application source remains at `96d1bef2d66cdda632de0c695414cfa7861907bc` on `codex/backend-foundation`; the checkout was clean on resume. The authorised one-time GitHub push succeeded, and Tom cloned this branch to `$HOME/Downloads/brisk-database-update` on his Mac and confirmed `96d1bef`. This preserves the committed backend branch externally; it is not a receipt for every other workspace file or branch.

Tom explicitly authorised a separate project-scoped temporary CLI token and then history-only repair of the six already installed versions. His CLI 3.1.0 output showed successful repair and all six versions in both Local and Remote. His subsequent `db push --remote=ujfxeoyfpobxvvhdxqnu --dry-run --skip-vault` selected exactly 007, 008 and 009 and applied none. Do not repeat the six-version repair. On 14 November at 09:50 Sydney time, the cloud read-only query independently confirmed exactly those six recorded versions and absence of all three new Brief tables. The Mac's temporary write token is separate from the cloud read-only token; it was not copied into this environment. Its current validity has not been retested on resume.

Fresh read-only Vercel checks confirmed the existing canonical link still points to `dpl_3C4RrX8dgWg51QUNMSNNy7VKvn6e` and Vercel Authentication remains `all_except_custom_domains`. The latest completed database backup is `2255857347`, 14 November 2026 05:10:06 AEDT; PITR is disabled and restoration remains untested. These observations do not authorise migrations, deployment, alias changes or restoration.

The protected Preview uses the same verified 671 runtime files plus the committed `vercel.json`, for 672 files / 9,679,076 bytes. The new manifest SHA-256 is `d8b0254c3ecc635015866f41a00d0edf32661baeb09c3c116814df3bab1661c8`. All three migration hashes below are unchanged. An isolated staging copy, approval plan and execution evidence are retained in `/workspace/shared/brisk-resume-20261114/`. Tom's original CLI receipts are in `/workspace/shared/brisk-supabase-connection-review-20261113/mac-connection/user-reported-history-and-dry-run.md`.

Tom approved the isolated configured build and one protected Preview of this exact source, without changing the canonical link or database. He supplied the existing `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` through the environment settings; a read-only Auth settings request accepted it for the intended project. The isolated lockfile install and configured production build succeeded. A local request at a noncanonical origin returned `503 TEST_UNAVAILABLE`, with `outcome: not_submitted`.

**Completed staging:** deployment `dpl_7ZpGZGKLyE9SjVnL3fwKoBvbV3qq` is READY at `https://brisk-prototype-hj0k2szax-brisk1.vercel.app/test-connection`, Preview target only, with no assigned aliases. Vercel metadata confirms all five expected app variables at build and runtime, the approved source marker, unchanged project settings and protection (`all_except_custom_domains`). The existing canonical link remains on `dpl_3C4RrX8dgWg51QUNMSNNy7VKvn6e`. The runtime source hashes were checked again after READY. A final read-only Supabase check still found exactly 001-006 in history and none of the three new tables. No migration, alias move, account action or application-data write was performed in this step. No commit or push was made.

**User browser check:** Tom's screenshot on 14 November at approximately 10:51 Sydney time shows the exact generated Preview URL `/test-connection` rendering **Connected test unavailable**, with no sign-in form. This confirms the expected disabled screen in his browser at the temporary address. It does not independently prove the reason for the disabled state, the hosted API response, protection for an unauthenticated visitor, or working sign-in/save at the canonical address. The configured build and local API origin check provide separate supporting evidence. Do not weaken protection or the origin check.

**Verification limit:** this workspace's proxy rejects the generated hostname (`Tunnel connection failed: 403 Forbidden`), and no shared-browser tools are exposed. No agent-controlled hosted interaction or API check was performed. Local build/origin checks and remote build/configuration checks are separately recorded in `/workspace/shared/brisk-resume-20261114/BUILD-STATUS.md` and `verification.json`.

Tom confirmed he is the only user of the connected test site and that its data is disposable. He has been asked to leave the connected site unused during the coordinated update. The backup's untested restoration remains an explicit limitation; do not infer permission to restore, reset or delete from the disposable-data statement. Fresh read-only preflight again found one project, one current Brief head and zero unsupported heads; core catalog and access attributes match the previous hosted baseline by names and attributes. Vercel READY/protection and the unchanged canonical alias were rechecked. One deployment read transiently returned HTTP 403; project access succeeded and the fresh deployment and alias reads then succeeded, without credential or permission changes.

Tom explicitly approved `/workspace/shared/brisk-resume-20261114/COORDINATED-ROLLOUT-PLAN.md` with "Yes proceed", including the stated untested-restore limitation for his disposable data. Proceed with only 007-009, their verification/narrow schema-cache refresh if required, and switching the existing canonical test link to the ready Preview. The Mac file verification and migration execution are still pending. Starting row-count/fingerprint evidence is saved outside the repo, with `projects.revision` excluded from hashes because 009 intentionally increments it. Keep testing paused until checks pass. Include the remaining hosted API/origin and real-account checks in the acceptance plan; the screenshot establishes only the disabled screen. Do not repeat this approval, the six-version repair, or Preview creation merely to resume. Existing local tests do not establish hosted acceptance.

## Latest change - 13 November 2026

**Public GitHub transfer approval:** Tom confirmed the existing repository may remain public and explicitly approved one checkpoint commit and push to `codex/backend-foundation`, including the hosted verification notes and `vercel.json` with automatic Git deployment disabled for this branch only. Main, the prototype branch, live aliases and Supabase remain outside this operation. Verify the remote commit receipt before relying on the transfer; the approved push is not permission for subsequent pushes or deployments. GitHub preserves the committed backend branch and its history, not every other workspace file/local branch from the complete ZIP. The Mac's downloaded commit and migration hashes must match before any database update.

**Direct hosted verification completed:** the securely configured project-scoped read-only Supabase connection now works. The fresh comparison matched the retained 001-006 baseline by object names and all captured attributes: 69 functions, 24 policies, 195 columns, 171 constraints, 25 relations, 61 indexes, 20 Brisk triggers, the Auth trigger and captured grants/defaults/structural flags. Only result-row ordering was ignored. PostgreSQL build, managed-role attributes and memberships differ from the disposable local server but exactly match the prior hosted evidence. No Brisk drift was found within these queries. History is still absent and all three new Brief tables are absent. There is one project, one current Brief head and zero unsupported heads. See [the direct verification record](../audits/checkpoint-2026-11-13/hosted-readonly-verification.json). Actual Data API schema selection still relies on the prior dashboard evidence; a null database configuration result does not prove exposure absence.

**Preservation and setup:** the source checkpoint is `00a50e88d343ebc1776b7358ff678dd2b52fa25a`, including the earlier HTTP implementation and verification notes. The complete code/history ZIP remains at `/workspace/shared/brisk-complete-backup-20261113-00a50e8.zip` (158,619,479 bytes; SHA-256 `d4614ea834d8ea44f1b4832f790ecfabea6a89c7c10c61c7ffb456b02b81dba0`). Its local restore was checked; user download failed. Tom asked to set download aside and continue preparation. No external receipt is claimed and the archive does not include this later handover update. The saved environment startup draft now preserves the backend branch instead of switching to the old remote prototype; no fresh-session recovery or publication is claimed. The read-only token does not provide the reviewed migration execution connection. No hosted writes or deployment have been made in this preparation.

**User review:** Tom approved the published always-visible Brief preview on 13 November, then approved a local Git recovery checkpoint and local browser-to-HTTP wiring for test project creation and Brief open/save. No push, hosted migration, deployment or backend activation is authorised by this next step.

**Local recovery checkpoint:** `3d60af5` (`Preserve approved always-visible Brief and local database safeguards`) now preserves the approved visibility work on `codex/backend-foundation`. That earlier checkpoint preserves the visibility work. The approved HTTP wiring, tests and rollout notes are now saved in **`6ec502eb6ef7d44f55a28adac22d3bef181700dc`** (`Checkpoint test HTTP browser connection and rehearsed rollout plan`). The subsequent verification-note commit changes documentation/evidence only. The original creation of these checkpoints did not push or publish them; the subsequent one-time GitHub transfer has separate approval above.

**HTTP browser wiring completed locally:** `/test-connection` now calls POST `/api/test/projects` and GET/PUT `/api/test/projects/{projectId}/brief`. Sign-in, access/setup reads and existing Send/approval keep their scoped SDK path. No HTTP failure falls back to a direct SDK save. No new environment variable, database migration, design change or service was introduced. See [the HTTP contract](test-http-api.md#browser-wiring---13-november-2026).

Verification: 345 tests across 25 files passed, including two browser sessions through the real HTTP handler with synthetic database replies, exact retry payloads, stale-save handling, identity changes and denied access. TypeScript passed. Desktop Chromium used the actual test screen and Supabase browser SDK with all network responses intercepted locally; creation, Staff/Client saves, conflict reconciliation, sign-out/reopen and access-loss clearing passed with no page errors. The temporary fixture page was restored byte-for-byte and is not shipped. Evidence: `/workspace/shared/brisk-http-wiring-20261113/`. These checks do not establish hosted Auth/RLS or a fresh clean checkout. Database files remain unchanged from the prior PostgreSQL 17 test run. The subsequent approved clean-checkout/build verification is recorded below.

**Clean-checkout and production-build verification completed:** a fresh local Git clone checked out exact commit `6ec502eb6ef7d44f55a28adac22d3bef181700dc`, with no borrowed dependencies, build output or environment files. All 4,665 tracked files matched. Fresh lockfile installation, 345 tests/25 files, TypeScript, the complete disposable PostgreSQL 17/concurrency suite and `npm run build` passed. The built app opened in desktop Chromium with no page errors or external requests; the unconfigured test screen was closed and the Brief API returned 503. The temporary production server was stopped and the original working server's build output was untouched. The checkout remained clean. See [the verification record](../audits/checkpoint-2026-11-13/verification.json). This build used no connection settings, so it verifies packaging and the disabled guard, not an enabled hosted deployment. A future enabled build and hosted acceptance still belong to the approved rollout process.

Tom deferred Make private: the current Brief stays visible to all active project Clients. Mock and test screens remove privacy controls; local migration 009 prevents private state, closes the old RPC, preserves older private history and aborts on unsupported legacy head fields. Review migrations 007–009 together before any hosted rollout. The visibility work is now saved in the local checkpoint above; no hosted migration or push was made.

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

The mock app, connected test workflow, shared-Brief migrations and HTTP create/load/save routes are present locally. [Shared Brief](shared-working-brief.md) and [HTTP API](test-http-api.md) describe the contracts and prior independent review. The browser's three create/load/save operations now use HTTP locally; other scoped operations retain the SDK. The published mock Preview predates this wiring and has the backend disabled. The HTTP workflow has not been enabled or accepted against the hosted database.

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

## Hosted state: supplied evidence and current checks

- Isolated Supabase test project: `ujfxeoyfpobxvvhdxqnu` (`brisk-foundation-test`). The earlier schema comparison represents 001–006. Tom's 13 November SQL Editor screenshot now confirms the history table itself is absent (not merely empty), Projects exists, and all three new Brief tables are absent. Never rerun 001–006 blindly. Migrations 007–009 remain local only.
- The 13 November uploaded function export was parsed and compared by exact schema/name/arguments and all eight exported fields: all 69 functions match the retained 001–006 baseline, with no missing/extra functions, owner substitutions or ACL-order differences. Exact upload and comparison: `/workspace/shared/brisk-rollout-review-20261113/`. This is a fresh supplied export, not direct connector access.
- The coordinator's supplied read-only comparisons matched 001–006 definitions, policies, indexes/triggers, effective grants and the final named structural checks (171 constraints, 195 columns, 25 relations, no non-function routines), allowing documented PostgreSQL/platform differences. These were originally supplied results. The direct read-only refresh recorded above now independently matches the captured categories; refresh again if state changes.
- Data API enabled, only `brisk_test_api` exposed. `brisk`, `brisk_api`, `brisk_private`, `public` and `graphql_public` stay unexposed. Grants and schema exposure are different controls. The migration role's ownership/create and Auth reference prerequisites were reported verified.
- Canonical alias deployment (freshly rechecked in the plan below): `dpl_3C4RrX8dgWg51QUNMSNNy7VKvn6e`, older 662-file source. Canonical test origin: `https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app`. Vercel Authentication remained enabled; a login redirect does not prove the app works.
- Vercel project `prj_jUwkUIb6NIr6n0sRx6IAX625dr9C`, team `team_rO5NdJyRMb8UrSCJIqxtDKGc`. Preview only; no Production approval. Do not replay old deployment requests.
- Latest supplied dashboard screenshot lists a Pro physical backup at **12 November 2026 18:10:03 UTC**. All six subsequently supplied activity/operation/Brief/Auth timestamps predate it. Restoration, retention and full change coverage remain unverified; see the recovery gate below. The older Free-plan/no-backup claim is obsolete.

## Coordinated test rollout plan - reviewed 13 November 2026

Planning only. Tom approved the secure read-only connection and startup draft correction, then asked to continue preparation while deferring the failed archive download. This does not authorise a hosted migration, history repair, deployment, alias move or further credential/settings changes. The separate public checkpoint approval above permits only its named commit and push. This section replaces the superseded 007-only sequence. Earlier archives remain unchanged.

### Exact candidate and targets

- Working repository/branch: `/workspace/brisk-prototype`, `codex/backend-foundation`; current source checkpoint `00a50e88d343ebc1776b7358ff678dd2b52fa25a`. HTTP wiring is committed in its ancestor `6ec502eb6ef7d44f55a28adac22d3bef181700dc`; later verification/handover documentation may be uncommitted. Do not deploy the older uploaded `b0a042…` archive: it omits later visibility changes and browser wiring.
- Proposed runtime inventory: **671 files, 9,678,984 bytes**. Canonical JSON manifest SHA-256 `4f8ab357fa0747464a45aea1add098dd5d085b3b963ad5b2c1b0d6fb6959a6f7`, recorded in `/workspace/shared/brisk-rollout-review-20261113/runtime-manifest.json`. Only four runtime files differ from the approved always-visible mock Preview: the connected workflow, session guard, connected screen factory and new HTTP client. This inventory is not a complete repository backup or a durable archive receipt. Re-fingerprint if runtime source changes.
- Supabase: **`ujfxeoyfpobxvvhdxqnu`**, isolated test project only. Fixed synthetic Studio `62f440e0-dc70-43c0-8692-8cb381e0540b`, Client `52abad1d-26e5-443b-93b1-7cde780ed41e`.
- Vercel: project **`prj_jUwkUIb6NIr6n0sRx6IAX625dr9C`**, team **`team_rO5NdJyRMb8UrSCJIqxtDKGc`**, Preview only. Canonical test origin: `https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app`.
- Fresh read-only Vercel check: canonical alias still points to `dpl_3C4RrX8dgWg51QUNMSNNy7VKvn6e`; approved mock Preview `dpl_ETCyRMU9hqHeMuMbNY5ikkrZrGhp` is READY with no alias; protection remains `all_except_custom_domains`. No Vercel change was made. Evidence: `/workspace/shared/brisk-rollout-review-20261113/vercel-readonly.json`.

| Apply in order | Exact SHA-256 |
| --- | --- |
| `202611110007_shared_working_brief.sql` | `1681b18d488db56fd994470b22cd22f193444018c39eac99f2339abc5e753929` |
| `202611120008_brief_visibility.sql` | `02aeb8fae347626a1a5b87a4eb5277ecc3f241190c3200eda351b5f5f5bac6d6` |
| `202611130009_brief_always_visible.sql` | `febd89a21d95e6c7abaf2df2eb204781d56a0ef498462af095e8c1fab5b042d5` |

The HTTP contract remains POST `/api/test/projects`, GET/PUT `/api/test/projects/{projectId}/brief`, bearer identity, exact revisions and an unchanged request key/body for retries. Sign-in, access/setup reads and Send/approval retain their scoped SDK path. No ordinary service-role identity or raw table-write path is introduced.

### Access and existing-data changes requiring rollout approval

1. **007:** add `brief_collaborators` and `brief_handoffs`, with row-level access protection, no direct application table grants, scoped foreign keys and immutable handoffs. Replace `briefs_select` and `brief_revisions_select`; grant authenticated execution of `read_project_access(uuid)`, `save_brief_draft(uuid,jsonb,bigint,uuid,text)`, `share_brief(uuid,uuid,bigint,uuid,text)`, `read_brief_workflow(uuid)` and `transition_brief(uuid,text,bigint,uuid,text)`. Their definitions fix search paths and check caller membership. Grant only the three named read predicates `can_work_brief`, `can_read_brief_revision`, `is_assigned_brief_freelancer`; internal mutation helpers stay inaccessible.
2. **007 also:** revoke authenticated access to the old four-argument `brisk_test_api.save_brief_draft`, four-argument `brisk_api.save_brief_draft` and five-argument raw `brisk_api.append_brief_revision`. Update Brief-only legacy release/approval/comment guards and add the restrictive `brief_comments_boundary` SELECT policy. Save does not Send or approve. Script/video release remains manual and Studio-internal comments stay private.
3. **008:** add protected `brief_visibility`, populate one record per existing project and set a Client history floor. Replace predicates so every active project Client can work on a visible Brief, with assigned Freelancers retaining preparation access. Revoke the selected-person share overload; grant the four-argument project-wide share and temporary Make private commands; replace workflow/handoff functions. This is an intermediate state only: keep users paused until 009 is verified.
4. **009:** make existing current Briefs visible to active project Clients, advance affected project revisions, retain the latest head as the Client history floor, add `CHECK (NOT is_private)`, and revoke Make private from PUBLIC/anon/authenticated/service_role. On a clean 001–006 upgrade, 007 has no collaborator rows, so 008 marks existing projects private and 009 advances every such project's revision. Existing Brief revisions are retained; earlier private preparation is not opened as history. Unsupported extra fields in an existing head stop 009 for review; never delete or silently publish them. Bulk migration changes do not create one user audit event per project.

Only `brisk_test_api` stays exposed through the Data API. Private schemas remain unexposed. No Auth settings, account/membership changes, invitations, billing, Shade/Mux integration, Production deployment or broader Staff permission implementation is included.

### Gates before execution

- **Current database and access:** project-scoped read-only Supabase HTTPS access is configured and verified. It can read catalog and backup metadata; it cannot apply updates. CLI 3.1.0 remains exercised only inside a disconnected disposable container. Its reviewed execution path needs separately authorised database connectivity; HTTPS secret substitution alone is not a raw PostgreSQL password/TCP connection. The 13 November transport review found no configured VPN/TCP route and no exposed tool to activate one. The runtime documents raw TCP through its managed Tailscale path; ordinary HTTPS access is insufficient. A trusted authorised operator with direct database connectivity is the supported alternative, but secure delivery of the exact local migration files remains unresolved. No remote CLI connection was attempted and no wider token was requested. Details: `/workspace/shared/brisk-supabase-connection-review-20261113/EXECUTION-ACCESS.md`. No `supabase/config.toml` is present. Do not broaden token permissions, mint temporary login roles or run hosted commands without concrete approval. Never paste credentials into chat or route them through the Vercel secret.
- **Source recovery:** final wiring is checkpointed, clean-checkout tests/build passed, and the complete source/history ZIP was locally restore-checked. External download is deferred at Tom's request after the cloud file link failed. Proceed with preparation, but do not mark an external receipt verified or silently claim this gate is closed. Any decision to roll out without that independent copy must be explicit.
- **Database recovery:** the direct Management API confirms completed physical backup **2245872086** at **12 November 2026 18:10:03.755 UTC** (13 November 05:10:03.755 AEDT); PITR reports disabled. Fresh direct read-only queries confirm all six observed activity timestamps precede it. Tom's dashboard independently listed this recovery point. His subsequent read-only timestamp results all predate it; the newest returned value is Auth updated at 11 November 20:04:20.996344 UTC. This checks those six dates only, not direct/deleted/schema changes or restoration. The backup remains untested. In [Supabase Backups](https://supabase.com/dashboard/project/ujfxeoyfpobxvvhdxqnu/database/backups/scheduled), record a current completed recovery point, identifier/time, retention expiry and what restore covers (database/schema/data/Auth/history). Confirm the authorised operator can restore it and record the supported procedure and expected downtime. Confirm coverage of current work and the paused rollout window, or explicitly agree a precise loss window. Audit timestamps alone do not prove coverage. A restore rehearsal needs separate approval if it restores hosted state or creates resources; if unavailable, explicitly record and accept that untested limit before rollout. Storage/media, external settings and code are separate from database backup. Do not export Auth secrets or assume PITR.
- **Read-only preflight:** run [the prepared query](../supabase/checks/http-rollout-preflight.sql) against the selected test project. It was checked locally against disposable PostgreSQL 17/001–006. Expect no three new tables, function fingerprints/overloads matching the retained 001–006 baseline, migration-role schema rights/Auth references, and zero heads needing review. Read the migration ledger separately if it exists, and the hosted-only aggregate Auth timestamps shown in comments. Confirm only `brisk_test_api` is selected in Data API settings. Any new migration/object or changed fingerprint needs investigation; do not blindly repair history.
- **Prior catalog evidence:** the final named constraints/columns/relations, grants, triggers, indexes, defaults and function comparisons are already retained. No newly discovered reason requires fetching every definition again. Refresh action-time fingerprints/history/permissions and investigate changes. The first two captures used labelled message projections; supplemental and structural captures retained supplied JSON. PostgreSQL GNU/musl, managed-role and timeout differences remain documented, not silently discarded. The new preflight is a supplement, not a claim of fresh complete parity.

### Supported history repair and migration mechanism

The official npm package currently reports **Supabase CLI 3.1.0**. Its pinned source is [tag v3.1.0, commit d4fc0e5](https://github.com/supabase/cli/tree/d4fc0e5bbd65b3ade802e956d6df1cddab2e65a3). Read-only source inspection confirms `migration repair --status applied` and explicit `--remote=<project-ref>` targeting. The old `--linked`-only instructions must not be copied unexamined. The official Linux x64 musl package was downloaded with its npm SHA-512 integrity verified. Its binary reports 3.1.0, and its actual help, explicit custom database targeting, six-version repair and three-migration push were exercised offline. Binary SHA-256: `79c5ac716dcf9581c928e5e97cc09b263efc2d993add4402bff74f45eeefdf9f`. Hosted authentication/targeting still requires verification. Do not install “latest” and assume these details still apply.

**Historical command plan, now completed by Tom on his Mac:** see the 14 November resume checkpoint above. Preserve these for reference; do not repeat history repair:

```bash
supabase migration repair --remote=ujfxeoyfpobxvvhdxqnu --status applied 202610300001 202610300002 202610300003 202611100004 202611100005 202611100006
supabase migration list --remote=ujfxeoyfpobxvvhdxqnu
supabase db push --remote=ujfxeoyfpobxvvhdxqnu --dry-run --skip-vault
```

Repair reads the six retained migration files and records their history; it does not execute their schema SQL. In 3.1.0, ledger provisioning (if needed) is a separate transaction, followed by one transaction for the six repairs. Always provide all six explicit versions: omitting them selects repair-all and can replace the ledger. No reset, improvised ledger INSERT, blind rerun, `--include-all`, seed, roles or Vault sync. Require the subsequent dry-run to name **only 007, 008, 009**. `--skip-vault` avoids unrelated Vault updates. Do not use blanket `--yes`/`SUPABASE_YES`; current CLI side-effect documentation also permits automatic network-ban clearing under that setting.

A remote CLI connection can mint a temporary login role when no existing database password is supplied, even while preparing a command. That is an additional hosted credential action, not a read-only metadata check. Configure an approved existing secure connection and verify its side effects before running even a remote dry-run; do not print passwords or pass secret-bearing URLs in command arguments. No connection/configuration changes were made in this review.

**New execution finding:** CLI 3.1.0 preserves explicit SQL transaction boundaries. Migration 009 contains its own BEGIN/COMMIT, and the CLI inserts its history record *after* that COMMIT. Therefore 009's data/schema changes can succeed while its history record is absent. 007/008 use ordinary per-file batches; the three-file rollout is not one atomic transaction. This is now reproduced with the actual CLI: a local trigger deliberately rejected the 009 history write after its COMMIT. The schema matched the successful run but history contained only eight versions. After verifying completed effects, repairing only 202611130009 produced nine versions without changing any Brisk rows or catalog fields. This is an injected SQL failure, not a tested network disconnect. The existing psql suite alone did not test CLI bookkeeping. If strict schema/history atomicity is required, propose a separately reviewed local packaging change and new hashes; do not silently alter these retained migrations.

After the remaining gates above, the proposed application command is `supabase db push --remote=ujfxeoyfpobxvvhdxqnu --skip-vault`, with the displayed exact three-file plan reviewed before confirmation. It is not authorised now.

### Completed offline rehearsal - 13 November 2026

Evidence: `/workspace/shared/brisk-cli-rehearsal-20261113/`. Actual pinned CLI binary inside disposable PostgreSQL 17 Alpine, `--network none`, no published ports, no hosted credentials and original migrations mounted read-only. No repository dependency/configuration changes. A noninteractive command initially refused to run without confirmation and changed nothing. `--yes` was used only for this physically disconnected local custom-database target; this does not authorise blanket hosted confirmation.

- Built retained 001–006 with the existing synthetic regression fixtures: seven projects and seven Brief revisions across five Brief heads. History was absent, matching the supplied hosted observation.
- Explicitly recording the six versions created the ledger and left all checked Brisk catalog fields and all 24 tables' rows identical. The dry-run selected exactly 007, 008 and 009.
- Applying all three succeeded and recorded nine versions. All original rows were preserved; only the intended +1 revision on each existing project changed. Current-head history floors were correct, all 27 tables had RLS, new tables had no direct app grants, old save/raw append/selected-person share/privacy commands were denied and current save/project-wide share remained allowed.
- Forced 009 history failure and recovery behaved as described above. An independent baseline fixture with an unexpected legacy head field stopped 009 and preserved every pre-existing row, including project revisions and the synthetic private text. 007/008 remained committed: this confirms the pause/forward-recovery requirement.
- The [remaining hosted check](../supabase/checks/http-rollout-remaining-checks.sql) passed locally: zero unsupported heads in the normal fixture and one in the deliberate failure fixture. It returns one row of counts and account permissions, no business contents. Tom's subsequent hosted SQL Editor screenshot returns one project, one current Brief head, zero heads needing review, checking role postgres and all four permission booleans true. This closes these checked prerequisites for that account; it does not establish rights for a future CLI connection. One head is not a total revision count. Evidence: `/workspace/shared/brisk-rollout-review-20261113/remaining-checks-user-screenshot.json`. Do not create history in the dashboard manually.

This rehearsal does not test hosted Auth, PostgREST, managed-role attributes, a backup restore or live HTTP acceptance. Application source, migration bytes and original archives are unchanged.

### Deployment order and acceptance

1. Recheck final source/migration fingerprints and recovery gates. Build the compatible source in an isolated verification copy once approved, never over the live dev server's `.next`. Preserve the full source and verify the exact deployed runtime inventory; a runtime-only upload is not the backup.
2. Stage a new **protected Preview** with `alias: []` and automatic alias assignment disabled using the previously verified Vercel mechanism. Retain Vercel Authentication and project-wide settings. Configure exactly the five existing variables in both runtime and build configuration: `NEXT_PUBLIC_BRISK_TEST_ENABLED=true`, `NEXT_PUBLIC_SUPABASE_URL=https://ujfxeoyfpobxvvhdxqnu.supabase.co`, the existing securely supplied modern `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `BRISK_TEST_DEPLOYMENT_MODE=public-synthetic-test`, and `BRISK_TEST_PUBLIC_ORIGIN` equal to the canonical origin above. Never place `VERCEL_TOKEN` or a service-role key in app/build configuration.
3. Require READY, correct target/source, unchanged protection and unchanged canonical alias. The unique staging URL does not equal the configured origin, so its connected screen/API must remain unavailable there. This is expected, not proof of hosted integration; do not weaken the origin gate or add a protection bypass to test it.
4. Pause all synthetic testers, including old Preview links and direct callers; preserve unsaved text and drain requests. Agreement to pause is not a technical write lock. If quiescence cannot be ensured, stop and propose a separately approved maintenance mechanism. Perform the approved metadata-only history repair, then the exact migration sequence, keeping testers paused through intermediate 007/008 states.
5. Before alias cutover, verify 001–009 ledger state against actual schema, policies, grants, definitions and data effects. Require 27 Brisk RLS tables (three additions), no direct application grants on the new tables, no private visibility rows, validated always-visible constraint, correct history floors/revisions and preserved row counts/history. Confirm new five-argument save allowed, old saves/raw append/selected-person share/Make private denied, private helpers closed, and only the intended schema exposed. Compare names and attributes; counts alone are insufficient. Verify PostgREST's supported schema-cache refresh path and new signatures; any explicit refresh request belongs in the rollout approval.
6. Only after database checks pass, move the canonical alias to that READY compatible Preview. Verify the alias and real request-origin behaviour. Refresh sessions. With separately authorised existing synthetic accounts, check Staff create, both Client roles opening the Brief, shared save/reopen, stale-save reconciliation, exact-key retry with one resulting revision/audit operation, unauthenticated/unrelated-project denial, and no internal comments. Check Save creates no Send/approval event. If testing Send/approval or membership revocation requires writes, include the exact synthetic scenario in approval; never create accounts/grants just to obtain coverage silently.

### Failure response

- Before any schema change: stop on missing backup, unexpected history/drift, unsupported legacy fields, failed build, wrong target/protection or an unexpected dry-run. Keep the old alias.
- History repair fails: inspect the ledger and provisioning state before retrying. Do not replay schema SQL or infer success from a command timeout.
- 007/008/009 stops or the connection drops: keep users paused, inspect the actual catalog and ledger. Earlier files may already be committed. For 009 specifically, absent history does not mean rollback. Verify all 009 effects and unchanged source before proposing a supported repair of **only 202611130009**; that recovery repair needs explicit approval. Do not rerun a committed ADD CONSTRAINT/backfill blindly.
- After 007 commits, the old frontend is incompatible with the new save contract. Alias failure is not permission to reopen the old app. Keep testing paused and prefer a reviewed forward fix. No automatic regrant of old saves, down migration, table drop or restore.
- A restore can discard new Briefs, handoffs and approvals, and does not restore Vercel aliases/settings or external storage. Preserve any new work and review the exact loss/downtime and coordinated application state before a separately approved restore.

**Remaining execution gates:** supported hosted Supabase execution access and remaining recovery/preflight evidence; independent external preservation of the final source; an enabled build using the approved deployment configuration; concrete approval of the exact hosted changes and acceptance scenarios. The local HTTP implementation and prior SQL tests are ready inputs, not a production-readiness claim.

## Next small steps

**Current local change:** Briefs are always visible to active project Clients. Privacy is deferred, including its RPC and old mock flags. See [the current contract](shared-working-brief.md#current-decision-always-visible---13-november-2026). The approved always-visible Preview above contains this correction; the original consolidation checkpoint predates it.

1. Review the completed local HTTP wiring and its evidence. The visibility checkpoint and HTTP checkpoint are saved; the exact HTTP checkpoint passed clean-checkout tests and an unconfigured production build as recorded above. Keep Save, Share, Send and approval separate.
2. Follow the 14 November resume checkpoint: Mac execution access, six-version history repair, exact dry-run and external preservation of the committed backend branch are now established. Prepare the matching protected Preview for approval, then resolve recovery limits and the coordinated 007-009 rollout. Do not repeat the failed download, history repair or historical 007-only plan.
3. Only after that separate approval, perform the coordinated hosted test and check real synthetic accounts, repeated saves and cross-account access. The local tests do not replace that acceptance check.

The project does not need a full Loom or complete Notion migration to proceed. Record accepted answers in the architecture document, keep this handover short and current, and keep detailed historical evidence clearly labelled.

## 20 November: authorised hosted fake-only durable proof

See [hosted fake Brief allowance](hosted-fake-brief-allowance.md). Local exact-migration concurrency/restart/disable proof, 411 tests, TypeScript and isolated build passed. Rollout is limited to migration 011 and the existing protected synthetic preview. Receipts in `/workspace/shared/brisk-hosted-fake-guard-20261120` distinguish completed publication from pending browser QA. No live provider/key use is authorised by this proof.

## 20 November: live Brief preflight, blocked and inactive

Tom authorised the bounded live pilot, with local mocked preflight first and explicit schema/rollout review before hosted changes. See [live Brief preflight](live-brief-preflight.md). Prepared an unmounted server-only transport/guard and unapplied migration 012, seeded disabled and separate from the consumed fake allowance. Sixty-one focused tests, full TypeScript and the local PostgreSQL default-disabled/concurrency/restart/rollback proof passed. Official OpenAI docs returned tunnel 403; no model-compatible complete-request token counter is verified. No route, production contract, real credential binding or hosted allowance was activated; no deployment/provider call occurred. Do not treat mock contract/token counts as live readiness. Next: Dot's official-documentation evidence, then resolve the counter and review exact schema/rollout. Receipts: `/workspace/shared/brisk-live-preflight-20261120/PREFLIGHT.json`.

## 20 November: separate count/generation preflight supersedes local-tokeniser proposal

Tom authorised one free provider count then one separately requested synthetic answer, combined at most USD 0.01. Prepared independent durable claims and a server-authenticated count receipt, with both phases disabled and no mounted route/key binding. Unapplied migration 012 is revised; existing hosted fake migration/consumption is untouched. Original managed cloud: 77 focused tests, full TypeScript, and exact SQL network-none disposable Postgres concurrency/restart/rollback proof passed. Receipt and hashes: `/workspace/shared/brisk-count-generation-preflight-20261120/PREFLIGHT.json`. No full-suite/build rerun, hosted change or provider request is claimed.

See [the current preflight and exact rollout](live-brief-preflight.md). Dot must review count API schema/equivalent input and the proposed domain-separated receipt signing before wiring the server routes and approving hosted migration/deployment/activation. Key scope was user-reported and prior dummy inheritance proved; current key eligibility remains unverified without reading or calling it. Count and generation require separate activation and separate Dot clicks, no automatic generation or retry. Both claim records survive restart/disable. No new secret, network/permission/billing change, production work or Mac execution.

## 20 November: disabled live count/generation handlers and UI wired locally

Dot reviewed the official count schema and authorised disabled local wiring only. Original managed cloud, same branch/HEAD. `live-brief-api.ts` binds the existing authorised reader and four checked RPCs; empty POST count/generation and read-only GET status take no caller prompt/count/proof. Key resolution is lazy and server-only. The precise count and separate generation control reuse the connected assistant composition; Clients/Freelancers have no live entry. The server authenticates the persisted receipt, enforces freshness and rechecks saved access/source before displaying a returned result. Count/generation caps remain independently durable and disabled.

Unapplied 012 SHA-256: `e34ed9812bb1dacdbf72c3aa81f11bf192327ec2a080ee5a1f818c970b8e00d4`. Count now includes only identical model/instructions/input; no tools/conversation/history fields. Both payload pins were updated in SQL and code. Full suite: 486 passed; final changed-path run after the post-provider read check: 125 passed; current TypeScript and exact local SQL two-worker/restart/disable proof passed. Read `/workspace/shared/brisk-live-wiring-20261120/WIRING.json` for source hashes and exact evidence. No build, hosted migration/deployment/activation, provider call, credential read or Mac execution occurred. Desktop visual acceptance remains with Dot. [Current review/disabled-rollout plan](live-brief-preflight.md) supersedes earlier unwired/local-tokeniser instructions. Preserve all existing work and consumed fake/live claims; no reset.

## 20 November: reviewed live migration and disabled preview published

The subsequent authorised rollout supersedes the unpublished state above. Original managed cloud only. Isolated build passed; exact migration 012 SHA `e34ed9812bb1dacdbf72c3aa81f11bf192327ec2a080ee5a1f818c970b8e00d4` applied only to synthetic `ujfxeoyfpobxvvhdxqnu`. Both claims remain unused and disabled, contract/receipt absent; prior data/grants and consumed fake row preserved.

Protected Preview `dpl_82n7ymVfxF6Dgpq5fYeZMyvFJVXS`, unique `brisk-prototype-pax6j4qtz-brisk1.vercel.app`, is READY and owns the existing canonical preview alias. Source manifest `3f913907f4fb8422d42d23726af4ed5af9bb779a92c62be61531e127eb80f170`, base `96d1bef` plus reviewed patch, truthful backend-foundation branch metadata. Retained rollback `dpl_65L3hJybzFa5M4xLWiYxaq5e5uJv` READY; other aliases unchanged. Anonymous canonical access redirects to Vercel login.

Compiled local count/generation/status each returned 503/not_ready; authenticated hosted UI/503 checks remain with Dot. No provider key read, provider request or activation. Exact receipts and browser steps: `/workspace/shared/brisk-disabled-live-rollout-20261120/ROLLOUT.json` and `BROWSER-CHECK.md`. See [live Brief preflight](live-brief-preflight.md) for the separate count-only activation proposal. Do not reapply or edit 012, re-arm the fake row, or activate generation implicitly.

## 20 November: temporary disabled QA page prepared locally

Dot cannot issue the required POSTs through current browser controls, and this cloud executor has no authenticated browser tool. The [local temporary QA page proposal](disabled-live-qa.md) adds one first-party button for exactly the three fixed, empty disabled requests. It needs only normal Vercel access, not Brisk app credentials. Server gating requires explicit disabled preview and no contract; stale-page requests carry no app bearer and are refused before SDK/key/provider access after activation. Existing live handlers, business data and allowances are unchanged. Publication is pending review; no hosted action or provider call occurred. Remove all temporary QA runtime files from the activation source. Local evidence: `/workspace/shared/brisk-disabled-qa-ui-20261120/`.

## 20 November: temporary disabled QA page published for Dot

The reviewed QA proposal was subsequently authorised for one isolated build and protected preview update. Build passed; current canonical deployment is `dpl_F9iK5XfhzvzquDvJDKw5T4LM3stV`, READY, unique `brisk-prototype-qi8sw801k-brisk1.vercel.app`. Manifest `9b78ae8ac98c5dd08de53e7b32d166dc02e055211835d94d11d8cbac7fe80824`, branch `codex/backend-foundation`, base `96d1bef` plus reviewed patch. Both previous rollback deployments remain READY; only canonical alias changed and normal Vercel login protection remains observed.

QA flag enabled only in this deployment; live disabled, no contract supplied. Post-cutover read-only verification confirms both live claims disabled/unused, no contract/receipt, fake consumption and existing business data/functions/grants/history unchanged. No provider key access/call, migration, activation or Git publication. Compiled local HTTP route checks pass; headless visual check timed out. Dot owns the remaining normal protected-browser check at `/test-connection/disabled-qa`, clicking **Run disabled checks once** once and reporting all three 503/not_ready outcomes. Do not remove before evidence collection. See [QA proposal and receipt](disabled-live-qa.md); full records `/workspace/shared/brisk-disabled-qa-rollout-20261120/ROLLOUT.json` and `BROWSER-CHECK.md`. Remove QA files from active source/manifest and verify canonical 404 before any later live phase is armed.

## 20 November: hosted disabled acceptance passed; temporary QA removed

Dot verified all three 503/not_ready/PASS results from one click in cloud tab 18. Original managed cloud then removed only the five temporary QA files, preserving copies, tests and deployment evidence. No QA flag/import remains in active source. Existing clean runtime matches retained deployment `dpl_82n7ymVfxF6Dgpq5fYeZMyvFJVXS` exactly; no new deployment was needed. Canonical alias restored there (HTTP 200, request `sfo1::trf5x-1795144450513-595f7ef94c9c`); other aliases, temporary deployment and original rollback preserved. Live disabled/no contract, both live claims still disabled/unused; no hosted data mutation or provider call. 32 API tests and TypeScript pass. Dot's remaining check is normal authenticated canonical `/test-connection/disabled-qa` navigation: expect 404, no button, stop. No Brisk login or provider request for that check.

Evidence and prospective count-only parameters: `/workspace/shared/brisk-disabled-qa-closeout-20261120/`. Count-only deployment remains proposed, with SQL disabled during deployment verification and generation false even after a separately reviewed count arm. No activation is included. See [QA closeout](disabled-live-qa.md).

## 21 November: richer synthetic status trial prepared, hosted preflight blocked

Tom authorised one count and one answer, US$0.01 maximum, with Dot testing. The
fixed synthetic v1/v2/cut scenario is now wired through the existing adapter and
panel behind the distinct `luna-status-v1` contract. It does not represent the
hosted dogs project's actual state. Unapplied migration 015 creates a separate
one-use allowance and four narrow RPCs; existing functions/claims stay intact.
543 tests, TypeScript, isolated disabled build and local network-none PostgreSQL
concurrency/restart/rollback proof passed. No hosted mutation or provider call.

Read-only Vercel preflight verified the safe canonical fallback. The Supabase
management read returned 401; current hosted claims cannot be reverified and 015
must not be applied until the existing authorised management connection works.
This is not evidence of an OpenAI key problem. No secret was displayed or changed.
Dot should coordinate secure restoration of that connection, confirm current
provider terms and browser readiness, then follow the bounded rollout. Do not
reset any old allowance or ask Tom to paste keys into chat. Full plan:
[Live project-status trial](live-project-status-trial.md). Exact hashes/results and
Dot handoff: `/workspace/shared/brisk-status-live-preparation-20261121/`.

## 23 November: internal ChopChop chat prepared and tested locally

Tom scoped the first rollout to internal ChopChop videos. The existing Brief
acceptance is complete for the synthetic preview. The next slice adds private
text conversations per project for Studio Admin and Staff inside the existing
connected test workspace. This first version has a manual refresh. Local SQL
verified staff access, project separation, Client and Freelancer exclusion,
revocation, one audit entry per confirmed send and unchanged Brief revision.
The browser fixture verified sign-in, open, send and refresh at desktop size.
The full regression passed 544 tests. See [Internal video acceptance](internal-video-acceptance.md)
for the exact chat rollout, recovery and first Mux check.

Original managed Codex Cloud only. Supabase management read-only recheck still
returned 401. Migration 016 is unapplied and no preview was changed. Separately,
the richer AI trial now allows its exact four RPC names in the actual server SDK
transport. Its prior isolated preview manifest predates that fix and must be
rebuilt for a later rollout. No provider call was made. A synthetic eight-second
clip is ready in `/workspace/shared/brisk-internal-chat-20261123/` for the Mux
proof once the signed test asset and server signing binding are available.

## 23 November: protected internal chat preview published

Tom approved just migration 016 and the protected Studio chat preview. Managed
Cloud applied 016 to `ujfxeoyfpobxvvhdxqnu`, verified its migration record,
private table and two RPC grants, and confirmed that 27 existing business tables,
88 existing functions, the saved dogs Brief and the prior AI allowances matched
the preflight. Migration 015 is still pending separately.

Vercel built the exact chat source manifest
`f97afbdb0db702fa5f2c147ab0a3c37a3fe7deef8f4b4d5f22390de57072a6c2` as READY
`dpl_3453Ro7VivbXYyrdNYyRmPjhKt81`. The existing canonical test alias points there
and still redirects unauthenticated traffic to Vercel login. The prior safe
rollback is `dpl_82n7ymVfxF6Dgpq5fYeZMyvFJVXS`. Live AI is disabled. Receipts:
`/workspace/shared/brisk-internal-chat-rollout-20261123/ROLLOUT.json`.

One normal hosted Studio Admin send-and-reopen check awaits the browser session.
The exact steps and database readback are in the same evidence folder. The hosted
fixture has no Studio Staff account, so Staff access is proven in the local test
suite. Keep the chat migration and preview separate from the AI status pilot.

## 23 November: hosted internal chat receipt

The signed-in Studio Admin reported seeing the synthetic message on the protected
chat preview. Managed Cloud read-only Supabase verification found one row for
`dogs`, with the exact text “please check the last title card.”, created at
10:15 am Sydney time, one attributed audit event and Brief revision 10 unchanged.
The note did not use the proposed test prefix. No repeat was sent. The browser
report does not separately confirm a fresh-tab reopen. Keep Staff permission
coverage labelled as local. Receipt:
`/workspace/shared/brisk-internal-chat-rollout-20261123/CHAT-ACCEPTANCE.json`.

Next is one signed Mux test clip and one persisted timestamped Studio review
note. Identify an existing Mux test environment first. The prepared eight-second
clip has passed local playback and seeking. Use synthetic content and the
protected test workspace for the hosted proof. Shade can follow when an editor
needs access to the originals.

## 23 November: private Studio cut review prepared locally

Tom verified ChopChop has an existing Mux Development environment and Video API
access token. The Development Signing Keys page was empty. Requested one
Development signing key, confined to the protected Brisk test Preview branch.
The upload uses the existing account and the eight-second synthetic fixture.
No hosted asset or deployment has been created for this slice.

The local slice binds one immutable media version to one Mux signed playback ID
and ready MP4 rendition. Studio Admin and Staff can save a note at the playhead
and reopen the cut at that time. Signed URL issuance requires a verified Studio
session and the exact cut, and expires after ten minutes. Migration 017 remains
unapplied. Local checks passed 547 Vitest tests, TypeScript, the disposable
Postgres foundation and cut review, and Chromium playback with a mocked saved
note that reopened and sought to 4.125 seconds. See [Internal video acceptance](internal-video-acceptance.md)
and `/workspace/shared/brisk-internal-cut-local-20261123/RESULT.json`.

## 23 November: signed Studio cut review preview published

Tom approved the exact 017 transaction and one synthetic `dogs` cut. Managed
Cloud applied it in `ujfxeoyfpobxvvhdxqnu`. The only existing-table inserts are
one media asset and one immutable media version. The verified version points to
the ready signed Mux Development `highest.mp4`. The saved Brief revision 10,
existing chat, 91 existing functions and previous AI allowances matched the
preflight. Migration 015 remains separate.

Protected Vercel deployment `dpl_6GThLdgGrfrrKFDKB8z3vymkCXbU` is READY and the
canonical test alias points there. The protection redirect is verified and
`dpl_3453Ro7VivbXYyrdNYyRmPjhKt81` is the rollback. Studio chat and cut review
are enabled on that preview. Live AI is disabled. Deployment receipt:
`/workspace/shared/brisk-internal-cut-rollout-20261123/ROLLOUT.json`.

The signed-in playback and timestamped note reopen are pending. The exact
browser steps and read-only database verification are in that evidence folder.
This is the one synthetic Mux proof. No legacy Bubble webhook settings changed.

## 29 November - shared Script for the ChopChop pilot

The normal Script editor saves a Studio-private document for each connected
project. A save requires the last acknowledged revision. If another teammate
saved first, the editor retains the pending work and offers a recovery copy.
Older browser drafts can be imported by Staff when the server has no Script.

Send to Client publishes Words and Visuals from the exact saved version.
Clients open the released Script from Your projects after accepting their
invitation. Later edits need a new send. Studio comments, deleted rows, media
references and transcript metadata stay in the working document. Ask Brisk
reads the selected saved revision through the same authenticated Script read.

Production needs a separate Supabase project, a confirmed address, configured
sign-in and a verified first ChopChop Studio. The current browser connection
and sign-in configuration are bound to the synthetic preview. Add production
configuration for the selected database and exact origin before serving real
data. Run the working-schema migrations against a fresh database, leaving out
the legacy synthetic AI allowance fixtures. Verify backup restoration and
all five roles before inviting the team.

The next shared production stage is Edit. Join persistent review versions to
private Mux playback and keep originals in assigned Shade folders. Verify a
Staff upload, playback from a second session, exact-version release and Client
review before adding Masters. Mux upload/signing access, a verified Shade
project root and a verified Resend sender still need configuration. Resend
invitation delivery has a disabled integration in preview. Review alerts and
reminders still need to be connected.

## 30 November - live Brisk address confirmed

Tom chose `https://my.briskapp.io` for the signed-in Brisk app, starting with
ChopChop. The public marketing and waitlist site will continue at
`https://briskapp.io`. Tom approved creating the empty `brisk-app` Vercel
project under `brisk1`.

The existing `brisk1/brisk-prototype` Vercel project serves the protected
`brisk-studio-preview-brisk1.vercel.app` preview and has an older production
deployment at `brisk-prototype.vercel.app`. A dedicated production project
will let both existing addresses continue serving their current builds.
The Vercel API confirmed the team and returned HTTP 403 on project creation
with "You don't have permission to create the project." A follow-up lookup
still returned HTTP 404 for `brisk-app`. The existing production and preview
deployment IDs matched the preflight.

Tom created `brisk-app` from his Vercel session. His Brisk team dashboard
shows the project with no production deployment and a Connect Git action.
The cloud credential could not independently read the new project through
the API.

Tom connected `my.briskapp.io` to Production in the new project and saved
the GoDaddy CNAME for `my` to `10cfa180de006555.vercel-dns-017.com.`.
The [Domains dashboard](https://vercel.com/brisk1/brisk-app/settings/domains)
shows the domain is properly configured and awaiting a production
deployment. Its default Vercel hostname is `brisk-app-blue.vercel.app`.

Next, prepare the production Supabase connection and sign-in for the
exact `https://my.briskapp.io` origin before deploying. Verify HTTPS and
signed-in access on that hostname after the first production deployment.

Tom approved the additional US$10 per month for the Brisk Supabase project
`brisk-production`. The project was created in Sydney (`ap-southeast-2`)
and Supabase reports `ACTIVE_HEALTHY`. Its reference is
`rfwavxyxgxcezfhsznjq` and its public API base URL is
`https://rfwavxyxgxcezfhsznjq.supabase.co`. A read-only check confirmed that
it is awaiting the Brisk schema. `brisk-foundation-test` is the existing
Sydney project used by the protected preview.

Tom has the Brisk Production Mux upload and playback signing credentials
stored privately. The production configuration and a manifest of variable
names can be prepared locally. The import and activation of provider
credentials are separate from creating the empty Vercel project.

### Production schema and sign-in prepared locally

The [production migration list](../supabase/setup/production-migrations.txt)
selects 20 migrations for a fresh database. It includes shared Studio work,
enrolled owner setup, invitations, client Chat, Script and Edit. It omits the
synthetic workspace and AI allowances, the internal review pilot, and the
preview-bound reference video storage policies. The disposable PostgreSQL 17
rehearsal confirmed that the schema starts empty and passed the existing owner
setup, invitations, Chat, Script and Edit permission checks.

Local browser checks used simulated Auth and database responses. The live
hostname configuration redirected a signed-out visitor to Google sign-in.
A simulated Staff session reopened the workspace with the role returned by
the database and the test controls hidden. TypeScript and 75 focused tests
passed. A read-only check found PostgreSQL 17.12 and an empty migration
history on `brisk-production` before rollout.

Tom approved applying the 20 migrations. Supabase's migration API applied
them in order to `brisk-production`. The
[production receipt](../supabase/setup/production-migration-receipt.tsv)
maps each SQL file and SHA-256 checksum to its generated Supabase version.
Use this receipt for future deployment planning, since the production
versions differ from the filenames. Production has zero Auth accounts,
Studios and enrolled owners. Read-only checks confirmed private shared
tables, anonymous access denied on the checked commands, and server-only
registration of Edit uploads. A direct call to the signup function refused
an uninvited Google address. The preview's migration history still has 31
entries and ends with its original shared Edit migration.

Tom approved the production URL, signup hook and restricted Data API
configuration. The Supabase Management API returned HTTP 403 for both
settings reads and for the scoped Auth update. The cloud SQL connection
confirmed the signup function and API schema exist. An account with
production settings permission can complete the steps below in the
[production dashboard](https://supabase.com/dashboard/project/rfwavxyxgxcezfhsznjq).
The API schema should be added to the current Exposed schemas list.

Tom set up the production URLs, invite-only hook and restricted schema in
the dashboard walkthrough. He created a separate `Brisk Production` Google
OAuth web client with the production origin and Supabase callback, then
confirmed saving the Google provider in `brisk-production`. The cloud
connection can verify database permissions but still lacks settings read
access. A read-only check found zero accounts, Studios and owner enrolments.
Tom then approved enrolling his ChopChop Google address as the first
owner. Production has exactly one enrolled owner. A direct hook check
allows that Google address and refuses an unrelated address. The first
live sign-in will create the Auth account and let Tom set up ChopChop.

Tom's `brisk-app` dashboard shows all four production configuration
variables saved for Production, with Vercel system variables enabled.
The cloud Vercel credential still returns HTTP 404 for this project.
Tom approved committing and pushing the tested rollout. The source checkpoint
is `a62ea3f0a9918ac7536d7e2e714be8bf709b0193` on GitHub's
`codex/backend-foundation` branch. TypeScript and 70 focused tests passed.
`main` points to the older prototype. Staging requires access to `brisk-app`
and production staging approval. The plan is to build for Production
without assigning the live hostname, then verify the release before
assigning `my.briskapp.io`.

1. Add `brisk_test_api` to the Supabase Data API exposed schemas, leaving
   the underlying Brisk tables and private functions outside the Data API.
   Enable the Before User Created hook
   `brisk_private.before_google_signup` before enabling Google sign-in.
   This hook permits an enrolled first owner or active invitee. Confirm the
   founding owner's exact Google account before enrolling it.
2. Give Supabase Auth the site URL `https://my.briskapp.io` and the exact
   redirect URL `https://my.briskapp.io/studio-onboard`. Give the production
   Google OAuth web client the callback
   `https://rfwavxyxgxcezfhsznjq.supabase.co/auth/v1/callback`. Google
   provider credentials belong in Supabase Auth.
3. On the `brisk-app` Production deployment, set
   `BRISK_PRODUCTION_ORIGIN=https://my.briskapp.io`,
   `NEXT_PUBLIC_SUPABASE_URL=https://rfwavxyxgxcezfhsznjq.supabase.co` and
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the production publishable key.
   Enable `BRISK_PRODUCTION_ENABLED=true` on the approved build. This
   connection is separate from the protected test preview.
4. Verify an unrelated account is refused, the enrolled owner can finish
   setting up ChopChop, and an invited teammate can open the workspace with
   their database-assigned role. Verify an invited client only sees their
   assigned project. Check these on the live hostname before inviting the
   wider team. Mux, Resend, Shade and Ask Brisk activation follow separately.
