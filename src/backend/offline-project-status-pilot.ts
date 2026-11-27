/** Unmounted, fixture-only trial. No SDK factory, provider, chat, writes or live flag. */
import type { ReviewVersion } from "../components/video-review/types";
import { readBriefDraft, type BriefSnapshot } from "./brief-draft-boundary";
import { testClientId, testStudioId, type BriefWorkflowState } from "./connected-test-workflow";
import { offlinePilotProjectId } from "./offline-brief-pilot";
import { createTestSession, type TestSessionPort } from "./test-session";
import { withTestRequestDeadline } from "./test-request-deadline";

export const projectStatusQuestion = "Where is this project up to, and what should I do next?";
type Source = { projectId: string; projectRevision: number; briefRevisionId: string | null;
  briefRevisionNumber: number | null; savedAt: string | null; recordId?: string; recordRevisionNumber?: number; reader: string; field: string };
type Claim = { kind: "fact" | "suggestion" | "gap"; text: string; source: Source };
export type ProjectStatusAnswer = { provider: "deterministic-fake"; question: typeof projectStatusQuestion;
  claims: Claim[]; limitation: string };
type Deliverable = { name: string; duration: string; platform: string; format: string; captions: string };
/** Local fixture projection only; no connected media/QC reader exists. */
export type OfflineStatusSupplement = {
  projectId: string; projectRevision: number;
  approvedBrief: { id: string; number: number };
  cut: Pick<ReviewVersion, "number" | "durationSeconds" | "status" | "releasedToClient" | "uploadedAt"> & { id: string };
};
function supplement(raw: unknown, saved: BriefSnapshot, state: BriefWorkflowState): OfflineStatusSupplement {
  const row = object(raw); const approved = object(row.approvedBrief); const cut = object(row.cut);
  if (row.projectId !== saved.projectId || row.projectRevision !== saved.projectRevision ||
    approved.id !== state.approvedRevisionId || state.handoff?.revisionId === saved.brief?.revisionId || !Number.isSafeInteger(approved.number) || Number(approved.number) < 1 ||
    !saved.brief || Number(approved.number) >= saved.brief.revisionNumber ||
    !Number.isSafeInteger(cut.number) || Number(cut.number) < 1 ||
    !Number.isFinite(cut.durationSeconds) || Number(cut.durationSeconds) <= 0 || Number(cut.durationSeconds) > 3600 ||
    cut.status !== "in_review" || cut.releasedToClient !== false ||
    typeof cut.uploadedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(cut.uploadedAt) || !Number.isFinite(Date.parse(cut.uploadedAt))) throw new Error("Fixture evidence unavailable");
  return { projectId: saved.projectId, projectRevision: saved.projectRevision,
    approvedBrief: { id: id(approved.id), number: Number(approved.number) },
    cut: { id: id(cut.id), number: Number(cut.number), durationSeconds: Number(cut.durationSeconds),
      status: "in_review", releasedToClient: false, uploadedAt: text(cut.uploadedAt, 32) } };
}
type Evidence = { project: { name: string; code: string }; snapshot: Pick<BriefSnapshot, "projectId" | "projectRevision">;
  brief: null | { id: string; number: number; logline: string; deliverables: Deliverable[] | null };
  workflow: BriefWorkflowState; supplement: OfflineStatusSupplement | null; deadline: string };
const reads = new Set(["read_session_access", "read_project_access", "read_brief_draft", "read_brief_workflow"]);
const bytes = (s: string) => new TextEncoder().encode(s).byteLength;
function object(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Evidence unavailable");
  return v as Record<string, unknown>;
}
function text(v: unknown, limit: number): string {
  if (typeof v !== "string" || bytes(v) > limit) throw new Error("Evidence unavailable");
  return v.trim();
}
function id(v: unknown): string {
  if (typeof v !== "string" || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(v)) throw new Error("Evidence unavailable");
  return v;
}
function workflow(v: unknown): BriefWorkflowState {
  const row = object(v); const h = row.handoff === null ? null : object(row.handoff);
  if (typeof row.shared !== "boolean" || (h && h.recipient !== "studio" && h.recipient !== "client")) throw new Error("Evidence unavailable");
  return { shared: row.shared, approvedRevisionId: row.approved_revision_id === null ? null : id(row.approved_revision_id),
    handoff: h ? { id: id(h.id), revisionId: id(h.revision_id), recipient: h.recipient as "studio" | "client" } : null };
}
function deliverables(raw: string): Deliverable[] | null {
  if (bytes(raw) > 8192) throw new Error("Evidence too large");
  if (!raw.trim()) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!Array.isArray(parsed) || parsed.length > 8) return null;
  try {
    return parsed.map(value => {
      const d = object(value);
      const optional = (v: unknown, limit: number) => v === undefined ? "" : text(v, limit);
      let duration = optional(d.duration, 64);
      if (duration.toLowerCase() === "custom") {
        const minutes = optional(d.customMinutes, 3); const seconds = optional(d.customSeconds, 2);
        duration = /^\d{1,3}$/.test(minutes) && /^\d{1,2}$/.test(seconds) && Number(seconds) < 60
          ? `${Number(minutes)}m ${Number(seconds)}s` : "";
      }
      const format = optional(d.format, 64);
      return { name: optional(d.name, 160), duration, platform: optional(d.platform, 128),
        format: format.toLowerCase() === "custom" ? optional(d.customFormat, 64) : format,
        captions: d.captions === false ? "None" : d.captions === true ? "Requested"
          : ["None", "SRT file", "Baked in captions"].includes(String(d.captions)) ? String(d.captions) : "" };
    });
  } catch { return null; }
}

