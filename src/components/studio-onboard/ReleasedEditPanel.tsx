"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Textarea } from "../../../Brisk DS/src/app/components/Textarea";
import { sharedEditAccess, type EditSnapshot, type SharedEditAccess, type SharedEditVersion } from "@/backend/shared-edit";
import type { TestSdkClient } from "@/backend/test-session";
import { InlinePlayer } from "@/components/video-review/InlinePlayer";
import { formatTime, hasTimecode } from "@/components/video-review/review-utils";
import { useEditPlayback } from "@/components/video-review/useEditPlayback";

const noop = () => {};
export function ReleasedEditPanel({ client, project }: { client: TestSdkClient; project: string }) {
  const [open, setOpen] = useState(false);
  const access = useMemo(() => sharedEditAccess(run => run(client), { clientProject: project }), [client, project]);
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Edit</summary>
    {open && <ClientCutReview access={access} />}
  </details>;
}

function ClientCutReview({ access }: { access: SharedEditAccess }) {
  const [snapshot, setSnapshot] = useState<EditSnapshot | null>(null);
  const [error, setError] = useState(false);
  const [selection, setSelection] = useState("");
  const request = useRef(0);
  async function refresh() {
    const id = ++request.current;
    try {
      const latest = await access.read();
      if (request.current === id) { setSnapshot(latest); setError(false); }
    } catch { if (request.current === id) { setSnapshot(null); setError(true); } }
  }
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => { request.current++; window.removeEventListener("focus", refresh); window.clearInterval(timer); };
    // The access object is a stable scope for the lifetime of this review.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access]);
  const cut = snapshot?.versions.find(version => version.id === selection) ?? snapshot?.versions.at(-1);

  return <section className="brief-section-panel" aria-label="Released edits">
    {error ? <p role="status">Brisk couldn’t open the review. <Button variant="secondary" size="S" onClick={() => void refresh()}>Retry</Button></p>
      : !snapshot ? <p role="status">Opening review…</p>
      : !cut ? <p>The Studio hasn’t shared an Edit version yet.</p>
      : <>
        {snapshot.versions.length > 1 && <div aria-label="Released versions">{snapshot.versions.map(version =>
          <Button variant="secondary" size="S" key={version.id} aria-pressed={version.id === cut.id}
            onClick={() => setSelection(version.id)}>V{version.number}</Button>)}</div>}
        <ClientCut access={access} cut={cut} snapshot={snapshot} refresh={refresh} key={cut.id} />
      </>}
  </section>;
}

function ClientCut({ access, cut, snapshot, refresh }: {
  access: SharedEditAccess; cut: SharedEditVersion; snapshot: EditSnapshot; refresh(): Promise<void>;
}) {
  const playback = useEditPlayback(access, cut.id);
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [withTime, setWithTime] = useState(true);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState(false);
  const attempt = useRef<{ id: string; body: string; seconds?: number } | null>(null);
  const comments = snapshot.comments.filter(comment => comment.versionLabel === cut.label);
  const comment = comments.find(candidate => candidate.id === selected);
  const playTime = Math.min(seconds, cut.durationSeconds);
  const select = (id: string, when?: number) => {
    setSelected(id);
    if (when === undefined) return;
    setSeconds(when);
    setPlaying(false);
  };

  return <>
    <h2 className="headings-s-bold">Edit V{cut.number}</h2>
    {playback.error ? <p role="status">Private playback is unavailable. <Button variant="secondary" size="S" onClick={playback.retry}>Retry playback</Button></p>
      : !playback.url ? <p role="status">Opening video…</p>
      : <InlinePlayer
        video={{ id: cut.id, fileName: cut.fileName, versionLabel: cut.label, versions: [cut.label],
          durationSeconds: cut.durationSeconds, currentTimeSeconds: playTime, stage: "Edit", sourceUrl: playback.url, comments }}
        comments={comments} currentTimeSeconds={playTime} isPlaying={playing} isCompareMode={false}
        versionStatus="in_review" selectedCommentId={selected} activeDrawingPath={null} activeFramePin={null}
        composerBody="" drawingPaths={[]} selectedDrawingPaths={[]} isDrawingMode={false} isEditingDrawing={false}
        pendingFramePin={null} onComposerBodyChange={noop} onCancelFramePin={noop} onStartDrawing={noop}
        onUpdateDrawing={noop} onEndDrawing={noop} onSubmitComposer={noop} onSeek={setSeconds} onTimeChange={setSeconds}
        onDurationChange={noop} onSelectComment={note => select(note.id, note.timecodeSeconds)}
        onSkipNextComment={() => {
          const next = comments.filter(hasTimecode).find(note => note.timecodeSeconds > playTime);
          if (next) select(next.id, next.timecodeSeconds);
        }}
        onSkipPreviousComment={() => {
          const previous = comments.filter(hasTimecode).findLast(note => note.timecodeSeconds < playTime);
          if (previous) select(previous.id, previous.timecodeSeconds);
        }}
        onSetPlaying={setPlaying} onTogglePlay={() => setPlaying(value => !value)}
      />}
    {comments.length > 0 && <ul aria-label="Review comments">{comments.map(note => <li key={note.id}>
      <p className="label-s-semibold">{snapshot.people[note.authorId] ?? "Reviewer"}
        {hasTimecode(note) && <>{" "}<button className="client-text-button" type="button" onClick={() => select(note.id, note.timecodeSeconds)}>
          {formatTime(note.timecodeSeconds)}
        </button></>}
      </p>
      <p className="paragraph-s whitespace-pre-wrap">{note.body}</p>
      {note.replies.map(reply => <p key={reply.id} className="paragraph-s"><strong>{snapshot.people[reply.authorId] ?? "Reviewer"}</strong> {reply.body}</p>)}
    </li>)}</ul>}
    <form onSubmit={async event => {
      event.preventDefault();
      if (busy || !body.trim()) return;
      const note = attempt.current ?? { id: crypto.randomUUID(), body: body.trim(), seconds: withTime ? playTime : undefined };
      attempt.current = note;
      setBusy(true); setFail(false);
      try {
        await access.comment(cut.id, note.id, note.body, note.seconds);
        attempt.current = null;
        setBody("");
        await refresh();
      } catch { setFail(true); }
      finally { setBusy(false); }
    }}>
      <Textarea label="Comment" value={body} maxLength={4000}
        onChange={event => { attempt.current = null; setBody(event.target.value); }} disabled={busy} />
      <label><input type="checkbox" checked={withTime} onChange={event => { attempt.current = null; setWithTime(event.target.checked); }} disabled={busy} /> Include timecode</label>
      <Button size="S" type="submit" disabled={busy || !body.trim() || new TextEncoder().encode(body.trim()).length > 4000}>
        {busy ? "Posting…" : "Post comment"}
      </Button>
      {fail && <p role="alert">Brisk couldn’t confirm your comment. Try again.</p>}
    </form>
    {comment?.resolved && <p role="status">This comment is resolved.</p>}
  </>;
}
