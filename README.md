# Brisk

Brisk combines an approved mock video-production app with a small, test-only backend. Most screens still use mock data. The local `/test-connection` screen uses the HTTP API for project creation and Brief open/save; its remaining access/setup reads and Send/approval use the existing scoped SDK operations. This wiring has not been deployed or activated against the hosted database.

## Read first

- [AGENTS.md](AGENTS.md): working rules, design safeguards and approval requirements.
- [Architecture and product decisions](Docs/backend-test-foundation.md): what we are building, permissions and known gaps.
- [Current state and next steps](Docs/cloud-continuation-handoff.md): source identity, verification and release safeguards.
- Detailed contracts: [shared Brief](Docs/shared-working-brief.md) and [test HTTP API](Docs/test-http-api.md).

This repository is the working source of truth. Tom approved the complete local checkpoint on `codex/backend-foundation`, including earlier UI work. Use `git log -1` to identify the checkpoint and `git status --short` to detect later unsaved changes. The old prototype commit `264549972f400d5b9d7869d4ac1eec2035a35c69` alone omits the backend. Nothing is pushed online by making a local commit. No other chat is required to understand the current plan.

## Local setup

Use Node.js **24.19.0**, npm **11.9.0** (the versions used for this checkpoint), Python 3 for verification utilities, and Docker, Bash and ripgrep (`rg`) for database tests. Other Node versions have not been checked for this checkpoint. `package-lock.json` pins the dependency tree; do not substitute a fresh dependency resolution.

From a complete source copy, with no copied `node_modules`, `.next`, `.env*` or `.vercel` directory:

```bash
npm ci --no-audit --no-fund
npm run dev -- --hostname 127.0.0.1 --port 3000
```

If the managed workspace makes npm's usual cache read-only, use a writable temporary cache:

```bash
npm ci --cache /tmp/brisk-npm-cache --no-audit --no-fund
```

Open `http://127.0.0.1:3000`. The mock app needs no Supabase account, key or saved environment file. The mock role switcher demonstrates views; it never grants real access. The bundled Plus Jakarta Sans fonts avoid a Google Fonts request during startup.

## Checks

Run from the repository root:

```bash
npm test -- --maxWorkers=1
./node_modules/.bin/tsc --noEmit --incremental false
```

One test worker avoids the unrelated timing failures previously observed in this workspace. Tests use synthetic data and fake network responses. Do not supply live credentials. A passing test does not mean the corresponding hosted workflow has been verified.

For database tests, first ensure the **local** Docker daemon is available and `postgres:17-alpine` is cached. If needed, pull that image through the environment's normal approved network access:

```bash
docker --host=unix:///var/run/docker.sock pull postgres:17-alpine
BRISK_TEST_POSTGRES_MAJOR=17 bash scripts/test-backend-foundation.sh
```

In the managed cloud workspace, clear inherited Docker endpoint selectors if needed:

```bash
env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH BRISK_TEST_POSTGRES_MAJOR=17 bash scripts/test-backend-foundation.sh
```

The runner requires a local socket, starts a disposable container with no network or published ports, tests migrations 001–006, then historical 007/008 and the current 009 always-visible contract, and removes the container. It includes duplicate creation, last-Admin protection, concurrent Brief saves, repeated Send, role-revocation and Client-save/privacy races. It never accepts a hosted database URL. The minimal local Auth tables do not reproduce Supabase's complete Auth service.

For a local runtime check, leave all connection settings unset. `/` and `/test-connection` should render; the test screen should say the connection is disabled. A GET to `/api/test/projects/00000000-0000-0000-0000-000000000001/brief` should return 503. This checks that the API stays closed without configuration; it does not test sign-in or saving. Inspect the browser for errors and relevant behaviour, not just an HTTP status.

Use a separate verification copy with no running dev server for production build checks (`npm run build`). The protected Studio preview release includes build verification under the standing approval in [AGENTS.md](AGENTS.md). Standalone production build checks require explicit approval.

## Connected test configuration, only when approved

The five existing variables are `NEXT_PUBLIC_BRISK_TEST_ENABLED`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `BRISK_TEST_DEPLOYMENT_MODE`, and `BRISK_TEST_PUBLIC_ORIGIN`. The [HTTP contract](Docs/test-http-api.md#origin-and-configuration) explains the exact gates. Ordinary local tests need none of them. Never add a service-role key or production credentials.

The connection requires the isolated test project, a verified signed-in caller, enabled synthetic-test mode and an exact HTTPS origin. Plain localhost is not a supported connected-test origin. Do not weaken those checks to make a local demo work.

Keep environment files, tokens, passwords, deployment state and browser profiles out of Git. Approved deployment values belong in the deployment's secure configuration, not this guide. Installing dependencies does not authorise changing hosted settings.

## What is not connected yet

The main product screens, billing, invitations/email delivery, Shade, Mux, original-file storage and AI services are not production implementations. The test HTTP API supports project creation and Brief load/save only. Save, sharing, Send and approval remain distinct actions. The new browser wiring is locally verified with synthetic replies. See the [repository instructions](AGENTS.md) for the protected Studio preview release and hosted approval requirements.
