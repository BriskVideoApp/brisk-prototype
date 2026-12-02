// @vitest-environment node
import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createScriptVideoApi } from "./script-video-api";

const origin = "https://brisk-studio-preview-brisk1.vercel.app";
const workspaceId = "20000000-0000-4000-8000-000000000001";
const mediaId = "30000000-0000-4000-8000-000000000002";
const projectId = "garden-video";
const uploadId = "upload-fixture";
const assetId = "asset-fixture";
const playbackId = "playback-fixture";
const uploadUrl = "https://storage.googleapis.com/upload-fixture?signature=fixture";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const config = { enabled: "true", deploymentMode: "public-synthetic-test", publicTestOrigin: origin,
  url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_fixture" };

function fixture({ enabled = true, authorise = true, auth = "token-id:token-secret" } = {}) {
  const provider = vi.fn<typeof fetch>();
  const document: { started: boolean; versions: { id: string; label: string;
    rows: { id: string; words: string; visuals: string; media: object[] }[] }[]; versionMetaById: object; comments: [] }
    = { started: true, versions: [{ id: "v1", label: "V1", rows: [{ id: "opening", words: "", visuals: "", media: [] }] }],
      versionMetaById: {}, comments: [] };
  const rpc = vi.fn(async () => authorise ? { data: { revision: 1, document }, error: null } : { data: null, error: { code: "42501" } });
  const handle = createScriptVideoApi(config, { enabled, auth, keyId: "test-signing-key",
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() }, (_url, _key, bearer) => ({
    getUser: async () => ({ id: bearer }), rpc, onIdentityChange: () => () => undefined,
  }), provider);
  const call = (action: string, extra = {}, headers: Record<string, string> = {}) => handle(new Request(origin + "/api/test/script-video", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer staff-one", Origin: origin, ...headers },
    body: JSON.stringify({ action, workspaceId, projectId, mediaId, bytes: 1234, ...extra }),
  }));
  const attach = (muxUpload: unknown, id = mediaId) => document.versions[0].rows[0].media.push({ id, type: "upload", muxUpload });
  return { provider, call, attach, rpc };
}

describe("private video uploads in Script Visuals", () => {
  it("creates a signed upload and serves an authorised teammate a stream and thumbnail token once ready", async () => {
    const { call, attach, provider } = fixture();
    provider.mockResolvedValueOnce(Response.json({ data: { id: uploadId, url: uploadUrl } }));
    const start = await call("start");
    expect(start.status).toBe(200);
    const result = await start.json();
    expect(result).toMatchObject({ url: uploadUrl, upload: { uploadId } });
    const [endpoint, init] = provider.mock.calls[0];
    expect(endpoint).toBe("https://api.mux.com/video/v1/uploads");
    expect(new Headers(init?.headers).get("Authorization")).toBe(`Basic ${Buffer.from("token-id:token-secret").toString("base64")}`);
    const settings = JSON.parse(String(init?.body));
    expect(settings).toMatchObject({ cors_origin: origin, new_asset_settings: { playback_policies: ["signed"] } });
    attach(result.upload);

    provider.mockResolvedValueOnce(Response.json({ data: { id: uploadId, status: "waiting" } }));
    expect((await call("playback", {}, { Authorization: "Bearer staff-two" })).status).toBe(202);

    provider.mockResolvedValueOnce(Response.json({ data: { id: uploadId, status: "asset_created", asset_id: assetId } }))
      .mockResolvedValueOnce(Response.json({ data: { id: assetId, status: "ready", passthrough: settings.new_asset_settings.passthrough,
        playback_ids: [{ id: playbackId, policy: "signed" }] } }));
    const playback = await call("playback", {}, { Authorization: "Bearer staff-two" });
    expect(playback.status).toBe(200);
    expect(playback.headers.get("Cache-Control")).toBe("private, no-store");
    const stream = await playback.json();
    expect(stream).toMatchObject({ state: "ready", playbackId });
    for (const [jwt, aud] of [[stream.token, "v"], [stream.thumbnailToken, "t"]]) {
      const [head, claims, signature] = jwt.split(".");
      expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({ sub: playbackId, aud });
      expect(verify("RSA-SHA256", Buffer.from(`${head}.${claims}`), publicKey, Buffer.from(signature, "base64url"))).toBe(true);
    }
  });

  it("declines unsigned attachment references, unauthorised access, cross-origin requests and unconfigured projects", async () => {
    const allowed = fixture();
    const denied = fixture({ authorise: false });
    const unconfigured = fixture({ auth: "" });
    expect((await allowed.call("playback")).status).toBe(404);
    allowed.attach({ uploadId, proof: "a".repeat(43) });
    expect((await allowed.call("playback")).status).toBe(403);
    expect((await allowed.call("start", {}, { Origin: "https://example.org" })).status).toBe(403);
    expect((await denied.call("start")).status).toBe(403);
    expect((await unconfigured.call("start")).status).toBe(503);
    for (const instance of [allowed, denied, unconfigured]) expect(instance.provider).not.toHaveBeenCalled();
  });

  it("does not allow an upload receipt to be copied to a different project or file", async () => {
    const { call, attach, provider } = fixture();
    provider.mockResolvedValueOnce(Response.json({ data: { id: uploadId, url: uploadUrl } }));
    const { upload } = await (await call("start")).json();
    attach(upload);
    const otherMediaId = "30000000-0000-4000-8000-000000000003";
    attach(upload, otherMediaId);
    expect((await call("playback", { projectId: "another-project" })).status).toBe(403);
    expect((await call("playback", { mediaId: otherMediaId })).status).toBe(403);
    expect(provider).toHaveBeenCalledTimes(1);
  });
});
