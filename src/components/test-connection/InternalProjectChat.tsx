"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Textarea } from "../../../Brisk DS/src/app/components/Textarea";
import { TestSessionError } from "@/backend/test-session";
import type { ConnectedProject } from "@/backend/connected-test-workflow";
import type { InternalProjectChatMessage } from "@/backend/connected-test-workflow";
import { BriefAssistantPanel } from "./BriefAssistantPanel";

type Attempt = { requestId: string; body: string };
const readError = "Messages could not be loaded. Check your access and refresh.";
const refreshInterval = 15_000;

type ChatPanelProps = {
  read: () => Promise<InternalProjectChatMessage[]>;
  send: (requestId: string, body: string) => Promise<void>;
  disabled: boolean;
  synthetic?: boolean;
  external?: boolean;
  autoRefresh?: boolean;
};

type PreviewChatProps = Pick<ChatPanelProps, "disabled"> & {
  project: ConnectedProject;
  read: (project: ConnectedProject) => Promise<InternalProjectChatMessage[]>;
  send: (project: ConnectedProject, requestId: string, body: string) => Promise<void>;
};

// The original connected workspace passes a project with each request.
export function InternalProjectChat(props: ChatPanelProps | PreviewChatProps) {
  if ("project" in props) {
    return <ProjectChatPanel disabled={props.disabled} synthetic
      read={() => props.read(props.project)} send={(requestId, body) => props.send(props.project, requestId, body)} />;
  }
  return <ProjectChatPanel {...props} />;
}

function ProjectChatPanel({ read, send, disabled, synthetic = false, external = false, autoRefresh = false }: ChatPanelProps) {
  const [messages, setMessages] = useState<InternalProjectChatMessage[] | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<Attempt | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const readGeneration = useRef(0);
  const blocked = disabled || busy;
  const text = draft.trim();
  const valid = Boolean(text) && new TextEncoder().encode(text).length <= 4000;

  useEffect(() => {
    if (!autoRefresh || disabled) return;
    let active = true;
    let reading = false;

    async function sync() {
      if (reading || running.current || document.visibilityState === "hidden") return;
      reading = true;
      const generation = readGeneration.current;
      try {
        const latest = await read();
        if (active && generation === readGeneration.current) {
          setMessages(latest);
          setStatus(current => current === readError ? "" : current);
        }
      } catch {
        if (active && generation === readGeneration.current) {
          setMessages(null);
          setStatus(readError);
        }
      } finally {
        reading = false;
      }
    }

    void sync();
    const timer = window.setInterval(sync, refreshInterval);
    window.addEventListener("focus", sync);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", sync);
    };
  }, [autoRefresh, disabled, read]);

  async function refresh() {
    if (disabled || running.current) return;
    running.current = true;
    readGeneration.current++;
    setBusy(true);
    setMessages(null);
    setStatus("Loading messages.");
    try {
      setMessages(await read());
      setStatus("");
    } catch {
      setStatus(readError);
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
    readGeneration.current++;
    setBusy(true);
    setStatus("Sending message.");
    try {
      await send(attempt.requestId, attempt.body);
      setPending(null);
      setDraft("");
      setMessages(null);
      setStatus("Message sent. Refresh to see the latest conversation.");
      if (external) {
        try {
          setMessages(await read());
          setStatus("Message sent.");
        } catch {
          setMessages(null);
        }
      }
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

  const title = external ? "Project Chat" : "Studio project chat";
  const description = external ? "Shared with the Studio and clients on this project."
    : synthetic ? "Visible to Studio Admin and Staff in this test workspace. Use synthetic messages here."
    : "Visible to Studio Admin and Staff.";
  return <BriefAssistantPanel label={title} title={title} description={description}>
    <Button size="S" variant="secondary" disabled={blocked} onClick={() => void refresh()}>Refresh messages</Button>
    {!disabled && messages?.length === 0 ? <p className="paragraph-s">No messages yet.</p> : null}
    {!disabled && messages?.length ? <ul aria-label="Recent messages">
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
