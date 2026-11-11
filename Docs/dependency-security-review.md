# Dependency security review

Subsequent checkpoint: the 31 baseline frontend failures recorded below have now been reconciled against approved product changes. See [Frontend test reconciliation](frontend-test-reconciliation.md): 166 tests pass with no skips. The earlier results below remain historical evidence of the dependency-only comparison.

10 November 2026. Approved scope: narrow dependency-security updates, regression tests and no UI redesign. Same cloud checkout `/workspace/brisk-prototype`, branch `codex/unified-brisk-prototype`, HEAD `264549972f400d5b9d7869d4ac1eec2035a35c69`. No commit, push, deployment, hosted write or configuration change.

## Changes

- Next.js 15.5.19 to 15.5.29, remaining on the existing major/minor line.
- Vitest 4.1.11 to exactly 4.1.12 and matching internal packages.
- Scoped `next` override to PostCSS 8.5.26. Next still declares vulnerable 8.4.31; 8.5.26 was already used by Tailwind in this repository and clears the reported PostCSS advisories. Remove/reconsider this override when Next ships an adequate dependency itself, after tests.
- Targeted lockfile updates: sharp 0.34.5 to 0.35.5 with its patched native libraries; source-map-js 1.2.1 to 1.2.2; tar 7.5.19 to 7.5.22; undici 8.10.1 to 8.12.4; Vite 8.2.2 to 8.3.7, within Vitest's supported range. Associated dependency changes are recorded in the lockfile. No framework major upgrade or blanket `npm audit fix`.
- React/React DOM remain 19.0.0, Tailwind remains 4.1.10 and the previously approved Supabase client remains pinned at 2.119.0. No frontend component, style, mock dataset, migration or permission implementation was changed.
- Added `scripts/test-dependency-security.mjs`: checks every matching lockfile occurrence against known patched floors, verifies Next actually resolves the overridden CSS processor and exercises synthetic SVG-to-PNG native processing. These are compatibility/version guards, not exploit reproduction or security certification.

Installation used an isolated writable npm cache and `--ignore-scripts`. Commands: `npm install --ignore-scripts`, then `npm update sharp source-map-js tar undici vite --ignore-scripts`. The existing Next dev process was stopped before updating and restarted afterwards on port 3000. No production build was run, in accordance with AGENTS.md.

## Verification

| Check | Result |
| --- | --- |
| Full `npm audit --json`, pristine baseline and pre-update working copy | Identical package/advisory lists: 1 critical, 6 high, 2 moderate vulnerable package groups |
| Full `npm audit --json`, updated tree | Exit 0, zero known vulnerabilities, including development dependencies |
| `node --test scripts/test-dependency-security.mjs` | 3 passed |
| Full Vitest on pristine baseline before installation | 108 passed, 31 failed |
| Full Vitest on working copy before installation | 131 passed, 31 failed |
| Full Vitest on updated working copy | 131 passed, 31 failed |
| Exact failed-test-name comparison across all three runs | Identical 31 failures; no new failure or removed test |
| Backend boundary tests, included in full run | All 23 passed |
| `tsc --noEmit` after restart | Exit 0 |
| `/active-videos` and `/studio-onboard` | Both HTTP 200 on patched Next |
| Chromium runtime smoke check | Videos rendered; Queued filter showed queued project and hid in-production project; onboarding retained mock Google/email-link entry; no uncaught exceptions during checked interactions |
| `git diff --check` | Passed |

The baseline was the existing disposable directory `/tmp/brisk-baseline-264549-TBEmoL`, whose lockfile exactly matched `git show HEAD:package-lock.json`. It shared the working copy's node_modules, so the baseline test run was deliberately completed **before** dependency installation, while Next 15.5.19 and Vitest 4.1.11 were still installed. The later baseline audit reads that pristine lockfile. Test result JSON preserves every failure name and message. The historical seven failures on the older 4440f3c baseline are not the current baseline.

Initial command-line Chromium screenshot capture timed out even with writable temporary cache/config/profile directories. A fresh Chromium process with local DevTools automation succeeded. The 1440x1000 Videos screenshot was inspected; filter behaviour was exercised. This is a limited browser smoke test, not a pixel-by-pixel comparison to the old dependency tree, exhaustive UI validation or hosted Auth test. No UI fixes were folded into the update.

## Evidence

Saved audit reports, baseline/pre-update/updated Vitest JSON and screenshots: `/workspace/shared/brisk-security-review/`. In particular:

- `baseline-audit.json` and `brisk-security-before.json`: exact baseline/pre-update advisory comparison.
- `brisk-security-after.json`: clean updated audit.
- `brisk-security-baseline-tests.json`, `brisk-security-pre-tests.json`, `brisk-security-after-tests.json`: exact test results and failure names.
- `brisk-security-after.png`, `brisk-security-onboarding.png`: runtime screenshots, synthetic/mock data only.

Reviewed file SHA-256:

```text
package.json ce887d2b60851cd6807246fe9b3215a3ed285bd0fd6fafa4a0487fe4c31938f4
package-lock.json 8e2a7caebb84ed00674fa006faf70f33bd72c33db03b15abaf257516d274f69e
scripts/test-dependency-security.mjs ca02ff6f9051b73bb2c96ad8b0e4e50310fb7a0535ee0eef4b58e609800a5786
```

Relevant upstream advisories: [Next image processing](https://github.com/advisories/GHSA-2464-fhr4-w9xw), [PostCSS source-map handling](https://github.com/advisories/GHSA-fxqj-rqcc-2cmp), [Vitest mock registration](https://github.com/advisories/GHSA-qxg6-89mg-rqv8). Full audit evidence contains all advisory links. Audit results are a dated dependency check, not proof of exploitability or overall application security.

## Remaining connection gates

The current cloud executor is running and connected; this work is independent of Tom's laptop. Its enforced allowlist still lacks `ujfxeoyfpobxvvhdxqnu.supabase.co`. Adding that exact hostname is already approved but must be applied through the environment settings UI because no supported environment-write tool is exposed here. Preserve existing domains and all other settings. No bypass was attempted.

The private preview origin and existing public URL/publishable-key configuration still need verification before password entry. No new credentials are needed for this dependency step, and none were created or collected. Connected sign-in remains unimplemented/disabled. Hosted synthetic Studio, Client, template and memberships are unchanged. Deadline editing remains excluded. Real Auth/session persistence, cross-tenant HTTP tests, independent security/privacy review, migration-history reconciliation before further migrations, and real-world use remain separate gates. No Shade or Mux.
