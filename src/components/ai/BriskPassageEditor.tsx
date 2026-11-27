"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { IconButton } from "../../../Brisk DS/src/app/components/IconButton";
import { Popover } from "../../../Brisk DS/src/app/components/Popover";
import { BriskAiProgress } from "./BriskAiProgress";
import { AskBriskSendButton } from "@/components/ai/AskBriskSendButton";
import { DsIcon } from "@/components/video-review/DsIcon";
import { maxRewriteInstruction, type DescriptionPassage } from "@/backend/ask-brisk-rewrite";

export type PassageRewrite = (target: DescriptionPassage, instruction: string, signal: AbortSignal) => Promise<string>;

export function BriskPassageEditor({ value, onChange, rewrite, maxWords, inline = false, renderField }: {
  value: string;
  onChange: (value: string) => void;
  rewrite?: PassageRewrite;
  inline?: boolean;
  maxWords?: number;
  renderField: (action: ReactNode, editor: ReactNode, reviewing: boolean) => ReactNode;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const adjustTone = useRef<HTMLButtonElement>(null);
  const firstTone = useRef<HTMLButtonElement>(null);
  const cancelRewrite = useRef<HTMLButtonElement>(null);
  const review = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const [target, setTarget] = useState<DescriptionPassage | null>(null);
  const [open, setOpen] = useState(false);
  const [tones, setTones] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [replacement, setReplacement] = useState("");
  const [error, setError] = useState("");

  useEffect(() => () => request.current?.abort(), []);
  // A history action or another editor may change the source during generation.
  const current = target && target.before + target.passage + target.after === value;
  useEffect(() => {
    if (target && !current) reset();
  }, [target, current]);

  function reset() {
    request.current?.abort();
    request.current = null;
    setTarget(null);
    setOpen(false);
    setBusy(false);
    setInstruction("");
    setTones(false);
    setReplacement("");
    setError("");
  }

  function finish() {
    reset();
    requestAnimationFrame(() => textarea.current?.focus());
  }

  function toggle(next: boolean) {
    if (!next) { reset(); return; }
    const field = textarea.current;
    if (!field) return;
    let start = field.selectionStart;
    let end = field.selectionEnd;
    if (!value.slice(start, end).trim()) { start = 0; end = value.length; }
    // Keep boundary whitespace with the surrounding words when a selection includes it.
    const selected = value.slice(start, end);
    start += selected.length - selected.trimStart().length;
    end -= selected.length - selected.trimEnd().length;
    setTarget({ before: value.slice(0, start), passage: value.slice(start, end), after: value.slice(end) });
    setOpen(true);
  }

  function showToneChoices(show: boolean) {
    setTones(show);
    requestAnimationFrame(() => (show ? firstTone : adjustTone).current?.focus({ preventScroll: true }));
  }

  async function generate(prompt: string) {
    if (!current || !target || !rewrite || !prompt.trim() || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setInstruction(prompt);
    setBusy(true);
    setError("");
    setOpen(false);
    requestAnimationFrame(() => cancelRewrite.current?.focus({ preventScroll: true }));
    try {
      const result = await rewrite(target, prompt.trim(), controller.signal);
      if (controller.signal.aborted) return;
      if (maxWords !== undefined && (target.before + result + target.after).trim().split(/\s+/).length > maxWords) {
        throw new Error(`That rewrite would take the Description over ${maxWords} words. Try a shorter version.`);
      }
      if (inline) {
        onChange(target.before + result + target.after);
        finish();
      } else {
        setReplacement(result);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Brisk couldn’t rewrite this passage. Try again.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
        if (document.activeElement === cancelRewrite.current) requestAnimationFrame(() => review.current?.focus({ preventScroll: true }));
      }
    }
  }

  const action = busy ? (
    <Button ref={cancelRewrite} size="S" variant="ghost" onClick={finish}>Cancel rewrite</Button>
  ) : rewrite && value.trim() ? <Popover title="Edit with Brisk" open={open} onOpenChange={toggle} variant="editor"
    trigger={props => <Button {...props} variant="ghost" size="S" disabled={Boolean(current && !open)}>
      <DsIcon name="sparkle" size={16} /> Edit with Brisk <DsIcon name="caret-down" size={12} />
    </Button>}>
    {tones && <div className="brief-rewrite-tone-header">
      <IconButton aria-label="Back to editing options" tooltip="Back" tooltipPlacement="bottom" tooltipAlign="start"
        onClick={() => showToneChoices(false)}><DsIcon name="arrow-left" size={16} /></IconButton>
      <span className="label-s-semibold">Adjust tone</span>
    </div>}
    <div className="brief-source-options brief-rewrite-options">
      {tones ? ["Warmer", "More direct", "More formal"].map((tone, index) => (
        <Button key={tone} ref={index === 0 ? firstTone : undefined} variant="ghost" size="S"
          onClick={() => void generate(`Make the tone ${tone.toLowerCase()}.`)}>{tone}</Button>
      )) : <>
        <Button variant="ghost" size="S" onClick={() => void generate("Rewrite for clarity.")}>Rewrite</Button>
        <Button ref={adjustTone} variant="ghost" size="S" onClick={() => showToneChoices(true)}>Adjust tone <DsIcon name="caret-right" size={14} /></Button>
        <Button variant="ghost" size="S" onClick={() => void generate("Shorten while keeping the meaning.")}>Shorten</Button>
      </>}
    </div>
    <div className="brief-rewrite-prompt">
      <textarea className="brief-rewrite-instruction paragraph-s" rows={1} aria-label="What would you like to change?" placeholder="Ask for a change…" value={instruction}
        maxLength={maxRewriteInstruction} onChange={event => setInstruction(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void generate(instruction); } }} />
      <AskBriskSendButton busy={busy} disabled={!instruction.trim()} onClick={() => void generate(instruction)} />
    </div>
  </Popover> : null;

  return renderField(action, <>
    {inline ? <div className="brisk-inline-draft paragraph-s">
      <span aria-hidden="true">{value + " "}</span>
      <textarea ref={textarea} className="paragraph-s" aria-label="Draft text" rows={1}
        value={value} onChange={event => onChange(event.target.value)} spellCheck />
    </div> : <div className="brief-textarea-wrap">
      {current && target ? <div className="brief-textarea brief-rewrite-original label-s" aria-label="Original description">
        {target.before}<mark>{target.passage}</mark>{target.after}
      </div> : <textarea className="brief-textarea label-s" aria-label="Description" ref={textarea}
        placeholder="What is the video about, and what should viewers take away?"
        value={value} onChange={event => onChange(event.target.value)} />}
    </div>}
    {current && busy && <BriskAiProgress label={inline ? "Rewriting…" : "Rewriting your description…"} />}
    {current && target && !open && !busy && <div className="brief-rewrite-review" ref={review} tabIndex={-1} role="region" aria-label="Review rewrite">
      <div aria-live="polite">
        {error ? <span className="label-s">{error}</span> : <>
          <strong className="label-s-semibold">Suggested replacement</strong>
          <p className="paragraph-s">{replacement}</p>
        </>}
      </div>
      <div className="brief-rewrite-actions">
        {!error && replacement && <Button size="S" onClick={() => { onChange(target.before + replacement + target.after); finish(); }}>Use this version</Button>}
        <Button size="S" variant="secondary" onClick={() => void generate(instruction)}>Try again</Button>
        <Button size="S" variant="ghost" onClick={finish}>Dismiss</Button>
      </div>
    </div>}
  </>, Boolean(current));
}
