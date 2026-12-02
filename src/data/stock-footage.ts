export type MagnificPreviewTarget = { clipId: number } | { clipUrl: string };

export type MagnificClipReference = { id: number; title: string; url: string; thumbnail?: string; preview?: string };

export type MagnificStockClip = MagnificClipReference & {
  duration?: string;
};

export type ScriptStockResults = {
  rowId: string;
  rowNumber: number;
  query?: string;
  clips: MagnificStockClip[];
};

export function magnificUrl(value: unknown, media: boolean | "thumbnail" = false) {
  if (typeof value !== "string" || value.length > 2048) return;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return;
    const host = url.hostname;
    if (media ? host === "cdnpk.net" || host.endsWith(".cdnpk.net") || (media === "thumbnail" && host === "img.freepik.com")
      : ["magnific.com", "www.magnific.com", "freepik.com", "www.freepik.com"].includes(host)) {
      return url.href;
    }
  } catch {
    return;
  }
}

export function magnificClipId(value: unknown): number | undefined {
  const href = magnificUrl(value);
  if (!href) return;
  const match = /\/(?:free-video|premium-video)\/[^/]+_(\d+)\/?$/i.exec(new URL(href).pathname);
  if (!match) return;
  const id = Number(match[1]);
  if (Number.isSafeInteger(id) && id > 0) return id;
}

export function readMagnificClipReference(value: unknown): MagnificClipReference | null {
  if (!value || typeof value !== "object") return null;
  const clip = value as Partial<MagnificClipReference>;
  const url = magnificUrl(clip.url);
  if (!url || typeof clip.id !== "number" || !Number.isSafeInteger(clip.id) || clip.id < 1
    || typeof clip.title !== "string" || !clip.title.trim()) return null;
  return { id: clip.id, title: clip.title.trim().slice(0, 160), url,
    thumbnail: magnificUrl(clip.thumbnail, "thumbnail"), preview: magnificUrl(clip.preview, true) };
}

export function asksForStockFootage(prompt: unknown): boolean {
  return typeof prompt === "string" && /\b(?:magnific|stock (?:footage|videos?|clips?))\b/i.test(prompt)
    && /\b(?:find|search|source|show|suggest|recommend|look for)\b/i.test(prompt);
}

export function isStockSearchFollowUp(prompt: string) {
  if (/\b(?:rewrite|revise|rephrase|draft|script|narration|dialogue|voice[ -]?over|brief|storyboard|words? column|visuals? column|clean up)\b/i.test(prompt)) return false;
  if (/^(?:thanks|thank you|great|perfect|okay|ok|got it)[.!\s]*$/i.test(prompt)) return false;
  // Short shot descriptions and comparative feedback often omit "footage".
  return /\b(?:find|search|show|look|try|something|more|less|another|instead|different|without|only|prefer|like|footage|clips?|shots?|wider|closer)\b/i.test(prompt)
    || !/\?$|^(?:what|when|where|who|why|how|tell me)\b/i.test(prompt) && prompt.split(/\s+/).length <= 12;
}

export function readScriptStockResults(value: unknown): ScriptStockResults | undefined {
  const result = value as Partial<ScriptStockResults> | null;
  if (!result || typeof result.rowId !== "string" || typeof result.rowNumber !== "number"
    || !Number.isSafeInteger(result.rowNumber) || result.rowNumber < 1 || !Array.isArray(result.clips)) return;
  const clips = result.clips.slice(0, 3).flatMap(clip => {
    const reference = readMagnificClipReference(clip);
    return reference ? [{ ...reference, duration: typeof clip.duration === "string" ? clip.duration : undefined }] : [];
  });
  const query = typeof result.query === "string" && result.query.length <= 120 ? result.query : undefined;
  return { rowId: result.rowId, rowNumber: result.rowNumber, query, clips };
}
