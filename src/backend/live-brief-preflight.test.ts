// @vitest-environment node
import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createCountReceiptCodec, createLiveBriefPreflight, createResponsesTransport, liveBriefInputHash,
  liveBriefPayloadHash, liveBriefPin, statusTrialInputHash, statusTrialPayloadHash, type LiveTrial, type SignedCountReceipt, type VerifiedProviderContract } from "./live-brief-preflight";
import { fixtureBrief } from "./connected-test-fixtures";
import type { BriefSnapshot } from "./brief-draft-boundary";
const actorId = "00000000-0000-0000-0000-000000000001";
const claimId = "00000000-0000-0000-0000-000000000002";
const fakeSecret = "offline_fixture_not_a_real_key_0123456789";
const answer = () => ({ status: "completed", model: "gpt-6-luna", usage: { input_tokens: 100, output_tokens: 20, total_tokens: 120 },
  output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Review the saved synthetic logline." }] }] });
function fixture(trial: LiveTrial = "brief") {
  const payloadHash = trial === "project-status" ? statusTrialPayloadHash : liveBriefPayloadHash;
  const inputHash = trial === "project-status" ? statusTrialInputHash : liveBriefInputHash;
  const contract: VerifiedProviderContract = { model: "gpt-6-luna", verifiedAt: new Date(Date.now()-1000).toISOString(),
    expiresAt: new Date(Date.now()+60000).toISOString(), inputNanoUsdPerToken: 125, outputNanoUsdPerToken: 500,
    countCostNanoUsd: 0, outputCapIncludesReasoning: true, allModelUsageCovered: true, equivalentCountInputVerified: true,
    requestParametersSupported: true, storeFalseSupported: true, abuseMonitoringDays: 30 };
  const snapshot: BriefSnapshot = { projectId: liveBriefPin.projectId, projectRevision: 13,
    brief: { revisionId: liveBriefPin.briefRevisionId, revisionNumber: 10, schemaVersion: 1,
      content: { ...fixtureBrief().brief.content, logline: liveBriefPin.logline } } };
  const state = { counted: false, generated: false, signed: null as SignedCountReceipt | null };
  const claim = (phase: "count" | "generation", claimed = true) => ({ phase, claimed, actorId, claimId, countStartedAt: new Date().toISOString(),
    payloadSha256: payloadHash, inputSha256: inputHash, reservedNanoUsd: phase === "count" ? 0 : 640000 });
  const ports = { trial,
    contract: contract as VerifiedProviderContract | null,
    deployment: { enabled: true, environment: "preview", origin: "https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app",
      supabaseRef: "ujfxeoyfpobxvvhdxqnu", branch: "codex/backend-foundation" },
    readVerifiedBrief: vi.fn(async () => ({ actorId, role: "studio_admin", snapshot })),
    reserveCount: vi.fn(async () => { const claimed = !state.counted; state.counted = true; return claim("count", claimed); }),
    recordCount: vi.fn(async (_pin: unknown, signed: SignedCountReceipt) => { if (state.signed) return false; state.signed = signed; return true; }),
    readCount: vi.fn(async () => state.signed),
    reserveGeneration: vi.fn(async () => { const claimed = !state.generated; state.generated = true; return claim("generation", claimed); }),
    receiptCodec: createCountReceiptCodec(() => fakeSecret),
    sendOnce: vi.fn(async (phase: "count" | "generation", _signal: AbortSignal) => ({ ok: true, json: async (): Promise<unknown> =>
      phase === "count" ? { object: "response.input_tokens", input_tokens: 100 } : answer() })),
  };
  return { ports, snapshot, contract, state, claim };
}
it.each(["contract", "expired", "projection", "production", "origin", "branch", "database", "disabled"])("fails closed before all ports: %s", async kind => {
  const h = fixture();
  if (kind === "contract") h.ports.contract = null;
  if (kind === "expired") h.ports.contract = { ...h.contract, expiresAt: new Date(Date.now()-1).toISOString() };
  if (kind === "projection") h.ports.contract = { ...h.contract, equivalentCountInputVerified: false } as unknown as VerifiedProviderContract;
  if (kind === "production") h.ports.deployment.environment = "production";
  if (kind === "origin") h.ports.deployment.origin = "https://other.example";
  if (kind === "branch") h.ports.deployment.branch = "main";
  if (kind === "database") h.ports.deployment.supabaseRef = "other";
  if (kind === "disabled") h.ports.deployment.enabled = false;
  const run = createLiveBriefPreflight(h.ports);
  expect(await run.count()).toEqual({ ok: false, code: "not_ready" });
  expect(await run.generate()).toEqual({ ok: false, code: "not_ready" });
  expect(h.ports.readVerifiedBrief).not.toHaveBeenCalled(); expect(h.ports.sendOnce).not.toHaveBeenCalled();
});
it("requires a separately requested generation and verifies the count before reserving money", async () => {
  const h = fixture(); const run = createLiveBriefPreflight(h.ports);
  expect(await run.generate()).toEqual({ ok: false, code: "count_unavailable" });
  const counted = await run.count(); expect(counted).toMatchObject({ ok: true, phase: "count", inputTokens: 100, payloadSha256: liveBriefPayloadHash });
  expect(h.ports.reserveGeneration).not.toHaveBeenCalled(); expect(h.ports.sendOnce).toHaveBeenCalledTimes(1);
  expect(h.ports.reserveCount.mock.invocationCallOrder[0]).toBeLessThan(h.ports.sendOnce.mock.invocationCallOrder[0]);
  expect(await run.generate()).toMatchObject({ ok: true, phase: "generation", source: { briefRevisionId: liveBriefPin.briefRevisionId, revision: 10 } });
  expect(h.ports.reserveGeneration.mock.invocationCallOrder[0]).toBeLessThan(h.ports.sendOnce.mock.invocationCallOrder[1]);
  expect(JSON.stringify(counted)).not.toContain("proof"); expect(JSON.stringify(counted)).not.toContain(fakeSecret);
});
it("two independent instances share one count and one generation; neither can be retried", async () => {
  const h = fixture(); const a = createLiveBriefPreflight(h.ports); const b = createLiveBriefPreflight(h.ports);
  expect((await Promise.all([a.count(), b.count()])).filter(r => r.ok)).toHaveLength(1);
  expect((await Promise.all([a.generate(), b.generate()])).filter(r => r.ok)).toHaveLength(1);
  const restarted = createLiveBriefPreflight(h.ports);
  expect((await restarted.count()).ok).toBe(false); expect((await restarted.generate()).ok).toBe(false);
  expect(h.ports.sendOnce.mock.calls.map(c => c[0])).toEqual(["count", "generation"]);
});
it.each(["inputTokens", "claimId", "actorId", "payloadSha256", "inputSha256", "proof", "key"])("rejects an altered count receipt (%s) before generation claim", async field => {
  const h = fixture(); const run = createLiveBriefPreflight(h.ports); await run.count();
  const signed = h.state.signed!;
  h.state.signed = field === "proof" ? { ...signed, proof: "0".repeat(64) } : field === "key" ? signed :
    { ...signed, receipt: { ...signed.receipt, [field]: field === "inputTokens" ? 99 : "00000000-0000-0000-0000-000000000099" } };
  if (field === "key") h.ports.receiptCodec = createCountReceiptCodec(() => fakeSecret + "rotated");
  expect(await run.generate()).toEqual({ ok: false, code: "count_unavailable" });
  expect(h.ports.reserveGeneration).not.toHaveBeenCalled(); expect(h.ports.sendOnce).toHaveBeenCalledOnce();
});
it.each(["client_owner", "studio_freelancer"])("rejects %s before count or transmission", async role => {
  const h = fixture(); h.ports.readVerifiedBrief.mockResolvedValue({ actorId, role, snapshot: h.snapshot });
  expect(await createLiveBriefPreflight(h.ports).count()).toEqual({ ok: false, code: "evidence_changed" });
  expect(h.ports.reserveCount).not.toHaveBeenCalled(); expect(h.ports.sendOnce).not.toHaveBeenCalled();
});
it.each(["project", "revision", "logline"])("rejects changed %s evidence", async field => {
  const h = fixture();
  if (field === "project") h.snapshot.projectId = "other";
  if (field === "revision") h.snapshot.projectRevision++;
  if (field === "logline") h.snapshot.brief!.content.logline = "Different";
  expect((await createLiveBriefPreflight(h.ports).count()).ok).toBe(false); expect(h.ports.reserveCount).not.toHaveBeenCalled();
});
it.each([0, 1025, NaN])("burns count attempt for unusable provider count %s and blocks generation", async input_tokens => {
  const h = fixture(); h.ports.sendOnce.mockResolvedValue({ ok: true, json: async () => ({ object: "response.input_tokens", input_tokens }) });
  const run = createLiveBriefPreflight(h.ports);
  expect((await run.count()).ok).toBe(false); expect((await run.generate()).ok).toBe(false); expect((await run.count()).ok).toBe(false);
  expect(h.ports.sendOnce).toHaveBeenCalledOnce(); expect(h.ports.reserveGeneration).not.toHaveBeenCalled();
});
it.each(["count", "generation"] as const)("burns %s on lost response without retry/refund", async phase => {
  const h = fixture(); const run = createLiveBriefPreflight(h.ports);
  if (phase === "generation") await run.count();
  h.ports.sendOnce.mockRejectedValue(new Error("mock response lost"));
  const invoke = () => phase === "count" ? run.count() : run.generate();
  expect(await invoke()).toEqual({ ok: false, code: "unconfirmed" });
  expect(await invoke()).toEqual({ ok: false, code: "allowance_unavailable" });
  expect(h.ports.sendOnce).toHaveBeenCalledTimes(phase === "count" ? 1 : 2);
});
it("does not generate if count receipt persistence was not confirmed", async () => {
  const h = fixture(); h.ports.recordCount.mockResolvedValue(false); const run = createLiveBriefPreflight(h.ports);
  expect((await run.count()).ok).toBe(false); expect((await run.generate()).ok).toBe(false);
  expect(h.ports.reserveGeneration).not.toHaveBeenCalled(); expect(h.ports.sendOnce).toHaveBeenCalledOnce();
});
it("does not send after a timed-out reservation returns late", async () => {
  vi.useFakeTimers();
  try {
    const h = fixture(); let finish!: (v: ReturnType<typeof h.claim>) => void;
    h.ports.reserveCount.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const result = createLiveBriefPreflight(h.ports).count(); await vi.advanceTimersByTimeAsync(30001);
    expect(await result).toEqual({ ok: false, code: "unconfirmed" });
    finish(h.claim("count")); await vi.advanceTimersByTimeAsync(0); expect(h.ports.sendOnce).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});
it("times out a provider count without recording a late receipt or restoring the attempt", async () => {
  vi.useFakeTimers();
  try {
    const h = fixture(); let finish!: (v: Awaited<ReturnType<typeof h.ports.sendOnce>>) => void;
    h.ports.sendOnce.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const run = createLiveBriefPreflight(h.ports); const result = run.count(); await vi.advanceTimersByTimeAsync(30001);
    expect(await result).toEqual({ ok: false, code: "unconfirmed" });
    finish({ ok: true, json: async () => ({ object: "response.input_tokens", input_tokens: 100 }) });
    await vi.advanceTimersByTimeAsync(0); expect(h.ports.recordCount).not.toHaveBeenCalled();
    expect(await run.count()).toEqual({ ok: false, code: "allowance_unavailable" });
  } finally { vi.useRealTimers(); }
});
it("keeps both request hashes aligned with unapplied SQL", () => {
  const sql = readFileSync("supabase/migrations/202611200012_brief_ai_live_allowance.sql", "utf8");
  expect(sql).toContain(liveBriefPayloadHash); expect(sql).toContain(liveBriefInputHash); expect(sql).toContain("640000");
});
it("uses fixed equivalent input on two explicit endpoints, with no tools/retries/redirects/storage/cookies", async () => {
  const h = fixture(); const bodies: Record<string, unknown>[] = [];
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    expect(init).toMatchObject({ method: "POST", redirect: "error", cache: "no-store", credentials: "omit" });
    const body = JSON.parse(init!.body as string); bodies.push(body);
    return Response.json(String(url).endsWith("input_tokens") ? { object: "response.input_tokens", input_tokens: 100 } : answer());
  });
  const run = createLiveBriefPreflight({ ...h.ports, sendOnce: createResponsesTransport(fetcher, () => "Bearer offline_fixture_only") });
  expect((await run.count()).ok).toBe(true); expect(fetcher).toHaveBeenCalledTimes(1);
  expect((await run.generate()).ok).toBe(true);
  expect(fetcher.mock.calls.map(c => c[0])).toEqual(["https://api.openai.com/v1/responses/input_tokens", "https://api.openai.com/v1/responses"]);
  for (const key of ["model", "input", "instructions"]) expect(bodies[0][key]).toEqual(bodies[1][key]);
  expect(Object.keys(bodies[0]).sort()).toEqual(["input", "instructions", "model"]);
  for (const b of bodies) for (const key of ["previous_response_id", "conversation", "tools", "tool_choice"]) expect(b).not.toHaveProperty(key);
  expect(bodies[1]).toMatchObject({ store: false, max_output_tokens: 1024, service_tier: "default" });
});
it.each(["rejected", "oversized", "wrong_usage"])("fails closed on %s provider response and never retries", async kind => {
  const h = fixture(); const fetcher = vi.fn<typeof fetch>(async () => kind === "rejected" ? new Response(null, { status: 429 }) :
    kind === "oversized" ? new Response("x".repeat(65537)) : Response.json({ ...answer(), usage: { input_tokens: 1025, output_tokens: 1, total_tokens: 1026 } }));
  const run = createLiveBriefPreflight({ ...h.ports, sendOnce: createResponsesTransport(fetcher, () => "Bearer offline_fixture_only") });
  if (kind === "wrong_usage") { await createLiveBriefPreflight(h.ports).count(); expect((await run.generate()).ok).toBe(false); expect((await run.generate()).ok).toBe(false); }
  else { expect((await run.count()).ok).toBe(false); expect((await run.count()).ok).toBe(false); }
  expect(fetcher).toHaveBeenCalledOnce();
});
it("burns an already reserved count without sending when its contract expires during the claim", async () => {
  vi.useFakeTimers();
  try {
    const h = fixture(); h.ports.contract = { ...h.contract, expiresAt: new Date(Date.now()+1000).toISOString() };
    h.ports.reserveCount.mockImplementation(async () => { await new Promise(resolve => setTimeout(resolve, 2000)); return h.claim("count"); });
    const result = createLiveBriefPreflight(h.ports).count(); await vi.advanceTimersByTimeAsync(2001);
    expect(await result).toEqual({ ok: false, code: "not_ready" }); expect(h.ports.sendOnce).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});
it("rejects a generation reservation with the old insufficient cost bound before sending", async () => {
  const h = fixture(); const run = createLiveBriefPreflight(h.ports); await run.count();
  h.ports.reserveGeneration.mockResolvedValue({ ...h.claim("generation"), reservedNanoUsd: 614400 });
  expect(await run.generate()).toEqual({ ok: false, code: "allowance_unavailable" }); expect(h.ports.sendOnce).toHaveBeenCalledOnce();
});

it.each(["transport", "upstream_http", "response_parse", "response_validation", "receipt_sign", "receipt_record"] as const)(
  "reports only safe metadata for a mocked %s failure, preserving the consumed claim", async stage => {
    const h = fixture(); const diagnostic = vi.fn();
    const sentinel = "PRIVATE_body_header_credential_signature_raw_error";
    const fetcher = vi.fn<typeof fetch>(async () => {
      if (stage === "transport") throw new Error(sentinel);
      if (stage === "upstream_http") return new Response(sentinel, { status: 401, headers: { "x-private": sentinel } });
      if (stage === "response_parse") return new Response(sentinel, { status: 200, headers: { "x-private": sentinel } });
      return Response.json(stage === "response_validation" ? { object: sentinel, input_tokens: 12 } :
        { object: "response.input_tokens", input_tokens: 100 }, { headers: { "x-private": sentinel } });
    });
    if (stage === "receipt_sign") h.ports.receiptCodec.sign = () => { throw new Error(sentinel); };
    if (stage === "receipt_record") h.ports.recordCount.mockRejectedValue(new Error(sentinel));
    const run = createLiveBriefPreflight({ ...h.ports, countDiagnostic: diagnostic,
      sendOnce: createResponsesTransport(fetcher, () => `Bearer ${sentinel}`) });
    expect(await run.count()).toEqual({ ok: false, code: "unconfirmed" });
    expect(diagnostic).toHaveBeenCalledOnce();
    const event = diagnostic.mock.calls[0][0];
    expect(event).toEqual({ stage, status: stage === "transport" ? null : stage === "upstream_http" ? 401 : 200,
      elapsed_ms: expect.any(Number) });
    expect(Number.isInteger(event.elapsed_ms)).toBe(true); expect(event.elapsed_ms).toBeGreaterThanOrEqual(0);
    expect(event.elapsed_ms).toBeLessThanOrEqual(60000); expect(JSON.stringify(event)).not.toContain(sentinel);
    expect(Object.keys(event).sort()).toEqual(["elapsed_ms", "stage", "status"]);
    expect(h.state.counted).toBe(true); expect(h.state.signed).toBeNull(); expect(h.state.generated).toBe(false);
    expect(await run.count()).toEqual({ ok: false, code: "allowance_unavailable" });
    expect(fetcher).toHaveBeenCalledOnce(); expect(diagnostic).toHaveBeenCalledOnce();
  });
it.each([400, 403, 429, 500])("retains upstream status %s without reading its error body", async status => {
  const h = fixture(); const diagnostic = vi.fn(); const json = vi.fn(async () => { throw new Error("private body"); });
  const sendOnce = vi.fn(async () => ({ ok: false, status, json }));
  expect(await createLiveBriefPreflight({ ...h.ports, countDiagnostic: diagnostic, sendOnce }).count()).toEqual({ ok: false, code: "unconfirmed" });
  expect(diagnostic.mock.calls[0][0]).toMatchObject({ stage: "upstream_http", status }); expect(json).not.toHaveBeenCalled();
});
it("a timed-out count emits one event and its late response cannot log again or record a receipt", async () => {
  vi.useFakeTimers();
  try {
    const h = fixture(); const diagnostic = vi.fn(); let finish!: (v: Awaited<ReturnType<typeof h.ports.sendOnce>>) => void;
    h.ports.sendOnce.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const pending = createLiveBriefPreflight({ ...h.ports, countDiagnostic: diagnostic }).count();
    await vi.advanceTimersByTimeAsync(30001); expect(await pending).toEqual({ ok: false, code: "unconfirmed" });
    expect(diagnostic).toHaveBeenCalledOnce(); expect(diagnostic.mock.calls[0][0]).toMatchObject({ stage: "transport", status: null });
    finish({ ok: true, json: async () => ({ object: "response.input_tokens", input_tokens: 100 }) });
    await vi.advanceTimersByTimeAsync(1); expect(diagnostic).toHaveBeenCalledOnce();
    expect(h.ports.recordCount).not.toHaveBeenCalled(); expect(h.state.counted).toBe(true);
  } finally { vi.useRealTimers(); }
});
it("successful counts and disabled preflight emit no failure diagnostic", async () => {
  const h = fixture(); const diagnostic = vi.fn();
  expect((await createLiveBriefPreflight({ ...h.ports, countDiagnostic: diagnostic }).count()).ok).toBe(true);
  expect(await createLiveBriefPreflight({ ...h.ports, contract: null, countDiagnostic: diagnostic }).count()).toEqual({ ok: false, code: "not_ready" });
  expect(diagnostic).not.toHaveBeenCalled();
});

it("separates the richer synthetic trial from all old payload receipts", async () => {
  const old = fixture(); await createLiveBriefPreflight(old.ports).count();
  const h = fixture("project-status"); h.state.signed = old.state.signed;
  const run = createLiveBriefPreflight(h.ports);
  expect(await run.generate()).toEqual({ ok: false, code: "count_unavailable" });
  expect(h.ports.reserveGeneration).not.toHaveBeenCalled(); expect(h.ports.sendOnce).not.toHaveBeenCalled();
  expect(statusTrialPayloadHash).not.toBe(liveBriefPayloadHash);
  expect(statusTrialInputHash).not.toBe(liveBriefInputHash);
});
it("limits the synthetic status scenario to one count and separately requested answer across instances", async () => {
  const h = fixture("project-status"); const a = createLiveBriefPreflight(h.ports); const b = createLiveBriefPreflight(h.ports);
  expect((await Promise.all([a.count(), b.count()])).filter(r => r.ok)).toHaveLength(1);
  expect(h.ports.sendOnce.mock.calls.map(c => c[0])).toEqual(["count"]);
  const results = await Promise.all([a.generate(), b.generate()]);
  expect(results.filter(r => r.ok)).toHaveLength(1);
  expect(results.find(r => r.ok)).toMatchObject({ scenario: "synthetic-status-v1" });
  expect(h.ports.sendOnce.mock.calls.map(c => c[0])).toEqual(["count", "generation"]);
  expect((await createLiveBriefPreflight(h.ports).generate()).ok).toBe(false);
});
it("uses equivalent immutable count/generation input and no model tools for the status scenario", async () => {
  const bodies: Record<string, unknown>[] = [];
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => { bodies.push(JSON.parse(String(init?.body))); return Response.json({}); });
  const send = createResponsesTransport(fetcher, () => "Bearer fixture_only", "project-status");
  await send("count", new AbortController().signal); await send("generation", new AbortController().signal);
  expect(bodies[0]).toEqual({ model: bodies[1].model, instructions: bodies[1].instructions, input: bodies[1].input });
  expect(bodies[1]).toMatchObject({ store: false, max_output_tokens: 1024, service_tier: "default", truncation: "disabled" });
  expect(bodies[1]).not.toHaveProperty("tools"); expect(bodies[1]).not.toHaveProperty("previous_response_id");
  const input = JSON.parse(String(bodies[0].input));
  expect(input.mode).toContain("not live project state");
  expect(input.sources.map((s: {id: string}) => s.id)).toEqual(["brief-v1", "approval-v1", "brief-v2", "handoff-v1", "deliverable-v2", "cut-v1"]);
  expect(input.sources.find((s: {id: string}) => s.id === "cut-v1")).toMatchObject({ releasedToClient: false, basisBrief: "unknown" });
  expect(input.unavailable).toContain("Private chat and other projects not read");
});
