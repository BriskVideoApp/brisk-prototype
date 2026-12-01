# AGENTS.md - Brisk Prototype

You are working on Brisk, a SaaS for video production teams. This repository contains the approved mock prototype and a bounded, test-only backend. Read this file fully before doing anything else. Speak to Tom in plain language; explain technical terms when needed.

## Release workflow

Follow the [Brisk release workflow](Docs/brisk-release-workflow.md) for all Live and protected Preview work. Start from the exact released GitHub revision, preserve unrelated work in its own checkout, and publish to Live only with Tom’s explicit approval of the candidate SHA. This workflow takes precedence over older release notes and approvals describing CLI-only sources.

## Start here and preserve the work

Read `README.md` for setup/checks, `Docs/backend-test-foundation.md` for current architecture and product decisions, and `Docs/cloud-continuation-handoff.md` for the checkpoint and next steps. These four files are the current working guide. Dated reviews and the original PDFs are evidence, not current execution instructions. Do not depend on another chat or assistant's memory.

The authoritative working copy is this repository, `/workspace/brisk-prototype` in the original cloud workspace. Reviewed Brief/HTTP source has been consolidated here. `/workspace/shared` archives and older candidate directories are recovery/reference copies, not parallel places to implement features. Tom approved saving the complete consolidated work, including earlier UI changes, on `codex/backend-foundation` as a local Git checkpoint. Check `git status` and `git log -1` before editing; preserve any subsequent changes. No push is authorised.

Tom approved consolidation, documentation and fresh-copy local verification. On 13 November he also approved a local always-visible Brief checkpoint and browser wiring to the existing HTTP API for test project creation and Brief open/save. He subsequently approved saving the completed HTTP wiring, tests and rollout notes as a local Git checkpoint and testing a clean copy, including a production build in a separate folder. That approval does not authorise broader features or changes to the live test service.

Tom granted standing approval on 26 November 2026 to release requested Brisk changes to the protected Studio preview at `https://brisk-studio-preview-brisk1.vercel.app`. After checking a requested change, build and deploy the scoped update and move this alias to the verified READY Preview unless Tom asks to keep the work local. Keep Vercel Authentication enabled and retain the previous deployment for rollback. Use the permanent URL for testing and share it with Tom.

Local reads, documentation, reversible checks and previously authorised local implementation need no repeated approval. Obtain explicit approval for any other deployment or alias change, creating/switching branches, staging/committing/pushing/merging, running hosted migrations/history repair, changing hosted data/access/auth/settings/credentials, creating services, sending email or using real client data. Prepare the exact change and recovery plan before asking. Never put secrets, tokens, private environment files or browser profiles in the repository.

Read `Brisk DS/guidelines/Guidelines.md` before using any component; it defines the exact prefixes, token paths and missing-asset protocol.

## Working repository and approved rules

- Work in `BriskVideoApp/brisk-prototype` on `codex/backend-foundation`. The earlier `codex/unified-brisk-prototype` branch is preserved at its previous commit. Do not switch to or update `main`, or create another branch, unless Tom explicitly asks.
- Latest explicit user-approved decisions take precedence over older planning documents and screenshots. Existing code is evidence of current behaviour, not proof that a conflicting product decision was approved.
- The prototype exposes **Studio Admin**, **Studio Staff**, **Studio Freelancer**, **Client Owner** and **Client Teammate** access levels, defined in `src/data/prototype-permissions.ts`. Existing `Studio Staff`, `Studio Freelancer` and `Customer` strings remain compatibility groups. Job titles do not grant access. Current permission decisions in `Docs/backend-test-foundation.md` override older role restrictions in the desktop baseline and PDFs; code has not yet implemented every new decision.
- Never use legacy assets from `Brisk Visuals/Flow icons/`. Use the current `StageChip` stage presentation and approved assets exposed through `DsIcon` under `/public/brisk-icons/`.
- Keep ordinary prototype routes mock-only. The authorised backend and `/test-connection` are a separate synthetic test slice. Product plans do not authorise connecting other screens, production services or provider integrations.
- Preserve this branch's newer production flows, optional Storyboard, Animation, pinned Media, Client preview and project naming behaviour. Do not replace them with older fixed-stage or five-role guidance from `main` or Notion. Resolve material conflicts before changing the affected behaviour.
- The `brisk-*.md` files are reusable project guidance, not installed Codex `SKILL.md` packages.

