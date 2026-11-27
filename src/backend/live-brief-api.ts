/** Server-only wiring. No provider/key access until all runtime, identity,
 * source, receipt and durable-claim gates pass. No generic RPC proxy. */
import { bearerSessionPort, createHttpTestApi } from "./http-test-api";
import { testConnectionReady, testStudioId, type TestConnectionConfig } from "./connected-test-workflow";
import { createCountReceiptCodec, createLiveBriefPreflight, createResponsesTransport, liveBriefPin,
  type LiveTrial, type CountReceipt, type SignedCountReceipt, type VerifiedProviderContract } from "./live-brief-preflight";
import type { BriefSnapshot } from "./brief-draft-boundary";
import { hasEmptyBody } from "./test-empty-body";

export type LiveBriefRuntime = { trial?: LiveTrial; enabled: boolean; branch: string; contract: VerifiedProviderContract | null };
const canonicalOrigin = "https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app";
const record = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Unconfirmed test result");
  return v as Record<string, unknown>;
};
const string = (v: unknown) => { if (typeof v !== "string") throw new Error("Invalid metadata"); return v; };
const integer = (v: unknown) => { if (!Number.isSafeInteger(v)) throw new Error("Invalid metadata"); return Number(v); };
const timestamp = (v: unknown) => new Date(string(v)).toISOString();
function response(status: number, data: unknown) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization, Origin", "X-Content-Type-Options": "nosniff" } });
}
function parameters(pin: { projectId: string; projectRevision: number; briefRevisionId: string; payloadSha256: string; inputSha256: string }) {
  return { p_project_id: pin.projectId, p_expected_project_revision: pin.projectRevision,
    p_expected_brief_revision_id: pin.briefRevisionId, p_payload_sha256: pin.payloadSha256, p_input_sha256: pin.inputSha256 };
}
function claim(raw: unknown, phase: "count" | "generation") {
  const row = record(raw);
  if (row.phase !== phase || typeof row.claimed !== "boolean") throw new Error("Claim unconfirmed");
  return { claimed: row.claimed, phase, actorId: string(row.actor_id), payloadSha256: string(row.payload_sha256),
    inputSha256: string(row.input_sha256), reservedNanoUsd: integer(row.reserved_nano_usd),
    ...(row.claimed && phase === "count" ? { claimId: string(row.claim_id), countStartedAt: timestamp(row.count_started_at) } : {}) };
}
function signedReceipt(raw: unknown): SignedCountReceipt | null {
  if (raw === null) return null;
  const row = record(raw);
  const receipt: CountReceipt = { claimId: string(row.claim_id), countStartedAt: timestamp(row.count_started_at), actorId: string(row.actor_id),
    projectId: string(row.project_id), projectRevision: integer(row.project_revision), briefRevisionId: string(row.brief_revision_id),
    model: string(row.model), payloadSha256: string(row.payload_sha256), inputSha256: string(row.input_sha256), inputTokens: integer(row.input_tokens) };
  return { receipt, proof: string(row.proof), generationAvailable: row.generation_available === true,
    generationConsumed: row.generation_consumed === true };
}

