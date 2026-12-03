import { studioConnectionReady, type TestConnectionConfig } from "./connected-test-workflow";
import { createScopedBearerSessionPort, HttpError, readTestJsonBody } from "./http-test-api";
import { signedCutPlayback } from "./internal-cut-playback-api";
import { withTestRequestDeadline } from "./test-request-deadline";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const linkToken = /^[a-f0-9]{64}$/;
const manageCommand = "manage_edit_review_link";
type Settings = {
  enabled: boolean;
  serviceKey?: string;
  signingKeyId?: string;
  signingPrivateKey?: string;
};

function record(data: unknown): Record<string, unknown> {
  return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : {};
}

export function editReviewLinkHandler(config: TestConnectionConfig, settings: Settings,
  makePort = createScopedBearerSessionPort, fetcher: typeof fetch = fetch) {
  return async (request: Request) => {
    const reply = (status: number, data: object) => Response.json(data, { status, headers: {
      "Cache-Control": "private, no-store", "Vary": "Authorization, Origin",
    } });
    try {
      const url = new URL(request.url);
      const { serviceKey, signingKeyId, signingPrivateKey } = settings;
      if (!settings.enabled || !serviceKey || !signingKeyId || !signingPrivateKey || !studioConnectionReady(config, url.origin))
        throw new HttpError(503, "LINK_UNAVAILABLE");
      if (request.headers.get("origin") !== url.origin || request.headers.get("sec-fetch-site") === "cross-site" || url.search)
        throw new HttpError(403, "ORIGIN_DENIED");
      const data = record(await readTestJsonBody(request, 12000));
      return await withTestRequestDeadline(async deadline => {
        const signal = AbortSignal.any([deadline, request.signal]);
        const { action } = data;
        if (action === "status" || action === "create" || action === "revoke") {
          const auth = /^Bearer ([A-Za-z0-9._~-]{1,8192})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
          if (!auth) throw new HttpError(401, "AUTH_REQUIRED");
          const { studio, project, version } = data;
          if (typeof studio !== "string" || !uuid.test(studio) || typeof project !== "string" || !/^[\w-]{1,200}$/.test(project)
            || typeof version !== "string" || !uuid.test(version)) throw new HttpError(422, "INVALID_CUT");
          const port = makePort(config.url!, config.publishableKey!, auth, name => name === manageCommand);
          const result = await port.rpc(manageCommand, { p_studio: studio, p_project: project, p_version: version, p_action: action }, signal);
          if (result.error) throw new HttpError(result.error.code === "42501" ? 403 : 503, "LINK_UNAVAILABLE");
          const token = result.data;
          if (token !== null && (typeof token !== "string" || !linkToken.test(token))) throw new HttpError(503, "LINK_UNAVAILABLE");
          return reply(200, { token });
        }

        const token = data.token;
        if ((action !== "read" && action !== "comment") || typeof token !== "string" || !linkToken.test(token))
          throw new HttpError(404, "LINK_UNAVAILABLE");

        const args: Record<string, unknown> = { p_token: token };
        if (action === "comment") {
          const name = typeof data.name === "string" ? data.name.trim() : "";
          const body = typeof data.body === "string" ? data.body.trim() : "";
          const { id, seconds } = data;
          if (!name || name.length > 80 || /[\u0000-\u001F\u007F]/.test(name) || !body || Buffer.byteLength(body) > 4000
            || typeof id !== "string" || !uuid.test(id)
            || (seconds !== undefined && (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0)))
            throw new HttpError(422, "INVALID_COMMENT");
          Object.assign(args, { p_name: name, p_body: body, p_note: id, p_seconds: seconds ?? null });
        }

        const command = action === "read" ? "read_edit_review_link" : "add_edit_review_link_comment";
        const response = await fetcher(`${config.url}/rest/v1/rpc/${command}`, {
          method: "POST", redirect: "error", cache: "no-store", signal,
          headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`,
            "Content-Type": "application/json", "Content-Profile": "brisk_test_api" },
          body: JSON.stringify(args),
        });
        const result = record(await response.json());
        if (!response.ok) {
          const status = result.code === "42501" ? 404 : result.code === "22023" ? 422
            : result.code === "PT429" ? 429 : result.code === "PT409" ? 409 : 503;
          throw new HttpError(status, "REVIEW_UNAVAILABLE");
        }
        if (!Array.isArray(result.comments)) throw new HttpError(503, "REVIEW_UNAVAILABLE");
        if (action === "comment") return reply(200, { comments: result.comments });
        if (typeof result.playbackId !== "string" || typeof result.title !== "string" || typeof result.number !== "number"
          || typeof result.duration !== "number") throw new HttpError(503, "REVIEW_UNAVAILABLE");
        const playback = signedCutPlayback({ playbackId: result.playbackId, rendition: "highest.mp4",
          keyId: signingKeyId, privateKey: signingPrivateKey });
        return reply(200, { title: result.title, number: result.number, duration: result.duration, comments: result.comments, ...playback });
      });
    } catch (error) {
      return reply(error instanceof HttpError ? error.status : 503, { code: error instanceof HttpError ? error.code : "REVIEW_UNAVAILABLE" });
    }
  };
}
