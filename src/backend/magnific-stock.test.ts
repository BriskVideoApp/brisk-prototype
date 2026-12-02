// @vitest-environment node
import { expect, it, vi } from "vitest";
import { asksForStockFootage, isStockSearchFollowUp, readScriptStockResults } from "@/data/stock-footage";
import { createStockPreviewApi } from "./magnific-stock";

const origin = "https://brisk-studio-preview-brisk1.vercel.app";
const workspaceId = "20000000-0000-4000-8000-000000000001";
const projectId = "preview-project";
const clipId = 70000;
const preview = "https://video.cdnpk.net/footage/preview.mp4";

it("recognises explicit Magnific requests and short search feedback while allowing Script edits", () => {
  expect(asksForStockFootage("Search Magnific for Melbourne street footage")).toBe(true);
  expect(asksForStockFootage("What is Magnific?")).toBe(false);
  for (const text of ["Find something about Victoria", "More local", "Melbourne Parliament exterior", "Can we see a wider shot?"]) {
    expect(isStockSearchFollowUp(text)).toBe(true);
  }
  for (const text of ["Rewrite the opening", "Simplify the Visuals column", "Make the narration more direct", "Thanks!"]) {
    expect(isStockSearchFollowUp(text)).toBe(false);
  }
  expect(readScriptStockResults({ rowId: "intro", rowNumber: 1, query: "empty parliament", clips: [] }))
    .toEqual({ rowId: "intro", rowNumber: 1, query: "empty parliament", clips: [] });
});

function fixture({ allowed = true, enabled = true } = {}) {
  const rpc = vi.fn(async () => allowed ? { data: { revision: 2 }, error: null } : { data: null, error: { code: "42501" } });
  const fetcher = vi.fn<typeof fetch>();
  const api = createStockPreviewApi({
    enabled: "true", deploymentMode: "public-synthetic-test", publicTestOrigin: origin,
    url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_fixture",
  }, {
    enabled, getKey: () => "fixture-magnific-key", fetcher,
    makePort: () => ({ getUser: async () => ({ id: workspaceId }), onIdentityChange: () => () => {}, rpc }),
  });
  const call = (id: unknown = clipId, signedIn = true) => api(new Request(origin + "/api/test/stock-preview", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(signedIn ? { Authorization: "Bearer fixture" } : {}) },
    body: JSON.stringify({ projectId, workspaceId, clipId: id }),
  }));
  return { call, fetcher, rpc };
}

function detail(url: string, id = clipId) {
  return Response.json({ data: {
    id, name: "Lecture hall", url: "https://www.magnific.com/free-video/lecture-hall_70000",
    previews: [{ url }], item_subtype: "footage",
  } });
}

it("looks up the requested clip’s preview after checking access to the Script", async () => {
  const { call, rpc, fetcher } = fixture();
  fetcher.mockResolvedValueOnce(detail(preview));
  const response = await call();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ preview });
  expect(rpc).toHaveBeenCalledWith("read_work_script", { p_studio: workspaceId, p_project: projectId }, expect.any(AbortSignal));
  expect(fetcher).toHaveBeenCalledWith("https://api.magnific.com/v1/videos/70000", expect.objectContaining({ redirect: "error" }));
});

it("keeps lookup inside Studio Preview and rejects unexpected provider URLs and mismatched clips", async () => {
  const ready = fixture();
  const denied = fixture({ allowed: false });
  const disabled = fixture({ enabled: false });
  expect((await ready.call(clipId, false)).status).toBe(401);
  expect((await ready.call("../videos")).status).toBe(422);
  expect((await denied.call()).status).toBe(403);
  expect((await disabled.call()).status).toBe(503);
  for (const { fetcher } of [ready, denied, disabled]) expect(fetcher).not.toHaveBeenCalled();

  ready.fetcher.mockResolvedValueOnce(detail("https://video.cdnpk.net.example.test/file.mp4"))
    .mockResolvedValueOnce(detail(preview, 999));
  expect((await ready.call()).status).toBe(404);
  expect((await ready.call()).status).toBe(404);
});
