"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Textarea } from "../../../Brisk DS/src/app/components/Textarea";
import { TestSessionError } from "@/backend/test-session";
import type { ConnectedProject, ConnectedWorkflow, InternalProjectChatMessage } from "@/backend/connected-test-workflow";
import { BriefAssistantPanel } from "./BriefAssistantPanel";

type Attempt = { requestId: string; body: string };

export function InternalProjectChat({ project, read, send, disabled }: {
  project: ConnectedProject;
  read: NonNullable<ConnectedWorkflow["readInternalChat"]>;
  send: NonNullable<ConnectedWorkflow["sendInternalChat"]>;
  disabled: boolean;
}) {
  const [messages, setMessages] = useState<InternalProjectChatMessage[] | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<Attempt | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const blocked = disabled || busy;
  const text = draft.trim();
  const valid = Boolean(text) && new TextEncoder().encode(text).length <= 4000;

  async function refresh() {
    if (disabled || running.current) return;
    running.current = true;
    setBusy(true);
    setMessages(null);
    setStatus("Loading messages.");
    try {
      setMessages(await read(project));
      setStatus("");
    } catch {
      setStatus("Messages could not be loaded. Check your access and refresh.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || running.current || (!pending && !valid)) return;
    const attempt = pending ?? { requestId: crypto.randomUUID(), body: text };
    running.current = true;
    setBusy(true);
    setStatus("Sending message.");
    try {
      await send(project, attempt.requestId, attempt.body);
      setPending(null);
      setDraft("");
      setMessages(null);
      setStatus("Message sent. Refresh to see the latest conversation.");
    } catch (error) {
      setMessages(null);
      const rejected = error instanceof TestSessionError && ["22023", "PT409"].includes(error.code);
      setPending(rejected ? null : attempt);
      setStatus(rejected ? "Message was rejected. Review your text before sending."
        : "Send could not be confirmed. Retry the original message to avoid sending twice.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return <BriefAssistantPanel label="Studio project chat" title="Studio project chat"
    description="Visible to Studio Admin and Staff in this test workspace. Use synthetic messages here.">
    <Button size="S" variant="secondary" disabled={blocked} onClick={() => void refresh()}>Refresh messages</Button>
    {!disabled && messages?.length === 0 ? <p className="paragraph-s">No messages yet.</p> : null}
    {!disabled && messages?.length ? <ul aria-label="Recent Studio messages">
      {messages.map(message => <li key={message.id}>
        <p className="label-s-semibold">{message.author} · <time dateTime={message.createdAt}>
          {new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short" }).format(new Date(message.createdAt))}
        </time></p>
        <p className="paragraph-s whitespace-pre-wrap break-words">{message.body}</p>
      </li>)}
    </ul> : null}
    <form onSubmit={event => void submit(event)}>
      <Textarea label="Message to Studio" value={draft} maxLength={4000} disabled={blocked || Boolean(pending)}
        onChange={event => setDraft(event.target.value)} />
      <Button type="submit" size="S" disabled={blocked || (!pending && !valid)}>{pending ? "Retry original message" : "Send message"}</Button>
    </form>
    {status ? <p className="paragraph-s" role="status">{status}</p> : null}
  </BriefAssistantPanel>;
}
