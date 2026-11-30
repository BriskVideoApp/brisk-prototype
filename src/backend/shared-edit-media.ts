import { testConnectionReady, type TestConnectionConfig } from "./connected-test-workflow";
import { createScopedBearerSessionPort, HttpError, readTestJsonBody } from "./http-test-api";
import { signedCutPlayback } from "./internal-cut-playback-api";
import { withTestRequestDeadline } from "./test-request-deadline";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const muxId = /^[a-z0-9_-]{8,128}$/i;
const commands = new Set(["begin_work_edit_upload", "work_edit_upload_status", "check_work_edit_playback"]);
const muxOrigin = "https://api.mux.com";
const uploadHosts = new Set(["storage.googleapis.com", "uploads.mux.com"]);

type Settings = {
  enabled: boolean;
  muxAuth?: string;
  signingKeyId?: string;
  signingPrivateKey?: string;
  serviceKey?: string;
};

function record(input: unknown): Record<string, unknown> {
  return input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};
}

export function sharedEditMediaHandler(config: TestConnectionConfig, settings: Settings,
  makePort = createScopedBearerSessionPort, provider: typeof fetch = fetch) {
  return async function handle(request: Request) {
    const headers = { "Cache-Control": "private, no-store", "Vary": "Authorization, Origin" };
    function reply(status: number, data: object) { return Response.json(data, { status, headers }); }
    try {
      const url = new URL(request.url);
      if (!settings.enabled || !testConnectionReady(config, url.origin)) throw new HttpError(503, "MEDIA_UNAVAILABLE");
      if (request.headers.get("origin") !== url.origin || request.headers.get("sec-fetch-site") === "cross-site" || url.search)
        throw new HttpError(403, "ORIGIN_DENIED");
      const token = /^Bearer ([A-Za-z0-9._~-]{1,8192})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
      if (!token) throw new HttpError(401, "AUTH_REQUIRED");
      const body = record(await readTestJsonBody(request, 2048));
      const { action, studio, project, clientProject, version } = body;
      if (typeof version !== "string" || !uuid.test(version)) throw new HttpError(422, "INVALID_VERSION");
      const native = typeof studio === "string" && uuid.test(studio) && typeof project === "string" && /^[\w-]{1,200}$/.test(project)
        && clientProject === undefined;
      const invited = studio === undefined && project === undefined && typeof clientProject === "string" && uuid.test(clientProject);
      if (!(native || (invited && action === "playback"))) throw new HttpError(422, "INVALID_PROJECT");

      return await withTestRequestDeadline(async deadline => {
        const signal = AbortSignal.any([deadline, request.signal]);
        const port = makePort(config.url!, config.publishableKey!, token, name => commands.has(name));
        const actor = await port.getUser();
        if (!actor) throw new HttpError(401, "AUTH_REQUIRED");
        async function rpc(command: string, args: Record<string, unknown>) {
          const result = await port.rpc(command, args, signal);
          if (result.error) throw new HttpError(result.error.code === "42501" ? 403 : result.error.code === "22023" ? 422 : 503, "MEDIA_UNAVAILABLE");
          return result.data;
        }
        const scoped = native ? { p_studio: studio, p_project: project } : { p_client_project: clientProject };
        if (action === "playback") {
          const cut = record(await rpc("check_work_edit_playback", { ...scoped, p_version: version }));
          if (cut.actor !== actor.id || cut.version !== version) throw new HttpError(403, "CUT_DENIED");
          if (typeof cut.playbackId !== "string" || !settings.signingKeyId || !settings.signingPrivateKey)
            throw new HttpError(503, "PLAYBACK_UNAVAILABLE");
          return reply(200, signedCutPlayback({ playbackId: cut.playbackId, rendition: "highest.mp4",
            keyId: settings.signingKeyId, privateKey: settings.signingPrivateKey }));
        }
        if (!settings.muxAuth || !settings.serviceKey) throw new HttpError(503, "UPLOAD_UNAVAILABLE");
        async function mux(path: string, payload?: object) {
          const response = await provider(muxOrigin + path, {
            method: payload ? "POST" : "GET", cache: "no-store", redirect: "error", signal,
            headers: { Authorization: `Basic ${settings.muxAuth}`, "Content-Type": "application/json" },
            body: payload ? JSON.stringify(payload) : undefined,
          });
          if (!response.ok) throw new HttpError(502, "MUX_UNAVAILABLE");
          return record(record(await response.json()).data);
        }
        async function register(upload: string, asset?: { id: string; playback: string; duration: number }) {
          const response = await provider(`${config.url}/rest/v1/rpc/record_work_edit_upload`, {
            method: "POST", cache: "no-store", redirect: "error", signal,
            headers: { apikey: settings.serviceKey!, Authorization: `Bearer ${settings.serviceKey}`,
              "Content-Type": "application/json", "Content-Profile": "brisk_test_api" },
            body: JSON.stringify({ p_id: version, p_actor: actor!.id, p_upload: upload,
              ...(asset && { p_asset: asset.id, p_playback: asset.playback, p_duration: asset.duration }) }),
          });
          if (!response.ok || await response.json() !== true) throw new HttpError(503, "CUT_UNCONFIRMED");
        }
        if (action === "start") {
          const { name, bytes } = body;
          if (typeof name !== "string" || !name.trim() || name.length > 255 || typeof bytes !== "number"
            || !Number.isSafeInteger(bytes) || bytes < 1 || bytes > 5000000000) throw new HttpError(422, "INVALID_FILE");
          const reserved = await rpc("begin_work_edit_upload", { ...scoped, p_id: version, p_name: name, p_bytes: bytes });
          if (reserved !== true) throw new HttpError(409, "UPLOAD_ALREADY_STARTED");
          const upload = await mux("/video/v1/uploads", { cors_origin: url.origin, timeout: 1800,
            new_asset_settings: { passthrough: version, playback_policies: ["signed"], static_renditions: [{ resolution: "highest" }] } });
          if (typeof upload.id !== "string" || !muxId.test(upload.id) || typeof upload.url !== "string")
            throw new HttpError(502, "INVALID_UPLOAD");
          const address = new URL(upload.url);
          if (address.protocol !== "https:" || !uploadHosts.has(address.hostname) || address.username || address.password || address.port)
            throw new HttpError(502, "INVALID_UPLOAD");
          await register(upload.id);
          return reply(200, { url: address.href });
        }
        if (action !== "finish") throw new HttpError(422, "INVALID_ACTION");
        const state = record(await rpc("work_edit_upload_status", { ...scoped, p_id: version }));
        if (state.version !== version || typeof state.uploadId !== "string" || !muxId.test(state.uploadId))
          throw new HttpError(403, "UPLOAD_DENIED");
        if (state.ready === true) return reply(200, { ready: true });
        const upload = await mux(`/video/v1/uploads/${state.uploadId}`);
        if (upload.id !== state.uploadId || ["errored", "timed_out", "cancelled"].includes(String(upload.status)))
          throw new HttpError(422, "UPLOAD_FAILED");
        if (upload.status !== "asset_created") return reply(202, { ready: false });
        if (typeof upload.asset_id !== "string" || !muxId.test(upload.asset_id)) throw new HttpError(502, "INVALID_ASSET");
        const asset = await mux(`/video/v1/assets/${upload.asset_id}`);
        if (asset.id !== upload.asset_id || asset.passthrough !== version || asset.status === "errored")
          throw new HttpError(422, "INVALID_ASSET");
        const renditions = record(asset.static_renditions);
        const files = renditions.files;
        const highest = Array.isArray(files) ? files.map(record).find(file => file.name === "highest.mp4") : null;
        if (highest?.status === "errored" || renditions.status === "errored")
          throw new HttpError(422, "RENDITION_FAILED");
        if (asset.status !== "ready" || !highest || (highest.status !== "ready" && !(highest.status === undefined && renditions.status === "ready")))
          return reply(202, { ready: false });
        const policies = Array.isArray(asset.playback_ids) ? asset.playback_ids.map(record) : [];
        const playback = policies.find(item => item.policy === "signed");
        if (!policies.length || policies.some(item => item.policy !== "signed") || typeof playback?.id !== "string"
          || !muxId.test(playback.id) || typeof asset.duration !== "number" || !Number.isFinite(asset.duration)
          || asset.duration <= 0 || asset.duration > 86400) throw new HttpError(422, "PRIVATE_ASSET_REQUIRED");
        await register(state.uploadId, { id: upload.asset_id, playback: playback.id, duration: asset.duration });
        return reply(200, { ready: true });
      });
    } catch (error) {
      return reply(error instanceof HttpError ? error.status : 503, { code: error instanceof HttpError ? error.code : "MEDIA_UNAVAILABLE" });
    }
  };
}
