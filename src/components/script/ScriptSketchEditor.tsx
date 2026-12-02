"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { IconButton } from "../../../Brisk DS/src/app/components/IconButton";
import { Popover } from "../../../Brisk DS/src/app/components/Popover";
import { BriskAiProgress } from "@/components/ai/BriskAiProgress";
import { StoryboardPicture } from "@/components/ai/StoryboardPicture";
import { DsIcon } from "@/components/video-review/DsIcon";
import type { StoryboardSketch } from "@/data/brisk-ai";
import { ScriptAnnotationPrompt } from "./ScriptSelectionRewrite";

const anotherTake = "Try a different composition for the same moment.";

export function ScriptSketchEditor({ frame, label, onChange, redraw }: {
  frame: StoryboardSketch;
  label: string;
  onChange: (replacement: StoryboardSketch | null) => boolean;
  redraw?: (frame: StoryboardSketch, instruction: string, signal: AbortSignal) => Promise<StoryboardSketch>;
}) {
  const request = useRef<AbortController | null>(null);
  const lastInstruction = useRef(anotherTake);
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [suggestion, setSuggestion] = useState<StoryboardSketch | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => request.current?.abort(), []);

  function toggle(next: boolean) {
    setOpen(next);
    if (next) return;
    request.current?.abort();
    request.current = null;
    lastInstruction.current = anotherTake;
    setInstruction("");
    setSuggestion(null);
    setBusy(false);
    setError("");
  }

  async function generate(prompt: string, basis: StoryboardSketch) {
    if (!redraw || request.current || !prompt.trim()) return;
    const controller = new AbortController();
    request.current = controller;
    lastInstruction.current = prompt.trim();
    setBusy(true);
    setError("");
    try {
      const next = await redraw(basis, prompt.trim(), controller.signal);
      if (!controller.signal.aborted) {
        setSuggestion(next);
        setInstruction("");
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Brisk couldn’t redraw the sketch. Try again.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  function apply(next: StoryboardSketch | null, close: () => void) {
    if (onChange(next)) close();
    else setError("This sketch changed. Close the editor and open it again.");
  }

  return <div className="script-sketch">
    <StoryboardPicture frame={frame} showCaption={false} />
    <div className="script-sketch-action">
      <Popover title="Edit storyboard sketch" open={open} onOpenChange={toggle}
        trigger={props => <IconButton {...props} variant="secondary" aria-label={`Edit storyboard sketch for ${label}`}
          tooltip="Edit storyboard sketch"><DsIcon name="dots-three" size={16} /></IconButton>}
        footer={close => <>
          {(busy || error || suggestion) && <div className="script-sketch-feedback">
            {busy ? <BriskAiProgress label="Brisk is redrawing your sketch…" />
              : error ? <span className="paragraph-s" role="alert">{error}</span>
              : <span className="label-s" role="status">New sketch ready to review.</span>}
          </div>}
          <Button size="S" variant="ghost" onClick={close}>Cancel</Button>
          {suggestion && <Button size="S" disabled={busy} onClick={() => apply(suggestion, close)}>Use this sketch</Button>}
        </>}>
        <div className="script-sketch-fields" aria-busy={busy || undefined}>
          {suggestion ? <div className="brief-rewrite-review" aria-label="Suggested sketch">
            <StoryboardPicture frame={suggestion} />
          </div> : <StoryboardPicture frame={frame} />}
          {redraw && <ScriptAnnotationPrompt instruction={instruction} busy={busy} followUp={Boolean(suggestion)}
            label="How should Brisk redraw this sketch?" onChange={setInstruction}
            onSend={() => void generate(instruction, suggestion ?? frame)} />}
          <div className="brief-rewrite-actions">
            {redraw && <Button size="S" variant="secondary" disabled={busy}
              onClick={() => void generate(lastInstruction.current, suggestion ?? frame)}>Try again</Button>}
            <Button size="S" variant="ghost" onClick={() => apply(null, () => toggle(false))}>Remove sketch</Button>
          </div>
        </div>
      </Popover>
    </div>
  </div>;

}
