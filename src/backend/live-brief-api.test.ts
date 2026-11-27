// @vitest-environment node
import { statusTrialInputHash, statusTrialPayloadHash, type LiveTrial } from "./live-brief-preflight";
import { afterEach, expect, it, vi } from "vitest";
import { IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { NodeNextRequest } from "next/dist/server/base-http/node";
import { NextRequestAdapter } from "next/dist/server/web/spec-extension/adapters/next-request";
import { createLiveBriefApi, liveBriefRuntime } from "./live-brief-api";
import { liveBriefPin, liveBriefPayloadHash, liveBriefInputHash, type VerifiedProviderContract } from "./live-brief-preflight";
import { fixtureBrief, fixtureContext, fixtureSnapshot } from "./connected-test-fixtures";
import { testStudioId, testClientId } from "./connected-test-workflow";
import type { TestSessionPort, TestSdkClient } from "./test-session";
import { connectedHttpWorkflow } from "./http-test-client";
import { createHttpTestApi, bearerSessionPort } from "./http-test-api";
import { POST } from "@/app/api/test/projects/[projectId]/live-brief/[action]/route";
const origin = "https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app";
const actorId = "00000000-0000-0000-0000-000000000001";
const nonce = "00000000-0000-0000-0000-000000000002";
const config = { enabled: "true", deploymentMode: "public-synthetic-test", publicTestOrigin: origin, runtimeEnvironment: "preview",
  liveBriefAi: "enabled", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_fixture" };
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });
function fixture(role = "studio_admin", trial: LiveTrial = "brief") {
  const payloadHash = trial === "project-status" ? statusTrialPayloadHash : liveBriefPayloadHash;
  const inputHash = trial === "project-status" ? statusTrialInputHash : liveBriefInputHash;
  const contract: VerifiedProviderContract = { model: "gpt-6-luna", verifiedAt: new Date(Date.now()-1000).toISOString(),
    expiresAt: new Date(Date.now()+3600000).toISOString(), inputNanoUsdPerToken: 125, outputNanoUsdPerToken: 500, countCostNanoUsd: 0,
    outputCapIncludesReasoning: true, allModelUsageCovered: true, equivalentCountInputVerified: true,
    requestParametersSupported: true, storeFalseSupported: true, abuseMonitoringDays: 30 };
  const runtime = { trial, enabled: true, branch: "codex/backend-foundation", contract: contract as VerifiedProviderContract | null };
  const stored = { ...fixtureBrief(), project_id: liveBriefPin.projectId, project_revision: 13 };
  stored.brief = { ...stored.brief, revision_id: liveBriefPin.briefRevisionId, revision_number: 10,
    content: { ...stored.brief.content, logline: liveBriefPin.logline } };
  const state = { countStarted: null as string | null, generationStarted: false, generationEnabled: false,
    receipt: null as Record<string, unknown> | null };
  const calls: { name: string; args: Readonly<Record<string, unknown>> }[] = [];
  const port: TestSessionPort = { getUser: async () => ({ id: actorId }), onIdentityChange: () => () => {},
    async rpc(name, args) {
      calls.push({ name, args });
      if (trial === "project-status" && /^(reserve|record|read)_.*_ai_/.test(name)) {
        if (!name.includes("project_status_ai")) throw new Error("Wrong allowance family");
        name = name.replace("project_status_ai", "brief_ai");
      }
      if (name === "read_session_access") return { error: null, data: { user_id: actorId, studio_memberships: [{ studio_id: testStudioId, access_level: role }] } };
      if (name === "read_project_access") return { error: null, data: { user_id: actorId, project_id: liveBriefPin.projectId,
        studio_id: testStudioId, client_company_id: testClientId, side: role.startsWith("client") ? "client" : role === "studio_freelancer" ? "freelancer" : "studio" } };
      if (name === "read_brief_draft") return { error: null, data: stored };
      if (name === "read_creation_context") return { error: null, data: fixtureContext };
      if (name === "read_project_initial_snapshot") return { error: null, data: { ...fixtureSnapshot(), project_id: liveBriefPin.projectId } };
      if (name === "read_brief_workflow") return { error: null, data: { project_id: liveBriefPin.projectId, side: "studio", shared: true, handoff: null, approved_revision_id: null } };
      if (name === "reserve_brief_ai_count") {
        const claimed = !state.countStarted; if (claimed) state.countStarted = new Date().toISOString();
        return { error: null, data: { claimed, phase: "count", actor_id: actorId, claim_id: nonce, count_started_at: state.countStarted,
          payload_sha256: payloadHash, input_sha256: inputHash, reserved_nano_usd: 0 } };
      }
      if (name === "record_brief_ai_count") {
        const recorded = state.receipt === null;
        if (recorded) state.receipt = { claim_id: nonce, count_started_at: state.countStarted, actor_id: actorId, project_id: liveBriefPin.projectId,
          project_revision: 13, brief_revision_id: liveBriefPin.briefRevisionId, model: "gpt-6-luna", payload_sha256: payloadHash,
          input_sha256: inputHash, input_tokens: args.p_input_tokens, proof: args.p_count_proof };
        return { error: null, data: { recorded } };
      }
      if (name === "read_brief_ai_count") return { error: null, data: state.receipt && { ...state.receipt,
        generation_available: state.generationEnabled && !state.generationStarted, generation_consumed: state.generationStarted } };
      if (name === "reserve_brief_ai_generation") {
        const claimed = state.generationEnabled && !state.generationStarted && !!state.receipt;
        if (claimed) state.generationStarted = true;
        return { error: null, data: { claimed, phase: "generation", actor_id: actorId, payload_sha256: payloadHash,
          input_sha256: inputHash, reserved_nano_usd: 640000 } };
      }
      throw new Error("Unexpected fixture RPC");
    } };
  const makePort = vi.fn(() => port);
  const getServerKey = vi.fn(() => "offline_fixture_not_a_real_key_0123456789");
  const fetcher = vi.fn<typeof fetch>(async url => Response.json(String(url).endsWith("input_tokens")
    ? { object: "response.input_tokens", input_tokens: 117 }
    : { status: "completed", model: "gpt-6-luna", usage: { input_tokens: 117, output_tokens: 20, total_tokens: 137 },
      output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Review the saved synthetic beach logline." }] }] }));
  const api = () => createLiveBriefApi(config, runtime, { makePort, fetcher, getServerKey });
  const request = (action: string, body?: string) => new Request(`${origin}/api/test/projects/${liveBriefPin.projectId}/live-brief/${action}`,
    { method: action === "status" ? "GET" : "POST", headers: { authorization: "Bearer synthetic-token", origin }, ...(body === undefined ? {} : { body }) });
  const invoke = (action: string, body?: string) => api()(request(action, body), liveBriefPin.projectId, action);
  return { runtime, contract, state, calls, stored, port, makePort, getServerKey, fetcher, api, request, invoke };
}
it.each(["flag", "contract", "branch", "expired"])("disabled %s gate resolves no key, port or provider", async kind => {
  const h = fixture();
  if (kind === "flag") h.runtime.enabled = false;
  if (kind === "contract") h.runtime.contract = null;
  if (kind === "branch") h.runtime.branch = "main";
  if (kind === "expired") h.runtime.contract = { ...h.contract, expiresAt: new Date(Date.now()-1).toISOString() };
  expect((await h.invoke("count")).status).toBe(503);
  expect(h.getServerKey).not.toHaveBeenCalled(); expect(h.makePort).not.toHaveBeenCalled(); expect(h.fetcher).not.toHaveBeenCalled();
});
it("keeps the actual Next route disabled without configuration and without network", async () => {
  vi.stubEnv("BRISK_TEST_LIVE_AI", "disabled"); const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
  const h = fixture(); const response = await POST(h.request("count"), { params: Promise.resolve({ projectId: liveBriefPin.projectId, action: "count" }) });
  expect(response.status).toBe(503); expect(fetcher).not.toHaveBeenCalled(); expect(liveBriefRuntime().contract).toBeNull();
});
it.each(["count", "generation", "status"])("an old disabled QA tab cannot authorise %s after activation", async action => {
  const h = fixture();
  const request = h.request(action); request.headers.delete("authorization");
  const response = await h.api()(request, liveBriefPin.projectId, action);
  expect(response.status).toBe(401);
  expect(h.makePort).not.toHaveBeenCalled(); expect(h.getServerKey).not.toHaveBeenCalled(); expect(h.fetcher).not.toHaveBeenCalled();
});
it.each(["client_owner", "client_user", "studio_freelancer"])("does not resolve the key or claim/transmit for %s", async role => {
  const h = fixture(role); expect((await h.invoke("count")).ok).toBe(false);
  expect(h.calls.map(c => c.name)).not.toContain("reserve_brief_ai_count"); expect(h.getServerKey).not.toHaveBeenCalled(); expect(h.fetcher).not.toHaveBeenCalled();
});
it.each(["project", "revision", "body", "query", "origin"])("caller %s cannot authorise a count or generation", async field => {
  const h = fixture(); let request = h.request("generation"); let id: string = liveBriefPin.projectId;
  if (field === "project") id = nonce;
  if (field === "revision") h.stored.project_revision++;
  if (field === "body") request = h.request("generation", JSON.stringify({ inputTokens: 1, proof: "caller", generationAvailable: true }));
  if (field === "query") request = new Request(request.url + "?inputTokens=1", request);
  if (field === "origin") request.headers.set("origin", "https://other.example.test");
  expect((await h.api()(request, id, "generation")).ok).toBe(false); expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.calls.map(c => c.name)).not.toContain("reserve_brief_ai_generation");
});
it.each(["studio_admin", "studio_staff"])("wires %s count, read-only availability and explicit generation without changing the Brief", async role => {
  const h = fixture(role); const before = JSON.stringify(h.stored);
  const initial = await (await h.invoke("status")).json(); expect(initial).toMatchObject({ ok: true, count: null, generationAvailable: false });
  expect(h.getServerKey).not.toHaveBeenCalled();
  const count = await (await h.invoke("count")).json(); expect(count).toMatchObject({ ok: true, phase: "count", inputTokens: 117 });
  expect(h.fetcher).toHaveBeenCalledTimes(1); expect(h.state.generationStarted).toBe(false);
  expect(JSON.stringify(count)).not.toMatch(/proof|actor_id|claim_id|offline_fixture/);
  const disabled = await (await h.invoke("status")).json(); expect(disabled.generationAvailable).toBe(false);
  h.state.generationEnabled = true; // Mock-only activation. Never a hosted write.
  const enabled = await (await h.invoke("status")).json(); expect(enabled).toMatchObject({ count: { inputTokens: 117 }, generationAvailable: true });
  expect(h.fetcher).toHaveBeenCalledTimes(1);
  const answer = await (await h.invoke("generation")).json(); expect(answer).toMatchObject({ ok: true, phase: "generation", source: { revision: 10 } });
  expect(h.fetcher).toHaveBeenCalledTimes(2); expect(JSON.stringify(h.stored)).toBe(before);
  const params = h.calls.find(c => c.name === "reserve_brief_ai_generation")!.args;
  expect(params).not.toHaveProperty("p_input_tokens"); expect(params).not.toHaveProperty("p_counted_input_tokens");
  expect(h.calls.map(c => c.name)).not.toContain("save_brief_draft");
});
it("two independent handlers share one claim per phase with no success replay", async () => {
  const h = fixture(); const count = await Promise.all([h.invoke("count"), h.invoke("count")]);
  expect(count.filter(r => r.ok)).toHaveLength(1); h.state.generationEnabled = true;
  const generation = await Promise.all([h.invoke("generation"), h.invoke("generation")]);
  expect(generation.filter(r => r.ok)).toHaveLength(1); expect(h.fetcher).toHaveBeenCalledTimes(2);
  expect((await h.invoke("generation")).ok).toBe(false); expect(h.fetcher).toHaveBeenCalledTimes(2);
});
it.each(["proof", "input_tokens", "actor_id", "input_sha256", "count_started_at"])("rejects altered stored %s before generation claim/dispatch", async key => {
  const h = fixture(); await h.invoke("count"); h.state.generationEnabled = true;
  h.state.receipt![key] = key === "input_tokens" ? 1 : key === "count_started_at" ? new Date(Date.now()-1000).toISOString() : "changed";
  expect((await h.invoke("generation")).ok).toBe(false);
  expect(h.calls.map(c => c.name)).not.toContain("reserve_brief_ai_generation"); expect(h.fetcher).toHaveBeenCalledOnce();
});
it("expires a signed receipt after fifteen minutes without another provider call", async () => {
  vi.useFakeTimers(); const h = fixture(); await h.invoke("count"); h.state.generationEnabled = true;
  await vi.advanceTimersByTimeAsync(900001);
  expect((await h.invoke("generation")).ok).toBe(false); expect(h.fetcher).toHaveBeenCalledOnce();
});
it("burns a count on provider timeout and ignores its late response", async () => {
  vi.useFakeTimers(); const h = fixture(); let finish!: (r: Response) => void;
  h.fetcher.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const pending = h.invoke("count"); await vi.advanceTimersByTimeAsync(30001);
  expect((await pending).ok).toBe(false); expect(h.state.countStarted).not.toBeNull();
  finish(Response.json({ object: "response.input_tokens", input_tokens: 117 })); await vi.advanceTimersByTimeAsync(0);
  expect(h.state.receipt).toBeNull(); expect((await h.invoke("count")).ok).toBe(false); expect(h.fetcher).toHaveBeenCalledOnce();
});
it("accepts the real Next empty-POST adapter without any caller parameters", async () => {
  const h = fixture(); const incoming = new IncomingMessage(new Socket()); incoming.method = "POST"; incoming.url = h.request("count").url;
  incoming.headers = { origin, authorization: "Bearer synthetic-token" }; incoming.push(null);
  const request = NextRequestAdapter.fromNodeNextRequest(new NodeNextRequest(incoming), new AbortController().signal);
  expect(request.body).not.toBeNull(); expect((await h.api()(request, liveBriefPin.projectId, "count")).status).toBe(200);
});
it("routes both fixed trial RPC families through the existing caller-scoped SDK, with no retries", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ claimed: false })); const port = bearerSessionPort(config, "synthetic-token", fetcher);
  for (const name of ["reserve_brief_ai_count", "record_brief_ai_count", "read_brief_ai_count", "reserve_brief_ai_generation",
    "reserve_project_status_ai_count", "record_project_status_ai_count", "read_project_status_ai_count", "reserve_project_status_ai_generation"]) {
    await port.rpc(name, {}, new AbortController().signal);
    expect(String(fetcher.mock.lastCall![0])).toBe(`${config.url}/rest/v1/rpc/${name}`);
  }
  expect(fetcher).toHaveBeenCalledTimes(8);
  expect(() => port.rpc("not_an_allowed_command", {})).toThrow(); expect(fetcher).toHaveBeenCalledTimes(8);
});
it("uses the signed-in browser workflow with empty POSTs, explicit status and no model parameters", async () => {
  const h = fixture(); const client = { schema: () => ({ rpc: (name: string, args: Record<string, unknown>) => h.port.rpc(name, args) }),
    auth: { stopAutoRefresh() {}, signInWithPassword: async () => ({ data: { user: { id: actorId } }, error: null }),
      getUser: async () => ({ data: { user: { id: actorId } }, error: null }),
      getSession: async () => ({ data: { session: { user: { id: actorId }, access_token: "synthetic-token" } }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } as unknown as TestSdkClient;
  const browser = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input)); const request = new Request(url, init);
    if (url.pathname.includes("/live-brief/")) {
      if (request.method === "POST") request.headers.set("origin", origin); // Browser supplies Origin.
      expect(init?.body).toBeUndefined(); expect(url.search).toBe("");
      return h.api()(request, liveBriefPin.projectId, url.pathname.split("/").at(-1)!);
    }
    return createHttpTestApi(config, h.makePort)(request, liveBriefPin.projectId);
  });
  const workflow = connectedHttpWorkflow(client, vi.fn(), config, () => origin, browser);
  await workflow.signIn("synthetic@example.test", "fixture-only"); const project = await workflow.open(liveBriefPin.projectId);
  const signal = new AbortController().signal;
  expect(await workflow.liveBrief!(project, "count", signal)).toMatchObject({ ok: true, inputTokens: 117 });
  h.state.generationEnabled = true;
  expect(await workflow.liveBrief!(project, "status", signal)).toMatchObject({ ok: true, generationAvailable: true });
  expect(h.fetcher).toHaveBeenCalledOnce();
  expect(await workflow.liveBrief!(project, "generation", signal)).toMatchObject({ ok: true, phase: "generation" });
  workflow.dispose();
});
it("normalises the SQL timestamp representation before signing and verifying across requests", async () => {
  const h = fixture(); const original = h.port.rpc;
  h.port.rpc = async (name, args, signal) => {
    const reply = await original(name, args, signal);
    if (name !== "reserve_brief_ai_count") return reply;
    const row = reply.data as Record<string, unknown>;
    return { ...reply, data: { ...row, count_started_at: String(row.count_started_at).replace("Z", "000+00:00") } };
  };
  expect((await h.invoke("count")).ok).toBe(true); h.state.generationEnabled = true;
  expect((await h.invoke("generation")).ok).toBe(true); expect(h.fetcher).toHaveBeenCalledTimes(2);
});
it("an already cancelled browser request cannot claim an allowance or resolve a provider key", async () => {
  const h = fixture(); const controller = new AbortController(); controller.abort();
  const request = new Request(h.request("count"), { signal: controller.signal });
  expect((await h.api()(request, liveBriefPin.projectId, "count")).ok).toBe(false);
  expect(h.makePort).not.toHaveBeenCalled(); expect(h.getServerKey).not.toHaveBeenCalled(); expect(h.fetcher).not.toHaveBeenCalled();
});
it("withholds an answer if the saved source changes while generation is in flight, without refund or retry", async () => {
  const h = fixture(); await h.invoke("count"); h.state.generationEnabled = true;
  const original = h.fetcher.getMockImplementation()!;
  h.fetcher.mockImplementation(async (url, init) => { const response = await original(url, init); h.stored.project_revision = 14; return response; });
  const response = await h.invoke("generation"); expect(response.ok).toBe(false);
  expect((await response.json()).code).toBe("evidence_changed");
  expect(h.state.generationStarted).toBe(true); expect(h.fetcher).toHaveBeenCalledTimes(2);
});

it("routes synthetic status attempts only to the new allowance and labels the response", async () => {
  const h = fixture("studio_admin", "project-status");
  expect((await h.invoke("count")).status).toBe(200);
  expect(h.fetcher).toHaveBeenCalledOnce();
  expect((await h.invoke("generation")).status).toBe(409);
  h.state.generationEnabled = true;
  const result = await h.invoke("generation"); expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ scenario: "synthetic-status-v1" });
  expect(h.calls.filter(c => c.name.includes("_ai_")).every(c => c.name.includes("project_status_ai"))).toBe(true);
  expect(h.fetcher).toHaveBeenCalledTimes(2);
  expect((await h.invoke("generation")).status).toBe(409);
});
it("recognises only the explicitly selected status contract and leaves it disabled by default", () => {
  vi.stubEnv("BRISK_TEST_LIVE_AI_CONTRACT", "luna-status-v1");
  vi.stubEnv("BRISK_TEST_LIVE_AI", "disabled");
  expect(liveBriefRuntime()).toMatchObject({ enabled: false, trial: "project-status", contract: null });
});
