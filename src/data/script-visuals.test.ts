import { expect, it } from "vitest";
import { scriptVersions, type ScriptRow } from "./script";
import { linkScriptText, toggleBoldTextMark, updateScriptRowText } from "./script-text-marks";
import { attachMagnificClip, attachScriptLink, changeScriptSketch, insertScriptVisuals, replaceScriptVisualDescriptions, scriptLinkEmbed, scriptMagnificClips, scriptVisualEdits, scriptVisualLinkUrls, scriptVisuals, scriptWordsVersion } from "./script-visuals";

const rows = scriptVersions[0].rows;
const frame = { rowId: rows[1].id, caption: "House lights at dusk", lines: "M1 1L3 4", silhouette: "" };
const reply = { stageReply: true, title: "", body: "Storyboard", citations: [] };

it("adds a safe web link to just the requested row and keeps an existing link on a repeat add", () => {
  const row = rows[1];
  const href = "https://example.test/reference";
  const linked = attachScriptLink(rows, row.id, href)!;
  expect(linked[0]).toBe(rows[0]);
  expect(linked[1].media.at(-1)).toMatchObject({ type: "link", sourceUrl: href, label: "example.test" });
  expect(attachScriptLink(linked, row.id, href)).toBe(linked);
  expect(attachScriptLink(rows, row.id, "javascript:alert(1)")).toBeNull();
});

it("recovers one Magnific preview from existing linked or pasted URLs", () => {
  const url = "https://www.magnific.com/free-video/friends-playing-video-games-together_5914566#fromView=subhome";
  const description = `Play this reference (${url}). Also see https://example.test/video.`;
  const linked = attachScriptLink(rows, rows[0].id, url)!;
  const clips = scriptMagnificClips(linked[0].media.filter(item => item.sourceUrl === url), description);
  expect(clips).toEqual([{ clip: { id: 5914566, url, title: "Magnific clip" }, lookupUrl: url }]);
  expect(scriptMagnificClips([], description)).toEqual(clips);
  expect(scriptMagnificClips([], "https://www.magnific.com/videos")).toEqual([]);
});

it("preserves long web addresses and accepts copied domains without a scheme", () => {
  const row = rows[1];
  const path = "/story?ref=" + "x".repeat(3000) + "#details";
  const href = "https://example.test" + path;
  const linked = attachScriptLink(rows, row.id, " example.test" + path + " ");
  expect(linked?.[1].media.at(-1)?.sourceUrl).toBe(href);
  expect(attachScriptLink(rows, row.id, "https://user:password@example.test")).toBeNull();
  expect(attachScriptLink(rows, row.id, "/projects/example.test")).toBeNull();
});

it("keeps Visuals formatting separate from Words and moves it with a text edit", () => {
  const selection = { start: 2, end: 6 };
  const href = "https://example.test/room";
  const linked = linkScriptText(undefined, selection, href);
  const row: ScriptRow = {
    ...rows[0], words: "Read the words", visuals: "A room at dawn",
    textMarks: [{ type: "bold", start: 0, end: 4 }],
    visualTextMarks: toggleBoldTextMark(linked, selection),
  };
  const edited = replaceScriptVisualDescriptions([row], [
    { rowId: row.id, before: row.visuals, description: "Cut to A room at dawn" },
  ]);
  expect(edited?.[0].words).toBe(row.words);
  expect(edited?.[0].textMarks).toEqual(row.textMarks);
  expect(edited?.[0].visualTextMarks).toEqual([
    { type: "link", href, start: 9, end: 13 },
    { type: "bold", start: 9, end: 13 },
  ]);
  expect(toggleBoldTextMark(row.visualTextMarks, selection)).toEqual(linked);
  expect(updateScriptRowText(row, "visuals", "").visualTextMarks).toEqual([]);
});

it("replaces or removes one pictured sketch while preserving row text, media and other sketches", () => {
  const second = { ...frame, caption: "The crowd", lines: "M3 3L12 12" };
  const first = { ...rows[1], sketches: [frame, second] };
  const script = [rows[0], first];
  const replacement = { ...frame, rowId: "wrong-row", caption: "Outside at night", lines: "M8 8L16 16" };
  const changed = changeScriptSketch(script, first.id, 0, frame, replacement)!;
  expect(changed).toEqual([rows[0], { ...first, sketches: [{ ...replacement, rowId: first.id }, second] }]);
  expect(changeScriptSketch(changed, first.id, 0, frame, null)).toBeNull();
  expect(changeScriptSketch(script, first.id, 0, frame, null)).toEqual([rows[0], { ...first, sketches: [second] }]);
});

