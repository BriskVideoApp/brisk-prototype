# Frontend test reconciliation

10 November 2026. Tom approved resolving the 31 existing frontend test failures against the approved UI, prioritising defaults, invitations and permissions. Deadline editing remains excluded from the connected test workflow.

Same cloud checkout, branch `codex/unified-brisk-prototype`, HEAD `264549972f400d5b9d7869d4ac1eec2035a35c69`. The cloud runtime was confirmed running/connected with current observations. Existing dependency updates and foundation work were preserved.

## Reconciliation against approved decisions

| Former failures | Approval and correction |
| --- | --- |
| 13 follow-up onboarding tests | 1 November removal of contextual/crew questions: start with production model, then video types. Preserve delayed advance, pressed state, saved answers, custom types, explicit multi-select submission and keyboard coverage. Test legacy contextual-step redirection rather than reinstating the removed question. |
| 1 initial onboarding test | 2 November website-first flow: test normalised website input and add a separate manual name/description validation test. |
| 3 navigation tests | 1 November persistent Client portal sidebar: assert product shell for portal routes with or without Test mode/preview. Keep onboarding clean-entry checks and existing scope-denial tests. Shell appearance is not an authorisation assertion. |
| 2 project/invitation tests | 2 November first-project and Brief-responsibility decision: first Studio project starts In Production with unsent Studio-owned Brief, subsequent project stays Queued. Ordinary invitations preserve status, stages and Brief snapshots. Add queued invitation coverage and an explicit mock sendBrief handover test, which must not start a queued video. |
| 1 branding test | 2 November deferral of custom portal colours: onboarding retains the existing purple palette in workspace and portal rather than copying a legacy custom-colour draft. |
| 11 deadline tests | 4 November calendar-first dialog: select a date before the change/proposal form, use current optional-message labels and agreement actions, and open Stage timing separately. Preserve direct-save persistence, cross-tab stale-write rejection, proposal/other-side agreement and permission assertions. |

Source: the corresponding dated entries in `Docs/desktop-design-baseline.md`. No application component, style, permission function, mock dataset, database migration or hosted setting was changed. Five test files changed. No test was skipped or marked as expected failure; four additional cases increased the suite from 162 to 166.

The old checkbox test dispatched a JSDOM keydown and expected browser-native activation. The corrected unit test checks a focusable native checkbox and change handling; actual Enter/Space activation was separately exercised in Chromium. This does not substitute a synthetic click for a claim of keyboard verification.

## Verification actually run

- Full `vitest run --reporter=json --outputFile=/tmp/brisk-frontend-reconciled-final.json`: **166 passed, 0 failed, 0 pending**, 15 files. Includes all 23 backend boundary tests and all 42 deadline-flow tests.
- `tsc --noEmit`: passed after correcting a test-only unsupported query option found by the first type check.
- `node --test scripts/test-dependency-security.mjs`: all 3 passed. Dependencies were unchanged in this turn.
- `git diff --check`: passed.
- Running `/studio-onboard` and `/active-videos`: HTTP 200.
- Chromium on the existing mock onboarding, using synthetic Studio name/description and no Auth credentials: manual entry and profile confirmation; Enter advanced production selection; Space toggled TV Ads; Continue disabled with no video type and enabled after selection without auto-submitting; browser Back restored the production answer. Keyboard checks repeated at **1440px desktop width**. Screenshot retained. An initial DevTools Enter attempt omitted the character payload and did not activate the button; corrected native key events passed without application changes.
- Diff reviewed against the dated approvals. Existing scope-denial, template snapshot and permission tests retained. Frontend timing permission tests operate through compatibility groups; these are not hosted Auth or database security validation.

Evidence directory: `/workspace/shared/brisk-frontend-test-reconciliation/`, containing the final test JSON, log, screenshot and this report. Earlier baseline failure evidence remains in `/workspace/shared/brisk-security-review/`; it has not been overwritten.

## Explicit remaining limitations

These 31 failures were resolved through test reconciliation, without reverting approved product behaviour. This is not proof that the whole application is defect-free.

The calendar-entry stale-write test now reaches and passes its real rejection assertion. It does **not** cover or fix the separately identified Brief-entry deadline stale-write path. That issue remains a distinct repair gate before connecting deadline editing. The test-only Brief API's deadline exclusion remains unchanged.

No hosted schema/data/Auth changes, real clients, credentials, production connection, Shade/Mux work, commit, push or deployment. The previously approved exact Supabase-host allowlist addition and private-preview verification remain outstanding before connected sign-in. Database integration/security/privacy gates are unchanged. No production build was run during the active dev session.
