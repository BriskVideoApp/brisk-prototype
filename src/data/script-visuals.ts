import type { BriskAiResponse, StoryboardSketch } from "./brisk-ai";
import type { ScriptMediaItem, ScriptRow, ScriptTextMark } from "./script";
import { getReferenceEmbedUrl } from "./reference-embed";
import { updateScriptRowText } from "./script-text-marks";
import { magnificClipId, magnificUrl, type MagnificClipReference } from "./stock-footage";

export type ScriptVisual = { rowId?: string; rowNumber?: number; caption: string; sketch?: StoryboardSketch };
export type ScriptVisualEdit = { rowId: string; before: string; description: string };

export function scriptMediaHref(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const text = value.trim();
  const address = /^[^\s/:?#]+\.[^\s/:?#]+(?::\d+)?(?:[/?#]|$)/u.test(text) ? `https://${text}` : text;
  if (!URL.canParse(address)) return;
  const url = new URL(address);
  if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url.href;
}

export function attachScriptLink(rows: ScriptRow[], rowId: string, href: string): ScriptRow[] | null {
  const row = rows.find(item => item.id === rowId && !item.deletedMeta);
  const url = scriptMediaHref(href);
  if (!row || !url) return null;
  if (row.media.some(item => item.sourceUrl === url || item.stockClip?.url === url)) return rows;
  return rows.map(item => item === row ? { ...item, media: [...item.media, {
    id: `link:${url}`, type: "link", label: new URL(url).hostname.replace(/^www\./, ""),
    sourceUrl: url, tone: "purple", meta: "Reference link",
  }] } : item);
}

export type ScriptLinkPreview = { title?: string; image?: string };

export function scriptVisualLinkUrls(media: ScriptMediaItem[], description: string, marks?: ScriptTextMark[]) {
  const textLinks = (description.match(/(?:https?:\/\/|\bwww\.)[^\s<>"']+/giu) ?? []).map(link => {
    const withoutPunctuation = link.replace(/[.,;!?]+$/u, "");
    return withoutPunctuation.replace(/[)\]]+$/u, end => {
      const prefix = withoutPunctuation.slice(0, -end.length);
      let parentheses = prefix.split("(").length - prefix.split(")").length;
      let brackets = prefix.split("[").length - prefix.split("]").length;
      return [...end].filter(char => char === ")" ? parentheses-- > 0 : brackets-- > 0).join("");
    });
  });
  const markedLinks = (marks ?? []).flatMap(mark => mark.type === "link" ? [mark.href] : []);
  const links = [...media.map(item => item.sourceUrl), ...markedLinks, ...textLinks].flatMap(value => {
    const href = scriptMediaHref(value);
    return href ? [href] : [];
  });
  return [...new Set(links)];
}

export function scriptLinkEmbed(href: string) {
  const embed = getReferenceEmbedUrl(href);
  return /^https:\/\/(?:www\.youtube\.com\/embed\/[\w-]{11}|player\.vimeo\.com\/video\/\d+|www\.loom\.com\/embed\/[a-f\d]{32})$/u.test(embed) ? embed : undefined;
}

export function scriptMagnificClips(media: ScriptMediaItem[], description: string, marks?: ScriptTextMark[]) {
  const clips = new Map<number, { clip: MagnificClipReference; lookupUrl?: string }>();
  for (const { stockClip } of media) {
    if (!stockClip) continue;
    const lookupUrl = magnificClipId(stockClip.url) === stockClip.id ? stockClip.url : undefined;
    clips.set(stockClip.id, { clip: stockClip, lookupUrl });
  }

  // A pasted clip may be a saved link tag, plain text, or both.
  for (const address of scriptVisualLinkUrls(media, description, marks)) {
    const id = magnificClipId(address);
    const url = magnificUrl(address);
    if (!id || !url || clips.has(id)) continue;
    clips.set(id, { clip: { id, url, title: "Magnific clip" }, lookupUrl: url });
  }
  return [...clips.values()];
}

