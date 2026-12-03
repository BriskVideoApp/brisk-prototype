import { parse } from "next/dist/compiled/node-html-parser/index.js";
import { record } from "./ask-brisk-draft";
import { studioConnectionReady, type TestConnectionConfig } from "./connected-test-workflow";
import { createScopedBearerSessionPort, HttpError, readTestJsonBody } from "./http-test-api";
import { readPublicWebsite } from "./public-website";
import { withTestRequestDeadline } from "./test-request-deadline";
import { scriptMediaHref } from "@/data/script-visuals";

const pageTypes = ["text/html", "application/xhtml+xml"];
const imageTypes = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"];
const pageLimit = 3 * 1024 * 1024;
const imageLimit = 512 * 1024;

function cleanTitle(value: string | undefined) {
  return value?.replace(/[\s\u0000-\u001f]+/gu, " ").trim().slice(0, 160) || undefined;
}

function relativeLink(value: unknown, base: URL) {
  if (typeof value !== "string" || !value.trim() || !URL.canParse(value, base)) return;
  return scriptMediaHref(new URL(value, base).href);
}

export function scriptLinkMetadata(html: string, base: URL, includeVideo = false) {
  const page = parse(html, { lowerCaseTagName: true });
  if (page.querySelector('input[type="password"]')) return null;
  const meta = (name: string) => (page.querySelector(`meta[property="${name}"]`)
    ?? page.querySelector(`meta[name="${name}"]`))?.getAttribute("content");
  const title = cleanTitle(meta("og:title") || meta("twitter:title") || page.querySelector("title")?.text);
  const image = relativeLink(meta("og:image:secure_url") || meta("og:image") || meta("twitter:image"), base);
  if (!includeVideo) return { title, image };
  const ogVideo = relativeLink(meta("og:video:secure_url") || meta("og:video:url") || meta("og:video") || meta("twitter:player:stream"), base);
  for (const script of page.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const root = JSON.parse(script.rawText);
      const graph = record(root)?.["@graph"];
      const entries: unknown[] = Array.isArray(root) ? root : Array.isArray(graph) ? graph : [root];
      const video = entries.map(record).find(entry => entry?.["@type"] === "VideoObject");
      if (!video) continue;
      const thumbnail = Array.isArray(video.thumbnailUrl) ? video.thumbnailUrl[0] : video.thumbnailUrl;
      return {
        title: title ?? cleanTitle(typeof video.name === "string" ? video.name : undefined),
        image: image ?? relativeLink(thumbnail, base),
        video: relativeLink(video.contentUrl, base) ?? ogVideo,
      };
    } catch {
      // Try the next declaration or use the page metadata.
    }
  }
  return { title, image, video: ogVideo };
}

export async function readLinkedPage(href: string, signal: AbortSignal, read = readPublicWebsite) {
  const url = new URL(href);
  url.hash = "";
  const allowedTypes = [...pageTypes, ...imageTypes];
  return read(url, signal, pageLimit, type => allowedTypes.includes(type), allowedTypes.join(", "));
}

function posterData(body: Buffer, type: string) {
  return imageTypes.includes(type) && body.length > 0 && body.length <= imageLimit
    ? `data:${type};base64,${body.toString("base64")}` : undefined;
}

export async function readScriptLinkPreview(href: string, signal: AbortSignal, read = readPublicWebsite) {
  const page = await readLinkedPage(href, signal, read);
  if (imageTypes.includes(page.type)) {
    const image = posterData(page.body, page.type);
    return image ? { image } : null;
  }

  const metadata = scriptLinkMetadata(page.body.toString("utf8"), page.url);
  if (!metadata) return null;
  let image: string | undefined;
  if (metadata.image) {
    try {
      const poster = await read(new URL(metadata.image), signal, imageLimit, type => imageTypes.includes(type), imageTypes.join(", "));
      image = posterData(poster.body, poster.type);
    } catch {
      // The title remains useful when the publisher's image is unavailable.
    }
  }
  return metadata.title || image ? { title: metadata.title, image } : null;
}

export function createScriptLinkPreviewApi(config: TestConnectionConfig, options: {
  enabled: boolean;
  read?: typeof readScriptLinkPreview;
  makePort?: typeof createScopedBearerSessionPort;
}) {
  const headers = { "Cache-Control": "private, no-store" };
  return async (request: Request) => {
    try {
      const origin = new URL(request.url).origin;
      if (!options.enabled || !studioConnectionReady(config, origin)) throw new HttpError(503, "UNAVAILABLE");
      if ((request.headers.has("origin") && request.headers.get("origin") !== origin)
        || request.headers.get("sec-fetch-site") === "cross-site") throw new HttpError(403, "ORIGIN_DENIED");
      const token = /^Bearer ([\w.~-]{1,8192})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
      if (!token) throw new HttpError(401, "AUTH_REQUIRED");
      const { workspaceId, projectId, url } = await readTestJsonBody(request, 32 * 1024);
      const href = scriptMediaHref(url);
      if (typeof workspaceId !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(workspaceId)
        || typeof projectId !== "string" || !/^[\w-]{1,240}$/.test(projectId) || !href) {
        throw new HttpError(422, "INVALID_CONTEXT");
      }
      return await withTestRequestDeadline(async deadline => {
        const signal = AbortSignal.any([request.signal, deadline]);
        const port = (options.makePort ?? createScopedBearerSessionPort)(
          config.url!, config.publishableKey!, token, name => name === "read_work_script",
        );
        if (!await port.getUser()) throw new HttpError(401, "AUTH_REQUIRED");
        const script = await port.rpc("read_work_script", { p_studio: workspaceId, p_project: projectId }, signal);
        if (script.error || !Number.isInteger(record(script.data)?.revision)) throw new HttpError(403, "ACCESS_DENIED");
        const previewSignal = AbortSignal.any([signal, AbortSignal.timeout(7_000)]);
        const preview = await (options.read ?? readScriptLinkPreview)(href, previewSignal).catch(() => null);
        return Response.json({ preview }, { headers });
      });
    } catch (error) {
      return Response.json({ error: error instanceof HttpError ? error.code : "PREVIEW_UNAVAILABLE" },
        { status: error instanceof HttpError ? error.status : 502, headers });
    }
  };
}