## Ticket preflight

When asked to implement a ticket from any source:

1. Read the full ticket from its supplied source, using an available connector when needed. If inaccessible, ask the user to paste the full ticket before implementation.
2. Read relevant Brisk instructions, screen references and existing prototype/code. Look up available facts rather than asking the user to repeat them.
3. Treat the ticket as the working specification. Identify only material unanswered product decisions, conflicts or assumptions whose consequences could change the experience. Do not repeat questions already answered by the ticket or code, or reopen settled decisions without a material conflict.
4. If blockers remain, ask a short, grouped set of independent questions with a sensible recommendation and brief reason for each. Ask a short follow-up round only when an answer reveals another material dependency. Do not guess consequential product choices or implement blocked behaviour before it is resolved.
5. If there are no blockers, proceed with one-ticket-at-a-time implementation. The user does not need to repeat this preflight in every prompt.

Do not automatically run Matt Pocock's full Grill Me, To Spec or To Tickets flow, or generate a redundant specification. Use deeper discovery or ticket splitting only when requested or when the scope requires it; resolve the necessary scope decision first.

## Mission

Preserve the approved screens while developing and testing the agreed backend slices. The mock prototype is not evidence of working production services.

## Scope

- **Mock product UI plus test-only backend.** Supabase Auth/Postgres, shared command checks and restricted database operations support the bounded test workflow.
- **The test browser uses HTTP for project creation and Brief open/save.** Sign-in, access/setup reads and Send/approval retain their existing SDK path. See `Docs/test-http-api.md`. Local intercepted tests do not prove hosted behaviour; the published mock Preview still has the backend disabled and predates this wiring.
- **The protected Studio preview has standing deployment approval.** Local tests use fake users and a disposable local database.
- **Run relevant existing tests and type checks.** Use README commands. For documentation-only changes, check text, links and diff instead of application tests.

## Current design sequence

Tom approved desktop-first sequencing on 20 October 2026. Get the full desktop UI fixed and signed off before starting the mobile design pass. This applies to both Studio and Client-facing screens.

- Default reviews, recommendations, implementation and browser verification to desktop.
- Defer mobile layouts, mobile-only fixes and routine mobile verification until the full design is signed off, unless Tom explicitly requests mobile work for a particular task.
- Keep mobile findings for the later pass; do not make them the next active UI work or a blocker to desktop sign-off.
- Preserve existing responsive code and functionality. Deferring mobile work does not authorise removing it or deliberately breaking it.
- This sequencing supersedes older guidance requiring mobile-first design, parallel desktop/mobile work or mobile verification in every batch.

## Stack (kept deliberately small)

- **Next.js 15** (App Router)
- **Tailwind v4**
- **TypeScript** (strict, no `any`)
- **Brisk DS** - Yura's component library, sits in `Brisk DS/` at the repo root
- **npm** for installs
- **Supabase JS** for the bounded Auth/database test connection
- **Vitest / Testing Library** for local tests; disposable **PostgreSQL 17 in Docker** for database verification

Use the versions in `package-lock.json`; install with `npm ci`. No TanStack Query, no Zustand, no MSW, no Storybook, no Clerk, no React Hook Form. New services or libraries need Tom's approval.

## Where things live

```

brisk-prototype/

├── AGENTS.md                       ← this file

├── brisk-design-system.md          ← visual rules

├── brisk-production-journey.md     ← how filmmakers think

├── brisk-saas-patterns.md          ← roles, white-label, client portal

├── Brisk DS/                       ← Yura's components (do not rebuild)

├── Brisk Visuals/                  ← exported visual references; archived Flow icons must not be used

├── Docs/                           ← current guides, decisions and historical reviews

├── supabase/                       ← ordered migrations and local database tests

├── scripts/                        ← disposable database/concurrency runners

└── src/

	├── app/                        ← Next.js pages

	├── backend/                    ← shared commands, sessions and HTTP boundary

	├── components/                 ← mock UI and isolated connected test screen

	└── data/                       ← hard-coded mock data

```

## Project guidance routing

Before generating any screen, read the relevant project guidance:

- **Current desktop approval baseline and superseded patterns** → `Docs/desktop-design-baseline.md` (read alongside, not instead of, the DS component guidance).
- **Anything visual** (colour, type, spacing, components, states) → `brisk-design-system.md`
- **Filmmaker language, stages, statuses, terminology** → `brisk-production-journey.md`
- **Roles, white-label, client portal, onboarding** → `brisk-saas-patterns.md`
- **Component code** → import from `Brisk DS/`. Do not rebuild components that already exist there.

