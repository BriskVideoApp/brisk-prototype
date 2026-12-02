"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { Textarea } from "../../../Brisk DS/src/app/components/Textarea";
import { formatTime } from "./review-utils";

type GuestComment = { id: string; name: string; body: string; seconds?: number };
type GuestReview = { title: string; number: number; duration: number; url: string; comments: GuestComment[] };
const nameStorageKey = "brisk-edit-guest-name-v1";

function requestReview(data: object, signal?: AbortSignal) {
  return fetch("/api/studio/edit-review-link", {
    method: "POST", cache: "no-store", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
}

export function GuestEditReview() {
  const [token, setToken] = useState<string>();
  useEffect(() => {
    const readToken = () => setToken(window.location.hash.slice(1));
    readToken();
    window.addEventListener("hashchange", readToken);
    return () => window.removeEventListener("hashchange", readToken);
  }, []);

  return <main className="guest-edit-review">
    <div className="guest-edit-brand label-m-semibold">Brisk</div>
    {token === undefined ? <p role="status">Opening video…</p> : /^[a-f0-9]{64}$/.test(token)
      ? <GuestReviewContent key={token} token={token} /> : <h1 className="headings-s-bold">Review link unavailable</h1>}
  </main>;
}

function GuestReviewContent({ token }: { token: string }) {
  const [review, setReview] = useState<GuestReview>();
  const [loadStatus, setLoadStatus] = useState<"loading" | "ready" | "unavailable" | "error">("loading");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [videoError, setVideoError] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [hasSavedName, setHasSavedName] = useState(false);
  const [body, setBody] = useState("");
  const [anchor, setAnchor] = useState<number>();
  const [posting, setPosting] = useState(false);
  const [postStatus, setPostStatus] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const restoreTime = useRef<number | undefined>(undefined);
  const postingRequest = useRef<{ content: string; id: string } | undefined>(undefined);
  const hasBody = Boolean(body.trim());
  const canPost = hasBody && (hasSavedName || Boolean(displayName.trim()));

  useEffect(() => {
    try {
      const name = localStorage.getItem(nameStorageKey);
      if (name?.trim()) { setDisplayName(name); setHasSavedName(true); }
    } catch { /* Review still works for the current visit. */ }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await requestReview({ action: "read", token }, controller.signal);
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setLoadStatus(response.status === 404 ? "unavailable" : "error");
          return;
        }
        const saved: GuestReview = await response.json();
        if (controller.signal.aborted) return;
        setReview(saved);
        setLoadStatus("ready");
      } catch {
        if (!controller.signal.aborted) setLoadStatus("error");
      }
    })();
    return () => controller.abort();
  }, [loadAttempt, token]);

  function retryPlayback() {
    restoreTime.current = videoRef.current?.currentTime;
    setVideoError(false);
    setLoadStatus("loading");
    setLoadAttempt(attempt => attempt + 1);
  }

  async function postComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canPost || posting || !review || loadStatus === "loading") return;
    const payload = { name: displayName.trim(), body: body.trim(), seconds: anchor };
    const content = JSON.stringify(payload);
    if (postingRequest.current?.content !== content) {
      postingRequest.current = { content, id: crypto.randomUUID() };
    }
    setPosting(true);
    setPostStatus("");
    try {
      const response = await requestReview({ action: "comment", token, id: postingRequest.current.id, ...payload });
      if (response.status === 404) {
        setLoadStatus("unavailable");
        return;
      }
      if (!response.ok) {
        setPostStatus(response.status === 422 ? "Check the name and shorten your comment, then try again."
          : "Brisk couldn’t post your comment. Try again.");
        return;
      }
      const { comments } = await response.json() as { comments: GuestComment[] };
      setReview(current => current && { ...current, comments });
      setHasSavedName(true);
      try { localStorage.setItem(nameStorageKey, payload.name); } catch { /* Remember the name for this visit. */ }
      postingRequest.current = undefined;
      setBody("");
      setAnchor(undefined);
      setPostStatus("Comment posted.");
    } catch {
      setPostStatus("Brisk couldn’t post your comment. Try again.");
    } finally {
      setPosting(false);
    }
  }

  if (loadStatus === "unavailable") return <h1 className="headings-s-bold">Review link unavailable</h1>;
  if (!review) return loadStatus === "error"
    ? <><h1 className="headings-s-bold">Video unavailable</h1><Button size="S" variant="secondary" onClick={retryPlayback}>Try again</Button></>
    : <p role="status">Opening video…</p>;

  return <>
    <header>
      <h1 className="headings-s-bold">{review.title}</h1>
      <p className="label-s">V{review.number}</p>
    </header>
    <video ref={videoRef} aria-label={review.title} src={review.url} controls playsInline preload="metadata"
      onError={() => setVideoError(true)} onLoadedMetadata={event => {
        if (restoreTime.current !== undefined) {
          event.currentTarget.currentTime = Math.min(restoreTime.current, review.duration);
          restoreTime.current = undefined;
        }
      }} />
    {videoError || loadStatus === "error" ? <Button size="S" variant="secondary" onClick={retryPlayback}>Retry playback</Button> : null}
    <section className="guest-edit-comments" aria-label="Comments">
      <h2 className="headings-xs-bold">Comments</h2>
      <form className="guest-edit-comment-form" onSubmit={postComment}>
        <Textarea label="Add a comment" placeholder="Write your feedback…" value={body} rows={3}
          disabled={posting} maxLength={2000} required onChange={event => {
            const text = event.target.value;
            if (!body.trim() && text.trim() && videoRef.current?.readyState) {
              setAnchor(Math.min(videoRef.current.currentTime, review.duration));
            } else if (!text.trim()) setAnchor(undefined);
            setBody(text);
          }} />
        {hasBody && !hasSavedName ? <Input label="Your name" autoComplete="name" size="S" value={displayName}
          onChange={event => setDisplayName(event.target.value)} maxLength={80} disabled={posting} required /> : null}
        <div className="guest-edit-comment-actions">
          <Button size="S" variant="primary" type="submit" disabled={!canPost || posting || loadStatus === "loading"}>
            {posting ? "Posting…" : "Post comment"}
          </Button>
          {anchor !== undefined ? <span className="label-xs">{formatTime(anchor)}</span> : null}
        </div>
        <p role="status" className="label-s">{postStatus}</p>
      </form>
      {review.comments.length ? <ol className="guest-edit-comment-list">
        {review.comments.map(comment => <li key={comment.id}>
          <div className="guest-edit-comment-actions">
            <strong className="label-s-semibold">{comment.name}</strong>
            {comment.seconds !== undefined ? <button className="timecode-chip label-xs-semibold" type="button" onClick={() => {
              if (videoRef.current && comment.seconds !== undefined) videoRef.current.currentTime = comment.seconds;
            }}>{formatTime(comment.seconds)}</button> : null}
          </div>
          <p className="paragraph-s">{comment.body}</p>
        </li>)}
      </ol> : null}
    </section>
  </>;
}
