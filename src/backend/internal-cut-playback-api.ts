import { createPrivateKey, sign } from "node:crypto";
import { bearerSessionPort, createScopedBearerSessionPort } from "./http-test-api";
import { testConnectionReady, type TestConnectionConfig } from "./connected-test-workflow";
import { internalCut } from "./internal-cut-review";
import type { InternalPilotConfig } from "./internal-review-pilot";
import type { TestSessionPort } from "./test-session";
import { withTestRequestDeadline } from "./test-request-deadline";

const canonicalOrigin = "https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app";
type SigningKey = { keyId: string; privateKey: string };
type SigningSettings = SigningKey & { playbackId: string; rendition: string };
const id = /^[a-z0-9_-]{8,128}$/i;
const renditionNames = new Set(["360p.mp4", "highest.mp4"]);

/** Mux video JWT, matching the RS256 claims in Mux's published Node SDK. */
function signMuxVideo({ playbackId, keyId, privateKey }: SigningKey & { playbackId: string }, now: number, audience: "v" | "t" = "v") {
  if (typeof window !== "undefined") throw new Error("Server-only playback signing");
  if (!id.test(playbackId) || !id.test(keyId) || privateKey.length > 8192) {
    throw new Error("Invalid playback settings");
  }
  const pem = privateKey.startsWith("-----BEGIN") ? privateKey : Buffer.from(privateKey, "base64").toString("utf8");
  const key = createPrivateKey(pem);
  if (key.asymmetricKeyType !== "rsa" || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new Error("Invalid signing key");
  const iat = Math.floor(now / 1000);
  const exp = iat + 600;
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const message = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ kid: keyId, sub: playbackId, aud: audience, iat, exp })}`;
  const signature = sign("RSA-SHA256", Buffer.from(message), key).toString("base64url");
  return { token: `${message}.${signature}`, expiresAt: new Date(exp * 1000).toISOString() };
}

export function signedCutPlayback(settings: SigningSettings, now = Date.now()) {
  if (!renditionNames.has(settings.rendition)) throw new Error("Invalid playback settings");
  const { token, expiresAt } = signMuxVideo(settings, now);
  const url = new URL(`https://stream.mux.com/${settings.playbackId}/${settings.rendition}`);
  url.searchParams.set("token", token);
  return { url: url.href, expiresAt };
}

export function signedMuxStreamPlayback(settings: SigningKey & { playbackId: string }, now = Date.now()) {
  return { playbackId: settings.playbackId, ...signMuxVideo(settings, now),
    thumbnailToken: signMuxVideo(settings, now, "t").token };
}

export function createInternalCutPlaybackApi(config: TestConnectionConfig, branch: string, getKey: () => SigningKey,
  makePort = bearerSessionPort) {
  return async (request: Request, projectId: string): Promise<Response> => {
    const url = new URL(request.url);
    if (config.internalReview !== "enabled" || config.runtimeEnvironment !== "preview" || branch !== "codex/backend-foundation"
      || url.origin !== canonicalOrigin || !testConnectionReady(config, url.origin)) return response(503, { code: "not_ready" });
    return authorisePlayback(request, projectId, internalCut.id, "check_internal_cut_playback", getKey,
      token => makePort(config, token), projectId === internalCut.projectId);
  };
}

const response = (status: number, body: object) => Response.json(body, { status, headers: {
  "Cache-Control": "private, no-store", Vary: "Authorization, Origin", "X-Content-Type-Options": "nosniff",
} });

export async function internalPilotPlayback(request: Request, config: InternalPilotConfig | null,
  projectId: string, cutId: string, getKey: () => SigningKey) {
  if (!config || new URL(request.url).origin !== config.origin) return response(503, { code: "not_ready" });
  const command = "check_internal_pilot_playback";
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  return authorisePlayback(request, projectId, cutId, command, getKey,
    token => createScopedBearerSessionPort(config.url, config.publishableKey, token, name => name === command),
    uuid.test(projectId) && uuid.test(cutId));
}

async function authorisePlayback(request: Request, projectId: string, cutId: string, command: string,
  getKey: () => SigningKey, makePort: (token: string) => TestSessionPort, validIds: boolean) {
  const url = new URL(request.url);
  if (request.method !== "GET" || url.search || request.headers.get("sec-fetch-site") === "cross-site"
    || (request.headers.has("origin") && request.headers.get("origin") !== url.origin)) return response(400, { code: "invalid_request" });
  if (!validIds) return response(403, { code: "denied" });
  const auth = /^Bearer ([A-Za-z0-9._~-]{1,8192})$/i.exec(request.headers.get("authorization") ?? "");
  if (!auth) return response(401, { code: "sign_in" });
  try {
    return await withTestRequestDeadline(async deadline => {
      const signal = AbortSignal.any([request.signal, deadline]);
      signal.throwIfAborted();
      const port = makePort(auth[1]);
      const actor = await port.getUser();
      signal.throwIfAborted();
      if (!actor) return response(401, { code: "sign_in" });
      const { data, error } = await port.rpc(command, { p_project_id: projectId, p_cut_id: cutId }, signal);
      signal.throwIfAborted();
      if (error) return response(error.code === "42501" ? 403 : 503, { code: "unavailable" });
      const result = data as { actor_id?: unknown; project_id?: unknown; cut_id?: unknown; playback_id?: unknown; rendition?: unknown } | null;
      if (result?.actor_id !== actor.id || result.project_id !== projectId || result.cut_id !== cutId) {
        return response(403, { code: "denied" });
      }
      if (typeof result.playback_id !== "string" || !id.test(result.playback_id)
        || typeof result.rendition !== "string" || !renditionNames.has(result.rendition)) return response(503, { code: "unavailable" });
      return response(200, { cutId, ...signedCutPlayback({ ...getKey(), playbackId: result.playback_id, rendition: result.rendition }) });
    });
  } catch {
    return response(503, { code: "unavailable" });
  }
}
