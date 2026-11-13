# Connected test UI checkpoint

**Current update - 13 November 2026:** the local screen now uses the [HTTP API](test-http-api.md) for project creation and Brief open/save, preserving this screen's controls. Auth, access/setup reads and Send/approval retain their scoped SDK path. The current Brief is always visible to active project Clients; Make private is deferred. See [the handover](cloud-continuation-handoff.md) for current approval and checks. The dated implementation/deployment notes below are historical, not authority for a new rollout.

11 November 2026 update: public synthetic deployment is approved. See
[public test deployment](public-test-deployment.md) for current activation and
Vercel access blockers. The private-preview requirement is superseded.

10 November 2026, Australia/Sydney. This supersedes the implementation and
Chromium blockers in `connected-test-resume.md`; that document remains the
earlier 179-test checkpoint.

## Implemented within the existing test-only approval

The new `/test-connection` route wires the existing SDK/session transport and
project/Brief boundaries. It is separate from the ordinary mock workflow and
does not use the mock role switcher, mock project data or localStorage as a
connected fallback. The route is currently gated and has no password input.

The Studio sign-in card was extracted without changing its markup/styles and is
shared by the mock entry and connected entry. The actual Brief deliverables
table is exported and reused. Its new optional empty-main-video defaults apply
only to the connected consumer: 60 seconds, no assumed platform and no captions.
Ordinary consumers retain their existing behaviour. No primitive, stylesheet,
icon source, responsive rule or design-system token was added or changed.

The connected workflow:

- Uses the existing synthetic Studio/Client identifiers from the hosted notes,
  live active membership and the saved template revision/Studio revision read
  from the restricted API. It validates the supported production defaults and
  initial project snapshot before presenting the editor.
- Creates the project through the existing prepared command and retains the
  original payload/key after an uncertain result. Editing is locked while a
  retry is pending. A stale command requires deliberate reload; there is no
  automatic rebase or automatic duplicate creation.
- Saves the partial logline and deliverables while preserving all other Brief
  fields. It reads the saved revision back and supports reopening a saved project
  ID after a fresh sign-in. Sessions remain in SDK memory only.
- Clears password fields immediately on submission and clears editor/retry state
  on account/access changes. Old session responses cannot repopulate the UI.
- Hides deadline controls and retains the boundary's deadline rejection. It
  exposes no invitation, template mutation, release, approval or send action.
  Unsupported saved deliverables block editing instead of being silently
  replaced by the ordinary editor's sample/default rows.

The connected editor deliberately contains only the approved partial Brief
slice. It does not replace the full mock Brief journey. The initial production
summary comes from the immutable creation snapshot; this route does not manage
later production-stage changes.

## Public-test configuration and remaining deployment blockers

Tom approved a publicly reachable, synthetic-only Vercel Preview deployment on
11 November 2026. This replaces the private-preview requirement. The site is
explicitly labelled Public test; do not describe it as private. The exact
Supabase project, real Auth, live active membership, backend permissions,
session clearing, safe retries and deadline exclusion are retained.

Activation now requires all of:

- `NEXT_PUBLIC_BRISK_TEST_ENABLED=true`
- `NEXT_PUBLIC_SUPABASE_URL=https://ujfxeoyfpobxvvhdxqnu.supabase.co`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` containing the EXISTING modern public key
- `BRISK_TEST_DEPLOYMENT_MODE=public-synthetic-test`
- `BRISK_TEST_PUBLIC_ORIGIN` containing the exact approved HTTPS application
  origin. The browser origin must match exactly; no wildcard, credentials,
  path/query or alternate Supabase project is accepted.

`BRISK_TEST_VERIFIED_PREVIEW_ORIGIN` is obsolete and is not read. It cannot
activate the new route. The application origin is configured explicitly rather
than inferred from a request Host header. These activation checks do not replace
Supabase authorisation. The SDK sign-in path repeats the activation check.

No deployment/environment values were set. No Vercel connector, linked project,
team identifier or CLI authentication is available in this workspace. A fresh
request to `https://api.vercel.com/v9/projects` was rejected by the cloud proxy
with CONNECT 403 before reaching Vercel. The existing Supabase publishable key
is also unavailable. Consequently, the exact Vercel target cannot yet be
inspected and no deployment was attempted. These are access/configuration
blockers, not a remaining private-preview requirement.

The source is prepared for direct deployment of the current uncommitted
workspace without a commit/push. See [public test deployment](public-test-deployment.md)
for the required target inspection and scoped environment settings. Do not
change protection for unrelated projects/deployments or use a production target
to work around preview protection. Never put privileged keys or user passwords
in source, logs or chat.

## Chromium diagnosis and desktop verification

The command-line `--dump-dom about:blank` probe also timed out after 15 seconds;
therefore the earlier timeout is not specific to the Brisk page. D-Bus warnings
were present but do not establish its cause. Chromium's loopback DevTools
endpoint responded, executed JavaScript and produced screenshots. The successful
method connects to that endpoint, waits for the expected DOM and loaded fonts,
sets 1440 x 1000 metrics for each attached session, and captures through
`Page.captureScreenshot`. It does not wait for Chromium's process to exit.
Device metrics must be set again after reconnecting; they reset on detachment.

The live gated route was inspected at desktop width and had zero password
inputs. The ordinary mock sign-in still presents Google/email-link actions;
clicking its email action with a synthetic address reached Check your inbox.
An initial low-level keyboard automation attempt did not activate the button;
click verification succeeded. No new keyboard-parity claim is made for that
attempt and no email was sent by this mock flow.

For the connected states, a temporary loopback-only fixture mounted the SAME
`ConnectedTestWorkspace` with in-memory fake responses. Its script is preserved
under `audits/connected-test-ui-2026-11-10/`. It imported the actual UI/DS modules,
used the app's stylesheet/fonts/icons, and was bundled outside the checkout's
`.next` directory using the already-installed Vite dependency. This is a browser
test harness, not another application implementation or deployment. The fixture
contained only synthetic placeholder input; it never instantiated the hosted
SDK client. Create, partial save, sign-out, fake fresh sign-in and reopen passed
with matching logline and zero deadline controls. This is browser interaction
evidence with fake services, not hosted persistence/Auth evidence.

## Recorded UI checks - 10 November 2026

- Full Vitest: **197 passed, 0 failed, 18 files**. Includes the previous 179 tests
  and 18 new workflow, UI and route-isolation cases. The 166/179 counts in older
  archives remain historical checkpoints.
- `npx tsc --noEmit`: passed. `git diff --check`: passed.
- Live `/test-connection` and `/studio-onboard`: HTTP 200. Desktop screenshots
  and the fixture result/logs are in `audits/connected-test-ui-2026-11-10/`.
- SQL/migrations were unchanged; the disposable PostgreSQL results from the
  previous continuation were not rerun in this UI step.

Initial checks found an SDK schema type mismatch, a test selector that assumed
the Main Video label was editable, and React input reuse between sign-in/create
forms. These were corrected before the final run. Distinct card keys now discard
the old form DOM on a session-view change. Desktop review also corrected the
connected main-video duration and reused the Brief footer's side wrappers.

No hosted resources, bootstrap, migrations, security settings or credentials
were changed. No application production build, commit, push, publication or
deployment was performed. The existing archive remains intact and predates this
UI step. Migration-history reconciliation and independent security/privacy review
remain separate gates before future hosted migrations or real-world use.