/** Fake provider sees only this explicit saved-state projection, never raw fields or chat. */
function fakeProvider(e: Evidence): ProjectStatusAnswer {
  const claims: Claim[] = [];
  const add = (kind: Claim["kind"], value: string, reader: string, field: string, record?: { id: string; number?: number; savedAt?: string }) => claims.push({ kind, text: value,
    source: { projectId: e.snapshot.projectId, projectRevision: e.snapshot.projectRevision,
      briefRevisionId: e.brief?.id ?? null, briefRevisionNumber: e.brief?.number ?? null, savedAt: record?.savedAt ?? null, reader, field, ...(record ? { recordId: record.id, ...(record.number ? { recordRevisionNumber: record.number } : {}) } : {}) } });
  add("fact", `${e.project.name} (${e.project.code}): this answer covers saved Brief evidence and explicitly labelled offline cut evidence, if supplied.`, "read_project_access", "name,project_code");
  if (!e.brief) {
    add("gap", "No saved Brief is available.", "read_brief_draft", "brief");
    add("suggestion", "Create and review a Brief through the normal project workflow.", "read_brief_draft", "brief");
  } else {
    const b = e.brief; const w = e.workflow;
    add(b.logline ? "fact" : "gap", b.logline ? `Saved Brief revision ${b.number}: ${b.logline}` : "The saved logline is empty.", "read_brief_draft", "brief.content.logline");
    const approved = w.approvedRevisionId === b.id;
    add("fact", approved ? `Saved Brief revision ${b.number} is approved.` : w.approvedRevisionId
      ? e.supplement ? `Brief revision ${e.supplement.approvedBrief.number} is approved; saved revision ${b.number} is not approved.` : "An earlier Brief revision is approved; the current saved revision is not approved."
      : "The current saved Brief revision is not approved.", "read_brief_workflow", "approved_revision_id", w.approvedRevisionId ? { id: w.approvedRevisionId, number: e.supplement?.approvedBrief.number } : undefined);
    const currentHandoff = w.handoff?.revisionId === b.id;
    add("fact", !w.handoff ? "Responsibility: Studio; there is no saved handoff."
      : currentHandoff ? `Responsibility: ${w.handoff.recipient === "client" ? "Client" : "Studio"} for this saved revision.`
        : `The last handoff refers to an earlier Brief revision, not this saved revision. Last recorded responsibility: ${w.handoff.recipient === "client" ? "Client" : "Studio"}; saving did not change it.`, "read_brief_workflow", "handoff");
    if (e.supplement) {
      const cut = e.supplement.cut;
      add("fact", `Offline cut fixture: version ${cut.number}, ${cut.durationSeconds}s, under internal Studio review (QC), not released to the Client. This does not establish production release or readiness.`,
        "offline_fixture", "cut.status,releasedToClient,durationSeconds", { id: cut.id, savedAt: cut.uploadedAt });
      add("suggestion", `First: review saved Brief revision ${b.number} in the Studio and reconcile it with approved revision ${e.supplement.approvedBrief.number} before deciding whether to send the newer Brief for approval. Saving alone did not approve or hand off revision ${b.number}. Then assess the unreleased cut against the agreed Brief during Studio QC; QC does not itself release it.`,
        "read_brief_workflow", "approved_revision_id,handoff");
    } else add("gap", "Cut progress and Studio QC are unavailable: no connected cut record was read.", "read_project_access", "available_evidence");
    add("gap", e.deadline ? "A Brief deadline value is recorded, but scheduling and whether it is current have not been assessed."
      : "No deadline is recorded in this saved Brief; deadlines elsewhere are unknown.", "read_brief_draft", "brief.content.fields.deadline");
    add("gap", "Client feedback is unavailable in the permitted evidence. No chat or feedback records were read; this does not mean no feedback exists.", "read_brief_workflow", "available_evidence");
    const missing: string[] = [];
    if (b.deliverables === null) add("gap", "Saved deliverables could not be interpreted; review them in the Brief.", "read_brief_draft", "brief.content.fields.deliverables");
    else if (!b.deliverables.length) add("gap", "No deliverables are recorded in this saved Brief.", "read_brief_draft", "brief.content.fields.deliverables");
    else b.deliverables.forEach((d, index) => {
      const label = d.name || `Deliverable ${index + 1}`;
      add("fact", `${label}: ${d.duration || "duration unspecified"}; ${d.platform || "platform unspecified"}; ${d.format || "format unspecified"}; captions ${d.captions || "unspecified"}.`, "read_brief_draft", `brief.content.fields.deliverables[${index}]`);
      const fields = (["name", "duration", "platform", "format", "captions"] as const).filter(key => !d[key]);
      if (fields.length) missing.push(`${label}: ${fields.join(", ")}`);
    });
    if (!b.logline) add("suggestion", "Complete the logline before progressing the Brief.", "read_brief_draft", "brief.content.logline");
    if (!b.deliverables?.length || missing.length) add("suggestion", missing.length
      ? `Review these missing deliverable details with the Studio: ${missing.join("; ")}.`
      : "Review and specify the deliverables with the Studio.", "read_brief_draft", "brief.content.fields.deliverables");
    if (!e.supplement) add("suggestion", approved ? "Review the next production step with the Studio. Brief approval alone does not establish that production is ready."
      : currentHandoff && w.handoff?.recipient === "client" ? "The saved Brief is with the Client; review their response through the normal workflow."
        : "Review the current saved Brief in the Studio before deciding to send it to the Client.", "read_brief_workflow", "handoff,approved_revision_id");
  }
  return { provider: "deterministic-fake", question: projectStatusQuestion, claims,
    limitation: "Brief save timestamps are unavailable; any cut timestamp is from the labelled local fixture. Chat, private notes, budgets, media content and later production stages were not used. No changes or messages were made. Suggestions require human review." };
}

