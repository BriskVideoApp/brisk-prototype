// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createScriptLinkPreviewApi, readScriptLinkPreview, scriptLinkMetadata } from "./script-link-preview";

const base = new URL("https://example.org/news/first");
const signal = AbortSignal.timeout(1_000);

it("uses public page metadata and serves a bounded thumbnail with the title", async () => {
  const page = `<title>Fallback</title>
    <meta property="og:title" content="  News  and   updates  ">
    <meta property="og:image" content="../poster.png">`;
  const image = Buffer.from([1, 2, 3, 4]);
  const read = vi.fn()
    .mockResolvedValueOnce({ url: base, type: "text/html", body: Buffer.from(page) })
    .mockResolvedValueOnce({ url: new URL("/poster.png", base), type: "image/png", body: image });
  const preview = await readScriptLinkPreview(base.href + "#details", signal, read);
  expect(preview).toEqual({ title: "News and updates", image: "data:image/png;base64,AQIDBA==" });
  expect(read.mock.calls.map(([url]) => url.href)).toEqual([base.href, "https://example.org/poster.png"]);
  expect(scriptLinkMetadata('<input type="password"><title>Sign in</title>', base)).toBeNull();
});

it("keeps a title when an image fails and can preview a direct image link", async () => {
  const read = vi.fn()
    .mockResolvedValueOnce({ url: base, type: "text/html",
      body: Buffer.from('<title>Public page</title><meta property="og:image" content="/poster.png">') })
    .mockRejectedValueOnce(new Error("Poster was unavailable"))
    .mockResolvedValueOnce({ url: base, type: "image/gif", body: Buffer.from([1, 2, 3, 4]) });
  expect(await readScriptLinkPreview(base.href, signal, read)).toEqual({ title: "Public page" });
  expect(await readScriptLinkPreview(base.href, signal, read)).toEqual({ image: "data:image/gif;base64,AQIDBA==" });
});

it("requests a preview only after confirming access to the Script", async () => {
  const origin = "https://brisk-studio-preview-brisk1.vercel.app";
  const workspaceId = "20000000-0000-4000-8000-000000000001";
  const projectId = "preview-project";
  const rpc = vi.fn().mockResolvedValueOnce({ error: { code: "42501" }, data: null })
    .mockResolvedValueOnce({ error: null, data: { revision: 2 } });
  const read = vi.fn().mockResolvedValue({ title: "Public page" });
  const api = createScriptLinkPreviewApi({
    enabled: "true", deploymentMode: "public-synthetic-test", publicTestOrigin: origin,
    url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_fixture",
  }, {
    enabled: true, read,
    makePort: () => ({ getUser: async () => ({ id: workspaceId }), onIdentityChange: () => () => {}, rpc }),
  });
  const call = (headers?: HeadersInit) => api(new Request(origin + "/api/test/script-link-preview", {
    method: "POST", headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ workspaceId, projectId, url: base.href }),
  }));
  expect((await call()).status).toBe(401);
  expect((await call({ Authorization: "Bearer fixture", Origin: "https://example.org" })).status).toBe(403);
  expect((await call({ Authorization: "Bearer fixture" })).status).toBe(403);
  expect(read).not.toHaveBeenCalled();
  const result = await call({ Authorization: "Bearer fixture" });
  expect(await result.json()).toEqual({ preview: { title: "Public page" } });
  expect(read).toHaveBeenCalledExactlyOnceWith(base.href, expect.any(AbortSignal));
});
