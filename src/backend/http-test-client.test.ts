// @vitest-environment node
import { createServer } from "node:http";
import { once } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectedHttpWorkflow, httpBrowserSessionPort } from "./http-test-client";
import { createHttpTestApi } from "./http-test-api";
import { testClientId, testStudioId } from "./connected-test-workflow";
import { fixtureBrief, fixtureContext, fixtureProjectId, fixtureRevisionId, fixtureSnapshot, fixtureTemplateId } from "./connected-test-fixtures";
import type { TestSdkClient } from "./test-session";

afterEach(() => vi.useRealTimers());

const origin = "https://synthetic-test.example.test";
const config = { enabled: "true", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_synthetic",
  deploymentMode: "public-synthetic-test", publicTestOrigin: origin };
const httpNames = ["create_project_from_template", "read_brief_draft", "save_brief_draft"];
type Role = "studio" | "client" | "freelancer";

/** Two independent browser sessions, the real HTTP handler and synthetic DB
 * replies. This proves transport/session behaviour, not hosted RLS or Auth. */
function harness(conflictCode = "40001") {
  let stored = fixtureBrief();
  let sequence = 2;
  const roles = new Map<string, Role>();
  const revoked = new Set<string>();
  const receipts = new Map<string, unknown>();
  const writes: { user: string; command: string; parameters: Readonly<Record<string, unknown>> }[] = [];
  const db = async (user: string, command: string, parameters: Readonly<Record<string, unknown>>) => {
    const side = roles.get(user);
    const hasAccess = side && !revoked.has(user);
    if (command === "read_session_access") return { data: { user_id: user,
      studio_memberships: hasAccess && side === "studio" ? [{ studio_id: testStudioId, access_level: "studio_staff" }] : [] }, error: null };
    if (command === "read_project_access") return { data: hasAccess && parameters.p_project_id === fixtureProjectId ? {
      user_id: user, project_id: fixtureProjectId, studio_id: testStudioId, client_company_id: testClientId,
      side, name: "Synthetic film", project_code: "synth001" } : null, error: null };
    if (!hasAccess) return { data: null, error: { code: "42501" } };
    if (command === "read_creation_context") return { data: fixtureContext, error: null };
    if (command === "read_project_initial_snapshot") return { data: fixtureSnapshot(), error: null };
    if (command === "read_brief_workflow") return { data: { shared: true, handoff: null, approved_revision_id: null }, error: null };
    if (command === "read_brief_draft") return { data: structuredClone(stored), error: null };
    const key = `${user}:${command}:${parameters.p_idempotency_key}`;
    if (receipts.has(key)) return { data: receipts.get(key), error: null };
    if (command === "save_brief_draft") {
      if (parameters.p_expected_project_revision !== stored.project_revision
        || parameters.p_expected_brief_revision_id !== stored.brief.revision_id) return { data: null, error: { code: conflictCode } };
      stored = { ...stored, project_revision: stored.project_revision + 1, brief: { ...stored.brief,
        revision_id: `60000000-0000-0000-0000-${String(++sequence).padStart(12, "0")}`,
        revision_number: stored.brief.revision_number + 1,
        content: structuredClone(parameters.p_content) as typeof stored.brief.content } };
      const data = { revision_id: stored.brief.revision_id, revision_number: stored.brief.revision_number, project_revision: stored.project_revision };
      receipts.set(key, data); writes.push({ user, command, parameters }); return { data, error: null };
    }
    if (command === "create_project_from_template") {
      const data = { project_id: fixtureProjectId, project_code: "synth001", project_revision: 1, studio_revision: 4,
        brief_revision_id: fixtureRevisionId, template_id: fixtureTemplateId, template_revision_id: fixtureRevisionId };
      receipts.set(key, data); writes.push({ user, command, parameters }); return { data, error: null };
    }
    throw new Error(`Unexpected synthetic command ${command}`);
  };
  const api = createHttpTestApi(config, (_config, token) => ({
    getUser: async () => roles.has(token) ? { id: token } : null,
    rpc: (command, parameters) => db(token, command, parameters), onIdentityChange: () => () => {},
  }));
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    return api(request, path === "/api/test/projects" ? undefined : path.split("/")[4]);
  });
  function browser(user: string, side: Role = "studio") {
    roles.set(user, side);
    let identity: string | null = user;
    let changed: (event: string, session: { user: { id: string } } | null) => void = () => {};
    const direct = vi.fn(async (command: string, parameters: Readonly<Record<string, unknown>>) => {
      if (httpNames.includes(command)) throw new Error("Unexpected direct SDK operation");
      return db(user, command, parameters);
    });
    const client = { schema: () => ({ rpc: direct }), auth: {
      signInWithPassword: async () => ({ data: { user: { id: user } }, error: null }),
      getUser: async () => ({ data: { user: identity ? { id: identity } : null }, error: null }),
      getSession: vi.fn(async () => ({ data: { session: identity ? { user: { id: identity }, access_token: identity } : null }, error: null })),
      onAuthStateChange: (callback: typeof changed) => { changed = callback; return { data: { subscription: { unsubscribe: () => {} } } }; },
      signOut: async () => { identity = null; changed("SIGNED_OUT", null); }, stopAutoRefresh: () => {},
    } } as unknown as TestSdkClient;
    const invalidate = vi.fn();
    const workflow = connectedHttpWorkflow(client, invalidate, config, () => origin, fetcher);
    return { workflow, client, direct, invalidate, changeIdentity() {
      identity = "another-user"; changed("SIGNED_IN", { user: { id: identity } });
    }, revoke() { revoked.add(user); }, restore() { revoked.delete(user); } };
  }
  return { api, browser, fetcher, writes, read: () => structuredClone(stored) };
}

