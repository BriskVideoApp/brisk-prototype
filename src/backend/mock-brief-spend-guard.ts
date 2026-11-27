/** Test-only spending rehearsal. No route, provider adapter, credentials or network.
 * The caller supplies one existing disposable directory for the entire test run.
 * A local filesystem is NOT a shared/durable Vercel quota store. */
import { open } from "node:fs/promises";
import { join } from "node:path";

export const mockBriefSpendLimits = Object.freeze({
  model: "gpt-6-luna", maxInputTokens: 1024, maxOutputTokens: 1024,
  // Advisory pricing supplied by the coordinator; reverify before any live use.
  inputNanoUsdPerToken: 100, outputNanoUsdPerToken: 500,
  ceilingNanoUsd: 10_000_000, calls: 1, retries: 0,
});
export const mockBriefSpendMarker = "brief-attempt-consumed.json";
type Failure = "disabled" | "invalid_limits" | "consumed" | "storage_unavailable" | "unconfirmed";
export type MockSpendResult = { ok: true; value: string; reservedNanoUsd: number }
  | { ok: false; code: Failure };
type Envelope = { inputTokens: number; maxOutputTokens: number };
type MockOperation = (limits: Readonly<Envelope & { model: string; signal: AbortSignal }>) => Promise<string>;
const failed = (code: Failure): MockSpendResult => ({ ok: false, code });
const validCount = (value: number, maximum: number) => Number.isSafeInteger(value) && value > 0 && value <= maximum;

/** Token counts here are synthetic fixture inputs, not a tokenizer or a trusted
 * HTTP contract. A live adapter must count the complete encoded request itself. */
export function createMockBriefSpendGuard(options: {
  directory: string; enabled?: boolean; timeoutMs?: number; fakeOperation: MockOperation;
}) {
  return async (envelope: Envelope): Promise<MockSpendResult> => {
    if (process.env.NODE_ENV !== "test" || options.enabled !== true) return failed("disabled");
    const timeoutMs = options.timeoutMs ?? 30_000;
    if (!validCount(envelope.inputTokens, mockBriefSpendLimits.maxInputTokens)
      || !validCount(envelope.maxOutputTokens, mockBriefSpendLimits.maxOutputTokens)
      || !validCount(timeoutMs, 30_000)) return failed("invalid_limits");
    // Capture scalars before any await; subsequent caller edits cannot enlarge a call.
    const inputTokens = envelope.inputTokens;
    const maxOutputTokens = envelope.maxOutputTokens;
    const reservedNanoUsd = inputTokens * mockBriefSpendLimits.inputNanoUsdPerToken
      + maxOutputTokens * mockBriefSpendLimits.outputNanoUsdPerToken;
    if (reservedNanoUsd > mockBriefSpendLimits.ceilingNanoUsd) return failed("invalid_limits");

    try {
      // Exclusive creation is the atomic claim across instances sharing this directory.
      // Even an empty/partial marker blocks reuse. Never refund, delete or reset here.
      const file = await open(join(options.directory, mockBriefSpendMarker), "wx", 0o600);
      try {
        await file.writeFile(JSON.stringify({ state: "consumed", model: mockBriefSpendLimits.model,
          inputTokens, maxOutputTokens, reservedNanoUsd }));
        await file.sync();
      } finally { await file.close(); }
      const directory = await open(options.directory, "r");
      try { await directory.sync(); } finally { await directory.close(); }
    } catch (error) {
      return failed(error && typeof error === "object" && "code" in error && error.code === "EEXIST"
        ? "consumed" : "storage_unavailable");
    }

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error("Mock deadline")); }, timeoutMs);
      });
      const value = await Promise.race([
        Promise.resolve().then(() => options.fakeOperation(Object.freeze({ inputTokens, maxOutputTokens,
          model: mockBriefSpendLimits.model, signal: controller.signal }))), timeout,
      ]);
      return { ok: true, value, reservedNanoUsd };
    } catch {
      // No prompt, answer or raw error logs. An uncertain outcome consumes the attempt.
      return failed("unconfirmed");
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  };
}
