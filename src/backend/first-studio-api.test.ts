// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createFirstStudioApi } from "./first-studio-api";
import { importStudioWebsite } from "./studio-website-import";
import type { TestConnectionConfig } from "./connected-test-workflow";
import type { TestSessionPort } from "./test-session";

vi.mock("./studio-website-import", () => ({ importStudioWebsite: vi.fn() }));

const origin = "https://test-brisk.example.test";
const config = { enabled: "true", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_fixture",
  deploymentMode: "public-synthetic-test", publicTestOrigin: origin };
const studioId = "16000000-0000-0000-0000-000000000003";
const identity = "16000000-0000-0000-0000-000000000001";
const validHeader = { Authorization: "Bearer fixture-caller" };

function request(path: string, input?: object, headers: Record<string, string> = validHeader) {
  return new Request(origin + path, input ? { method: "POST", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(input) } : { headers });
}

function fixture() {
  let saved: { studio_id: string; name: string } | null = null;
  const rpc = vi.fn<TestSessionPort["rpc"]>(async (command, args) => {
    if (command === "create_first_studio") saved ??= { studio_id: studioId, name: String(args.p_name) };
    return { data: saved, error: null };
  });
  const makePort = vi.fn((_config, token) => ({ getUser: async () => token === "fixture-caller" ? { id: identity } : null,
    rpc, onIdentityChange: () => () => {} } satisfies TestSessionPort));
  return { rpc, makePort, api: createFirstStudioApi(config, true, makePort) };
}

it("uses the same authenticated operation and receipt from the UI and MCP", async () => {
  const { api, rpc } = fixture();
  const path = "/api/test/studio-onboarding";
  expect(await (await api.http(request(path))).json()).toEqual({ data: null });
  const created = await api.http(request(path, { name: "  Synthetic Studio  " }));
  expect(created.status).toBe(200);
  const mcp = await api.mcp(request(`${path}/mcp`, { jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "create_first_studio", arguments: { name: "Synthetic Studio" } } }));
  expect((await mcp.json()).result.structuredContent).toEqual({ studioId, name: "Synthetic Studio" });
  expect(rpc.mock.calls.filter(([command]) => command === "create_first_studio").map(([, args]) => args))
    .toEqual([{ p_name: "Synthetic Studio" }, { p_name: "Synthetic Studio" }]);
  expect(await (await api.http(request(path))).json()).toEqual({ data: { studioId, name: "Synthetic Studio" } });
});

it("rejects requests from unverified users, a foreign origin or with caller-supplied authority", async () => {
  const { api, makePort, rpc } = fixture();
  const path = "/api/test/studio-onboarding";
  expect((await api.http(request(path, { name: "Studio" }, {}))).status).toBe(401);
  expect((await api.http(request(path, { name: "Studio" }, { Authorization: "Bearer wrong" }))).status).toBe(401);
  expect((await api.http(request(path, { name: "Studio" }, { ...validHeader, Origin: "https://elsewhere.test" }))).status).toBe(403);
  expect((await api.http(request(path, { name: "Studio", actorId: identity }))).status).toBe(422);
  expect((await createFirstStudioApi(config, false, makePort).http(request(path))).status).toBe(503);
  expect(rpc).not.toHaveBeenCalled();
});

it("advertises a single tool, and MCP validation never calls a non-Studio command", async () => {
  const { api, rpc } = fixture();
  const path = "/api/test/studio-onboarding/mcp";
  const tools = await api.mcp(request(path, { jsonrpc: "2.0", id: 3, method: "tools/list" }));
  expect((await tools.json()).result.tools.map((item: { name: string }) => item.name)).toEqual(["create_first_studio"]);
  const invalid = await api.mcp(request(path, { jsonrpc: "2.0", id: 4, method: "tools/call",
    params: { name: "create_first_studio", arguments: { name: " " } } }));
  expect((await invalid.json()).result.isError).toBe(true);
  expect(rpc).not.toHaveBeenCalled();
});

