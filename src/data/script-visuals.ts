import type { BriskAiResponse, StoryboardSketch } from "./brisk-ai";
import type { ScriptRow } from "./script";

export type ScriptVisual = { rowId?: string; rowNumber?: number; caption: string; sketch?: StoryboardSketch };

export function scriptWordsVersion(response: BriskAiResponse) {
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
  // Older visual passes used numbered lines instead of frame records.
  const draft = response.draft ?? "";
  if (!/\b(?:visuals?|imagery|storyboard|shots?)\b/i.test(response.body + "\n" + draft)) return [];
  const visuals: ScriptVisual[] = [];
  const line = /^[ \t]*(?:row[ \t]+)?(\d+)[ \t]*(?:[|:]|[.)][ \t]+|[–—-])[ \t]*/gim;
  const text = editedDraft ?? "";
  const matches = Array.from(text.matchAll(line));
  if (!matches.length && text !== draft && text.trim()) {
    const original = scriptVisuals(response);
    const captions = original.length === 1 ? [text.trim()] : text.split(/\n+/).map(value => value.trim()).filter(Boolean);
    return captions.length === original.length ? original.map((visual, index) => ({ ...visual, caption: captions[index] })) : [];
  }
  for (const [index, match] of matches.entries()) {
    const caption = text.slice(match.index + match[0].length, matches[index + 1]?.index).trim();
    if (!caption) continue;
    const rowNumber = Number(match[1]);
    if (rowNumber < 1) return [];
    visuals.push({ rowId: response.scriptRowIds?.[rowNumber - 1], rowNumber, caption });
  }
  return visuals;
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
