import { expect, it } from "vitest";
import { scriptVersions } from "./script";
import { insertScriptVisuals, scriptVisuals, scriptWordsVersion } from "./script-visuals";

const rows = scriptVersions[0].rows;
const frame = { rowId: rows[1].id, caption: "House lights at dusk", lines: "M1 1L3 4", silhouette: "" };
const reply = { stageReply: true, title: "", body: "Storyboard", citations: [] };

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

it("routes an older on-screen words draft to its original Words column", () => {
  const response = { ...reply, body: "Here are just the words to put on screen, in order. No voiceover.",
    visualVersionQuery: "?version=one", draft: "1. The first shot.\n2. The last shot." };
  expect(scriptWordsVersion(response)).toBe("?version=one");
  expect(scriptVisuals(response)).toEqual([]);
  expect(scriptWordsVersion({ ...response, body: "Here is a production plan." })).toBeUndefined();
  expect(scriptWordsVersion({ ...response, storyboardFrames: [frame] })).toBeUndefined();
});
