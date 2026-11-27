import type { InternalCutDraft } from "./internal-cut-review";
import { TestSessionError } from "./test-session";

type ReviewCommand = "read_internal_project_chat" | "send_internal_project_message" | "read_internal_cut_review" | "add_internal_cut_note";
type ReviewRpc = (command: ReviewCommand, parameters: Record<string, string | number>) => Promise<Record<string, unknown>>;

export type InternalProjectChatMessage = { id: string; author: string; body: string; createdAt: string };

export function reviewRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Studio review response.");
  return value as Record<string, unknown>;
}

export function reviewId(value: unknown): string {
  if (typeof value !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)) {
    throw new Error("Invalid Studio review identifier.");
  }
  return value;
}

function validBody(value: unknown): value is string {
  return typeof value === "string" && Boolean(value.trim()) && !value.includes("\u0000")
    && new TextEncoder().encode(value).length <= 4000;
}

function author(value: unknown): string {
  if (typeof value !== "string" || value.length > 320) throw new Error("Invalid Studio review author.");
  return value;
}

function validTime(value: unknown, durationMs: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= durationMs;
}

export function studioCutActions(rpc: ReviewRpc, projectId: string, cutId: string, durationMs: number) {
  const scope = { p_project_id: projectId, p_cut_id: cutId };
  function checkScope(receipt: Record<string, unknown>) {
    if (receipt.project_id !== projectId || receipt.cut_id !== cutId) throw new Error("Invalid cut response.");
  }
  return {
    async read() {
      const result = await rpc("read_internal_cut_review", scope);
      checkScope(result);
      if (!Array.isArray(result.notes) || result.notes.length > 50) throw new Error("Invalid review notes.");
      return result.notes.map((value: unknown) => {
        const note = reviewRecord(value);
        if (!validBody(note.body) || !validTime(note.time_ms, durationMs)) throw new Error("Invalid review note.");
        return { id: reviewId(note.id), author: author(note.author), body: note.body, timeMs: note.time_ms };
      });
    },
    async save(draft: InternalCutDraft) {
      const body = draft.body.trim();
      if (!validBody(body) || !validTime(draft.timeMs, durationMs)) throw new TestSessionError("22023");
      const result = await rpc("add_internal_cut_note", { ...scope, p_request_id: reviewId(draft.requestId),
        p_body: body, p_time_ms: draft.timeMs });
      checkScope(result);
      reviewId(result.note_id);
    },
  };
}

export function studioChatActions(rpc: ReviewRpc, projectId: string) {
  const scope = { p_project_id: projectId };
  function checkScope(receipt: Record<string, unknown>) {
    if (receipt.project_id !== projectId) throw new Error("Invalid chat response.");
  }
  return {
    async read() {
      const result = await rpc("read_internal_project_chat", scope);
      checkScope(result);
      if (!Array.isArray(result.messages) || result.messages.length > 50) throw new Error("Invalid chat messages.");
      return result.messages.map((value: unknown) => {
        const message = reviewRecord(value);
        if (!validBody(message.body) || typeof message.created_at !== "string" || !Number.isFinite(Date.parse(message.created_at))) {
          throw new Error("Invalid chat message.");
        }
        return { id: reviewId(message.id), author: author(message.author), body: message.body, createdAt: message.created_at };
      });
    },
    async send(requestId: string, body: string) {
      const text = body.trim();
      if (!validBody(text)) throw new TestSessionError("22023");
      const result = await rpc("send_internal_project_message", { ...scope, p_request_id: reviewId(requestId), p_body: text });
      checkScope(result);
      reviewId(result.message_id);
    },
  };
}
