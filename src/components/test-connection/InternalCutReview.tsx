"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Textarea } from "../../../Brisk DS/src/app/components/Textarea";
import { TestSessionError } from "@/backend/test-session";
import { internalCut, type InternalCutDraft, type InternalCutNote } from "@/backend/internal-cut-review";
import type { ConnectedProject, ConnectedWorkflow } from "@/backend/connected-test-workflow";
import { BriefAssistantPanel } from "./BriefAssistantPanel";

const timecode = (ms: number) => `0:${(ms / 1000).toFixed(3).padStart(6, "0")}`;

export function InternalCutReview({ project, open, read, save, disabled }: {
  project: ConnectedProject;
  open: NonNullable<ConnectedWorkflow["openInternalCut"]>;
  read: NonNullable<ConnectedWorkflow["readInternalCut"]>;
  save: NonNullable<ConnectedWorkflow["saveInternalCutNote"]>;
  disabled: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [playback, setPlayback] = useState<{ url: string; expiresAt: string } | null>(null);
  const [notes, setNotes] = useState<InternalCutNote[]>([]);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<InternalCutDraft | null>(null);
  const [position, setPosition] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const blocked = disabled || busy;

  useEffect(() => {
    if (!playback) return;
    const timer = setTimeout(() => {
      setPlayback(null); setPosition(null); setNotes([]);
      setStatus("Playback expired. Reopen the cut to continue.");
    }, Math.max(0, Date.parse(playback.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [playback]);

  function currentPosition() {
    const player = video.current;
    if (!player || player.readyState < 1 || !Number.isFinite(player.currentTime)) return null;
    return Math.min(internalCut.durationMs, Math.max(0, Math.round(player.currentTime * 1000)));
  }

  async function run(action: () => Promise<void>) {
    if (disabled || busyRef.current) return;
    busyRef.current = true; setBusy(true); setStatus("");
    try { await action(); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function openCut() {
    await run(async () => {
      setPlayback(null); setPosition(null); setNotes([]);
      try {
        const source = await open(project);
        const saved = await read(project);
        if (Date.parse(source.expiresAt) <= Date.now()) throw new Error("Playback lease expired");
        setPlayback(source); setNotes(saved);
      } catch { setStatus("The Studio cut could not be opened. Check access and try again."); }
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const timeMs = currentPosition();
    if (!playback || Date.parse(playback.expiresAt) <= Date.now()
      || (!pending && (timeMs === null || !text.trim() || new TextEncoder().encode(text.trim()).length > 4000))) return;
    const draft = pending ?? { requestId: crypto.randomUUID(), timeMs: timeMs!, body: text.trim() };
    await run(async () => {
      try { await save(project, draft); }
      catch (error) {
        const rejected = error instanceof TestSessionError && ["22023", "PT409"].includes(error.code);
        if (error instanceof TestSessionError && ["ACCESS_UNVERIFIED", "SESSION_CHANGED", "42501"].includes(error.code)) {
          setPlayback(null); setPosition(null);
        }
        setPending(rejected ? null : draft); setNotes([]);
        setStatus(rejected ? "Review your note and timecode before saving." : "Save could not be confirmed. Retry the original note.");
        return;
      }
      setText(""); setPending(null);
      try { setNotes(await read(project)); setStatus("Studio note saved."); }
      catch { setNotes([]); setStatus("Note saved. Reopen the cut to load the latest notes."); }
    });
  }

  return <BriefAssistantPanel label="Studio cut review" title="Studio cut review" description="One synthetic cut. Notes are visible to Studio Admin and Staff.">
    <Button size="S" variant="secondary" disabled={blocked} onClick={() => void openCut()}>{playback ? "Reopen cut" : "Open cut"}</Button>
    {playback && !disabled ? <>
      <video ref={video} className="max-w-full" src={playback.url} controls playsInline preload="metadata" aria-label="Synthetic Studio cut"
        onLoadedMetadata={() => setPosition(currentPosition())} onTimeUpdate={() => setPosition(currentPosition())}
        onError={() => { setPlayback(null); setPosition(null); setNotes([]); setStatus("Playback could not load. Reopen the cut to try again."); }} />
      {notes.length ? <ul aria-label="Studio review notes">{notes.map(note => <li key={note.id}>
        <Button size="S" variant="secondary" disabled={blocked || position === null} onClick={() => {
          if (video.current) video.current.currentTime = note.timeMs / 1000;
        }}>Go to {timecode(note.timeMs)}</Button>
        <p className="label-s-semibold">{note.author}</p><p className="paragraph-s whitespace-pre-wrap break-words">{note.body}</p>
      </li>)}</ul> : <p className="paragraph-s">No Studio review notes yet.</p>}
      <form onSubmit={event => void submit(event)}>
        <Textarea label="Studio review note" value={text} onChange={event => setText(event.target.value)} disabled={blocked || Boolean(pending)} maxLength={4000} />
        <Button type="submit" size="S" disabled={blocked || (!pending && (position === null || !text.trim() || new TextEncoder().encode(text.trim()).length > 4000))}>
          {pending ? "Retry original note" : position === null ? "Save note" : `Save note at ${timecode(position)}`}
        </Button>
      </form>
    </> : null}
    {status ? <p className="paragraph-s" role="status">{status}</p> : null}
  </BriefAssistantPanel>;
}