export function readStoryboardSketch(value: unknown): StoryboardSketch | null {
  if (!value || typeof value !== "object") return null;
  const { rowId, caption, silhouette, lines } = value as Partial<StoryboardSketch>;
  const path = /^(?:[Mm][MmLlHhVvQqTtCcSsAaZz0-9.,+\s-]*)?$/u;
  if (typeof caption !== "string" || !caption.trim() || caption.length > 96
    || typeof silhouette !== "string" || silhouette.length > 1200 || !path.test(silhouette)
    || typeof lines !== "string" || lines.length > 1200 || !path.test(lines)
    || !(silhouette.trim() || lines.trim())) return null;
  return { ...(typeof rowId === "string" && rowId ? { rowId } : {}), caption: caption.trim(), silhouette, lines };
}

export function changeScriptSketch(rows: ScriptRow[], rowId: string, index: number, original: StoryboardSketch,
  replacement: StoryboardSketch | null): ScriptRow[] | null {
  const row = rows.find(item => item.id === rowId && !item.deletedMeta);
  const sketches = row?.sketches;
  const current = sketches?.[index];
  if (!current || !sketches || current.caption !== original.caption || current.silhouette !== original.silhouette
    || current.lines !== original.lines || current.rowId !== original.rowId) return null;
  const next = [...sketches];
  if (replacement) next[index] = { ...replacement, rowId };
  else next.splice(index, 1);
  return rows.map(item => item === row ? { ...item, sketches: next } : item);
}

export function attachMagnificClip(rows: ScriptRow[], rowId: string, clip: MagnificClipReference): ScriptRow[] | null {
  const row = rows.find(item => item.id === rowId && !item.deletedMeta);
  const url = magnificUrl(clip.url);
  if (!row || !url || !Number.isSafeInteger(clip.id) || clip.id < 1 || !clip.title.trim()) return null;
  if (row.media.some(item => item.stockClip?.id === clip.id)) return rows;
  return rows.map(item => item === row ? {
    ...item,
    media: [...item.media, { id: `magnific-${clip.id}`, type: "stock", label: clip.title, meta: "Magnific reference", tone: "lime",
      stockClip: { id: clip.id, title: clip.title, url,
        preview: magnificUrl(clip.preview, true), thumbnail: magnificUrl(clip.thumbnail, "thumbnail") } }],
  } : item);
}

export function scriptWordsVersion(response: BriskAiResponse) {
  if (response.replaceVisuals) return;
  if (response.scriptVersionQuery) return response.scriptVersionQuery;
  // Earlier replies stored on-screen copy against the visual version.
  if (response.visualVersionQuery && response.draft && !response.storyboardFrames?.length
    && /\b(?:here (?:are|is)|here[’']s) (?:just )?(?:the |your )?(?:on[- ]screen (?:words|text|copy)|(?:words|text|copy) (?:to (?:put|show|display) )?on[- ]screen)\b/i.test(response.body)) {
    return response.visualVersionQuery;
  }
}

export function scriptVisuals(response: BriskAiResponse, editedDraft = response.draft): ScriptVisual[] {
  if (!response.stageReply || scriptWordsVersion(response)) return [];
  if (response.storyboardFrames?.length) {
    return response.storyboardFrames.map(sketch => ({ rowId: sketch.rowId, caption: sketch.caption, sketch }));
  }
  // Written plans can use explicit row labels or the older numbered format.
  const draft = response.draft ?? "";
  const line = /^[ \t]*(?:(?:\d+[.)][ \t]+)?rows?[ \t]+(\d+)(?:[ \t]*[–—-][ \t]*(\d+))?|(\d+))[ \t]*(?:[|:]|[.)][ \t]+|[–—-])[ \t]*/gim;
  const text = editedDraft ?? "";
  const matches = Array.from(text.matchAll(line));
  if (!response.replaceVisuals && !matches.length && text !== draft && text.trim()) {
    const original = scriptVisuals(response);
    const captions = original.length === 1 ? [text.trim()] : text.split(/\n+/).map(value => value.trim()).filter(Boolean);
    return captions.length === original.length ? original.map((visual, index) => ({ ...visual, caption: captions[index] })) : [];
  }
  if (!response.replaceVisuals && !matches.some(match => match[1])
    && !/\b(?:visuals?|imagery|storyboard|shots?)\b/i.test(response.body + "\n" + draft)) return [];

  const visuals: ScriptVisual[] = [];
  for (const [index, match] of matches.entries()) {
    const [header, labelledRow, lastRow, numberedRow] = match;
    const block = text.slice(match.index + header.length, matches[index + 1]?.index).trim();
    const caption = labelledRow && !response.replaceVisuals ? block.split(/\r?\n[ \t]*\r?\n/, 1)[0] : block;
    if (!caption && !response.replaceVisuals) continue;
    const rowNumber = Number(labelledRow ?? numberedRow);
    const endNumber = lastRow === undefined ? rowNumber : Number(lastRow);
    const rowId = response.scriptRowIds?.[rowNumber - 1];
    if (!Number.isSafeInteger(rowNumber) || !Number.isSafeInteger(endNumber) || rowNumber < 1 || endNumber < rowNumber
      || (response.scriptRowIds && endNumber > response.scriptRowIds.length)
      || (response.replaceVisuals && (!rowId || endNumber !== rowNumber))) return [];
    visuals.push({ rowId, rowNumber, caption });
  }
  return visuals;
}