export function createLiveBriefApi(config: TestConnectionConfig, runtime: LiveBriefRuntime, dependencies: {
  makePort?: typeof bearerSessionPort; fetcher?: typeof fetch; getServerKey: () => string;
}) {
  if (typeof window !== "undefined") throw new Error("Server-only live Brief API");
  return async (request: Request, projectId: string, action: string): Promise<Response> => {
    const url = new URL(request.url);
    if (!runtime.enabled || config.runtimeEnvironment !== "preview" || runtime.branch !== "codex/backend-foundation"
      || config.publicTestOrigin !== canonicalOrigin || !testConnectionReady(config, url.origin)) return response(503, { ok: false, code: "not_ready" });
    if (projectId !== liveBriefPin.projectId) return response(403, { ok: false, code: "evidence_changed" });
    if (!["count", "generation", "status"].includes(action)) return response(404, { ok: false, code: "not_ready" });
    if (request.method !== (action === "status" ? "GET" : "POST")) return response(405, { ok: false, code: "not_ready" });
    if (url.search || request.headers.get("sec-fetch-site") === "cross-site"
      || (request.headers.has("origin") && request.headers.get("origin") !== url.origin)
      || (action !== "status" && request.headers.get("origin") !== url.origin)) return response(400, { ok: false, code: "not_ready" });
    const token = /^Bearer ([A-Za-z0-9._~-]{1,8192})$/i.exec(request.headers.get("authorization") ?? "");
    if (!token) return response(401, { ok: false, code: "not_ready" });
    let port: ReturnType<typeof bearerSessionPort> | undefined;
    const getPort = () => port ??= (dependencies.makePort ?? bearerSessionPort)(config, token[1]);
    const rpc = async (name: string, params: Readonly<Record<string, unknown>>, signal: AbortSignal) => {
      signal.throwIfAborted(); const reply = await getPort().rpc(name, params, signal); signal.throwIfAborted();
      if (reply.error) throw new Error("Unconfirmed allowance result");
      return reply.data;
    };
    const allowanceRpc = (name: string) => runtime.trial === "project-status" ? name.replace("brief_ai", "project_status_ai") : name;
    const workflow = createLiveBriefPreflight({ trial: runtime.trial, signal: request.signal, contract: runtime.contract,
      deployment: { enabled: runtime.enabled, environment: config.runtimeEnvironment, origin: url.origin,
        supabaseRef: "ujfxeoyfpobxvvhdxqnu", branch: runtime.branch },
      async readVerifiedBrief(signal) {
        if (!await hasEmptyBody(request, signal)) throw new Error("Empty request required");
        signal.throwIfAborted();
        const user = await getPort().getUser(); signal.throwIfAborted();
        if (!user) throw new Error("Identity unavailable");
        const access = record(await rpc("read_session_access", {}, signal));
        if (access.user_id !== user.id || !Array.isArray(access.studio_memberships)) throw new Error("Studio unavailable");
        const member = access.studio_memberships.map(record).find(m => m.studio_id === testStudioId
          && ["studio_admin", "studio_staff"].includes(String(m.access_level)));
        if (!member) throw new Error("Studio unavailable");
        const guarded = { ...getPort(), async getUser() { signal.throwIfAborted(); const u = await getPort().getUser(); signal.throwIfAborted(); return u; },
          rpc: (name: string, params: Readonly<Record<string, unknown>>) => { signal.throwIfAborted(); return getPort().rpc(name, params, signal); } };
        const readUrl = new URL(`/api/test/projects/${projectId}/brief`, config.publicTestOrigin);
        const read = await createHttpTestApi(config, () => guarded)(new Request(readUrl, { headers: request.headers }), projectId);
        signal.throwIfAborted(); if (!read.ok) throw new Error("Verified Brief unavailable");
        const envelope = await read.json() as { data: BriefSnapshot }; signal.throwIfAborted();
        return { actorId: user.id, role: string(member.access_level), snapshot: envelope.data };
      },
      reserveCount: async (pin, signal) => claim(await rpc(allowanceRpc("reserve_brief_ai_count"), parameters(pin), signal), "count"),
      async recordCount(pin, signed, signal) {
        const raw = record(await rpc(allowanceRpc("record_brief_ai_count"), { ...parameters(pin), p_count_claim_id: signed.receipt.claimId,
          p_input_tokens: signed.receipt.inputTokens, p_count_proof: signed.proof }, signal));
        return raw.recorded === true;
      },
      readCount: async (pin, signal) => signedReceipt(await rpc(allowanceRpc("read_brief_ai_count"), parameters(pin), signal)),
      reserveGeneration: async (pin, signed, signal) => claim(await rpc(allowanceRpc("reserve_brief_ai_generation"), {
        ...parameters(pin), p_count_claim_id: signed.receipt.claimId, p_count_proof: signed.proof }, signal), "generation"),
      receiptCodec: createCountReceiptCodec(dependencies.getServerKey),
      sendOnce: createResponsesTransport(dependencies.fetcher ?? fetch, () => `Bearer ${dependencies.getServerKey()}`, runtime.trial),
    });
    const result = await (action === "count" ? workflow.count() : action === "generation" ? workflow.generate() : workflow.status());
    return response(result.ok ? 200 : result.code === "input_limit" ? 422
      : ["count_unavailable", "allowance_unavailable", "evidence_changed"].includes(result.code) ? 409 : 503, result);
  };
}

/** Reads only non-secret configuration. No validity/balance probe or key lookup. */
export function liveBriefRuntime(): LiveBriefRuntime {
  const enabled = process.env.BRISK_TEST_LIVE_AI === "enabled";
  const contractName = process.env.BRISK_TEST_LIVE_AI_CONTRACT;
  const reviewed = contractName === "luna-count-v1" || contractName === "luna-status-v1";
  return { enabled, trial: contractName === "luna-status-v1" ? "project-status" : "brief", branch: process.env.VERCEL_GIT_COMMIT_REF ?? "", contract: enabled && reviewed ? {
    model: "gpt-6-luna", verifiedAt: process.env.BRISK_TEST_LIVE_AI_VERIFIED_AT ?? "",
    expiresAt: process.env.BRISK_TEST_LIVE_AI_EXPIRES_AT ?? "",
    inputNanoUsdPerToken: 125, outputNanoUsdPerToken: 500, countCostNanoUsd: 0,
    outputCapIncludesReasoning: true, allModelUsageCovered: true, equivalentCountInputVerified: true,
    requestParametersSupported: true, storeFalseSupported: true, abuseMonitoringDays: 30,
  } : null };
}
