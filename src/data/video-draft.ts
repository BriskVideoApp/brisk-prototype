import { maxVoiceoverCharacters } from "./magnific-voiceover";

export const videoDraftPrompt = "Create a video draft from this Brief with opening footage and a voiceover.";
export const maxVideoDraftRows = 24;

export function requestsVideoDraft(prompt: string) {
  const request = prompt.trim().replace(/^(?:please\s+|(?:can|could|would) you\s+)+/iu, "");
  if (/^(?:make|create|prepare|build|draft)\b.{0,90}\b(?:video draft|production draft)\b/iu.test(request)) return true;
  return /^(?:turn|make|create|prepare|build|draft|write|produce)\b/iu.test(request)
    && /\b(?:brief|script|draft)\b/iu.test(request)
    && /\b(?:footage|stock|opening clips|visuals)\b/iu.test(request)
    && /\b(?:voice[ -]?over|narration)\b/iu.test(request);
}

type DraftPlan = {
  rows: { words: string; visuals: string }[];
  stockSearches: { row: number; query: string }[];
  voiceover: "brief" | "male" | "female" | "skip";
};

export function readVideoDraftPlan(value: unknown): DraftPlan | null {
  if (!value || typeof value !== "object") return null;
  const { rows, stockSearches, voiceover } = value as Partial<DraftPlan>;
  if (!Array.isArray(rows) || !rows.length || rows.length > maxVideoDraftRows || !Array.isArray(stockSearches) || stockSearches.length > 2
    || (voiceover !== "brief" && voiceover !== "male" && voiceover !== "female" && voiceover !== "skip")) return null;
  if (!rows.every(row => row && typeof row.words === "string" && row.words.length <= 600
    && typeof row.visuals === "string" && row.visuals.length <= 400)) return null;
  const preparedRows = rows.map(({ words, visuals }) => ({ words: words.trim(), visuals: visuals.trim() }));
  const words = preparedRows.map(row => row.words).filter(Boolean).join("\n\n");
  if (!words || words.length > maxVoiceoverCharacters) return null;

  const seen = new Set<number>();
  for (const search of stockSearches) {
    if (!search || !Number.isInteger(search.row) || search.row < 1 || search.row > rows.length || seen.has(search.row)
      || typeof search.query !== "string" || !search.query.trim() || search.query.length > 120
      || /(?:https?:|@|[\n\r])/iu.test(search.query)) return null;
    seen.add(search.row);
  }
  return { rows: preparedRows, stockSearches: stockSearches.map(({ row, query }) => ({ row, query: query.trim() })), voiceover };
}