If a question spans multiple topics (most do), read all relevant guidance files.

## Design contract for future features

Preserve the approved design. A feature request is not permission to redesign its surrounding screens or repair unrelated historical mismatches.

### Mandatory existing-screen-first preflight

Before designing or changing any UI, including small fixes:

1. **Find the closest existing example in this app.** Search the code and approval baseline, then inspect the running desktop screen. Inspect the user's named reference first. Read the relevant component guidance and screen references. A screenshot alone is not enough to identify the implementation.
2. **Identify the exact implementation to reuse.** Name its file and actual React export or approved app composition. Compare the requested area with that example: layout, typography, spacing, icon treatment, actions, menus and interaction states. Do not choose a different arrangement merely because it also uses DS tokens.
3. **State the reuse decision before coding.** Give Tom one short sentence identifying the existing screen/pattern and what will be reused. Routine reuse within the requested scope does not require confirmation. If the user asks only for advice, explain the reuse recommendation without treating that as permission to implement.
4. **Reuse rather than imitate.** Import the existing component or use its approved composition and shared classes. If a private consumer contains the needed composition, extract the smallest shared composition and use it in both places, preserving the reference screen. Do not copy its markup/styles into a parallel implementation or create a near-duplicate component. Do not make a new primitive under the guise of extraction.
5. **Pause only the genuinely new part.** If no suitable approved pattern exists, or reuse needs a material visual/behavioural departure, describe the gap and propose the smallest change for Tom to approve before coding that part. Follow the DS missing-asset protocol when applicable. An incomplete search is not evidence that a new pattern is necessary.
6. **Compare before handoff.** Inspect the changed screen alongside the reference at comparable desktop widths. Check that the reused appearance and interactions match, review the diff for forks/overrides, and report any deliberate differences or unavailable verification. Do not claim a match from TypeScript or an HTTP response alone.

The existing app pattern and the DS contract must both be checked. Existing code does not override later approvals or Client/Studio visibility boundaries. Copying the appearance never grants another role's actions or exposes internal content. Where a new explicit request changes a pattern, record its exact scope in the desktop baseline.

Example: before changing Client video row actions, inspect `ProjectCell` on the main Videos page. Reuse its shared title/action composition and approved quick-action treatment, adapting only the permitted Client actions. Do not invent a separate Actions column or a different set of button styles unless Tom explicitly requests that departure.

Before changing UI:
1. Read the current [desktop baseline](Docs/desktop-design-baseline.md), [visual guidance](brisk-design-system.md) and relevant component-specific guide in `Brisk DS/guidelines/components/`.
2. Identify the actual reusable React export or approved app composition and inspect an existing consumer. The Figma `d-` catalogue describes design instances, not importable React components. Do not recreate a primitive, copy a consumer into a new fork or invent an export because a catalogue entry exists.
3. Reuse that component's variants and interaction states. Consumer CSS may arrange it, but must not override its colour, typography, padding, border, radius, shadow or focus treatment unless a scoped approval explicitly permits it.
4. Verify every new icon name in `src/components/video-review/DsIcon.tsx` and its mapped asset under `public/brisk-icons/`. Use `StageChip` for production-stage presentation. Do not install an icon library, inline paths, draw substitutes or revive the legacy `FlowIcon` export.
5. Check that referenced tokens and text-style classes exist in the running app. Do not guess a name, silently add a fallback or redefine global tokens in a feature stylesheet. Missing definitions and genuinely new patterns follow the DS missing-asset protocol; pause the affected part and ask Tom before inventing a solution.

The [baseline](Docs/desktop-design-baseline.md) is the current approval register. The [implementation register](audits/desktop-2026-10-20/data/implementation-register.json) tracks later audit work. Historical findings and screenshots do not override later approvals. In particular, preserve the approved quiet Media sort, tinted Brand Kit category cards and pink pulsing unread badges within their documented scope.

Before handoff, review the changed code for component duplication, visual overrides, undefined tokens and unapproved icon sources, then follow the existing verification rules. Distinguish ordinary controls from player overlays, artwork/swatches, rich editors and other specialised treatments. Reuse an approved contextual pattern without applying generic white-panel, border or shadow rules to it. An exception must name its scope and approval; a whole media stylesheet is not automatically exempt.

