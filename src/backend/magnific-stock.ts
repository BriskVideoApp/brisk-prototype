import { magnificClipId, magnificUrl, type MagnificStockClip } from "@/data/stock-footage";
import { record } from "./ask-brisk-draft";
import { studioConnectionReady, type TestConnectionConfig } from "./connected-test-workflow";
import { createScopedBearerSessionPort, HttpError, readTestJsonBody } from "./http-test-api";
import { withTestRequestDeadline } from "./test-request-deadline";
import { readLinkedPage, scriptLinkMetadata } from "./script-link-preview";

export function hasMagnificKey(key?: string) {
  return typeof key === "string" && /^[\x21-\x7e]{1,512}$/.test(key.trim());
}

function videoId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function mediaUrl(items: unknown, file: RegExp, kind: true | "thumbnail" = true) {
  if (!Array.isArray(items)) return;
  for (const item of items) {
    const url = magnificUrl(record(item)?.url, kind);
    if (url && file.test(new URL(url).pathname)) return url;
  }
}

function clipFrom(value: unknown, exactLink = false): MagnificStockClip | null {
  const clip = record(value);
  const url = magnificUrl(clip?.url);
  const title = clip?.name ?? clip?.title;
  if (!clip || !videoId(clip.id) || !url || typeof title !== "string" || !title.trim()
    || (!exactLink && (clip.is_ai_generated === true || (clip.item_subtype && clip.item_subtype !== "footage")))
    || clip.active === false || clip.active === 0) return null;
  return {
    id: clip.id, url, title: title.trim().slice(0, 160),
    thumbnail: mediaUrl(clip.thumbnails, /\.(?:jpe?g|webp|png)$/i, "thumbnail"),
    preview: mediaUrl(clip.previews, /\.(?:mp4|webm)$/i),
    duration: typeof clip.duration === "string" && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(clip.duration) ? clip.duration : undefined,
  };
}

async function readMagnificVideo(path: string, key: string, signal: AbortSignal, fetcher: typeof fetch) {
  const result = await fetcher(new URL(path, "https://api.magnific.com").href, {
    headers: { "x-magnific-api-key": key, Accept: "application/json", "Accept-Language": "en-AU" },
    cache: "no-store", redirect: "error", credentials: "omit", signal,
  });
  if (!result.ok || result.redirected) throw new Error("Magnific footage unavailable");
  return record(await readTestJsonBody(result, 512 * 1024))?.data;
}

export async function readMagnificStockClip(id: number, key: string, signal: AbortSignal, fetcher = fetch, exactLink = false) {
  if (!videoId(id)) return null;
  const detail = clipFrom(await readMagnificVideo(`/v1/videos/${id}`, key, signal, fetcher), exactLink);
  return detail?.id === id ? detail : null;
}

async function readMagnificLinkedClip(id: number, href: string, key: string, signal: AbortSignal, fetcher = fetch) {
  const detailSignal = AbortSignal.any([signal, AbortSignal.timeout(6000)]);
  const detail = await readMagnificStockClip(id, key, detailSignal, fetcher, true).catch(() => null);
  if (detail?.preview) return detail;
  signal.throwIfAborted();

  // Search can expose a public preview when the detail lookup omits it.
  const slug = new URL(href).pathname.split("/").filter(Boolean).at(-1) ?? "";
  const term = slug.slice(0, slug.lastIndexOf("_")).replaceAll("-", " ").slice(0, 120) || String(id);
  const params = new URLSearchParams({ term, "filters[ids]": String(id) });
  const searchSignal = AbortSignal.any([signal, AbortSignal.timeout(5000)]);
  const data = await readMagnificVideo(`/v1/videos?${params}`, key, searchSignal, fetcher).catch(() => null);
  signal.throwIfAborted();
  const listed = Array.isArray(data) ? clipFrom(data.find(item => record(item)?.id === id), true) : null;
  if (!detail || !listed) return detail ?? listed;
  return { ...detail, preview: listed.preview, thumbnail: detail.thumbnail ?? listed.thumbnail };
}

