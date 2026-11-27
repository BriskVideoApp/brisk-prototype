/** Deterministic answer projection and offline fixture harness. The protected
 * preview reuses the projection with its authorised reader. No model provider
 * or SDK port is constructed here. */
import { createHttpTestApi } from "./http-test-api";
import type { BriefSnapshot } from "./brief-draft-boundary";
import { TestSessionError, type TestSessionPort } from "./test-session";

export const offlinePilotProjectId = "60000000-0000-0000-0000-000000000001";
export const offlinePilotQuestion = "What is the saved Brief, and what should I review next?";
const origin = "https://offline-brief.example.test";
const reads = new Set(["read_session_access", "read_project_access", "read_brief_draft"]);

export type OfflineBriefAnswer = {
  provider: "deterministic-fake";
  question: typeof offlinePilotQuestion;
  summary: string;
  nextStep: string;
  limitation: string;
  source: {
    projectId: string;
    projectRevision: number;
    briefRevisionId: string | null;
    briefRevisionNumber: number | null;
    savedAt: null;
    label: string;
  };
};

/** The fake provider receives only the saved logline and revision reference.
 * It has no prompt execution, tools, network, editor state or mutation port. */
type SavedBriefFacts = {
  projectId: string; projectRevision: number;
  brief: null | { revisionId: string; revisionNumber: number; logline: string };
};
function fakeProvider(snapshot: SavedBriefFacts): OfflineBriefAnswer {
  const brief = snapshot.brief;
  const logline = brief?.logline.trim() ?? "";
  return {
    provider: "deterministic-fake",
    question: offlinePilotQuestion,
    summary: !brief ? "No saved Brief is available." : logline
      ? `Saved Brief revision ${brief.revisionNumber}: ${logline}`
      : `Saved Brief revision ${brief.revisionNumber} has no logline.`,
    nextStep: !brief ? "Create a Brief through the normal project workflow."
      : logline ? "Review this saved logline in the Brief before choosing the next action."
        : "Review and complete the logline in the Brief editor when ready.",
    limitation: "This source does not include Send, approval, deadlines or later production stages. The saved timestamp is unavailable. No changes were made.",
    source: {
      projectId: snapshot.projectId,
      projectRevision: snapshot.projectRevision,
      briefRevisionId: brief?.revisionId ?? null,
      briefRevisionNumber: brief?.revisionNumber ?? null,
      savedAt: null,
      label: brief ? `Saved Brief revision ${brief.revisionNumber} (${brief.revisionId})`
        : `Project ${snapshot.projectId}, revision ${snapshot.projectRevision}: no saved Brief`,
    },
  };
}

/** Deterministic simulation only; the caller must obtain this snapshot through
 * the authorised reader. No model endpoint or provider configuration exists. */
export function answerVerifiedBrief(snapshot: BriefSnapshot): OfflineBriefAnswer {
  return fakeProvider({ projectId: snapshot.projectId, projectRevision: snapshot.projectRevision,
    brief: snapshot.brief ? { revisionId: snapshot.brief.revisionId,
      revisionNumber: snapshot.brief.revisionNumber, logline: snapshot.brief.content.logline } : null });
}

export function createOfflineBriefPilot(makeOfflinePort: () => TestSessionPort) {
  const config = { enabled: "true", deploymentMode: "public-synthetic-test", publicTestOrigin: origin,
    url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_offline_fixture_only" };
  const api = createHttpTestApi(config, () => {
    const port = makeOfflinePort();
    return { ...port, async rpc(command, parameters) {
      if (!reads.has(command)) throw new TestSessionError("42501");
      const result = await port.rpc(command, parameters);
      // The pilot is Studio-only. The unchanged HTTP handler still checks the
      // verified user, exact project/Studio/company and current Studio role.
      if (command === "read_project_access") {
        const access = result.data as { side?: unknown } | null;
        if (!access || access.side !== "studio") throw new TestSessionError("42501");
      }
      return result;
    } };
  });
  return async (): Promise<OfflineBriefAnswer> => {
    if (process.env.NODE_ENV !== "test") throw new Error("Offline fixture runner required");
    // Invoke the same server GET handler in process. No HTTP traffic, credentials,
    // caller-supplied project selection or browser draft enter this harness.
    const result = await api(new Request(`${origin}/api/test/projects/${offlinePilotProjectId}/brief`, {
      headers: { authorization: "Bearer offline-fixture-session" },
    }), offlinePilotProjectId);
    if (!result.ok) throw new Error("Saved Brief could not be verified. No answer was generated.");
    const envelope = await result.json() as { data: BriefSnapshot };
    return answerVerifiedBrief(envelope.data);
  };
}
