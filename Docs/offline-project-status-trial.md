# Offline project-status trial

This is the next usefulness trial after the first live, one-question Brief pilot
passed and was closed. It is **offline and deterministic**, not a live model
evaluation. No hosted configuration, allowance, migration or provider adapter
changes are included.

The fixed question is: “Where is this project up to, and what should I do next?”

`createOfflineProjectStatusPilot` in `src/backend/offline-project-status-pilot.ts`
is disabled by default and refuses to run outside `NODE_ENV=test`. It has no HTTP
route, UI mount, SDK factory, provider credentials or model network port. Its only
input is a trusted disposable fixture port; there is no caller-selected project,
prompt, editor draft, role or conversation history.

## Evidence and answer

The trial reuses `createTestSession.openStudio`, `readBriefDraft` and the existing
`read_project_access` / `read_brief_workflow` RPCs. The fixed disposable project is
`60000000-0000-0000-0000-000000000001`, not the hosted dogs project. Membership
must be Studio Admin or Staff; the project, Studio, client company and returned
identity must match. Only the four necessary session/project/Brief/workflow
reads are allowed. The fixture harness has no write capability.

Saved Brief and workflow reads are repeated and compared before answering; a
revision/workflow change or unavailable read returns no answer. Membership is
revalidated before return. No answer cache or content logging is introduced.
The existing 30-second deadline applies, with at most 64 bounded read checks;
there are no automatic retries. These are local fixture limits, not a hosted
monetary quota.

The fake provider receives only an explicit projection: project name/code,
saved logline and revision, deliverable name/duration/platform/format/captions,
last handoff and approved revision. Other fields returned by the normal Brief
reader are excluded from the provider projection. No chat or internal-comment
reader is called. Logline is capped at 1,024 UTF-8 bytes, deliverables at 8,192
bytes / eight rows, and encoded output at 16,384 bytes. Oversized evidence is
rejected; malformed or unsupported deliverables are described as unavailable,
never replaced with invented defaults.

Every substantive fact, suggestion and evidence gap has a source containing
project revision, Brief revision reference, reader and field. Brief save timestamps
remain explicitly unavailable; the optional local cut fixture cites its upload timestamp. Approval applies only to the exact saved Brief;
older approvals/handoffs do not imply current approval or Client responsibility.
The answer distinguishes missing deliverable details from production progress.
It never claims that scripts, shoots or media are ready, and takes no
action on behalf of the Studio.

## Review cases and limits

The persisted synthetic cases cover an approved Brief with an unspecified
platform, a newer Brief with an earlier approval/handoff, a current Client
review, and no saved Brief. Further tests cover incomplete deliverables,
projection of only relevant fields, Studio role boundaries, fixed-project
scope, changed/unavailable evidence, revoked membership and disabled defaults.
Tests replace network access with a rejecting fake and check source files remain
unchanged after asking. They do not establish hosted behaviour or model quality.

Readable examples and test receipts are under
`/workspace/shared/brisk-status-trial-20261120/`.

The next review is whether these sourced answers are useful and sufficiently
specific. A later live comparison needs separate approval of the expanded
synthetic input and a fresh capped trial; the previous live logline-only count
receipt cannot authorise this broader payload. Do not reopen consumed claims,
reuse stale receipts, connect chat or publish this harness. Shade and Mux remain
separate later milestones.

## Realistic revision and cut scenario, 20 November

The optional trusted `readOfflineSupplement` reads only a disposable local JSON
fixture after Studio/project verification. It is not a new RPC, hosted reader or
permission. It is read twice and matched to the same project/revision; invalid,
changed or mismatched evidence returns no answer. It projects an older approved
Brief ID/number and one cut using the existing `ReviewVersion` fields in
`src/components/video-review/types.ts`: in_review, releasedToClient false,
durationSeconds, version number and uploadedAt. The fixture represents internal
Studio QC; there is no connected QC reader or QC completion record. No media,
URLs, comments or chat are supplied. Extra fields are excluded.

The persisted scenario has approved Brief v1, saved v2 with no current handoff
or approval, and an unreleased 30-second cut under Studio review. The first
suggestion is to reconcile v2 with approved v1 in the Studio before deciding
whether to send v2 for approval, then assess the cut against the agreed Brief.
The earlier handoff's recorded responsibility is retained explicitly: saving
v2 does not transfer it. QC, Brief approval and releasing a video remain
separate actions. No action is performed by this answer.

An empty saved Brief deadline is reported narrowly; deadlines elsewhere are
unknown. No Client feedback is included or read, so the answer does not claim
that no feedback exists. Approval citations carry the approved record ID and
fixture revision number in addition to current Brief context. The cut source
is explicitly `offline_fixture`, with its record ID and upload timestamp.

Evidence: `/workspace/shared/brisk-status-scenario-20261120/`. Dot can review
`EXAMPLE.md` without logging in, clicking hosted controls or changing drafts.
No live evaluation is needed for this acceptance. Moving beyond this offline
trial would require an authorised cut reader before any claim about actual QC.
