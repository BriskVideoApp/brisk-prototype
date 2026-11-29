import type { TodayTimeEntry } from "@/components/today/types";

import { workFor } from "../studio-work";

export function studioDay(timeZone: string, at = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    at,
  );
}
export function readStudioSchedule(workspaceId: string): TodayTimeEntry[] {
  const shared = workFor(workspaceId);
  if (shared) return shared.rows("schedule");
  const raw = localStorage.getItem("brisk-studio-schedule:" + workspaceId);
  if (!raw) return [];
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error("The saved To Do schedule could not be read.");
  return rows.filter(
    (row) =>
      row && typeof row.id === "string" && typeof row.projectId === "string" && typeof row.date === "string",
  );
}
export function saveStudioEntry(workspaceId: string, entry: TodayTimeEntry) {
  const shared = workFor(workspaceId);
  if (shared) {
    shared.set("schedule", entry.id, entry);
    window.dispatchEvent(new Event("brisk:studio-schedule"));
    return;
  }
  const rows = readStudioSchedule(workspaceId).filter((row) => row.id !== entry.id);
  localStorage.setItem("brisk-studio-schedule:" + workspaceId, JSON.stringify([...rows, entry]));
  window.dispatchEvent(new Event("brisk:studio-schedule"));
}
export function removeStudioEntry(workspaceId: string, id: string) {
  const shared = workFor(workspaceId);
  if (shared) {
    shared.set("schedule", id, null);
    window.dispatchEvent(new Event("brisk:studio-schedule"));
    return;
  }
  const rows = readStudioSchedule(workspaceId).filter((row) => row.id !== id);
  localStorage.setItem("brisk-studio-schedule:" + workspaceId, JSON.stringify(rows));
  window.dispatchEvent(new Event("brisk:studio-schedule"));
}