export function scriptVisualEdits(response: BriskAiResponse, draft = response.draft): ScriptVisualEdit[] {
  if (!response.replaceVisuals || !response.scriptDescriptions) return [];
  const previous = new Map(response.scriptDescriptions.map(({ id, visuals }) => [id, visuals]));
  const edits = scriptVisuals(response, draft);
  const replacements = new Map<string, ScriptVisualEdit>();
  for (const { rowId, caption } of edits) {
    if (!rowId || replacements.has(rowId)) return [];
    const before = previous.get(rowId);
    if (before === undefined) return [];
    replacements.set(rowId, { rowId, before, description: caption });
  }
  return [...replacements.values()];
}

export function replaceScriptVisualDescriptions(rows: ScriptRow[], edits: ScriptVisualEdit[]): ScriptRow[] | null {
  const current = new Map(rows.filter(row => !row.deletedMeta).map(row => [row.id, row.visuals]));
  const replacements = new Map<string, string>();
  for (const { rowId, before, description } of edits) {
    if (replacements.has(rowId) || current.get(rowId) !== before) return null;
    replacements.set(rowId, description);
  }
  return rows.map(row => {
    const description = replacements.get(row.id);
    return description === undefined ? row : updateScriptRowText(row, "visuals", description);
  });
}

export function insertScriptVisuals(rows: ScriptRow[], visuals: ScriptVisual[]): ScriptRow[] | null {
  const visible = rows.filter(row => !row.deletedMeta);
  const additions = new Map<string, ScriptVisual[]>();
  for (const [index, visual] of visuals.entries()) {
    const row = visual.rowId ? visible.find(item => item.id === visual.rowId)
      : visual.rowNumber ? visible[visual.rowNumber - 1]
      : visible.length === 1 ? visible[0] : visible.length === visuals.length ? visible[index] : undefined;
    if (!row || !visual.caption.trim()) return null;
    additions.set(row.id, [...(additions.get(row.id) ?? []), visual]);
  }
  return rows.map(row => {
    const items = additions.get(row.id);
    if (!items) return row;
    const captions = [...new Set(items.map(item => item.caption))].filter(caption => !row.visuals.split("\n").includes(caption));
    const sketches = [...(row.sketches ?? [])];
    for (const { sketch } of items) {
      if (sketch && !sketches.some(item => item.lines === sketch.lines && item.silhouette === sketch.silhouette)) sketches.push(sketch);
    }
    return { ...row, visuals: [row.visuals, ...captions].filter(Boolean).join("\n"), sketches };
  });
}
