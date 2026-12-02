export type MagnificClipReference = { id: number; title: string; url: string };

export type MagnificStockClip = MagnificClipReference & {
  thumbnail?: string;
  preview?: string;
  duration?: string;
};

export type ScriptStockResults = {
  rowId: string;
  rowNumber: number;
  clips: MagnificStockClip[];
};

export function magnificUrl(value: unknown, media = false) {
  if (typeof value !== "string" || value.length > 2048) return;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return;
    const host = url.hostname;
    if (media ? host === "cdnpk.net" || host.endsWith(".cdnpk.net")
      : ["magnific.com", "www.magnific.com", "freepik.com", "www.freepik.com"].includes(host)) {
      return url.href;
    }
  } catch {
    return;
  }
}

export function asksForStockFootage(prompt: unknown): boolean {
  return typeof prompt === "string" && /\bstock (?:footage|videos?|clips?)\b/i.test(prompt)
    && /\b(?:find|search|source|show|suggest|recommend|look for)\b/i.test(prompt);
}

export function readScriptStockResults(value: unknown): ScriptStockResults | undefined {
  const result = value as Partial<ScriptStockResults> | null;
  if (!result || typeof result.rowId !== "string" || typeof result.rowNumber !== "number"
    || !Number.isSafeInteger(result.rowNumber) || result.rowNumber < 1 || !Array.isArray(result.clips)) return;
  const clips = result.clips.slice(0, 3).flatMap(clip => {
    const url = magnificUrl(clip?.url);
    if (!url || !Number.isSafeInteger(clip?.id) || clip.id < 1 || typeof clip.title !== "string" || !clip.title.trim()) return [];
    return [{ id: clip.id, title: clip.title, url,
      thumbnail: magnificUrl(clip.thumbnail, true), preview: magnificUrl(clip.preview, true),
      duration: typeof clip.duration === "string" ? clip.duration : undefined }];
  });
  if (clips.length) return { rowId: result.rowId, rowNumber: result.rowNumber, clips };
}
