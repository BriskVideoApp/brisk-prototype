// @vitest-environment node
import { generateKeyPairSync, verify } from "node:crypto";
import { expect, it, vi } from "vitest";
import { createInternalCutPlaybackApi } from "./internal-cut-playback-api";
import { internalCut } from "./internal-cut-review";
import type { TestSessionPort } from "./test-session";
import { internalPilotEnvironment } from "./internal-review-pilot";
import { GET as getPilotPlayback } from "../app/api/internal-review/projects/[projectId]/cuts/[cutId]/playback/route";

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

it("limits the temporary rehearsal to its exact Vercel staging deployment and expiry", () => {
  const host = "brisk-prototype-rehearsal1-brisk1.vercel.app";
  vi.stubEnv("BRISK_INTERNAL_REVIEW_ENABLED", "true");
  vi.stubEnv("BRISK_INTERNAL_REVIEW_ORIGIN", "staging-deployment");
  vi.stubEnv("BRISK_INTERNAL_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fixture");
  vi.stubEnv("BRISK_INTERNAL_REVIEW_EXPIRES_AT", new Date(Date.now() + 60_000).toISOString());
  vi.stubEnv("VERCEL_URL", host);
  vi.stubEnv("VERCEL_TARGET_ENV", "brisk-internal-staging");
  try {
    expect(internalPilotEnvironment()?.origin).toBe(`https://${host}`);
    vi.stubEnv("VERCEL_TARGET_ENV", "production");
    expect(internalPilotEnvironment()).toBeNull();
    vi.stubEnv("VERCEL_TARGET_ENV", "brisk-internal-staging");
    vi.stubEnv("VERCEL_URL", "brisk-prototype.vercel.app");
    expect(internalPilotEnvironment()).toBeNull();
    vi.stubEnv("VERCEL_URL", host);
    vi.stubEnv("BRISK_INTERNAL_REVIEW_EXPIRES_AT", "2000-01-01T00:00:00Z");
    expect(internalPilotEnvironment()).toBeNull();
  } finally {
    vi.unstubAllEnvs();
  }
});

it("issues the internal pilot lease for the selected cut through the route handler", async () => {
  const pilotOrigin = "https://internal-review.example.test";
  const projectId = "783b3691-301e-4665-8ac5-22aa00000003";
  const cutId = "783b3691-301e-4665-8ac5-22aa00000006";
  const playbackId = "internalFixtureCut";
  const actorId = "studio-fixture";
  const endpoints: string[] = [];
  const fetchFixture: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    endpoints.push(path);
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer synthetic-token");
    if (path === "/auth/v1/user") return Response.json({ id: actorId });
    expect(path).toBe("/rest/v1/rpc/check_internal_pilot_playback");
    expect(JSON.parse(String(init?.body))).toEqual({ p_project_id: projectId, p_cut_id: cutId });
    return Response.json({ actor_id: actorId, project_id: projectId, cut_id: cutId,
      playback_id: playbackId, rendition: "highest.mp4" });
  };
  vi.stubEnv("BRISK_INTERNAL_REVIEW_ENABLED", "true");
  vi.stubEnv("BRISK_INTERNAL_REVIEW_ORIGIN", pilotOrigin);
  vi.stubEnv("BRISK_INTERNAL_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fixture");
  vi.stubEnv("BRISK_INTERNAL_MUX_SIGNING_KEY_ID", "syntheticSigning");
  vi.stubEnv("BRISK_INTERNAL_MUX_PRIVATE_KEY", signingKey);
  vi.stubGlobal("fetch", fetchFixture);
  try {
    const url = `${pilotOrigin}/api/internal-review/projects/${projectId}/cuts/${cutId}/playback`;
    const response = await getPilotPlayback(new Request(url, {
      headers: { Authorization: "Bearer synthetic-token" },
    }), { params: Promise.resolve({ projectId, cutId }) });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await response.json();
    expect(body.cutId).toBe(cutId);
    const playback = new URL(body.url);
    expect(playback.origin + playback.pathname).toBe(`https://stream.mux.com/${playbackId}/highest.mp4`);
    const [header, payload, signature] = playback.searchParams.get("token")!.split(".");
    expect(verify("RSA-SHA256", Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, "base64url"))).toBe(true);
    expect(endpoints).toEqual(["/auth/v1/user", "/rest/v1/rpc/check_internal_pilot_playback"]);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
