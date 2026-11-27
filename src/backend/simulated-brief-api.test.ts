// @vitest-environment node
import { expect, it, vi } from "vitest";
import { IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { NodeNextRequest } from "next/dist/server/base-http/node";
import { NextRequestAdapter } from "next/dist/server/web/spec-extension/adapters/next-request";
import { createSimulatedBriefApi, simulatedBriefProjectId } from "./simulated-brief-api";
import { fixtureBrief, fixtureRevisionId, fixtureContext, fixtureSnapshot } from "./connected-test-fixtures";
import { testClientId, testStudioId } from "./connected-test-workflow";
import type { TestSessionPort, TestSdkClient } from "./test-session";
import { connectedHttpWorkflow } from "./http-test-client";
import { createHttpTestApi } from "./http-test-api";

const origin = "https://synthetic-test.example.test";
const config = { enabled: "true", deploymentMode: "public-synthetic-test", publicTestOrigin: origin,
  simulatedAi: "enabled", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_fixture" };
function fixture(role = "studio_admin") {
  const stored = { ...fixtureBrief(), project_id: simulatedBriefProjectId };
  stored.brief.content.logline = "Synthetic saved beach Brief";
  const calls: string[] = [];
  const port: TestSessionPort = {
    getUser: async () => ({ id: "synthetic-user" }), onIdentityChange: () => () => {},
    async rpc(command) {
      calls.push(command);
      return { error: null, data: command === "read_project_access" ? { user_id: "synthetic-user",
        project_id: simulatedBriefProjectId, studio_id: testStudioId, client_company_id: testClientId,
        side: role.startsWith("client") ? "client" : role === "studio_freelancer" ? "freelancer" : "studio" }
        : command === "read_session_access" ? { user_id: "synthetic-user", studio_memberships: [{ studio_id: testStudioId, access_level: role }] }
          : command === "read_brief_draft" ? stored : null };
    },
  };
  const makePort = vi.fn(() => port);
  const request = () => new Request(`${origin}/api/test/projects/${simulatedBriefProjectId}/simulated-brief?projectRevision=1&briefRevision=${fixtureRevisionId}`,
    { headers: { Authorization: "Bearer synthetic-token" } });
  return { api: createSimulatedBriefApi(config, makePort), makePort, port, request, stored, calls };
}
it("keeps the simulation disabled without its deployment-only flag", async () => {
  const h = fixture(); const api = createSimulatedBriefApi({ ...config, simulatedAi: undefined }, h.makePort);
  expect((await api(h.request(), simulatedBriefProjectId)).status).toBe(503); expect(h.makePort).not.toHaveBeenCalled();
});
it.each(["studio_admin", "studio_staff"])("returns the exact saved source through ordinary %s reads only", async role => {
  const h = fixture(role); const before = JSON.stringify(h.stored);
  const response = await h.api(h.request(), simulatedBriefProjectId);
  expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toMatchObject({ ok: true, answer: { provider: "deterministic-fake",
    source: { projectId: simulatedBriefProjectId, projectRevision: 1, briefRevisionId: fixtureRevisionId, savedAt: null } } });
  expect(new Set(h.calls)).toEqual(new Set(["read_project_access", "read_session_access", "read_brief_draft"]));
  expect(JSON.stringify(h.stored)).toBe(before);
});
it.each(["client_owner", "client_user", "studio_freelancer"])("does not expose an answer to %s", async role => {
  const h = fixture(role); expect((await h.api(h.request(), simulatedBriefProjectId)).status).toBe(403);
  expect(h.calls).not.toContain("read_brief_draft");
});
it("rejects another project and refuses changed evidence without rebasing", async () => {
  const h = fixture(); expect((await h.api(h.request(), fixtureRevisionId)).status).toBe(403);
  expect(h.makePort).not.toHaveBeenCalled(); h.stored.project_revision = 2;
  const result = await h.api(h.request(), simulatedBriefProjectId);
  expect(result.status).toBe(409); expect(await result.json()).toMatchObject({ ok: false, code: "evidence_changed" });
});
it.each([false, true])("connects a signed-in browser workflow to the simulation (durable: %s)", async durable => {
  const h = durable ? durableFixture() : fixture(); const port = h.port;
  const activeConfig = durable ? durableConfig : config;
  const client = { schema: () => ({ rpc: async (command: string, parameters: Record<string, unknown>) => {
    if (command === "read_creation_context") return { error: null, data: fixtureContext };
    if (command === "read_project_initial_snapshot") return { error: null, data: { ...fixtureSnapshot(), project_id: simulatedBriefProjectId } };
    if (command === "read_brief_workflow") return { error: null, data: { shared: true, handoff: null, approved_revision_id: null } };
    return port.rpc(command, parameters);
  } }), auth: {
    signInWithPassword: async () => ({ data: { user: { id: "synthetic-user" } }, error: null }),
    getUser: async () => ({ data: { user: { id: "synthetic-user" } }, error: null }),
    getSession: async () => ({ data: { session: { user: { id: "synthetic-user" }, access_token: "synthetic-token" } }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), stopAutoRefresh() {},
  } } as unknown as TestSdkClient;
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const headers = new Headers(init?.headers);
    if (init?.method === "POST") headers.set("Origin", origin);
    const request = new Request(input, { ...init, headers });
    expect(request.method).toBe(durable && new URL(request.url).pathname.endsWith("/simulated-brief") ? "POST" : "GET");
    return new URL(request.url).pathname.endsWith("/simulated-brief") ? h.api(request, simulatedBriefProjectId)
      : createHttpTestApi(config, h.makePort)(request, simulatedBriefProjectId);
  });
  const workflow = connectedHttpWorkflow(client, () => {}, activeConfig, () => origin, fetcher);
  await workflow.signIn("synthetic@example.test", "synthetic");
  const project = await workflow.open(simulatedBriefProjectId);
  const answer = await workflow.askSimulatedBrief!(project, new AbortController().signal);
  expect(answer.summary).toContain("Synthetic saved beach Brief");
  expect(answer.source.briefRevisionId).toBe(fixtureRevisionId);
  expect(h.calls.every(name => name.startsWith("read_"))).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(2); workflow.dispose();
});

const durableConfig = { ...config, durableFakeAi: "enabled", runtimeEnvironment: "preview" };
function durableRequest(h: ReturnType<typeof fixture>) {
  return new Request(h.request().url, { method: "POST", headers: { Authorization: "Bearer synthetic-token", Origin: origin } });
}
function durableFixture(role = "studio_admin") {
  const h = fixture(role); const port = h.makePort(); let consumed = false;
  const reserve = vi.fn(async () => { const claimed = !consumed; consumed = true; return { data: { claimed, provider_mode: "fake" }, error: null }; });
  const wrapped: TestSessionPort = { ...port, rpc: (name, args, signal) => name === "reserve_fake_brief_ai_attempt"
    ? reserve() : port.rpc(name, args, signal) };
  return { ...h, reserve, port: wrapped, api: createSimulatedBriefApi(durableConfig, () => wrapped) };
}
it("permits one fake answer across independent requests and denies subsequent requests", async () => {
  const h = durableFixture(); const before = JSON.stringify(h.stored);
  const results = await Promise.all([h.api(durableRequest(h), simulatedBriefProjectId), h.api(durableRequest(h), simulatedBriefProjectId)]);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  expect(await results.find(r => r.status === 409)!.json()).toEqual({ ok: false, code: "allowance_consumed" });
  const freshHandler = createSimulatedBriefApi(durableConfig, () => h.port);
  expect((await freshHandler(durableRequest(h), simulatedBriefProjectId)).status).toBe(409);
  expect(JSON.stringify(h.stored)).toBe(before);
});
it.each(["client_owner", "client_user", "studio_freelancer"])("never reserves an allowance for %s", async role => {
  const h = durableFixture(role);
  expect((await h.api(durableRequest(h), simulatedBriefProjectId)).status).toBe(403);
  expect(h.reserve).not.toHaveBeenCalled();
});
it("does not reserve changed evidence or oversized input", async () => {
  const h = durableFixture(); h.stored.project_revision = 2;
  expect((await h.api(durableRequest(h), simulatedBriefProjectId)).status).toBe(409);
  h.stored.project_revision = 1; h.stored.brief.content.logline = "a".repeat(1025);
  expect((await h.api(durableRequest(h), simulatedBriefProjectId)).status).toBe(422);
  expect(h.reserve).not.toHaveBeenCalled();
});
it("requires a preview-only POST from the same origin and never uses the old GET path", async () => {
  const h = durableFixture();
  expect((await h.api(h.request(), simulatedBriefProjectId)).status).toBe(405);
  const wrong = new Request(h.request().url, { method: "POST", headers: { Authorization: "Bearer synthetic-token" } });
  expect((await h.api(wrong, simulatedBriefProjectId)).status).toBe(400);
  const prod = createSimulatedBriefApi({ ...durableConfig, runtimeEnvironment: "production" }, () => h.port);
  expect((await prod(durableRequest(h), simulatedBriefProjectId)).status).toBe(503);
  expect(h.reserve).not.toHaveBeenCalled();
});
it.each([{ data: null, error: null }, { data: { claimed: true, provider_mode: "live" }, error: null },
  { data: null, error: { code: "08006" } }])("returns no answer when reservation is unconfirmed", async reply => {
  const h = durableFixture();
  const api = createSimulatedBriefApi(durableConfig, () => ({ ...h.port,
    rpc: (name, args, signal) => name === "reserve_fake_brief_ai_attempt" ? Promise.resolve(reply) : h.port.rpc(name, args, signal) }));
  const response = await api(durableRequest(h), simulatedBriefProjectId);
  expect(response.status).toBe(503); expect(await response.json()).not.toHaveProperty("answer");
});
it("bounds a stalled reservation and does not retry it", async () => {
  vi.useFakeTimers();
  try {
    const h = durableFixture(); let calls = 0; let signal: AbortSignal | undefined;
    const api = createSimulatedBriefApi(durableConfig, () => ({ ...h.port, rpc: (name, args, s) => {
      if (name !== "reserve_fake_brief_ai_attempt") return h.port.rpc(name, args, s);
      calls++; signal = s; return new Promise(() => {});
    } }));
    const pending = api(durableRequest(h), simulatedBriefProjectId);
    await vi.advanceTimersByTimeAsync(30001);
    expect((await pending).status).toBe(503); expect(calls).toBe(1); expect(signal?.aborted).toBe(true);
  } finally { vi.useRealTimers(); }
});

function adaptedPost(h: ReturnType<typeof fixture>, content = "", closed = true) {
  // In-memory Node request only: no server, socket connection or HTTP traffic.
  const incoming = new IncomingMessage(new Socket());
  incoming.method = "POST"; incoming.url = h.request().url;
  incoming.headers = { origin, authorization: "Bearer synthetic-token" };
  if (content) incoming.push(Buffer.from(content));
  if (closed) incoming.push(null);
  return NextRequestAdapter.fromNodeNextRequest(new NodeNextRequest(incoming), new AbortController().signal);
}
it("accepts an empty streamed POST from the real Next.js adapter and still permits exactly one answer", async () => {
  const h = durableFixture(); const request = adaptedPost(h);
  expect(request.body).not.toBeNull();
  expect((await h.api(request, simulatedBriefProjectId)).status).toBe(200);
  const denied = await h.api(adaptedPost(h), simulatedBriefProjectId);
  expect(denied.status).toBe(409);
  expect(await denied.json()).toEqual({ ok: false, code: "allowance_consumed" });
});
it("rejects actual POST content before any access read or allowance claim", async () => {
  const h = durableFixture();
  expect((await h.api(adaptedPost(h, "unexpected"), simulatedBriefProjectId)).status).toBe(400);
  expect(h.calls).toEqual([]); expect(h.reserve).not.toHaveBeenCalled();
});
it("keeps a pending body inside the existing deadline and never reserves after expiry", async () => {
  vi.useFakeTimers();
  try {
    const h = durableFixture();
    const pending = h.api(adaptedPost(h, "", false), simulatedBriefProjectId);
    await vi.advanceTimersByTimeAsync(30001);
    expect((await pending).status).toBe(503);
    expect(h.calls).toEqual([]); expect(h.reserve).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});