When Tom approves a new reusable pattern or changes an existing one, update the baseline with the date, scope, source and reference evidence. Update the relevant component guide only when its reusable contract changes. Keep design approval, implementation, browser verification and visual sign-off distinct. Do not create another competing DS document or claim Figma parity without evidence.

## Screen references

Before building or modifying any screen, read `Docs/References/screen-inventory.md` and consult the referenced screenshots.

- The `brisk/` folder defines **visual truth** - use these for styling, components, icons, layout patterns.
- The `current/` folder is **reference only** - it shows what the legacy ChopChop product does today, not what the new prototype should do. Many features will change in Brisk. Propose a redesigned, Brisk-styled version and confirm with Tom before writing code.
- Never directly clone a `current/` screen into code without operator approval of the redesign.

## Coding rules

- TypeScript strict. No `any`. No `@ts-ignore` without a comment explaining why.
- Server components by default; add `"use client"` only when needed.
- Keep components small and readable. The developer will read this code.
- Discuss staging and commits with Tom first. When authorised, keep one commit per logical change and exclude unrelated work.

## Verification rules (critical - read before every session)

**During a live dev session, DO NOT run `npm run build`.** A production build overwrites the `.next/` folder with production artefacts, which poisons the running dev server and causes stale-cache errors (`Cannot find module './[number].js'`, `__webpack_modules__[moduleId] is not a function`, `ENOENT: no such file or directory, .next/server/...`, 500 Internal Server Error). The operator then has to kill the server, delete `.next`, and restart from scratch.

Use this verification ladder instead:

1. **`npx tsc --noEmit`** - type-check without emitting files. Safe to run any time.
2. **Run relevant tests and check runtime behaviour** using README commands. An HTTP status checks routing/server response only; inspect the browser for hydration, interaction and visibility errors. A disabled test API should return 503, not 200.
3. **Only run `npm run build` when the operator explicitly asks** for a production-build check before handing off to a developer. If a production check is unavoidable mid-session, warn the operator first and be ready to guide the operator through `rm -rf .next && npm run dev` afterwards.

Type checks, relevant tests and an appropriate runtime check are required for application changes. Database changes also need the local database and concurrency suite. A production build alone does not prove browser behaviour or hosted permissions. Never run it over a live development server's output; use an isolated verification copy when explicitly approved.

## Final review and handoff

Before marking a ticket complete:

1. Review the diff against the full ticket and acceptance criteria, then against Brisk's role, visibility, visual, terminology and scope rules.
2. For application changes, run the approved verification above and inspect affected behaviour on desktop. An HTTP 200 alone does not verify browser interactions or role visibility. Add focused regression tests for meaningful backend/permission fixes. Mobile verification is deferred under Current design sequence unless explicitly requested. Standalone production build checks outside the protected Studio preview release require explicit approval.
3. Fix in-scope issues found during review. Report unresolved gaps, consequential decisions and any checks that could not be run; do not claim unverified behaviour works.
4. For instruction-only or documentation-only changes, verify the saved text, links and diff instead of running application checks. Confirm application code and assets are unchanged.

## Design system rules

- **Reuse actual React exports from `Brisk DS/src/app/components/`.** Do not rebuild available primitives. Use `EditingDialog` and `ConfirmationDialog` for their approved purposes; `BriskSelect` also has an app compatibility re-export. Figma Card, Table and Drawer entries do not establish React exports. Reuse documented app compositions where approved; ask before creating a missing primitive.
- If a component is missing from `Brisk DS/`, ask before creating it locally. Don't silently invent.
- Use the existing Brisk runtime tokens and named text styles; see the runtime map in `Brisk DS/guidelines/Guidelines.md`. Preserve exact dimensions already specified by an approved component or pattern, including documented non-token geometry. Do not round values, introduce arbitrary styling or use this exception to bypass tokens.
- Use existing `StageChip` stage icons and `DsIcon` general UI icons, with approved assets under `/public/brisk-icons/`. Do not import icons from other libraries.
- Use approved visual assets for logos, illustrations and pictograms. Never import archived stage icons from `Brisk Visuals/Flow icons/`.
- If an approved icon is missing, follow the missing-asset protocol and use text until it is supplied. Do not substitute generic icons, letter tiles or local approximations.
- Current production-flow UI uses the circular stage treatment. The adaptable flow supports Brief, Script, Shoot, Storyboard, Edit or Animation, and Masters. Media stays pinned outside the reorderable flow because it is available throughout a project.
- Show Shoot once in the project flow. Pre-production and On Set are substages inside Shoot. Do not add Shoot Plan or On Set as separate project-flow stages.
- Storyboard is an optional project-flow stage after Script. Animation replaces Edit as the user-facing stage name for animation projects while retaining the same version, review and approval behaviour.
- Do not use Style Frames / Styleframes, square flow tiles, or letter tiles for current Brisk stage pickers or progress rows.

