"use client";

import { useEffect, useRef, useState } from "react";
import { BriskAiProgress } from "@/components/ai/BriskAiProgress";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { ReferenceEditor } from "./ReferenceEditor";
import { analyseVideo, removeVideo, uploadVideo, videoError, videoPath } from "./reference-video";
import type { ReferenceNote, StudioReference } from "./useStudioReferences";

type Review = { reference: StudioReference; file: File; suggestions: ReferenceNote[]; notice: string };

export function ReferenceUpload({ studio, save, onReviewed, onAnalysing }: {
  onAnalysing: (url: string) => void;
  onReviewed: (id: string) => void;
  studio: string; save: (action: string, data: Record<string, unknown>) => Promise<void>;
}) {
  const { withReferenceClient, referenceCommand } = usePrototypeState();
  const input = useRef<HTMLInputElement>(null);
  const operation = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [review, setReview] = useState<Review>();
  useEffect(() => () => operation.current?.abort(), []);

  async function start(file: File) {
    if (operation.current) return;
    const issue = videoError(file);
    setError(issue);
    if (issue) return;

    const controller = new AbortController();
    operation.current = controller;
    setProgress("Uploading video…");
    try {
      const url = await withReferenceClient(client => uploadVideo(client, studio, file));
      if (!controller.signal.aborted) { setProgress("Saving reference…"); onAnalysing(url); }
      const title = (file.name.replace(/\.[^.]+$/, "").trim() || file.name).slice(0, 200);
      try {
        // Register the file immediately, even if the uploader has left the page.
        // Import accepts a reference before anyone has added a creative note.
        await save("import", {url, title});
      } catch (cause) {
        const path = videoPath(url, studio);
        // The Storage policy protects files whose registration actually committed.
        if (path) await withReferenceClient(client => removeVideo(client, path));
        throw cause;
      }
      if (controller.signal.aborted) return;
      const rows = await referenceCommand(studio, "list") as StudioReference[];
      const reference = rows.find(row => row.url === url);
      if (!reference) throw new Error("This reference is no longer in the Studio library.");
      if (controller.signal.aborted) return;
      setProgress("Analysing video…");
      let suggestions: ReferenceNote[] = [];
      let notice = "";
      try {
        suggestions = await withReferenceClient(client => analyseVideo(client, studio, file, controller.signal));
        if (!suggestions.length) notice = "Brisk couldn’t identify a distinct visual feature. Add what you like below.";
      } catch (cause) {
        notice = (cause as Error).message;
      }
      if (controller.signal.aborted) return;
      if (suggestions.length) {
        const notes = [...reference.notes, ...suggestions.filter(n => !reference.notes.some(saved => saved.aspect === n.aspect))];
        await save("update", {...reference, notes});
        if (!controller.signal.aborted) onReviewed(reference.id);
        return;
      }
      setReview({reference, suggestions, notice, file});
    } catch (cause) {
      if (!controller.signal.aborted) setError((cause as Error).message);
    } finally {
      if (!controller.signal.aborted) { setProgress(""); onAnalysing(""); }
      operation.current = null;
    }
  }

  return <>
    <input type="file" hidden ref={input} aria-label="Choose a reference video" accept="video/mp4,video/webm,video/quicktime,.mov"
      onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void start(file);
      }} />
    {progress ? <BriskAiProgress label={progress} /> : (
      <Button size="S" disabled={Boolean(review)} onClick={() => input.current?.click()}>Upload video</Button>
    )}
    {error && <p role="alert" className="paragraph-s">{error}</p>}
    {review && <ReferenceEditor reference={review.reference} mode="upload"
      suggestions={review.suggestions} analysisNotice={review.notice}
      retryAnalysis={signal => withReferenceClient(client => analyseVideo(client, studio, review.file, signal))}
      onClose={() => setReview(undefined)}
      onSave={async draft => {
        await save("update", {...draft, id: review.reference.id, revision: review.reference.revision});
        onReviewed(review.reference.id);
      }} />}
  </>;
}
