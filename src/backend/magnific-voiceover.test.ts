// @vitest-environment node
import { expect, it, vi } from "vitest";
import { magnificVoices, maxVoiceoverCharacters } from "@/data/magnific-voiceover";
import { createVoiceoverApi } from "./magnific-voiceover";
import { productionStudioDatabase, productionStudioOrigin } from "./production-studio-config";
import { POST as liveVoiceover } from "@/app/api/test/voiceover/route";
import { POST as liveStockPreview } from "@/app/api/test/stock-preview/route";

const origin = "https://brisk-studio-preview-brisk1.vercel.app";
const workspaceId = "20000000-0000-4000-8000-000000000001";
const projectId = "fixture-project";
const actorId = "40000000-0000-4000-8000-000000000001";
const taskId = "50000000-0000-4000-8000-000000000001";
const key = "fixture-magnific-key";
const audioUrl = "https://ai-statics.freepik.com/test-voiceover.mp3";

function fixture({ projectAccess = true, configured = true, enabled = true } = {}) {
  const send = vi.fn<typeof fetch>();
  const api = createVoiceoverApi({
    enabled: "true", deploymentMode: "public-synthetic-test", publicTestOrigin: origin,
    url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_fixture",
  }, {
    enabled, getKey: () => configured ? key : "", fetcher: send,
    makePort: () => ({
      getUser: async () => ({ id: actorId }),
      onIdentityChange: () => () => {},
      rpc: async (command, args) => {
        if (command === "read_session_access") return {
          data: { user_id: actorId, studio_memberships: [{ studio_id: workspaceId, access_level: "studio_staff" }] },
          error: null,
        };
        expect(command).toBe("read_work_script");
        expect(args.p_studio).toBe(workspaceId);
        return projectAccess ? { data: { revision: 0 }, error: null } : { data: null, error: { code: "42501" } };
      },
    }),
  });
  const call = (input: object, auth = true) => api(new Request(origin + "/api/test/voiceover", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(auth ? { Authorization: "Bearer fixture" } : {}) },
    body: JSON.stringify({ projectId, workspaceId, ...input }),
  }));
  return { call, send };
}

const narration = { action: "generate", text: "The committee meets on Monday.", voice: "baxter" };

it("starts one take, scopes the ticket to the project and fetches finished audio without the API key", async () => {
  const { call, send } = fixture();
  send.mockResolvedValueOnce(Response.json({ data: { task_id: taskId, status: "CREATED", generated: [] } }));
  const created = await call(narration);
  expect(created.status).toBe(202);
  const job = await created.json();
  expect(job.taskId).toBe(taskId);
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toEqual({ text: narration.text, voice_id: magnificVoices.baxter.id });
  expect(new Headers(send.mock.calls[0][1]?.headers).get("x-magnific-api-key")).toBe(key);

  const status = { action: "status", ticket: job.ticket };
  expect((await call({ ...status, projectId: "another-project" })).status).toBe(403);
  expect(send).toHaveBeenCalledTimes(1);
  send.mockResolvedValueOnce(Response.json({ data: { status: "IN_PROGRESS" } }));
  expect((await call(status)).status).toBe(202);
  send.mockResolvedValueOnce(Response.json({ data: { status: "COMPLETED", generated: [audioUrl] } }));
  send.mockResolvedValueOnce(new Response(Uint8Array.of(73, 68, 51), { headers: { "Content-Type": "audio/mpeg" } }));
  const result = await call(status);
  expect(result.headers.get("content-type")).toBe("audio/mpeg");
  expect(new Uint8Array(await result.arrayBuffer())).toEqual(Uint8Array.of(73, 68, 51));
  expect(send.mock.calls[3][0]).toBe(audioUrl);
  expect(new Headers(send.mock.calls[3][1]?.headers).has("x-magnific-api-key")).toBe(false);
  expect(send.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
});

it("keeps provider calls behind Preview, access, connection, and narration validation", async () => {
  const ready = fixture();
  const denied = fixture({ projectAccess: false });
  const missing = fixture({ configured: false });
  const disabled = fixture({ enabled: false });
  expect((await ready.call(narration, false)).status).toBe(401);
  expect((await denied.call(narration)).status).toBe(403);
  expect(await (await missing.call(narration)).json()).toEqual({ error: "MAGNIFIC_KEY_REQUIRED" });
  expect((await disabled.call(narration)).status).toBe(503);
  expect((await ready.call({ ...narration, text: "x".repeat(maxVoiceoverCharacters + 1) })).status).toBe(422);
  for (const { send } of [ready, denied, missing, disabled]) expect(send).not.toHaveBeenCalled();
});


it("holds Live stock previews and voiceovers off even if a Magnific key is present", async () => {
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("BRISK_PRODUCTION_ENABLED", "true");
  vi.stubEnv("BRISK_PRODUCTION_ORIGIN", productionStudioOrigin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", productionStudioDatabase);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fixture");
  vi.stubEnv("BRISK_MAGNIFIC_API_KEY", key);
  vi.stubEnv("NEXT_PUBLIC_BRISK_PRODUCTION_MAGNIFIC", undefined);
  try {
    for (const [endpoint, handle] of [["voiceover", liveVoiceover], ["stock-preview", liveStockPreview]] as const) {
      const response = await handle(new Request(`${productionStudioOrigin}/api/test/${endpoint}`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer fixture" }, body: "{}",
      }));
      expect(response.status).toBe(503);
    }
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