## Role-switcher requirement

The prototype must include a persistent Test mode switcher for:
- Studio Admin
- Studio Staff
- Studio Freelancer
- Client Owner
- Client Teammate

Tom requested this split on 30 October 2026 and supplied the [Brisk User Roles ticket](https://app.notion.com/p/35dabf184ca980abaebee740b3abb5bf). Staff retain all Studio projects. Narrower Staff project visibility and new stage permission controls remain deferred. Current approved role decisions are recorded in `Docs/backend-test-foundation.md`. Preserve existing production actions and Client-only visibility boundaries. The unrelated historical five-role/job-title scheme remains superseded.

Tom approved the hybrid desktop navigation on 20 October 2026. Put the role switcher inside the quiet Test mode control at the bottom of the left sidebar, below the account menu and Studio settings where permitted. Preserve the existing top-bar control on narrow screens and clean-entry views while the mobile design pass is deferred.

This is a prototype demo affordance only - in production, role is set by the user account.

## User-facing terminology

- **Filmmaker** means anyone working for or with a Studio, including Studio Admins, Studio Staff and Studio Freelancers.
- **Client** means someone on the Customer side.
- Use **Filmmaker** and **Client** in normal interface copy.
- The underlying compatibility groups remain **Studio Staff**, **Studio Freelancer** and **Customer**; the five access levels control the Admin/Staff and Owner/Teammate distinctions.
- Show an exact access role only when the distinction affects access, invitations, project visibility, rates, costs, invoices, time tracking or responsibilities.
- **Filmmaker** is a shared professional identity, not an access role.
- Do not rename code types, stored values or permission identifiers purely for this language change.

## Mock data rules (ordinary prototype routes only)

- Mock data lives in `src/data/` as typed arrays. No fetch calls. Components import data directly.
- Seed realistic counts: dozens of projects, not 3 demo rows.
- Use real-sounding company names, project names, and customer names (no "Lorem Ipsum Co").
- One dataset, shared across all role views. The role switcher changes what is *visible*, not what *exists*.
- Current role is held in a simple React context. No Clerk, no auth library.

## Behaviour rules

- **Read AGENTS.md and relevant Brisk guidance before generating code.** If you didn't, stop and re-read.
- **Ask before destructive changes.** Deleting files, renaming top-level folders, changing the stack - confirm first.
- **Keep implementation to the requested happy path.** Include applicable design-system interaction and empty states, but do not invent unrelated error, loading or edge-case flows. Still surface consequential product risks during preflight.
- **One feature at a time.** Don't bundle multiple features in one session.
- **Resolve material product ambiguity through the ticket preflight.** Do not guess consequential behaviour.
- **Surface material trade-offs with recommendations.** Routine implementation choices within the ticket and existing patterns do not need a new approval round.

## Don't

- Don't expand backend work beyond the authorised test slice or treat the mock role switcher as real authorisation.
- Don't add libraries to the stack without asking.
- Don't rebuild components that already exist in `Brisk DS/`.
- Don't set up deployment automation without approval. Existing local tests are part of normal verification.
- Use "Stage" for units of work inside a video's production journey (see Production Journey guidance). Development tickets and the existing Today to-do terminology are not additional production stages.
- Don't use Style Frames / Styleframes as an Active Videos stage. It is redundant for Brisk's current production flow.
- Don't design Quote, Proposal, or Concept flows - they're not in Brisk yet.
- Don't expand desktop UI work into a mobile pass before the full design is signed off, unless Tom explicitly requests it. Preserve existing responsive behaviour.

## British English

All code comments, UI copy, labels, empty states, and documentation in British/Australian English: organise, colour, centre, finalise, analyse, favour. Never American spellings.

## Punctuation

Never em dashes (—). Use hyphens (-).

## When in doubt

Ask Tom. Better to pause for a clarifying question than to ship guesses.