describe("browser HTTP test workflow", () => {
  it("creates, loads and saves through HTTP, retaining only auxiliary SDK reads", async () => {
    const h = harness(); const b = h.browser("staff");
    const context = await b.workflow.signIn("staff@example.test", "synthetic");
    const project = await b.workflow.create(context, "Synthetic film");
    const draft = structuredClone(project.brief.brief!.content); draft.logline = "Saved through HTTP";
    await b.workflow.save(project, draft);
    const reopened = await b.workflow.open(project.id);
    expect(reopened.brief.brief?.content.logline).toBe(draft.logline);
    expect(h.writes.map(w => w.command)).toEqual(["create_project_from_template", "save_brief_draft"]);
    expect(b.direct.mock.calls.some(([command]) => httpNames.includes(command))).toBe(false);
    expect(h.fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(["POST", "GET", "PUT", "GET", "GET"]);
    for (const [input, init] of h.fetcher.mock.calls) {
      expect(new URL(String(input)).origin).toBe(origin);
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer staff");
      expect(init).toMatchObject({ credentials: "same-origin", redirect: "error", cache: "no-store", mode: "same-origin" });
      expect(init?.body ?? "").not.toContain("userId");
    }
  });

  it.each(["40001", "PT409"])("lets two users reopen the same saved Brief and rejects an out-of-date save (%s)", async conflictCode => {
    const h = harness(conflictCode); const staff = h.browser("staff"); const client = h.browser("client", "client");
    await staff.workflow.signIn("staff@example.test", "synthetic");
    const a = await staff.workflow.open(fixtureProjectId);
    const b = await client.workflow.signInProject("client@example.test", "synthetic", fixtureProjectId);
    const clientDraft = structuredClone(b.brief.brief!.content); clientDraft.logline = "Client's unsaved work";
    const staffDraft = structuredClone(a.brief.brief!.content); staffDraft.logline = "Staff's saved work";
    await staff.workflow.save(a, staffDraft);
    await expect(client.workflow.save(b, clientDraft)).rejects.toMatchObject({ code: "40001" });
    expect(clientDraft.logline).toBe("Client's unsaved work"); expect(h.writes).toHaveLength(1);
    const latest = await client.workflow.open(fixtureProjectId);
    expect(latest.brief.brief?.content.logline).toBe("Staff's saved work");
    await client.workflow.save(latest, clientDraft);
    expect((await staff.workflow.open(fixtureProjectId)).brief.brief?.content.logline).toBe(clientDraft.logline);
  });

  it("returns a PT409 conflict through loopback HTTP with the original draft preserved", async () => {
    const h = harness("PT409");
    // Real local HTTP transport and application handler, synthetic SQL port.
    // This is not a PostgREST integration test and never contacts a provider.
    const server = createServer((incoming, outgoing) => {
      void (async () => {
        const chunks: Buffer[] = [];
        for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
        const headers = new Headers();
        for (const [key, value] of Object.entries(incoming.headers)) if (typeof value === "string") headers.set(key, value);
        const request = new Request(origin + incoming.url, { method: incoming.method, headers,
          ...(incoming.method === "GET" ? {} : { body: Buffer.concat(chunks).toString() }) });
        const reply = await h.api(request, fixtureProjectId);
        outgoing.writeHead(reply.status, Object.fromEntries(reply.headers));
        outgoing.end(await reply.text());
      })().catch(() => { outgoing.writeHead(500); outgoing.end(); });
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Missing loopback listener");
      const statuses: number[] = [];
      h.fetcher.mockImplementation(async (input, init) => {
        const url = new URL(String(input));
        if (url.origin !== origin) throw new Error("Unexpected synthetic origin");
        const reply = await fetch(`http://127.0.0.1:${address.port}${url.pathname}`, { ...init,
          signal: AbortSignal.any([AbortSignal.timeout(3000), ...(init?.signal ? [init.signal] : [])]) });
        if (init?.method === "PUT") statuses.push(reply.status);
        return reply;
      });
      const a = h.browser("staff-a"), b = h.browser("staff-b");
      await a.workflow.signIn("staff-a@example.test", "synthetic");
      await b.workflow.signIn("staff-b@example.test", "synthetic");
      const baseA = await a.workflow.open(fixtureProjectId), baseB = await b.workflow.open(fixtureProjectId);
      const draftA = { ...baseA.brief.brief!.content, logline: "Loopback winner" };
      const draftB = { ...baseB.brief.brief!.content, logline: "Loopback unsaved" };
      await a.workflow.save(baseA, draftA);
      await expect(b.workflow.save(baseB, draftB)).rejects.toMatchObject({ code: "40001" });
      expect(statuses).toEqual([200, 409]);
      expect(h.writes).toHaveLength(1);
      expect(draftB.logline).toBe("Loopback unsaved");
      expect((await b.workflow.open(fixtureProjectId)).brief.brief?.content.logline).toBe("Loopback winner");
    } finally {
      const closed = once(server, "close"); server.close(); server.closeAllConnections(); await closed;
    }
  });

  it.each(["POST", "PUT"])("retries %s with exactly the same body/key after a lost response, with one write", async method => {
    const h = harness(); const b = h.browser("staff");
    const context = await b.workflow.signIn("staff@example.test", "synthetic");
    const project = await b.workflow.open(fixtureProjectId);
    const original = h.fetcher.getMockImplementation()!; let lost = false;
    h.fetcher.mockImplementation(async (input, init) => {
      const reply = await original(input, init);
      if (init?.method === method && !lost) { lost = true; throw new Error("Response lost after commit"); }
      return reply;
    });
    const draft = structuredClone(project.brief.brief!.content); draft.logline = "Original";
    await expect(method === "POST" ? b.workflow.create(context, "Original") : b.workflow.save(project, draft)).rejects.toMatchObject({ code: "NETWORK" });
    draft.logline = "Changed after request";
    await (method === "POST" ? b.workflow.retryCreate() : b.workflow.retrySave());
    const calls = h.fetcher.mock.calls.filter(([, init]) => init?.method === method);
    expect(calls).toHaveLength(2); // Cancellation signals are per attempt; URL and wire payload must be identical.
    expect(calls.map(([url, init]) => { const { signal: _signal, ...wire } = init!; return [url, wire]; })[0])
      .toEqual(calls.map(([url, init]) => { const { signal: _signal, ...wire } = init!; return [url, wire]; })[1]); expect(h.writes).toHaveLength(1);
  });

  it.each(["headers", "body"])("times out stalled response %s and retries the original save only", async stalled => {
    const h = harness(); const b = h.browser("staff");
    await b.workflow.signIn("staff@example.test", "synthetic");
    const project = await b.workflow.open(fixtureProjectId);
    const original = h.fetcher.getMockImplementation()!;
    let release!: (response: Response) => void;
    let lost: Response | undefined;
    h.fetcher.mockImplementationOnce(async (input, init) => {
      lost = await original(input, init);
      if (stalled === "headers") return new Promise<Response>(resolve => { release = resolve; });
      return new Response(new ReadableStream({ start() {} }), { status: 200 });
    });
    vi.useFakeTimers();
    const draft = structuredClone(project.brief.brief!.content); draft.logline = "Preserved timeout draft";
    const checked = expect(b.workflow.save(project, draft)).rejects.toMatchObject({ code: "NETWORK" });
    await vi.advanceTimersByTimeAsync(30_001); await checked;
    const put = h.fetcher.mock.calls.find(([, init]) => init?.method === "PUT")!;
    expect(put[1]?.signal?.aborted).toBe(true);
    expect(h.writes).toHaveLength(1);
    draft.logline = "Must not replace the original retry";
    await b.workflow.retrySave();
    const puts = h.fetcher.mock.calls.filter(([, init]) => init?.method === "PUT");
    expect(puts).toHaveLength(2);
    expect(puts[1][1]?.body).toBe(puts[0][1]?.body);
    expect(puts[1][1]?.headers).toEqual(puts[0][1]?.headers);
    expect(h.writes).toHaveLength(1);
    if (stalled === "headers") { release(lost!); await Promise.resolve(); }
    expect(h.read().brief.content.logline).toBe("Preserved timeout draft");
    b.workflow.dispose();
  });

  it("does not submit a late save when token lookup outlives the request deadline", async () => {
    const h = harness(); const b = h.browser("staff");
    await b.workflow.signIn("staff@example.test", "synthetic");
    const project = await b.workflow.open(fixtureProjectId);
    type SessionReply = Awaited<ReturnType<TestSdkClient["auth"]["getSession"]>>;
    let resolve!: (value: SessionReply) => void;
    vi.mocked(b.client.auth.getSession).mockReturnValueOnce(new Promise<SessionReply>(done => { resolve = done; }));
    vi.useFakeTimers();
    const checked = expect(b.workflow.save(project, project.brief.brief!.content)).rejects.toMatchObject({ code: "NETWORK" });
    await vi.advanceTimersByTimeAsync(30_001); await checked;
    resolve({ data: { session: { user: { id: "staff" }, access_token: "staff" } }, error: null } as SessionReply);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.fetcher.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(0);
    expect(h.writes).toHaveLength(0);
    await b.workflow.retrySave(); expect(h.writes).toHaveLength(1);
    b.workflow.dispose();
  });

  it("preserves an uncertain save through post-write authority failure and explicit revalidation", async () => {
    const h = harness(); const b = h.browser("staff");
    await b.workflow.signIn("staff@example.test", "synthetic"); const project = await b.workflow.open(fixtureProjectId);
    const original = h.fetcher.getMockImplementation()!; let failed = false;
    h.fetcher.mockImplementation(async (input, init) => {
      const response = await original(input, init);
      if (init?.method === "PUT" && !failed) { failed = true; return Response.json({ error: {
        code: "42501", outcome: "unknown", retry: "revalidate_then_same_request" } }, { status: 403 }); }
      return response;
    });
    await expect(b.workflow.save(project, project.brief.brief!.content)).rejects.toMatchObject({ code: "ACCESS_UNVERIFIED" });
    const count = h.fetcher.mock.calls.length;
    await expect(b.workflow.retrySave()).rejects.toMatchObject({ code: "ACCESS_UNVERIFIED" });
    expect(h.fetcher).toHaveBeenCalledTimes(count);
    await b.workflow.revalidateAccess(); await b.workflow.retrySave();
    expect(h.writes).toHaveLength(1);
    const calls = h.fetcher.mock.calls.filter(([, init]) => init?.method === "PUT"); // Cancellation signals are per attempt; URL and wire payload must be identical.
    expect(calls.map(([url, init]) => { const { signal: _signal, ...wire } = init!; return [url, wire]; })[0])
      .toEqual(calls.map(([url, init]) => { const { signal: _signal, ...wire } = init!; return [url, wire]; })[1]);
  });

  it("keeps the original save after malformed HTTP success, with no SDK fallback", async () => {
    const h = harness(); const b = h.browser("staff");
    await b.workflow.signIn("staff@example.test", "synthetic"); const project = await b.workflow.open(fixtureProjectId);
    const original = h.fetcher.getMockImplementation()!; let malformed = false;
    h.fetcher.mockImplementation(async (input, init) => {
      const response = await original(input, init);
      if (init?.method === "PUT" && !malformed) { malformed = true; return Response.json({ data: { revisionId: "wrong" } }); }
      return response;
    });
    await expect(b.workflow.save(project, project.brief.brief!.content)).rejects.toMatchObject({ code: "NETWORK" });
    await b.workflow.retrySave(); expect(h.writes).toHaveLength(1);
    expect(b.direct.mock.calls.some(([command]) => httpNames.includes(command))).toBe(false);
  });

  it("discards a late HTTP response after identity changes and clears the retry", async () => {
    const h = harness(); const b = h.browser("staff");
    await b.workflow.signIn("staff@example.test", "synthetic"); const project = await b.workflow.open(fixtureProjectId);
    const original = h.fetcher.getMockImplementation()!;
    h.fetcher.mockImplementation(async (input, init) => {
      const response = await original(input, init); if (init?.method === "PUT") b.changeIdentity(); return response;
    });
    await expect(b.workflow.save(project, project.brief.brief!.content)).rejects.toMatchObject({ code: "SESSION_CHANGED" });
    await expect(b.workflow.retrySave()).rejects.toThrow("No Brief save");
    expect(b.invalidate).toHaveBeenCalled();
  });

  it("blocks revoked access and projects outside the Client's scope without submitting a write", async () => {
    const h = harness(); const b = h.browser("client", "client");
    const project = await b.workflow.signInProject("client@example.test", "synthetic", fixtureProjectId);
    await expect(b.workflow.open(fixtureRevisionId)).rejects.toMatchObject({ code: "42501" });
    b.revoke(); await expect(b.workflow.save(project, project.brief.brief!.content)).rejects.toMatchObject({ code: "42501" });
    expect(h.writes).toHaveLength(0); expect(b.invalidate).toHaveBeenCalled();
  });

  it.each(["missing", "wrong-user", "changed-during-token"])("does not send a bearer token for %s", async scenario => {
    const h = harness(); const b = h.browser("staff");
    const port = httpBrowserSessionPort(b.client, "staff", config, () => origin, h.fetcher);
    port.onIdentityChange(() => {});
    vi.mocked(b.client.auth.getSession).mockImplementationOnce(async () => {
      if (scenario === "changed-during-token") b.changeIdentity();
      return { data: { session: scenario === "missing" ? null : {
        user: { id: scenario === "wrong-user" ? "another-user" : "staff" }, access_token: "synthetic",
      } }, error: null } as Awaited<ReturnType<TestSdkClient["auth"]["getSession"]>>;
    });
    expect((await port.rpc("read_brief_draft", { p_project_id: fixtureProjectId })).error).not.toBeNull();
    expect(h.fetcher).not.toHaveBeenCalled();
  });

  it("checks the live origin/config and rejects arbitrary SDK forwarding", async () => {
    const h = harness(); const b = h.browser("staff"); let currentOrigin = origin;
    const port = httpBrowserSessionPort(b.client, "staff", config, () => currentOrigin, h.fetcher);
    expect((await port.rpc("delete_all", {})).error?.code).toBe("42501");
    currentOrigin = "https://other.example.test";
    expect((await port.rpc("read_brief_draft", { p_project_id: fixtureProjectId })).error?.revalidate).toBe(true);
    expect(h.fetcher).not.toHaveBeenCalled(); expect(b.direct).not.toHaveBeenCalled();
  });
});
