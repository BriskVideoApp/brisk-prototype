// @vitest-environment node
import { expect, it, vi } from "vitest";
import { asksForStockFootage, isStockSearchFollowUp, magnificClipId, readScriptStockResults } from "@/data/stock-footage";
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

function fixture({ allowed = true, enabled = true, key = "fixture-magnific-key" } = {}) {
  const rpc = vi.fn(async () => allowed ? { data: { revision: 2 }, error: null } : { data: null, error: { code: "42501" } });
  const fetcher = vi.fn<typeof fetch>();
  const readPage = vi.fn().mockRejectedValue(new Error("No public preview"));
  const api = createStockPreviewApi({
    enabled: "true", deploymentMode: "public-synthetic-test", publicTestOrigin: origin,
    url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_fixture",
  }, {
    enabled, getKey: () => key, fetcher, readPage,
    makePort: () => ({ getUser: async () => ({ id: workspaceId }), onIdentityChange: () => () => {}, rpc }),
  });
  const request = (clip: { clipId: unknown } | { clipUrl: unknown }, signedIn: boolean) => api(new Request(origin + "/api/test/stock-preview", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(signedIn ? { Authorization: "Bearer fixture" } : {}) },
    body: JSON.stringify({ projectId, workspaceId, ...clip }),
  }));
  return { call: (id: unknown = clipId, signedIn = true) => request({ clipId: id }, signedIn),
    link: (clipUrl: unknown, signedIn = true) => request({ clipUrl }, signedIn), fetcher, rpc, readPage };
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

it("looks up public clip pages with the Studio connection and returns a reference for the Script", async () => {
  const { link, fetcher } = fixture();
  fetcher.mockResolvedValueOnce(detail(preview)).mockResolvedValueOnce(detail(""));
  const url = "https://magnific.com/free-video/lecture-hall_70000?from_element=search#share";
  const response = await link(url);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ clip: {
    id: clipId, title: "Lecture hall", url: "https://www.magnific.com/free-video/lecture-hall_70000", preview,
  } });
  const [destination, init] = fetcher.mock.calls[0];
  expect(destination).toBe("https://api.magnific.com/v1/videos/70000");
  expect(init?.credentials).toBe("omit");
  expect(new Headers(init?.headers).get("x-magnific-api-key")).toBe("fixture-magnific-key");
  const noPreview = await link(url);
  expect(await noPreview.json()).toMatchObject({ clip: { id: clipId, title: "Lecture hall" } });
  expect(magnificClipId("https://www.freepik.com/premium-video/office_70000")).toBe(clipId);
});

it("uses an exact match from the Magnific catalogue when a linked clip has no video in its details", async () => {
  const { link, fetcher } = fixture();
  const id = 5914566;
  const url = "https://www.magnific.com/free-video/friends-playing-video-games-together_5914566";
  const thumbnail = "https://img.freepik.com/sample-preview.jpg";
  const clip = { id, url, name: "Friends playing video games together", thumbnails: [{ url: thumbnail }] };
  fetcher.mockResolvedValueOnce(Response.json({ data: clip })).mockResolvedValueOnce(Response.json({ data: [
    { ...clip, id: id + 1, previews: [{ url: "https://v1.cdnpk.net/different-clip.mp4" }] },
    { ...clip, previews: [{ url: preview }], is_ai_generated: true },
  ] }));
  const result = await link(url + "#fromView=subhome");
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ clip: { id, url, preview, thumbnail } });
  expect(fetcher.mock.calls[0][0]).toBe(`https://api.magnific.com/v1/videos/${id}`);
  const catalogue = new URL(String(fetcher.mock.calls[1][0]));
  expect(catalogue.pathname).toBe("/v1/videos");
  expect(catalogue.searchParams.get("filters[ids]")).toBe(String(id));
});

it("keeps clip-page lookups inside a permitted Brisk project and rejects search pages or other hosts", async () => {
  const ready = fixture();
  const denied = fixture({ allowed: false });
  const url = "https://www.magnific.com/free-video/lecture-hall_70000";
  expect((await ready.link(url, false)).status).toBe(401);
  expect((await denied.link(url)).status).toBe(403);
  expect((await ready.link("https://www.magnific.com/videos")).status).toBe(422);
  expect((await ready.link("https://www.magnific.com.example.test/free-video/lecture-hall_70000")).status).toBe(422);
  expect(ready.fetcher).not.toHaveBeenCalled();
  expect(denied.fetcher).not.toHaveBeenCalled();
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

it("uses public preview metadata for the exact copied clip without a Magnific sign-in", async () => {
  const { link, fetcher, readPage } = fixture({ key: "" });
  const href = "https://www.magnific.com/free-video/friends-playing-video-games-together_5914566";
  const thumbnail = "https://img.freepik.com/sample-preview.jpg";
  readPage.mockResolvedValue({
    url: new URL(href), type: "text/html",
    body: Buffer.from(`<meta property="og:video" content="${preview}"><meta property="og:image" content="${thumbnail}">`),
  });
  const address = href + "#fromView=subhome";
  expect(await (await link(address)).json()).toMatchObject({ clip: { id: 5914566, url: address, preview, thumbnail } });
  expect(fetcher).not.toHaveBeenCalled();
  expect(readPage).toHaveBeenCalledExactlyOnceWith(href, expect.any(AbortSignal));

  readPage.mockResolvedValueOnce({
    url: new URL(href.replace("5914566", "5914567")), type: "text/html",
    body: Buffer.from(`<meta property="og:video" content="${preview}">`),
  });
  expect((await link(address)).status).toBe(404);
});
