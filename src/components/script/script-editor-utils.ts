import type { ScriptRow } from "@/data/script";

export const scriptSurfaceId = "mock-project-script";

export const emptyScriptRowId = "script-empty-row";

export const emptyScriptPlaceholderRow: ScriptRow = {
  id: emptyScriptRowId,
  words: "",
  visuals: "",
  durationSeconds: 0,
  elementType: "action",
  media: [],
};

export type ScriptRowUniversalAnchor = {
  surfaceType: "script";
  surfaceId: string;
  anchorType: "row";
  anchorRef: string;
};

export function getRowNumber(rowId: string, rows: ScriptRow[]) {
  const visibleIndex = rows.filter((row) => !row.deletedMeta).findIndex((row) => row.id === rowId);
  return visibleIndex === -1 ? "00" : String(visibleIndex + 1).padStart(2, "0");
}

export function getRowLabel(rowId: string, rows: ScriptRow[]) {
  return `Row ${getRowNumber(rowId, rows)}`;
}

export function resizeTextAreaToContent(node: HTMLTextAreaElement | null) {
  if (!node) {
    return;
  }

  node.style.height = "auto";
  node.style.height = `${node.scrollHeight}px`;
}