it("saves one stock reference on its Script row without changing the words or descriptions", () => {
  const clip = { id: 70000, title: "People reading at a table", url: "https://www.magnific.com/free-video/reading_70000",
    preview: "https://v4.cdnpk.net/video-preview.mp4" };
  const row = rows[1];
  const updated = attachMagnificClip(rows, row.id, clip)!;
  expect(updated[0]).toBe(rows[0]);
  expect(updated[1]).toMatchObject({ words: row.words, visuals: row.visuals, media: [...row.media, {
    type: "stock", stockClip: { id: clip.id, title: clip.title, url: clip.url, preview: clip.preview },
  }] });
  expect(attachMagnificClip(updated, row.id, clip)).toBe(updated);
  expect(attachMagnificClip(rows, "missing-row", clip)).toBeNull();
  expect(attachMagnificClip(rows, row.id, { ...clip, url: "https://magnific.com.example.test/clip" })).toBeNull();
  const external = attachMagnificClip(rows, row.id, { ...clip, preview: "https://example.test/video.mp4" });
  expect(external?.[1].media.at(-1)?.stockClip?.preview).toBeUndefined();
});

it("places sketches by row identity after reordering, preserving words and manual notes", () => {
  const visuals = scriptVisuals({ ...reply, storyboardFrames: [frame] });
  const reordered = [...rows].reverse();
  const changed = insertScriptVisuals(reordered, visuals)!;
  expect(changed.map(row => row.words)).toEqual(reordered.map(row => row.words));
  expect(changed.find(row => row.id === frame.rowId)).toMatchObject({ visuals: [rows[1].visuals, frame.caption].filter(Boolean).join("\n"), sketches: [frame] });
  expect(insertScriptVisuals(changed, visuals)).toEqual(changed);
  expect(insertScriptVisuals(rows.slice(2), visuals)).toBeNull();
});

it("inserts legacy numbered visual passes without classifying spoken scripts as visual notes", () => {
  const response = { ...reply, draft: "V1 VISUAL PASS\n01 | A portrait.\n02 | A window." };
  const visuals = scriptVisuals(response);
  expect(scriptVisuals(response, "01 | Updated.\nA second sentence.\n02 | Another image.").map(item => item.caption)).toEqual(["Updated.\nA second sentence.", "Another image."]);
  expect(scriptVisuals(response, "Sunrise.\nSunset.").map(({ rowNumber, caption }) => [rowNumber, caption])).toEqual([[1, "Sunrise."], [2, "Sunset."]]);
  expect(visuals.map(item => item.caption)).toEqual(["A portrait.", "A window."]);
  expect(insertScriptVisuals(rows, visuals)?.[1].visuals).toContain("A window.");
  expect(scriptVisuals({ ...response, scriptVersionQuery: "?version=one" })).toEqual([]);
});

it("inserts a grouped visual plan using its row labels and keeps the overall guidance in chat", () => {
  const current = rows.slice(0, 4);
  const response = {
    ...reply,
    body: "Here’s a simple approach.",
    draft: "1. Row 1 — An induction folder.\n2. Rows 2–3 — A staff and funding checklist.\n3. Row 4 — A grid of seats.\n\nKeep the graphics square.",
    scriptRowIds: current.map(row => row.id),
  };
  const visuals = scriptVisuals(response);
  expect(visuals.map(({ rowNumber, caption }) => [rowNumber, caption])).toEqual([
    [1, "An induction folder."], [2, "A staff and funding checklist."], [4, "A grid of seats."],
  ]);
  const reordered = [...current].reverse();
  const inserted = insertScriptVisuals(reordered, visuals)!;
  expect(inserted[0].visuals).toContain("A grid of seats.");
  expect(inserted[1]).toBe(current[2]);
  expect(inserted.map(row => row.words)).toEqual(reordered.map(row => row.words));
  expect(scriptVisuals({ ...response, draft: "1. Book filming.\n2. Hire an editor." })).toEqual([]);
  expect(scriptVisuals({ ...response, scriptVersionQuery: "?version=one" })).toEqual([]);
  expect(scriptVisuals({ ...response, draft: "Rows 4–2: A checklist." })).toEqual([]);
  expect(scriptVisuals({ ...response, draft: "Rows 3–5: A checklist." })).toEqual([]);
});

