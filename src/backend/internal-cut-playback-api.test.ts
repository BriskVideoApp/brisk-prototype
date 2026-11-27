// @vitest-environment node
import { generateKeyPairSync, verify } from "node:crypto";
import { expect, it, vi } from "vitest";
import { createInternalCutPlaybackApi } from "./internal-cut-playback-api";
import { internalCut } from "./internal-cut-review";
import type { TestSessionPort } from "./test-session";

const origin = "https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const signingKey = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const config = { enabled: "true", internalReview: "enabled", runtimeEnvironment: "preview",
  deploymentMode: "public-synthetic-test", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co",
  publishableKey: "sb_publishable_fixture", publicTestOrigin: origin };
const route = `${origin}/api/test/projects/${internalCut.projectId}/internal-cut-playback`;
const request = () => new Request(route, { headers: { Authorization: "Bearer synthetic-token" } });
function fixture() {
  const identity = "studio-fixture";
  const rpc = vi.fn<TestSessionPort["rpc"]>().mockResolvedValue({ error: null, data: {
    project_id: internalCut.projectId, cut_id: internalCut.id, actor_id: identity,
    playback_id: "syntheticPlayback", rendition: "highest.mp4",
  } });
  const port = vi.fn((): TestSessionPort => ({ getUser: async () => ({ id: identity }), rpc, onIdentityChange: () => () => {} }));
  const settings = vi.fn(() => ({ keyId: "syntheticSigning", privateKey: Buffer.from(signingKey).toString("base64") }));
  return { rpc, port, settings };
}

it("issues a signed, uncached lease for the authorised synthetic cut", async () => {
  const h = fixture();
  const result = await createInternalCutPlaybackApi(config, "codex/backend-foundation", h.settings, h.port)(request(), internalCut.projectId);
  expect(result.status).toBe(200);
  expect(result.headers.get("Cache-Control")).toBe("private, no-store");
  const body = await result.json();
  expect(body.cutId).toBe(internalCut.id);
  const url = new URL(body.url);
  expect(url.origin + url.pathname).toBe("https://stream.mux.com/syntheticPlayback/highest.mp4");
  const [header, payload, signature] = url.searchParams.get("token")!.split(".");
  const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());
  expect(decode(header)).toEqual({ alg: "RS256", typ: "JWT" });
  const claims = decode(payload);
  expect(claims).toMatchObject({ kid: "syntheticSigning", sub: "syntheticPlayback", aud: "v" });
  expect(claims.exp - claims.iat).toBe(600);
  expect(Date.parse(body.expiresAt)).toBe(claims.exp * 1000);
  expect(verify("RSA-SHA256", Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, "base64url"))).toBe(true);
  expect(h.rpc).toHaveBeenCalledWith("check_internal_cut_playback", { p_project_id: internalCut.projectId, p_cut_id: internalCut.id }, expect.any(AbortSignal));
});

it("resolves signing settings only after a successful scoped database check", async () => {
  const h = fixture();
  expect((await createInternalCutPlaybackApi({ ...config, internalReview: undefined }, "codex/backend-foundation", h.settings, h.port)(request(), internalCut.projectId)).status).toBe(503);
  const serve = createInternalCutPlaybackApi(config, "codex/backend-foundation", h.settings, h.port);
  expect((await serve(new Request(route), internalCut.projectId)).status).toBe(401);
  expect(h.port).not.toHaveBeenCalled();
  h.rpc.mockResolvedValueOnce({ error: { code: "42501" }, data: null });
  expect((await serve(request(), internalCut.projectId)).status).toBe(403);
  expect(h.settings).not.toHaveBeenCalled();
});