it("saves the signed-in owner's name through the same command for the screen and MCP", async () => {
  let confirmed = false;
  const rpc = vi.fn<TestSessionPort["rpc"]>(async command => {
    if (command === "save_studio_owner_name") confirmed = true;
    return { data: { confirmed }, error: null };
  });
  const makePort = (_config: TestConnectionConfig, token: string) => ({ getUser: async () => token === "fixture-caller" ? { id: identity } : null,
    rpc, onIdentityChange: () => () => {} } satisfies TestSessionPort);
  const api = createFirstStudioApi(config, true, makePort, true);
  const path = "/api/test/studio-onboarding/owner-name";
  expect(await (await api.ownerName(request(path))).json()).toEqual({ data: { confirmed: false } });
  expect((await api.ownerName(request(path, { name: "Ari", userId: identity }))).status).toBe(422);
  expect((await api.ownerName(request(path, { name: "Ari" }, {}))).status).toBe(401);
  expect(await (await api.ownerName(request(path, { name: " Ari " }))).json()).toEqual({ data: { confirmed: true } });
  const mcp = await api.mcp(request("/api/test/studio-onboarding/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "save_studio_owner_name", arguments: { name: "Ari" } } }));
  expect((await mcp.json()).result.structuredContent).toEqual({ confirmed: true });
  expect(rpc.mock.calls.filter(([name]) => name === "save_studio_owner_name").map(([,args]) => args))
    .toEqual([{ p_name: "Ari" }, { p_name: "Ari" }]);
  expect((await createFirstStudioApi(config, true).ownerName(request(path))).status).toBe(503);
});

it("uses the same validated profile and Client commands from the connected screen and MCP", async () => {
  const profile = { name: "Harbour Fixture", description: "Synthetic film Studio", website: "https://fixture.example/",
    logo: null, production_model: "shoot-and-post", video_types: ["Brand Film"], custom_video_types: [] };
  const clientId = "16000000-0000-0000-0000-000000000009";
  const rpc = vi.fn<TestSessionPort["rpc"]>(async (command) => ({ data: {
    studio: { studio_id: studioId, name: profile.name }, profile, finished: command === "finish_studio_onboarding",
    first_client: command === "finish_studio_onboarding" ? { id: clientId, name: "First Client" } : null,
  }, error: null }));
  const makePort = (_config: TestConnectionConfig, token: string) => ({ getUser: async () => token === "fixture-caller" ? { id: identity } : null,
    rpc, onIdentityChange: () => () => {} } satisfies TestSessionPort);
  const api = createFirstStudioApi(config, true, makePort, true, true);
  const path = "/api/test/studio-onboarding";
  expect((await api.setup(request(`${path}/flow`, { action: "save_studio_onboarding_profile", input: { ...profile, studioId } }))).status).toBe(422);
  expect((await api.setup(request(`${path}/flow`, { action: "finish_studio_onboarding", input: { name: null }, studioId }))).status).toBe(400);
  expect((await api.setup(request(`${path}/flow`, undefined, {}))).status).toBe(401);
  expect(rpc).not.toHaveBeenCalled();
  for (const [action, input, args] of [
    ["save_studio_onboarding_profile", profile, { p_profile: profile }],
    ["finish_studio_onboarding", { name: " First Client " }, { p_client_name: "First Client" }],
  ] as const) {
    const response = await api.setup(request(`${path}/flow`, { action, input }));
    expect(response.status).toBe(200);
    const mcp = await api.mcp(request(`${path}/mcp`, { jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: action, arguments: input } }));
    expect((await mcp.json()).result.structuredContent).toEqual((await response.json()).data);
    expect(rpc.mock.calls.filter(([command]) => command === action).map(([, payload]) => payload)).toEqual([args, args]);
  }
});

it("fetches a website only for a verified, enrolled user during Studio setup", async () => {
  const { makePort, rpc } = fixture();
  const api = createFirstStudioApi(config, true, makePort, true, true);
  const path = "/api/test/studio-onboarding/flow";
  const input = { action: "suggest_studio_website_profile", input: { website: "studio.example.com" } };
  const suggestion = { name: "Sample Studio", description: "Short films for our community.", sourceUrl: "https://studio.example.com/team", logo: null };
  vi.mocked(importStudioWebsite).mockResolvedValue(suggestion);
  expect((await api.setup(request(path, input, {}))).status).toBe(401);
  rpc.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
  expect((await api.setup(request(path, input))).status).toBe(403);
  expect((await api.setup(request(path, { ...input, input: { website: "file:///local" } }))).status).toBe(422);
  expect(importStudioWebsite).not.toHaveBeenCalled();
  expect(await (await api.setup(request(path, input))).json()).toEqual({ data: suggestion });
  expect(importStudioWebsite).toHaveBeenCalledExactlyOnceWith("https://studio.example.com/");
});