/** Trusted disposable fixture port only. This is deliberately unmounted and test-only. */
export function createOfflineProjectStatusPilot(makePort: () => TestSessionPort, options: { enabled?: boolean; readOfflineSupplement?: () => Promise<unknown> } = {}) {
  return async (): Promise<ProjectStatusAnswer> => {
    if (options.enabled !== true || process.env.NODE_ENV !== "test") throw new Error("Offline status trial is disabled.");
    return withTestRequestDeadline(async signal => {
      const port = makePort(); let operations = 0; let active = true; let actorId: string | null = null;
      const check = () => { if (!active || signal.aborted || ++operations > 64) throw new Error("Read unavailable"); };
      const session = createTestSession({
        async getUser() { check(); const value = await port.getUser(); check(); actorId ??= value?.id ?? null; return value; },
        onIdentityChange: callback => port.onIdentityChange(callback),
        async rpc(command, parameters) {
          check();
          if (!reads.has(command) || (command !== "read_session_access" && parameters.p_project_id !== offlinePilotProjectId)) throw new Error("Read unavailable");
          const value = await port.rpc(command, parameters, signal); check(); return value;
        },
      }, () => {});
      const abort = () => { active = false; session.dispose(); };
      signal.addEventListener("abort", abort, { once: true });
      try {
        const scope = await session.openStudio(testStudioId);
        const access = object(await scope.workflowRpc("read_project_access", { p_project_id: offlinePilotProjectId }));
        if (access.user_id !== actorId || access.project_id !== offlinePilotProjectId || access.studio_id !== testStudioId || access.client_company_id !== testClientId || access.side !== "studio") throw new Error("Read unavailable");
        const saved = await readBriefDraft(scope.briefRpc, offlinePilotProjectId);
        if (!saved) throw new Error("Read unavailable");
        const state = workflow(await scope.workflowRpc("read_brief_workflow", { p_project_id: offlinePilotProjectId }));
        const extra = options.readOfflineSupplement ? supplement(await options.readOfflineSupplement(), saved, state) : null;
        const latest = await readBriefDraft(scope.briefRpc, offlinePilotProjectId);
        const latestState = workflow(await scope.workflowRpc("read_brief_workflow", { p_project_id: offlinePilotProjectId }));
        if (JSON.stringify(saved) !== JSON.stringify(latest) || JSON.stringify(state) !== JSON.stringify(latestState)) throw new Error("Evidence changed");
        const latestExtra = options.readOfflineSupplement ? supplement(await options.readOfflineSupplement(), saved, state) : null;
        if (JSON.stringify(extra) !== JSON.stringify(latestExtra)) throw new Error("Fixture evidence changed");
        await scope.revalidate(); signal.throwIfAborted();
        const evidence: Evidence = { project: { name: text(access.name, 160), code: text(access.project_code, 64) },
          snapshot: { projectId: saved.projectId, projectRevision: saved.projectRevision }, workflow: state, supplement: extra,
          deadline: saved.brief ? text(saved.brief.content.fields.deadline.value, 128) : "",
          brief: saved.brief ? { id: saved.brief.revisionId, number: saved.brief.revisionNumber,
            logline: text(saved.brief.content.logline, 1024), deliverables: deliverables(saved.brief.content.fields.deliverables.value) } : null };
        const answer = fakeProvider(evidence);
        if (bytes(JSON.stringify(answer)) > 16384) throw new Error("Answer too large");
        return answer;
      } finally { active = false; signal.removeEventListener("abort", abort); session.dispose(); }
    }).catch(() => { throw new Error("Saved project evidence could not be verified. No answer was generated."); });
  };
}