async function publicMagnificPreview(id: number, href: string, signal: AbortSignal, readPage = readLinkedPage) {
  const url = new URL(href);
  url.search = "";
  url.hash = "";
  const page = await readPage(url.href, AbortSignal.any([signal, AbortSignal.timeout(5000)]));
  if (magnificClipId(page.url.href) !== id || !["text/html", "application/xhtml+xml"].includes(page.type)) return null;
  const metadata = scriptLinkMetadata(page.body.toString("utf8"), page.url, true);
  const video = metadata && "video" in metadata ? magnificUrl(metadata.video, true) : undefined;
  const preview = video && /\.(?:mp4|webm)$/iu.test(new URL(video).pathname) ? video : undefined;
  const thumbnail = magnificUrl(metadata?.image, "thumbnail");
  return preview || thumbnail ? { id, url: href, title: metadata?.title ?? "Magnific clip", preview, thumbnail } : null;
}

export async function searchMagnificStock(term: string, key: string, signal: AbortSignal, fetcher = fetch, previousClipIds: number[] = []) {
  const searchSignal = AbortSignal.any([signal, AbortSignal.timeout(7000)]);
  const params = new URLSearchParams({ term, order: "relevance", "filters[category]": "footage" });
  const data = await readMagnificVideo(`/v1/videos?${params}`, key, searchSignal, fetcher);
  if (!Array.isArray(data)) throw new Error("Unexpected Magnific response");
  const candidates = new Map<number, unknown>();
  for (const value of data) {
    const candidate = record(value);
    if (candidate && videoId(candidate.id) && candidate.is_ai_generated !== true && !previousClipIds.includes(candidate.id)) {
      candidates.set(candidate.id, value);
    }
    if (candidates.size === 3) break;
  }
  const clips = await Promise.all([...candidates].map(async ([id, value]) => {
    const listed = clipFrom(value);
    if (listed?.preview) return listed;
    try {
      return await readMagnificStockClip(id, key, searchSignal, fetcher);
    } catch {
      return listed;
    }
  }));
  signal.throwIfAborted();
  return clips.filter(clip => clip !== null);
}

export function createStockPreviewApi(config: TestConnectionConfig, options: {
  enabled: boolean;
  getKey: () => string;
  fetcher?: typeof fetch;
  readPage?: typeof readLinkedPage;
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
      const { workspaceId, projectId, clipId, clipUrl } = await readTestJsonBody(request, 4096);
      const linking = clipUrl !== undefined;
      const link = magnificUrl(clipUrl);
      const id = linking ? magnificClipId(link) : clipId;
      if (typeof workspaceId !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(workspaceId)
        || typeof projectId !== "string" || !/^[\w-]{1,240}$/.test(projectId) || (linking && clipId !== undefined) || !videoId(id)) {
        throw new HttpError(422, "INVALID_CONTEXT");
      }
      const port = (options.makePort ?? createScopedBearerSessionPort)(config.url!, config.publishableKey!, token, name => name === "read_work_script");
      return await withTestRequestDeadline(async deadline => {
        const signal = AbortSignal.any([request.signal, deadline]);
        if (!await port.getUser()) throw new HttpError(401, "AUTH_REQUIRED");
        // This read checks active Studio staff membership and access to the exact project.
        const script = await port.rpc("read_work_script", { p_studio: workspaceId, p_project: projectId }, signal);
        if (script.error || !Number.isInteger(record(script.data)?.revision)) throw new HttpError(403, "ACCESS_DENIED");
        const key = options.getKey().trim();
        const configured = hasMagnificKey(key);
        if (!configured && !link) throw new HttpError(503, "MAGNIFIC_KEY_REQUIRED");
        signal.throwIfAborted();
        let clip = configured ? (link ? await readMagnificLinkedClip(id, link, key, signal, options.fetcher)
          : await readMagnificStockClip(id, key, signal, options.fetcher)) : null;
        if (link && !clip?.preview) {
          const publicPreview = await publicMagnificPreview(id, link, signal, options.readPage).catch(() => null);
          if (publicPreview) clip = clip ? {
            ...clip, preview: publicPreview.preview, thumbnail: clip.thumbnail ?? publicPreview.thumbnail,
          } : publicPreview;
        }
        signal.throwIfAborted();
        if (!clip || (!linking && !clip.preview)) throw new HttpError(404, "PREVIEW_UNAVAILABLE");
        return Response.json(linking ? { clip } : { preview: clip.preview, thumbnail: clip.thumbnail }, { headers });
      });
    } catch (error) {
      return Response.json({ error: error instanceof HttpError ? error.code : "PREVIEW_UNAVAILABLE" },
        { status: error instanceof HttpError ? error.status : 502, headers });
    }
  };
}
