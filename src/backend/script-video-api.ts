import { createHmac, timingSafeEqual } from "node:crypto";
import { isSharedScriptDocument } from "@/data/shared-script";
import { muxUploadAddress, muxVideoIdPattern, readScriptMuxUpload } from "@/data/script-video";
import { record } from "./ask-brisk-draft";
import { studioConnectionReady, type TestConnectionConfig } from "./connected-test-workflow";
import { createScopedBearerSessionPort, HttpError, readTestJsonBody } from "./http-test-api";
import { signedMuxStreamPlayback } from "./internal-cut-playback-api";
import { withTestRequestDeadline } from "./test-request-deadline";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const failedUpload = new Set(["errored", "timed_out", "cancelled"]);

type Settings = { enabled: boolean; auth?: string; keyId?: string; privateKey?: string };

function basicAuth(value: string | undefined) {
  const text = value?.trim();
  if (!text || text.length > 1024) return;
  const form = /^[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/u;
  if (form.test(text)) return Buffer.from(text).toString("base64");
  if (!/^[A-Za-z0-9+/]+={0,2}$/u.test(text)) return;
  if (form.test(Buffer.from(text, "base64").toString("utf8"))) return text;
}

function proofMatches(given: string, expected: string) {
  return timingSafeEqual(Buffer.from(given, "ascii"), Buffer.from(expected, "ascii"));
}

export function createScriptVideoApi(config: TestConnectionConfig, settings: Settings,
  makePort = createScopedBearerSessionPort, provider: typeof fetch = fetch) {
  return async (request: Request) => {
    const headers = { "Cache-Control": "private, no-store", Vary: "Authorization, Origin" };
    try {
      const url = new URL(request.url);
      if (!settings.enabled || !studioConnectionReady(config, url.origin)) throw new HttpError(503, "VIDEO_UNAVAILABLE");
      if (request.headers.get("origin") !== url.origin || request.headers.get("sec-fetch-site") === "cross-site" || url.search)
        throw new HttpError(403, "ORIGIN_DENIED");
      const token = /^Bearer ([\w.~-]{1,8192})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
      if (!token) throw new HttpError(401, "AUTH_REQUIRED");
      const { action, workspaceId, projectId, mediaId, bytes } = await readTestJsonBody(request, 2048);
      if (typeof workspaceId !== "string" || !uuid.test(workspaceId) || typeof projectId !== "string"
        || !/^[\w-]{1,240}$/.test(projectId) || typeof mediaId !== "string" || !uuid.test(mediaId)) {
        throw new HttpError(422, "INVALID_CONTEXT");
      }
      if (action !== "start" && action !== "playback") throw new HttpError(422, "INVALID_ACTION");
      const auth = basicAuth(settings.auth);
      const { keyId, privateKey } = settings;
      if (!auth || !keyId || !privateKey) throw new HttpError(503, "MUX_CONNECTION_REQUIRED");
      const scoped = { p_studio: workspaceId, p_project: projectId };
      const proof = (purpose: string, uploadId?: string) => createHmac("sha256", privateKey)
        .update(JSON.stringify(["brisk-script-video", purpose, workspaceId, projectId, mediaId, uploadId]))
        .digest("base64url");

      return await withTestRequestDeadline(async deadline => {
        const signal = AbortSignal.any([request.signal, deadline]);
        const port = makePort(config.url!, config.publishableKey!, token, name => name === "read_work_script");
        if (!await port.getUser()) throw new HttpError(401, "AUTH_REQUIRED");
        const script = await port.rpc("read_work_script", scoped, signal);
        const snapshot = record(script.data);
        if (script.error || !Number.isInteger(snapshot?.revision)) throw new HttpError(403, "SCRIPT_DENIED");

        async function mux(path: string, payload?: object) {
          const response = await provider("https://api.mux.com" + path, {
            method: payload ? "POST" : "GET",
            headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
            body: payload ? JSON.stringify(payload) : undefined,
            cache: "no-store", credentials: "omit", redirect: "error", signal,
          });
          if (!response.ok || response.redirected) throw new HttpError(502, "MUX_UNAVAILABLE");
          return record(record(await readTestJsonBody(response, 65536))?.data);
        }

        if (action === "start") {
          if (typeof bytes !== "number" || !Number.isSafeInteger(bytes) || bytes < 1 || bytes > 5_000_000_000)
            throw new HttpError(422, "INVALID_FILE");
          const upload = await mux("/video/v1/uploads", { cors_origin: url.origin, timeout: 1800,
            new_asset_settings: { passthrough: proof("asset"), playback_policies: ["signed"] } });
          const uploadId = upload?.id;
          const address = muxUploadAddress(upload?.url);
          if (typeof uploadId !== "string" || !muxVideoIdPattern.test(uploadId) || !address)
            throw new HttpError(502, "INVALID_UPLOAD");
          return Response.json({ url: address, upload: { uploadId, proof: proof("upload", uploadId) } }, { headers });
        }

        // Only issue a player token for a clip in the Studio's saved Script.
        const document = snapshot?.document;
        const item = isSharedScriptDocument(document) && document.versions.flatMap(version => version.rows)
          .filter(row => !row.deletedMeta).flatMap(row => row.media)
          .find(media => media?.id === mediaId && media.type === "upload" && media.muxUpload);
        const saved = item ? readScriptMuxUpload(item.muxUpload) : undefined;
        if (!saved) throw new HttpError(404, "VIDEO_NOT_SAVED");
        if (!proofMatches(saved.proof, proof("upload", saved.uploadId))) throw new HttpError(403, "VIDEO_DENIED");

        const upload = await mux(`/video/v1/uploads/${saved.uploadId}`);
        if (upload?.id !== saved.uploadId || failedUpload.has(String(upload.status))) throw new HttpError(422, "UPLOAD_FAILED");
        if (upload.status !== "asset_created") return Response.json({ state: "processing" }, { status: 202, headers });
        const assetId = upload.asset_id;
        if (typeof assetId !== "string" || !muxVideoIdPattern.test(assetId)) throw new HttpError(502, "INVALID_ASSET");
        const asset = await mux(`/video/v1/assets/${assetId}`);
        if (asset?.id !== assetId || asset.passthrough !== proof("asset") || asset.status === "errored")
          throw new HttpError(422, "INVALID_ASSET");
        if (asset.status !== "ready") return Response.json({ state: "processing" }, { status: 202, headers });
        const policies = Array.isArray(asset.playback_ids) ? asset.playback_ids.map(record) : [];
        const playbackId = policies.find(policy => policy?.policy === "signed")?.id;
        if (policies.some(policy => policy?.policy !== "signed") || typeof playbackId !== "string"
          || !muxVideoIdPattern.test(playbackId)) throw new HttpError(422, "PRIVATE_ASSET_REQUIRED");
        return Response.json({ state: "ready", ...signedMuxStreamPlayback({ playbackId, keyId, privateKey }) }, { headers });
      });
    } catch (error) {
      return Response.json({ code: error instanceof HttpError ? error.code : "VIDEO_UNAVAILABLE" },
        { status: error instanceof HttpError ? error.status : 503, headers });
    }
  };
}
