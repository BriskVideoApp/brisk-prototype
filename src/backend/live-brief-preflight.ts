/** Server-only bounded workflow. Runtime binding lives in the disabled live Brief API.
 * All ports are trusted server dependencies; tests inject mocks only. */
import { projectStatusTrial } from "./project-status-trial";
import { createHash, createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import type { BriefSnapshot } from "./brief-draft-boundary";
import { withTestRequestDeadline } from "./test-request-deadline";
import { reportCountFailure, type CountFailureDiagnostic, type CountFailureStage } from "./live-brief-diagnostic";

export const liveBriefPin = Object.freeze({
  projectId: "d31eaa64-c2e8-4002-bd9c-8d16ee1bb415", projectRevision: 13,
  briefRevisionId: "95ac11f1-5a34-4666-89de-c487ad74ba7c", briefRevisionNumber: 10,
  logline: "Dogs playing at the beach — hosted conflict QA A",
});
export const liveBriefLimits = Object.freeze({ inputTokens: 1024, outputTokens: 1024, ceilingNanoUsd: 10_000_000 });
export const liveBriefQuestion = "What is the saved Brief, and what should I review next?";
// Fixed candidate requests. Official-document evidence supplied by Dot is recorded
// in Docs/live-brief-preflight.md. Only the disabled server API binds these ports.
const request = Object.freeze({
  model: "gpt-6-luna", store: false, max_output_tokens: 1024,
  service_tier: "default", truncation: "disabled",
  instructions: "Use only the supplied saved logline. Summarise it and suggest reviewing it. Do not infer approval, deadlines, other projects or later stages. Say when evidence is insufficient.",
  input: JSON.stringify({ question: liveBriefQuestion, savedBriefRevision: 10, logline: liveBriefPin.logline }),
});
const body = JSON.stringify(request);
const countBody = JSON.stringify({ model: request.model, instructions: request.instructions, input: request.input });
export const liveBriefInputHash = createHash("sha256").update(countBody).digest("hex");
export const liveBriefPayloadHash = createHash("sha256").update(body).digest("hex");

const statusRequest = Object.freeze({ ...request, instructions: projectStatusTrial.instructions, input: projectStatusTrial.input });
const statusBody = JSON.stringify(statusRequest);
const statusCountBody = JSON.stringify({ model: statusRequest.model, instructions: statusRequest.instructions, input: statusRequest.input });
export const statusTrialInputHash = createHash("sha256").update(statusCountBody).digest("hex");
export const statusTrialPayloadHash = createHash("sha256").update(statusBody).digest("hex");
export type LiveTrial = "brief" | "project-status";

export type VerifiedProviderContract = Readonly<{
  model: "gpt-6-luna"; verifiedAt: string; expiresAt: string;
  inputNanoUsdPerToken: 125; outputNanoUsdPerToken: 500; countCostNanoUsd: 0;
  outputCapIncludesReasoning: true; allModelUsageCovered: true;
  equivalentCountInputVerified: true; requestParametersSupported: true;
  storeFalseSupported: true; abuseMonitoringDays: 30;
}>;
export type CountReceipt = Readonly<{
  claimId: string; countStartedAt: string; actorId: string; projectId: string; projectRevision: number;
  briefRevisionId: string; model: string; payloadSha256: string; inputSha256: string; inputTokens: number;
}>;
export type SignedCountReceipt = Readonly<{ receipt: CountReceipt; proof: string; generationAvailable?: boolean; generationConsumed?: boolean }>;
export type CountReceiptCodec = { sign(receipt: CountReceipt): SignedCountReceipt; verify(signed: SignedCountReceipt): boolean };
const uuid = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const receiptBytes = (r: CountReceipt) => JSON.stringify(["brisk-live-count-v1", r.claimId, r.countStartedAt, r.actorId,
  r.projectId, r.projectRevision, r.briefRevisionId, r.model, r.payloadSha256, r.inputSha256, r.inputTokens]);
/** Proposed server-only receipt authentication. HKDF domain separation derives
 * an internal signing key from the EXISTING Brisk provider key. Neither that
 * key nor the derived material is stored, returned or sent to Supabase/browser.
 * The API binds lazily at runtime; tests use a fixture secret, never an actual key. */
export function createCountReceiptCodec(getServerSecret: () => string): CountReceiptCodec {
  if (typeof window !== "undefined") throw new Error("Server-only receipt codec");
  const sign = (r: CountReceipt) => {
    const secret = getServerSecret();
    if (secret.length < 32) throw new Error("Server receipt binding unavailable");
    const key = Buffer.from(hkdfSync("sha256", secret, "brisk-synthetic-count-v1", "count-receipt-only", 32));
    try { return createHmac("sha256", key).update(receiptBytes(r)).digest(); }
    finally { key.fill(0); }
  };
  return {
    sign(receipt) { return Object.freeze({ receipt: Object.freeze({ ...receipt }), proof: sign(receipt).toString("hex") }); },
    verify(signed) {
      if (!/^[a-f0-9]{64}$/.test(signed.proof)) return false;
      return timingSafeEqual(sign(signed.receipt), Buffer.from(signed.proof, "hex"));
    },
  };
}
type Pin = Readonly<{ projectId: string; projectRevision: number; briefRevisionId: string;
  payloadSha256: string; inputSha256: string }>;
type VerifiedRead = { actorId: string; role: string; snapshot: BriefSnapshot };
type Claim = { countStartedAt?: string; claimed: boolean; phase: "count" | "generation"; claimId?: string; actorId: string;
  payloadSha256: string; inputSha256: string; reservedNanoUsd: number };
type Ports = {
  trial?: LiveTrial;
  signal?: AbortSignal;
  countDiagnostic?: (event: CountFailureDiagnostic) => void;
  contract: VerifiedProviderContract | null;
  deployment: null | Readonly<{ enabled: boolean; environment: string; origin: string; supabaseRef: string; branch: string }>;
  readVerifiedBrief(signal: AbortSignal): Promise<VerifiedRead>;
  reserveCount(pin: Pin, signal: AbortSignal): Promise<Claim>;
  recordCount(pin: Pin, signed: SignedCountReceipt, signal: AbortSignal): Promise<boolean>;
  readCount(pin: Pin, signal: AbortSignal): Promise<SignedCountReceipt | null>;
  reserveGeneration(pin: Pin, signed: SignedCountReceipt, signal: AbortSignal): Promise<Claim>;
  receiptCodec: CountReceiptCodec;
  sendOnce(phase: "count" | "generation", signal: AbortSignal): Promise<{ ok: boolean; status?: number; json(): Promise<unknown> }>;
};
type FailureCode = "not_ready" | "evidence_changed" | "input_limit" | "allowance_unavailable" | "count_unavailable" | "unconfirmed";
export type LiveBriefResult = { ok: false; code: FailureCode }
  | { ok: true; phase: "count"; inputTokens: number; payloadSha256: string; expiresAt: string }
  | { ok: true; phase: "status"; count: null | { inputTokens: number; payloadSha256: string; expiresAt: string }; generationAvailable: boolean; generationConsumed: boolean }
  | { ok: true; phase: "generation"; text: string; source: { projectId: string; briefRevisionId: string; revision: 10; savedAt: null }; scenario?: "synthetic-status-v1" };
const object = (value: unknown): Record<string, unknown> | null => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown> : null;
const count = (value: unknown, maximum: number): value is number => Number.isSafeInteger(value) && Number(value) >= 1 && Number(value) <= maximum;
const pin: Pin = Object.freeze({ projectId: liveBriefPin.projectId, projectRevision: 13,
  briefRevisionId: liveBriefPin.briefRevisionId, payloadSha256: liveBriefPayloadHash, inputSha256: liveBriefInputHash });
const canonicalOrigin = "https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app";
function ready(contract: VerifiedProviderContract | null, deployment: Ports["deployment"]): boolean {
  if (!contract || !deployment || !deployment.enabled || deployment.environment !== "preview"
    || deployment.origin !== canonicalOrigin || deployment.supabaseRef !== "ujfxeoyfpobxvvhdxqnu"
    || deployment.branch !== "codex/backend-foundation" || contract.model !== "gpt-6-luna"
    || contract.inputNanoUsdPerToken !== 125 || contract.outputNanoUsdPerToken !== 500 || contract.countCostNanoUsd !== 0
    || contract.outputCapIncludesReasoning !== true || contract.allModelUsageCovered !== true
    || contract.equivalentCountInputVerified !== true || contract.requestParametersSupported !== true
    || contract.storeFalseSupported !== true || contract.abuseMonitoringDays !== 30) return false;
  const verified = Date.parse(contract.verifiedAt); const expires = Date.parse(contract.expiresAt); const now = Date.now();
  return Number.isFinite(verified) && Number.isFinite(expires) && verified <= now && expires > now
    && expires - verified <= 86400000 && 1024 * (125 + 500) <= liveBriefLimits.ceilingNanoUsd;
}
function matches(saved: VerifiedRead): boolean {
  const snapshot = saved.snapshot; const brief = snapshot.brief;
  return uuid(saved.actorId) && ["studio_admin", "studio_staff"].includes(saved.role)
    && snapshot.projectId === pin.projectId && snapshot.projectRevision === pin.projectRevision
    && brief?.revisionId === pin.briefRevisionId && brief.revisionNumber === 10 && brief.content.logline === liveBriefPin.logline;
}
function validClaim(claim: Claim, phase: "count" | "generation", actorId: string, pin: Pin): boolean {
  return claim.claimed === true && claim.phase === phase && claim.actorId === actorId
    && claim.payloadSha256 === pin.payloadSha256 && claim.inputSha256 === pin.inputSha256
    && claim.reservedNanoUsd === (phase === "count" ? 0 : 640000);
}
function fresh(start: string): boolean {
  const time = Date.parse(start); const now = Date.now();
  return Number.isFinite(time) && time <= now + 5000 && now < time + 15 * 60 * 1000;
}
function validReceipt(signed: SignedCountReceipt, actorId: string, codec: CountReceiptCodec, pin: Pin): boolean {
  const r = signed.receipt;
  return uuid(r.claimId) && fresh(r.countStartedAt) && r.actorId === actorId && r.projectId === pin.projectId && r.projectRevision === 13
    && r.briefRevisionId === pin.briefRevisionId && r.model === "gpt-6-luna"
    && r.payloadSha256 === pin.payloadSha256 && r.inputSha256 === pin.inputSha256
    && count(r.inputTokens, 1024) && codec.verify(signed);
}

/** Two explicit operations. A count success NEVER invokes generation. All
 * dependencies are trusted server ports; no browser integer authorises spend. */
export function createLiveBriefPreflight(ports: Ports) {
  const selectedPin: Pin = ports.trial === "project-status"
    ? Object.freeze({ ...pin, payloadSha256: statusTrialPayloadHash, inputSha256: statusTrialInputHash }) : pin;
  const requestPin = selectedPin;
  if (typeof window !== "undefined") throw new Error("Server-only preflight");
  const contract = ports.contract ? Object.freeze({ ...ports.contract }) : null;
  const deployment = ports.deployment ? Object.freeze({ ...ports.deployment }) : null;
  async function execute(phase: "count" | "generation" | "status"): Promise<LiveBriefResult> {
    if (!ready(contract, deployment)) return { ok: false, code: "not_ready" };
    let stage: CountFailureStage = "preflight";
    let upstreamStatus: number | undefined;
    const startedAt = performance.now();
    try {
      return await withTestRequestDeadline<LiveBriefResult>(async deadlineSignal => {
        const signal = ports.signal ? AbortSignal.any([deadlineSignal, ports.signal]) : deadlineSignal;
        signal.throwIfAborted();
        const saved = await ports.readVerifiedBrief(signal); signal.throwIfAborted();
        if (!matches(saved)) return { ok: false, code: "evidence_changed" };
        if (phase === "count") {
          stage = "reservation";
          const claim = await ports.reserveCount(requestPin, signal); signal.throwIfAborted();
          if (!validClaim(claim, phase, saved.actorId, requestPin) || !claim.claimId || !uuid(claim.claimId) || !claim.countStartedAt || !fresh(claim.countStartedAt)) return { ok: false, code: "allowance_unavailable" };
          if (!ready(contract, deployment)) return { ok: false, code: "not_ready" };
          stage = "transport";
          const response = await ports.sendOnce("count", signal);
          upstreamStatus = response.status; signal.throwIfAborted();
          stage = "upstream_http";
          if (!response.ok) throw new Error("Count unavailable");
          stage = "response_parse";
          const counted = object(await response.json()); signal.throwIfAborted();
          stage = "response_validation";
          if (counted?.object !== "response.input_tokens" || !count(counted.input_tokens, 2147483647)) throw new Error("Invalid provider count");
          stage = "receipt_sign";
          const signed = ports.receiptCodec.sign({ ...requestPin, claimId: claim.claimId, countStartedAt: claim.countStartedAt, actorId: saved.actorId,
            model: "gpt-6-luna", inputTokens: counted.input_tokens });
          stage = "receipt_record";
          const recorded = await ports.recordCount(requestPin, signed, signal); signal.throwIfAborted();
          if (!recorded) throw new Error("Count receipt unconfirmed");
          if (counted.input_tokens > 1024) return { ok: false, code: "input_limit" };
          stage = "final_read";
          const current = await ports.readVerifiedBrief(signal); signal.throwIfAborted();
          if (!matches(current) || current.actorId !== saved.actorId) return { ok: false, code: "evidence_changed" };
          return { ok: true, phase, inputTokens: counted.input_tokens, payloadSha256: requestPin.payloadSha256,
            expiresAt: new Date(Math.min(Date.parse(claim.countStartedAt) + 900000, Date.parse(contract!.expiresAt))).toISOString() };
        }
        const signed = await ports.readCount(requestPin, signal); signal.throwIfAborted();
        if (phase === "status") {
          const valid = signed && validReceipt(signed, saved.actorId, ports.receiptCodec, requestPin);
          return { ok: true, phase, count: valid ? { inputTokens: signed.receipt.inputTokens, payloadSha256: requestPin.payloadSha256,
            expiresAt: new Date(Math.min(Date.parse(signed.receipt.countStartedAt) + 900000, Date.parse(contract!.expiresAt))).toISOString() } : null,
            generationAvailable: Boolean(valid && signed.generationAvailable === true && signed.generationConsumed !== true),
            generationConsumed: Boolean(valid && signed.generationConsumed === true) };
        }
        if (!signed || !validReceipt(signed, saved.actorId, ports.receiptCodec, requestPin)) return { ok: false, code: "count_unavailable" };
        if (!ready(contract, deployment)) return { ok: false, code: "not_ready" };
        const claim = await ports.reserveGeneration(requestPin, signed, signal); signal.throwIfAborted();
        if (!validClaim(claim, phase, saved.actorId, requestPin)) return { ok: false, code: "allowance_unavailable" };
        if (!ready(contract, deployment)) return { ok: false, code: "not_ready" };
        const response = await ports.sendOnce("generation", signal); signal.throwIfAborted();
        if (!response.ok) throw new Error("Provider result unavailable");
        const text = resultText(await response.json(), signed.receipt.inputTokens); signal.throwIfAborted();
        if (!text) throw new Error("Invalid provider result");
        const current = await ports.readVerifiedBrief(signal); signal.throwIfAborted();
        if (!matches(current) || current.actorId !== saved.actorId) return { ok: false, code: "evidence_changed" };
        return { ok: true, phase, text, source: { projectId: pin.projectId, briefRevisionId: pin.briefRevisionId, revision: 10, savedAt: null }, ...(ports.trial === "project-status" ? { scenario: "synthetic-status-v1" as const } : {}) };
      });
    } catch {
      if (phase === "count") reportCountFailure(stage, upstreamStatus, performance.now() - startedAt, ports.countDiagnostic);
      return { ok: false, code: "unconfirmed" };
    }
  }
  return Object.freeze({ count: () => execute("count"), generate: () => execute("generation"), status: () => execute("status") });
}
function resultText(raw: unknown, inputBound: number): string | null {
  const data = object(raw); const usage = object(data?.usage);
  if (data?.status !== "completed" || data.model !== "gpt-6-luna" || !usage
    || !count(usage.input_tokens, inputBound) || !count(usage.output_tokens, 1024)
    || usage.total_tokens !== Number(usage.input_tokens) + Number(usage.output_tokens)
    || !Array.isArray(data.output)) return null;
  const text: string[] = [];
  for (const item of data.output) {
    const row = object(item);
    if (row?.type === "reasoning") continue;
    if (row?.type !== "message" || row.role !== "assistant" || !Array.isArray(row.content)) return null;
    for (const part of row.content) {
      const block = object(part);
      if (block?.type !== "output_text" || typeof block.text !== "string") return null;
      text.push(block.text);
    }
  }
  const joined = text.join("\n");
  return joined.trim() && new TextEncoder().encode(joined).byteLength <= 16384 ? joined : null;
}

/** Fixed transport seam. The disabled API supplies its lazy server-only binding.
 * No environment lookup exists here; tests use fake fetch and fixture headers. */
export function createResponsesTransport(fetcher: typeof fetch, getAuthorisation: () => string, trial: LiveTrial = "brief"): Ports["sendOnce"] {
  if (typeof window !== "undefined") throw new Error("Server-only transport");
  return async (phase, signal) => {
    signal.throwIfAborted();
    const endpoint = phase === "count" ? "https://api.openai.com/v1/responses/input_tokens"
      : phase === "generation" ? "https://api.openai.com/v1/responses" : null;
    if (!endpoint) throw new Error("Fixed phase required");
    const requestBody = trial === "project-status" ? (phase === "count" ? statusCountBody : statusBody) : (phase === "count" ? countBody : body);
    const authorisation = getAuthorisation();
    if (!/^Bearer [A-Za-z0-9_-]+$/.test(authorisation)) throw new Error("Server credential unavailable");
    const response = await fetcher(endpoint, { method: "POST", body: requestBody, signal, redirect: "error", cache: "no-store",
      credentials: "omit", headers: { Authorization: authorisation, "Content-Type": "application/json", Accept: "application/json" } });
    signal.throwIfAborted();
    if (response.redirected) throw new Error("Unexpected provider redirect");
    return { ok: response.ok, status: response.status, async json() {
      const reader = response.body?.getReader();
      if (!reader) throw new Error("Provider body unavailable");
      const cancel = () => { void reader.cancel().catch(() => {}); };
      signal.addEventListener("abort", cancel, { once: true });
      try {
        const chunks: Uint8Array[] = []; let length = 0;
        while (true) {
          signal.throwIfAborted();
          const next = await reader.read(); signal.throwIfAborted();
          if (next.done) break;
          length += next.value.byteLength;
          if (length > 65536) { cancel(); throw new Error("Provider response too large"); }
          chunks.push(next.value);
        }
        const bytes = new Uint8Array(length); let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
      } finally { signal.removeEventListener("abort", cancel); reader.releaseLock(); }
    } };
  };
}
