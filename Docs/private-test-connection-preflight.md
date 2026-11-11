# Private test connection preflight

**11 November 2026 supersession:** the user has approved a publicly reachable,
synthetic-only Vercel test deployment. The private-preview requirement below is
historical. See [public test deployment](public-test-deployment.md) for the
current gate and access blockers. Other test-only, hosted-state and credential
boundaries remain in force.

10 November 2026. Tom requested proceeding after the hosted synthetic bootstrap. This records the precise next integration changes; it does not claim they have been applied.

## Approval and execution checkpoint

**Cloud transfer checkpoint:** the domain popup edit was not an applied policy change. Tom's outer Environment Save is blocked by the environment's configured network ceiling. Fresh proxy requests still return CONNECT403 and the running policy remains revision1. Continue via [cloud continuation handoff](cloud-continuation-handoff.md); do not repeat the save loop or bypass networking. The 31 frontend failures below have since been reconciled: all166 tests pass, as recorded in [frontend test reconciliation](frontend-test-reconciliation.md). Local Chromium verification also subsequently succeeded. Neither result establishes hosted sign-in or a private user preview.

**Latest checkpoint:** Tom approved the narrow dependency-security remediation. It is complete; see [Dependency security review](dependency-security-review.md) for exact versions, regression evidence and limitations. The full npm audit now reports zero known vulnerabilities. This supersedes the dependency blocker in the historical installation notes below. Hosted sign-in is still not connected; the network and private-preview requirements remain open.

Tom subsequently approved all four additions below. `@supabase/supabase-js@2.119.0` is installed with an exact package pin and lockfile using `npm install --save-exact --ignore-scripts`. Eight package entries were added; no existing package was removed or changed version. No other dependency was upgraded. All 23 existing backend boundary tests and `npx tsc --noEmit` pass after installation. The existing `/studio-onboard` route returns HTTP200. No build was run.

Before connecting, `npm audit --omit=dev --json` found four vulnerable package groups: Next.js (critical), PostCSS (high), sharp (high) and source-map-js (high). The same command against the pristine authoritative baseline directory `/tmp/brisk-baseline-264549-TBEmoL` returned exactly the same package/advisory lists. These are pre-existing findings, not new Supabase findings; they are not a clean security audit.

The official Next.js advisory GHSA-2464-fhr4-w9xw describes possible image-optimisation RCE on glibc Linux and names Next15.5.28 / sharp0.35.5 as patched versions for that issue. The repository has Next15.5.19. This is relevant enough to require dependency remediation before accepting credentials in a preview; exploitability of this particular app has not been proven. No opportunistic package upgrade or `npm audit fix` was performed. A narrow dependency-security remediation needs separate approval under the repository rules, followed by regression checks and a fresh audit. Do not assume fixing one advisory resolves the other groups.

The cloud allowlist is still unchanged and the private preview origin is unresolved. No supported environment-write or preview tool is currently exposed to this session. User approval does not itself apply the setting. Use the cloud settings UI to add the exact project hostname, preserving all other settings, then verify fresh connectivity. No proxy/network bypass is permitted.

The test-only sign-in page and transport are not implemented or enabled yet. Existing mock UI is unchanged. Local headless Chromium inspection was attempted with a fresh temporary profile; it logged sandbox-environment cache/Crashpad warnings and did not produce a screenshot. Its specific process was terminated after it stalled. Browser/visual verification is therefore incomplete, not inferred from HTTP200. Continue the existing-screen-first check before modifying UI.

Only `package.json`, `package-lock.json` and this status documentation changed in this connection step. No hosted writes, credentials, Auth settings, API exposure or frontend actions changed. The stored synthetic setup from the preceding checkpoint remains intact.

Sources: https://github.com/advisories/GHSA-2464-fhr4-w9xw and https://github.com/advisories/GHSA-2xp9-vwfh-vxw4

## Original pre-installation observations (historical)

- Managed cloud executor is running/connected with current observations. Repository remains `/workspace/brisk-prototype`, `codex/unified-brisk-prototype`, HEAD `264549972f400d5b9d7869d4ac1eec2035a35c69`. No tracked frontend changes.
- `package.json` has Next/React but no Supabase client. npm metadata reports `@supabase/supabase-js` version `2.119.0`, requiring Node22 or newer; executor is Node24.19.0. Metadata lookup only; nothing installed. Initial lookup hit a read-only default npm cache; using an isolated temporary cache resolved it without changing system configuration.
- Plugin lookup confirms the existing project URL and a modern publishable key. Key values were withheld from tool output and no key was created. The publishable key is browser configuration, not a substitute for user JWTs or database authorisation.
- Current environment has no runtime variables or secret bindings. Enforced outbound policy does not include `ujfxeoyfpobxvvhdxqnu.supabase.co`. A normal proxied HTTPS probe to `/auth/v1/health` failed with CONNECT HTTP403. The Supabase management plugin works independently of this terminal network path.
- No environment-request-changes or preview/port-forwarding tool is currently available. The exact private browser preview origin has not been established. Do not invent it or publish a public endpoint as a workaround.
- Existing `StudioSignIn` in `src/components/studio-onboard/StudioOnboardScreen.tsx` is a mock Google/email-link flow, not a password form. Reserved synthetic addresses cannot receive links. The normal mock onboarding must remain unchanged.

## Exact proposed additions requiring approval

1. Install and lock `@supabase/supabase-js@2.119.0`, subject to dependency/security checks. No SSR package is proposed for this bounded browser-only password sign-in proof.
2. Add only `ujfxeoyfpobxvvhdxqnu.supabase.co` to the cloud outbound allowed hosts, preserving the existing entries/presets. This requires the supported environment settings flow; no network bypass or broad wildcard.
3. Configure the existing test URL and existing publishable key as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, plus an explicit test-only enable flag. Do not create or expose a service-role key, database password, Auth Admin credential or JWT signing secret. Resolve and verify the actual private preview origin before handling a password in the browser. Password sign-in needs no email/OAuth redirect configuration; no hosted redirect settings are proposed at this stage.
4. Add a clearly labelled test-only email/password entry using the existing Brisk design-system controls and sign-in composition, without replacing the approved Google/email-link prototype. Read the full design preflight references and inspect the existing screen before implementation. This is a bounded test UI exception, not approval to redesign other screens.

## Implementation contract after approval

- Restrict the client to this exact test project and `brisk_test_api`. No connected runtime fallback to mock users, Test mode roles, local-only saved data or wider API schemas.
- User enters passwords privately in the verified test browser, not chat, code, terminal logs or shared screenshots. No password or token logging. Session handling belongs to the official client, not handwritten token refresh code.
- Check active memberships from the backend before showing connected actions; treat role switcher state and user-editable metadata as non-authoritative. Backend commands continue to enforce current authorisation independently.
- Wire the existing project creation and Brief boundaries with their fixed retry payload/key and expected revisions. Clear session-bound state on sign-out/account switch/access denial, and prevent stale requests from repopulating another session's UI.
- Preserve the approved template/defaults and hide/disable deadline editing only in the connected test slice. Do not broaden schema exposure, enable invitation/release endpoints, or send emails.
- Run focused boundary/session tests, TypeScript and runtime checks; then actual separate-session create/save/reopen and cross-tenant/revocation denial tests. SQL-role simulation is not real Auth or HTTP validation.

Migration-history reconciliation remains required before further hosted schema migrations. Independent security/privacy review, production and real content remain separate gates. No Shade or Mux.

Official sign-in contract: https://supabase.com/docs/reference/javascript/auth-signinwithpassword
