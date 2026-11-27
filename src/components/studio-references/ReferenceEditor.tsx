"use client";
import { useEffect, useRef, useState } from "react";
import { BriskAiProgress } from "@/components/ai/BriskAiProgress";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { IconButton } from "../../../Brisk DS/src/app/components/IconButton";
import { DsIcon } from "@/components/video-review/DsIcon";
import { EditingDialog } from "../../../Brisk DS/src/app/components/EditingDialog";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { Textarea } from "../../../Brisk DS/src/app/components/Textarea";
import { aspects, sourceUrl, timecode, type ReferenceDraft, type StudioReference, type ReferenceNote } from "./useStudioReferences";

function ReviewPencil({ label, onClick }: { label: string; onClick: () => void }) {
  return <span className="reference-review-edit">
    <IconButton aria-label={label} tooltipAlign="end" onClick={onClick}>
      <DsIcon name="pencil-simple" size={14} />
    </IconButton>
  </span>;
}

export function ReferenceEditor({ reference, mode, suggestions, analysisNotice = "", retryAnalysis, onSave, onClose }: {
  reference?: StudioReference; mode: "upload" | "link"; suggestions?: ReferenceNote[]; analysisNotice?: string;
  retryAnalysis?: (signal: AbortSignal) => Promise<ReferenceNote[]>;
  onSave: (draft: ReferenceDraft) => Promise<void>; onClose: () => void;
}) {
  const [draft, setDraft] = useState<ReferenceDraft>(() => {
    const saved = reference?.notes ?? [];
    const notes = [...saved, ...(suggestions ?? []).filter(n => !saved.some(existing => existing.aspect === n.aspect))];
    return {title: reference?.title ?? "", url: reference?.url ?? "", featured: reference?.featured ?? false,
      notes: [notes.find(n => n.aspect === "Other") ?? {aspect: "Other", note: "", moments: []}, ...notes.filter(n => n.aspect !== "Other")]};
  });
  const [editing, setEditing] = useState<ReferenceNote["aspect"] | "Title" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [analysis, setAnalysis] = useState(analysisNotice);
  const [analysing, setAnalysing] = useState(false);
  const retry = useRef<AbortController | null>(null);
  useEffect(() => () => retry.current?.abort(), []);
  async function retrySuggestions() {
    if (!retryAnalysis || retry.current) return;
    const controller = new AbortController();
    retry.current = controller;
    setAnalysing(true);
    setAnalysis("");
    try {
      const notes = await retryAnalysis(controller.signal);
      if (controller.signal.aborted) return;
      setDraft(d => ({...d, notes: [...d.notes, ...notes.filter(n => !d.notes.some(existing => existing.aspect === n.aspect))]}));
      if (!notes.length) setAnalysis("Brisk couldn’t identify a distinct visual feature. Add what you like below.");
    } catch (cause) {
      if (!controller.signal.aborted) setAnalysis((cause as Error).message);
    } finally {
      if (!controller.signal.aborted) setAnalysing(false);
      retry.current = null;
    }
  }
  function changeNote(updated: ReferenceNote, previousAspect = updated.aspect) {
    setDraft(current => ({ ...current, notes: current.notes.map(n => n.aspect === previousAspect ? updated : n) }));
  }
  async function save() {
    const url = sourceUrl(draft.url.trim());
    const notes = draft.notes.filter(n => n.note.trim() || n.moments.length);
    if (!url) { setError("Enter a valid video link."); return; }
    const invalidNote = notes.find(n => !n.note.trim() || n.moments.some(m => !Number.isInteger(m.start) || !Number.isInteger(m.end) || m.start < 0 || m.end <= m.start || !m.note.trim()));
    if (!notes.length || invalidNote) {
      setEditing(invalidNote?.aspect ?? "Other");
      setError("Add a creative note. Each saved moment needs a note and an end after its start."); return;
    }
    setBusy(true); setError("");
    try {
      await onSave({...draft, notes, url, title: draft.title.trim() || reference?.title || new URL(url).hostname});
      onClose();
    } catch (e) {
      setError((e as Error).message); setBusy(false);
    }
  }
  return <EditingDialog title={suggestions ? "Review video reference" : reference ? "Edit reference" : "Add link"}
    description={mode === "upload" ? "Save what you like about this video for future briefs. Brisk suggests visual details you can edit or use in a project." : undefined}
    onCancel={() => { if (!busy) onClose(); }}
    actions={<><Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy || analysing} onClick={() => void save()}>{busy ? "Saving…" : suggestions ? "Save notes" : "Save reference"}</Button></>}>
    <div className="studio-editor-fields">
      {mode === "link" && <Input label="Video link" type="url" maxLength={2048} placeholder="https://" value={draft.url} onChange={e => setDraft({ ...draft, url: e.target.value })} />}
      {mode === "link" || editing === "Title" ? (
        <Input label="Title" autoFocus={mode === "upload"} maxLength={200} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} />
      ) : (
        <div className="reference-review-heading">
          <h3 className="label-m-semibold">{draft.title || "Untitled reference"}</h3>
          <ReviewPencil label="Edit title" onClick={() => setEditing("Title")} />
        </div>
      )}
      {draft.notes.map((n, index) => {
        const label = n.aspect === "Other" ? "Your notes" : n.aspect;
        const emptyPersonalNote = n.aspect === "Other" && !n.note && !n.moments.length;
        return <section className="reference-review-group" key={n.aspect}>
          {index === 1 && mode === "upload" && (
            <h3 className="reference-review-features label-m-semibold">{suggestions ? "Suggested features" : "Features"}</h3>
          )}
          {mode === "upload" && editing !== n.aspect ? (
            emptyPersonalNote ? (
              <Button size="S" variant="ghost" onClick={() => setEditing("Other")}><DsIcon name="plus" size={14} />Add a note</Button>
            ) : (
              <div className="reference-review-answer">
                <div>
                  <h4 className="label-s-semibold">{label}</h4>
                  <p>{n.note}</p>
                  {n.moments.map((moment, i) => <p key={i} className="reference-review-time">
                    {Number.isFinite(moment.start) && Number.isFinite(moment.end)
                      ? `${timecode(moment.start)}–${timecode(moment.end)}` : `Moment ${i + 1}`} · {moment.note}
                  </p>)}
                </div>
                <ReviewPencil label={`Edit ${label}`} onClick={() => setEditing(n.aspect)} />
              </div>
            )
          ) : <>
            {n.aspect !== "Other" && <details>
              <summary className="label-s-semibold">Change tag</summary>
              <div className="reference-aspects">{aspects.filter(tag => tag !== "Other" && (tag === n.aspect || !draft.notes.some(note => note.aspect === tag))).map(tag => (
                <Button key={tag} size="S" variant={tag === n.aspect ? "tertiary" : "ghost"} aria-pressed={tag === n.aspect}
                  onClick={() => { changeNote({...n, aspect: tag}, n.aspect); setEditing(tag); }}>{tag}</Button>
              ))}</div>
            </details>}
            <Textarea label={n.aspect === "Other" ? "What do you like about it?" : n.aspect} autoFocus={mode === "upload"} value={n.note} maxLength={2000} rows={2} onChange={e => changeNote({ ...n, note: e.target.value })} />
            {n.moments.map((m, index) => <fieldset className="reference-moment-fields" key={index}><legend>Moment {index + 1}</legend>
              <div className="reference-moment">{(["start","end"] as const).map(field => <Input key={field} label={field === "start" ? "Start (seconds)" : "End (seconds)"}
                type="number" min={0} step={1} value={Number.isFinite(m[field]) ? m[field] : ""} onChange={e => changeNote({ ...n, moments: n.moments.map((v,i) => i === index ? { ...v, [field]: e.target.valueAsNumber } : v) })} />)}</div>
              <Input label="What works here?" maxLength={1000} value={m.note} onChange={e => changeNote({ ...n, moments: n.moments.map((v,i) => i === index ? { ...v, note: e.target.value } : v) })} />
              <Button size="S" variant="ghost" onClick={() => changeNote({ ...n, moments: n.moments.filter((_,i) => i !== index) })}>Remove moment</Button>
            </fieldset>)}
            <div className="reference-actions">
              <Button size="S" variant="ghost" onClick={() => changeNote({ ...n, moments: [...n.moments, { start: 0, end: 1, note: "" }] })}><DsIcon name="plus" size={14} />Add moment</Button>

              {n.aspect !== "Other" && <Button size="S" variant="ghost" onClick={() => setDraft(d => ({...d, notes: d.notes.filter(note => note.aspect !== n.aspect)}))}>Remove feature</Button>}
            </div>
          </>}
        </section>;
      })}
      {analysing && <BriskAiProgress label="Analysing video…" />}
      {analysis && <div><p role="status">{analysis}</p><Button size="S" variant="ghost" onClick={() => void retrySuggestions()}>Retry analysis</Button></div>}
      {error && <p role="alert">{error}</p>}
    </div>
  </EditingDialog>;
}
