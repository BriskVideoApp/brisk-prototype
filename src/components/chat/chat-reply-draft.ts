import type { ChatChannel, ChatMessage } from "./types";

export type ChatDraftRequest = { id: string; projectId: string; channel: ChatChannel; prompt: string };

export type ChatDraftAction = {
  label: "Draft update" | "Draft reply";
  request?: ChatDraftRequest;
  consumeRequest?: (id: string) => void;
  generate: (prompt: string, signal: AbortSignal) => Promise<string>;
};

export function chatDraftAudience(prompt: string): ChatChannel | null {
  const request = /\b(?:draft|write|prepare|post|send|reply|give)\b/i.test(prompt)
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
  return (parent ? [parent, ...recent] : recent).map(message => message.body.trim().slice(0, 1000));
}