it("routes an older on-screen words draft to its original Words column", () => {
  const response = { ...reply, body: "Here are just the words to put on screen, in order. No voiceover.",
    visualVersionQuery: "?version=one", draft: "1. The first shot.\n2. The last shot." };
  expect(scriptWordsVersion(response)).toBe("?version=one");
  expect(scriptVisuals(response)).toEqual([]);
  expect(scriptWordsVersion({ ...response, body: "Here is a production plan." })).toBeUndefined();
  expect(scriptWordsVersion({ ...response, storyboardFrames: [frame] })).toBeUndefined();
});

const duplicateDescriptions = [
  { ...rows[0], visuals: "Opening image.\nOpening image again." },
  { ...rows[1], visuals: "Opening image again.", sketches: [frame] },
  ...rows.slice(2),
];
const cleanupReply = { ...reply, replaceVisuals: true, body: "Here is the proposed cleanup.",
  draft: "1: Opening image.\n2:", scriptVersionQuery: "?version=one",
  scriptRowIds: duplicateDescriptions.map(row => row.id), scriptDescriptions: duplicateDescriptions };

it("replaces reviewed descriptions by row identity and can clear one without removing artwork", () => {
  const edits = scriptVisualEdits(cleanupReply);
  expect(edits).toHaveLength(2);
  const reordered = [...duplicateDescriptions].reverse();
  const updated = replaceScriptVisualDescriptions(reordered, edits)!;
  expect(updated.map(row => row.words)).toEqual(reordered.map(row => row.words));
  expect(updated.at(-1)).toEqual({ ...duplicateDescriptions[0], visuals: "Opening image." });
  expect(updated.at(-2)).toEqual({ ...duplicateDescriptions[1], visuals: "" });
  expect(updated[0]).toBe(reordered[0]);
  expect(scriptWordsVersion(cleanupReply)).toBeUndefined();
});

it("rejects stale, deleted, duplicate or unknown visual edit targets", () => {
  const edits = scriptVisualEdits(cleanupReply, "1: Shorter opening.\n2: Closing image.");
  expect(edits[0].description).toBe("Shorter opening.");
  expect(scriptVisualEdits(cleanupReply, "1: New description.\n1: Another description.")).toEqual([]);
  expect(scriptVisualEdits(cleanupReply, "99: Unknown row.")).toEqual([]);
  expect(replaceScriptVisualDescriptions(duplicateDescriptions.slice(0, 1), edits)).toBeNull();
  const changed = [duplicateDescriptions[0], { ...duplicateDescriptions[1], visuals: "A teammate’s change." }];
  expect(replaceScriptVisualDescriptions(changed, edits)).toBeNull();
});

it("detects saved, formatted and pasted links and keeps useful URL punctuation", () => {
  const source = "https://example.org/Room_(film)";
  const items = attachScriptLink(rows, rows[0].id, source)![0].media.filter(item => item.sourceUrl === source);
  const marks = [{ type: "link" as const, start: 0, end: 3, href: "https://youtu.be/c4tjyWswYFg" }];
  expect(scriptVisualLinkUrls(items, `See (${source}). Or www.example.org/guide.`, marks)).toEqual([
    source, marks[0].href, "https://www.example.org/guide",
  ]);
  expect(scriptLinkEmbed(marks[0].href)).toBe("https://www.youtube.com/embed/c4tjyWswYFg");
  expect(scriptLinkEmbed("https://vimeo.com/1234567")).toBe("https://player.vimeo.com/video/1234567");
  expect(scriptLinkEmbed("https://www.youtube.com/watch?v=abcdefghijk%3Fautoplay%3D1")).toBeUndefined();
  expect(scriptLinkEmbed("https://youtu.be.example.org/c4tjyWswYFg")).toBeUndefined();
});
