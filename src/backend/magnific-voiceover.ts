import { createHmac, timingSafeEqual } from "node:crypto";
import { magnificVoices, maxVoiceoverCharacters, type MagnificVoice } from "@/data/magnific-voiceover";
import { record } from "./ask-brisk-draft";
import { studioReader } from "./ask-brisk-studio";
import { studioConnectionReady, type TestConnectionConfig } from "./connected-test-workflow";
import { createScopedBearerSessionPort, HttpError, readTestJsonBody } from "./http-test-api";
import { hasMagnificKey } from "./magnific-stock";
import { withTestRequestDeadline } from "./test-request-deadline";

const endpoint = "https://api.magnific.com/v1/ai/voiceover/elevenlabs-turbo-v2-5";
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const maxAudioBytes = 4_000_000;
const headers = { "Cache-Control": "private, no-store" };

function signature(stamp: string, key: string, actor: string, workspace: string, project: string) {
  return createHmac("sha256", key).update(JSON.stringify(["brisk-voiceover", stamp, actor, workspace, project])).digest("base64url");
}

export function createVoiceoverApi(config: TestConnectionConfig, options: {
  enabled: boolean; getKey: () => string; fetcher?: typeof fetch; makePort?: typeof createScopedBearerSessionPort;
}) {
  const send = options.fetcher ?? fetch;
  return async (request: Request) => {
    try {
      const origin = new URL(request.url).origin;
      if (!options.enabled || !studioConnectionReady(config, origin)) throw new HttpError(503, "UNAVAILABLE");
      if (request.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED");
      if ((request.headers.has("origin") && request.headers.get("origin") !== origin)
        || request.headers.get("sec-fetch-site") === "cross-site") throw new HttpError(403, "ORIGIN_DENIED");
      const token = /^Bearer ([\w.~-]{1,8192})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
      if (!token) throw new HttpError(401, "AUTH_REQUIRED");
      const input = await readTestJsonBody(request, 32 * 1024);
      const { workspaceId, projectId } = input;
      if (typeof workspaceId !== "string" || !uuid.test(workspaceId) || typeof projectId !== "string"
        || !/^[\w-]{1,240}$/.test(projectId)) throw new HttpError(422, "INVALID_CONTEXT");
      const port = (options.makePort ?? createScopedBearerSessionPort)(config.url!, config.publishableKey!, token,
        name => name === "read_session_access" || name === "read_work_script");
      return await withTestRequestDeadline(async deadline => {
        const signal = AbortSignal.any([request.signal, deadline]);
        const user = await port.getUser();
        if (!user) throw new HttpError(401, "AUTH_REQUIRED");
        const read = await studioReader(port, user.id, workspaceId, signal);
        const script = await read("read_work_script", { p_studio: workspaceId, p_project: projectId });
        if (!Number.isInteger(script?.revision)) {
          throw new HttpError(403, "ACCESS_DENIED");
        }
        const key = options.getKey().trim();
        if (!hasMagnificKey(key)) throw new HttpError(503, "MAGNIFIC_KEY_REQUIRED");
        const api = async (suffix: string, body?: object) => {
          const reply = await send(endpoint + suffix, { method: body ? "POST" : "GET", signal, cache: "no-store", redirect: "error",
            headers: { "x-magnific-api-key": key, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
          if (!reply.ok || reply.redirected) throw new HttpError(502, "MAGNIFIC_UNAVAILABLE");
          const data = record(record(await readTestJsonBody(reply, 32768))?.data);
          if (!data) throw new HttpError(502, "MAGNIFIC_UNAVAILABLE");
          return data;
        };
        if (input.action === "generate") {
          const text = typeof input.text === "string" ? input.text.trim() : "";
          if (!text || text.length > maxVoiceoverCharacters || typeof input.voice !== "string" || !Object.hasOwn(magnificVoices, input.voice)) {
            throw new HttpError(422, "INVALID_NARRATION");
          }
          signal.throwIfAborted();
          const task = await api("", { text, voice_id: magnificVoices[input.voice as MagnificVoice].id });
          if (typeof task.task_id !== "string" || !uuid.test(task.task_id)) throw new HttpError(502, "MAGNIFIC_UNAVAILABLE");
          const stamp = `${task.task_id}.${Date.now() + 86400000}`;
          return Response.json({ taskId: task.task_id, ticket: `${stamp}.${signature(stamp, key, user.id, workspaceId, projectId)}` }, { status: 202, headers });
        }
        const ticket = typeof input.ticket === "string" && /^([\da-f-]{36})\.(\d{13})\.([\w-]{43})$/i.exec(input.ticket);
        if (input.action !== "status" || !ticket || !uuid.test(ticket[1]) || Number(ticket[2]) <= Date.now()
          || !timingSafeEqual(Buffer.from(ticket[3]), Buffer.from(signature(`${ticket[1]}.${ticket[2]}`, key, user.id, workspaceId, projectId)))) {
          throw new HttpError(403, "INVALID_VOICEOVER_TICKET");
        }
        const task = await api("/" + ticket[1]);
        if (task.status === "FAILED" || task.status === "ERROR" || task.status === "CANCELLED" || task.status === "CANCELED") throw new HttpError(422, "GENERATION_FAILED");
        if (task.status !== "COMPLETED") return Response.json({ pending: true }, { status: 202, headers });
        const link = Array.isArray(task.generated) && typeof task.generated[0] === "string" ? task.generated[0] : "";
        const url = URL.canParse(link) ? new URL(link) : null;
        if (!url || url.protocol !== "https:" || url.username || url.password || url.port
          || !["ai-statics.freepik.com", "ai-statics.magnific.com"].includes(url.hostname) && !url.hostname.endsWith(".cdnpk.net")) {
          throw new HttpError(502, "VOICEOVER_AUDIO_UNAVAILABLE");
        }
        const audio = await send(url.href, { signal, cache: "no-store", redirect: "error", credentials: "omit" });
        if (!audio.ok || audio.redirected || !audio.body || Number(audio.headers.get("content-length")) > maxAudioBytes
          || !/^(audio\/(?:mpeg|mp3)|application\/octet-stream)(?:;|$)/i.test(audio.headers.get("content-type") ?? "")) {
          throw new HttpError(502, "VOICEOVER_AUDIO_UNAVAILABLE");
        }
        const stream = audio.body.getReader();
        const chunks: Uint8Array[] = [];
        let bytes = 0;
        try {
          for (;;) {
            const { value, done } = await stream.read();
            if (done) break;
            bytes += value.length;
            if (bytes > maxAudioBytes) throw new HttpError(422, "VOICEOVER_TOO_LARGE");
            chunks.push(value);
          }
        } finally {
          await stream.cancel().catch(() => {});
        }
        if (!bytes) throw new HttpError(502, "VOICEOVER_AUDIO_UNAVAILABLE");
        return new Response(Buffer.concat(chunks), { headers: { ...headers, "Content-Type": "audio/mpeg", "X-Content-Type-Options": "nosniff" } });
      });
    } catch (error) {
      return Response.json({ error: error instanceof HttpError ? error.code : "VOICEOVER_UNAVAILABLE" },
        { status: error instanceof HttpError ? error.status : 503, headers });
    }
  };
}
