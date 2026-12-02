import { magnificUrl, type MagnificStockClip } from "@/data/stock-footage";
import { record } from "./ask-brisk-draft";
import { readTestJsonBody } from "./http-test-api";

export function hasMagnificKey(key?: string) {
  return typeof key === "string" && /^[\x21-\x7e]{1,512}$/.test(key.trim());
}

function videoId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function mediaUrl(items: unknown, file: RegExp) {
  if (!Array.isArray(items)) return;
  for (const item of items) {
    const url = magnificUrl(record(item)?.url, true);
    if (url && file.test(new URL(url).pathname)) return url;
  }
}

function clipFrom(value: unknown): MagnificStockClip | null {
  const clip = record(value);
  const url = magnificUrl(clip?.url);
  const title = clip?.name ?? clip?.title;
  if (!clip || !videoId(clip.id) || !url || typeof title !== "string" || !title.trim()
    || clip.is_ai_generated === true || (clip.item_subtype && clip.item_subtype !== "footage")
    || clip.active === false || clip.active === 0) return null;
  return {
    id: clip.id, url, title: title.trim().slice(0, 160),
    thumbnail: mediaUrl(clip.thumbnails, /\.(?:jpe?g|webp|png)$/i),
    preview: mediaUrl(clip.previews, /\.(?:mp4|webm)$/i),
    duration: typeof clip.duration === "string" && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(clip.duration) ? clip.duration : undefined,
  };
}

export async function searchMagnificStock(term: string, key: string, signal: AbortSignal, fetcher = fetch) {
  const searchSignal = AbortSignal.any([signal, AbortSignal.timeout(7000)]);
  const read = async (path: string, params?: URLSearchParams) => {
    const url = new URL(path, "https://api.magnific.com");
    if (params) url.search = params.toString();
    const result = await fetcher(url.href, {
      headers: { "x-magnific-api-key": key, Accept: "application/json", "Accept-Language": "en-AU" },
      cache: "no-store", redirect: "error", credentials: "omit", signal: searchSignal,
    });
    if (!result.ok || result.redirected) throw new Error("Magnific search unavailable");
    return record(await readTestJsonBody(result, 512 * 1024))?.data;
  };

  const data = await read("/v1/videos", new URLSearchParams({ term, order: "relevance", "filters[category]": "footage" }));
  if (!Array.isArray(data)) throw new Error("Unexpected Magnific response");
  const candidates = new Map<number, unknown>();
  for (const value of data) {
    const candidate = record(value);
    if (candidate && videoId(candidate.id) && candidate.is_ai_generated !== true) candidates.set(candidate.id, value);
    if (candidates.size === 3) break;
  }
  const clips = await Promise.all([...candidates].map(async ([id, value]) => {
    const listed = clipFrom(value);
    if (listed?.preview) return listed;
    try {
      const detail = clipFrom(await read(`/v1/videos/${id}`));
      return detail?.id === id ? detail : null;
    } catch {
      return listed;
    }
  }));
  signal.throwIfAborted();
  return clips.filter(clip => clip !== null);
}
