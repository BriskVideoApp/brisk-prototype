/** Offline entry wrapper and shared bounds for the protected simulation. */
import { createOfflineBriefPilot, offlinePilotProjectId, type OfflineBriefAnswer } from "./offline-brief-pilot";
import { TestSessionError, type TestSessionPort } from "./test-session";
import { testRequestTimeoutMs, withTestRequestDeadline } from "./test-request-deadline";

export const studioPilotLimits = Object.freeze({
  loglineUtf8Bytes: 1024, answerUtf8Bytes: 4096,
  attemptsPerEntry: 3, concurrentRequests: 1, retries: 0,
  authReadsPerAttempt: 12, rpcReadsPerAttempt: 12, timeoutMs: testRequestTimeoutMs,
});
type Pin = { projectId: string; expectedProjectRevision: number; expectedBriefRevisionId: string };
type Failure = "disabled" | "invalid_scope" | "busy" | "budget_exhausted" | "unavailable" | "evidence_changed" | "input_limit" | "output_limit";
export type StudioPilotResult = { ok: true; answer: OfflineBriefAnswer }
  | { ok: false; code: Failure; message: string };
const reads = new Set(["read_session_access", "read_project_access", "read_brief_draft"]);
const bytes = (value: string) => new TextEncoder().encode(value).byteLength;
function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function validPin(value: unknown, projectId: string): value is Pin {
  const pin = object(value);
  return Boolean(pin && Object.keys(pin).sort().join() === "expectedBriefRevisionId,expectedProjectRevision,projectId"
    && pin.projectId === projectId && Number.isSafeInteger(pin.expectedProjectRevision)
    && Number(pin.expectedProjectRevision) >= 1 && typeof pin.expectedBriefRevisionId === "string"
    && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(pin.expectedBriefRevisionId));
}
function failure(code: Failure): StudioPilotResult {
  return { ok: false, code, message: code === "evidence_changed"
    ? "The saved Brief changed. Review its latest revision before asking again."
    : "No answer is available from verified saved evidence. No changes were made." };
}

/** The flag is a trusted harness option, never caller input. There is no model
 * adapter, token input, default SDK, environment configuration or live route.
 * Budgets are per entry instance, NOT a durable quota or monetary cost control. */
export function createStudioBriefPilotEntry(makeOfflinePort: () => TestSessionPort,
  options: Readonly<{ enabled?: boolean }> = {}) {
  const ask = createBoundedStudioBriefPilot(makeOfflinePort, { ...options, projectId: offlinePilotProjectId,
    reader: createOfflineBriefPilot });
  return (input: unknown) => process.env.NODE_ENV !== "test" ? Promise.resolve(failure("disabled")) : ask(input);
}

/** Shared bounds for the offline runner and deployment-scoped simulation.
 * Reader and project are trusted server configuration, never request options. */
export function createBoundedStudioBriefPilot(makeOfflinePort: () => TestSessionPort,
  options: Readonly<{ enabled?: boolean; projectId: string;
    reader: (makePort: () => TestSessionPort, signal: AbortSignal) => () => Promise<OfflineBriefAnswer> }>) {
  const enabled = options.enabled === true;
  let busy = false; let attempts = 0;
  return async (input: unknown): Promise<StudioPilotResult> => {
    if (!enabled) return failure("disabled");
    if (!validPin(input, options.projectId)) return failure("invalid_scope");
    const pin = { ...input };
    if (busy) return failure("busy");
    if (attempts >= studioPilotLimits.attemptsPerEntry) return failure("budget_exhausted");
    attempts++; busy = true;
    let active = true; let reason: Failure = "unavailable";
    const subscriptions = new Set<() => void>();
    try {
      const answer = await withTestRequestDeadline(async signal => {
        let authReads = 0; let rpcReads = 0;
        const check = () => { if (!active || signal.aborted) throw new TestSessionError("ACCESS_UNVERIFIED"); };
        const reject = (code: Failure): never => { reason = code; throw new TestSessionError("ACCESS_UNVERIFIED"); };
        const ask = options.reader(() => {
          check(); const port = makeOfflinePort();
          return {
            async getUser() {
              check(); if (++authReads > studioPilotLimits.authReadsPerAttempt) return reject("unavailable");
              const user = await port.getUser(); check(); return user;
            },
            onIdentityChange(callback) {
              check(); const unsubscribe = port.onIdentityChange(callback);
              let subscribed = true;
              const stop = () => { if (subscribed) { subscribed = false; subscriptions.delete(stop); unsubscribe(); } };
              subscriptions.add(stop); return stop;
            },
            async rpc(command, parameters) {
              check();
              if (!reads.has(command) || ++rpcReads > studioPilotLimits.rpcReadsPerAttempt) return reject("unavailable");
              const reply = await port.rpc(command, parameters, signal); check();
              if (command === "read_project_access" && !reply.error && object(reply.data)?.side !== "studio") {
                throw new TestSessionError("42501");
              }
              if (command === "read_brief_draft" && !reply.error) {
                const saved = object(reply.data); const brief = object(saved?.brief); const content = object(brief?.content);
                if (!saved || !brief || !content) return reject("unavailable");
                if (saved.project_id !== pin.projectId || saved.project_revision !== pin.expectedProjectRevision
                  || brief.revision_id !== pin.expectedBriefRevisionId) return reject("evidence_changed");
                if (typeof content.logline !== "string") return reject("unavailable");
                // Reject rather than silently truncating evidence. Other fields
                // stay in the normal reader; the fake provider gets only logline.
                if (bytes(content.logline) > studioPilotLimits.loglineUtf8Bytes) return reject("input_limit");
              }
              return reply;
            },
          };
        }, signal);
        const result = await ask(); check(); return result;
      });
      if (bytes(JSON.stringify(answer)) > studioPilotLimits.answerUtf8Bytes) return failure("output_limit");
      return { ok: true, answer };
    } catch {
      // No raw exception, prompt, source content, identity or token logging.
      return failure(reason);
    } finally {
      active = false;
      for (const unsubscribe of subscriptions) unsubscribe();
      busy = false;
    }
  };
}
