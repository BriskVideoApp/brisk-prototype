# Disabled offline Studio Brief AI entry

19 November 2026, Australia/Sydney. Same original managed Codex Cloud workspace. Authorised scope: prepare and verify an offline Studio-only entry, not a hosted feature or provider connection.

## Entry and fixed evidence

`createStudioBriefPilotEntry` in `src/backend/studio-brief-pilot-entry.ts` is a callable offline entry, disabled unless its trusted harness option is explicitly `enabled: true`. It also requires test mode. No application route, page, environment setting or Client UI imports it. The existing `OfflineBriefAnswer` renderer and original pilot remain unchanged.

The entry requires the exact project ID, expected project revision and expected saved Brief revision ID. Only the existing disposable fixture project `60000000-0000-0000-0000-000000000001` is accepted. The question is fixed by the original pilot; no free-form prompt, draft, source list or caller-selected role enters the operation. A changed or missing revision produces no answer. There is no fallback to a newer revision, old answer, mock permission or another data source.

It invokes the original offline pilot and unchanged server GET handler. Verified caller, project/Studio/company and active Studio membership checks remain in that path. Only `studio_admin` and `studio_staff` qualify; Clients and Freelancers are refused before Brief content is read. Each attempt rechecks membership rather than caching authority. The fake provider receives only the saved logline and revision reference. It does not receive other Brief fields, comments, files, deadlines or workflow state.

Important facts carry the exact revision citation. Saved timestamp is explicitly unavailable because the current reader does not return it. Recommendations are limited to reviewing/completing the saved logline; the answer does not infer Send, approval or later production progress.

## Enforced offline limits

| Limit | Value |
| --- | --- |
| Logline input | 1,024 UTF-8 bytes; oversized evidence rejected, never silently truncated |
| Encoded answer | 4,096 UTF-8 bytes including source metadata |
| Active requests | One per entry instance |
| Attempts | Three per entry instance, including failed attempts |
| Automatic retries | Zero |
| Fake provider evaluations | At most one per accepted attempt |
| Authorisation reads | At most 12 per attempt |
| RPC reads | At most 12 per attempt, restricted to existing session/project/Brief reads |
| Deadline | Existing 30-second test request deadline |

Timeout closes the attempt; late results cannot produce an answer or start subsequent reads. Underlying already-started work may complete if the port ignores cancellation. Subscriptions are cleaned up. The entry logs no prompt, source content, identity, token or raw exception, and holds no answer cache or conversation history. Output is returned to the caller only. Failures use fixed messages and no answer body.

These are **per-instance offline bounds**, not durable service quotas, token-price enforcement or a monetary cap. Recreating an entry resets its attempt counter. A real service must not rely on this counter for cost control.

## Verification and limits

The focused tests cover disabled behaviour, Admin/Staff success, Client/Freelancer refusal, fresh membership checks, fixed scope and question, changed project/Brief evidence, UTF-8 input limits, encoded output limits, no logging/network/writes, no retry, attempt budget, overlapping requests and late-result timeout handling. The original four persisted-file/UI pilot tests remain included. These are ordinary synthetic functional/defensive checks with injected Auth/RPC ports, not hosted requests or vulnerability tests.

Evidence directory: `/workspace/shared/brisk-studio-ai-entry-20261119/`. The full ordinary Vitest regression suite and TypeScript check are recorded there. No live provider, real Auth/PostgREST/browser entry, new dependency, permission change, deployment or integration is claimed. No production build is needed for these unmounted offline modules; type/regression evidence does not replace later live acceptance.

## Proposed live synthetic protocol, only after separately approved preparation/deployment

The current code cannot become a live feature by flipping its harness flag. Do not set a hosted app to test mode or reuse synthetic tokens/ports. A separately reviewed live adapter must use the existing authenticated request/session path and a fixed approved hosted synthetic project, with a server-side disabled-by-default flag and a clean Studio-only UI entry. The reader must recheck access, bind the exact loaded revision and clear displayed answers on session/project changes. Keep the losing conflict draft and old tabs untouched.

First use the deterministic fake provider on that approved test deployment:

1. Confirm exact Preview revision/alias and disabled state before enabling only the approved synthetic fixture.
2. In fresh authorised Studio Admin and Staff sessions, load the exact saved Brief, ask the fixed question once, and compare answer, citation and absent timestamp with the saved source. Confirm no data mutation, Send or approval occurs.
3. Through ordinary existing account UI only, confirm Client/Freelancer sessions have no entry or answer. Do not create roles, memberships or accounts for coverage.
4. Check a normal changed-revision case using disposable synthetic data only if that bounded write is included in the approved test; expect no answer until the user reviews the new saved revision. Observe configured limits and a normal failure without manufacturing provider/network attacks.
5. Stop on any unexpected state. Record outcome metadata without copying content into operational logs. Do not infer successful live model operation from this fake-provider pass.

## Exact prerequisites before a real model call

- **Provider/model:** name and approve one provider and exact model, current pricing, supported input/output token ceilings, service timeout and cancellation behaviour. No automatic provider/model fallback or tools. No provider credentials are accessed or created by this task.
- **Data:** approve only the synthetic logline and necessary revision metadata for the first test. No internal comments, Client/private conversations, files, real content or cross-project retrieval. Define a source timestamp contract before displaying a real saved time.
- **Retention:** verify the selected account/API's training exclusion and retention policy, including abuse-monitoring exceptions. Prefer verified zero content retention; if unavailable, record exact duration and obtain approval for it before sending anything. No application prompt/response storage, content logs or telemetry; future browser output must be memory-only and cleared with session scope. Do not assume a provider's default policy meets this requirement.
- **Hard limits:** agree numeric per-request and total-test currency ceilings before connection. A suggested initial envelope is one call per user action, zero retries, 512 input tokens, 128 output tokens, at most three total calls and a USD 1 total test ceiling; these are proposals, not configured limits or approval. Confirm feasibility for the chosen model. Atomically reserve worst-case priced usage before a call; refuse when remaining allowance cannot cover it, count concurrent and timed-out/uncertain calls, and reconcile actual usage. A provider-enforced prepaid/capped balance or verified hard spending control is required where available; alerts alone are not a hard stop. No durable quota/cost mechanism exists in this offline entry.
- **Acceptance:** review the live adapter, exact synthetic protocol, provider data policy and enforceable budget before separately approved deployment/connection. Reuse the bounded reader and citations, but do not enable AI writes or Client rollout.

Shade/Mux remain separate scopes; no changes to them follow from this entry preparation.
