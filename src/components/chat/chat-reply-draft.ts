import type { ChatChannel, ChatMessage } from "./types";

export type ChatDraftRequest = { id: string; projectId: string; channel: ChatChannel; prompt: string };

export type ChatDraftAction = {
  label: "Draft update" | "Draft reply";
  storageKey: string;
  request?: ChatDraftRequest;
  consumeRequest?: (id: string) => void;
  generate: (prompt: string, signal: AbortSignal) => Promise<string>;
};

export function chatDraftAudience(prompt: string): ChatChannel | null {
  const request = /\b(?:draft|write|prepare|create|post|send|reply|give)\b/i.test(prompt)
    && /\b(?:update|reply|status|progress|where we(?:’|')?re up to)\b/i.test(prompt);
  if (!request) return null;
  if (/\b(?:client|customer)\b/i.test(prompt)) return "external";
  return /\b(?:team|teammates?|chat|project update|project status)\b/i.test(prompt) ? "internal" : null;
}

export function chatDraftMessages(messages: ChatMessage[], projectId: string, channel: ChatChannel, threadId?: string) {
  const scoped = messages.filter(message => (
    message.projectId === projectId && message.channel === channel && !message.deletedAt && message.body.trim()
    && (message.id === threadId || message.threadId === (threadId ?? null))
  ));
  const parent = threadId ? scoped.find(message => message.id === threadId) : undefined;
  const recent = scoped.filter(message => message !== parent)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .slice(parent ? -11 : -12);
  return (parent ? [parent, ...recent] : recent).map(message => {
    const update = message.projectUpdate;
    const body = message.body.trim();
    return (update?.kind === "event" ? `${update.title}: ${body}` : body).slice(0, 1000);
  });
}


export function chatDraftHref(projectId: string, channel: ChatChannel) {
  return `/chat?${new URLSearchParams({ project: projectId, channel })}`;
}

export class ChatDraftError extends Error {}

export async function requestChatReplyDraft(bearer: string, input: object, signal: AbortSignal): Promise<string> {
  const response = await fetch("/api/test/ask-brisk/chat-draft", {
    method: "POST", mode: "same-origin", credentials: "same-origin", cache: "no-store", redirect: "error", signal,
    headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (response.status === 401) throw new ChatDraftError("Sign in to Studio Preview, then retry.");
  if (response.status === 403) throw new ChatDraftError("Brisk needs Studio access to this project.");
  const result = await response.json().catch(() => null);
  if (result?.error?.code === "DRAFT_BUDGET_UNAVAILABLE") throw new ChatDraftError("The Preview AI budget is unavailable.");
  if (!response.ok || typeof result?.draft !== "string" || !result.draft.trim()) {
    throw new ChatDraftError("Brisk couldn’t finish the draft.");
  }
  return result.draft;
}

export type ChatReplyDraft =
  | { state: "working" | "inserted"; prompt: string }
  | { state: "failed"; prompt: string; error: string }
  | { state: "ready" | "review"; prompt: string; text: string };

export function readSavedChatDraft(key: string): { body: string; draft: ChatReplyDraft } | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!saved || typeof saved.body !== "string" || typeof saved.draft?.prompt !== "string") return null;
    const { body, draft } = saved;
    switch (draft.state) {
      case "working":
        return { body, draft: { ...draft, state: "failed", error: "Brisk paused this draft when you left." } };
      case "failed":
        return typeof draft.error === "string" ? { body, draft } : null;
      case "ready":
      case "review":
        return typeof draft.text === "string" ? { body, draft } : null;
      case "inserted":
        return { body, draft };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

export function saveChatDraft(key: string, body: string, draft: ChatReplyDraft | null) {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify({ body, draft }));
    else sessionStorage.removeItem(key);
  } catch {
    // Storage may be disabled. The composer still works while it is open.
  }
}
