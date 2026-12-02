"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Popover } from "../../../Brisk DS/src/app/components/Popover";
import { maxRewriteInstruction, type DescriptionPassage } from "@/backend/ask-brisk-rewrite";
import { AskBriskSendButton } from "@/components/ai/AskBriskSendButton";
import { BriskAiProgress } from "@/components/ai/BriskAiProgress";
import type { PassageRewrite } from "@/components/ai/BriskPassageEditor";
import type { SelectionToolbarTrigger } from "./FloatingSelectionToolbar";

export function ScriptSelectionRewrite({ target, rewrite, onApply, trigger }: {
  target: DescriptionPassage;
  rewrite: PassageRewrite;
  onApply: (replacement: string) => void;
  trigger: SelectionToolbarTrigger;
}) {
  const request = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [replacement, setReplacement] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => () => request.current?.abort(), []);

  function toggle(next: boolean) {
    if (!next) {
      request.current?.abort();
      request.current = null;
      setInstruction("");
      setReplacement("");
      setError("");
      setBusy(false);
    }
    setOpen(next);
  }

  async function send() {
    if (!instruction.trim() || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const words = await rewrite({ ...target, passage: replacement || target.passage }, instruction.trim(), controller.signal);
      if (!controller.signal.aborted) {
        setReplacement(words);
        setInstruction("");
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Brisk couldn’t rewrite these words. Try again.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <Popover title="Rewrite selected words" open={open} onOpenChange={toggle} trigger={trigger}
      footer={close => <>
        <Button size="S" variant="ghost" onClick={close}>Cancel</Button>
        {replacement && <Button size="S" disabled={busy} onClick={() => onApply(replacement)}>Use these words</Button>}
      </>}>
      <div data-script-selection-rewrite="">
        <p className="brief-rewrite-original paragraph-s"><mark>{target.passage}</mark></p>
        {replacement && <div className="brief-rewrite-review" role="status">
          <div>
            <strong className="label-s-semibold">Suggested words</strong>
            <p className="paragraph-s">{replacement}</p>
          </div>
        </div>}
        <ScriptAnnotationPrompt instruction={instruction} busy={busy} followUp={Boolean(replacement)}
          label={replacement ? "Refine these words" : "How should Brisk rewrite these words?"}
          onChange={setInstruction} onSend={() => void send()} />
        {busy && <BriskAiProgress label="Rewriting selected words…" />}
        {error && <p className="paragraph-s" role="alert">{error}</p>}
      </div>
    </Popover>
  );
}

export function ScriptAnnotationPrompt({ instruction, busy, followUp, label, onChange, onSend }: {
  instruction: string;
  busy: boolean;
  followUp: boolean;
  label: string;
  onChange: (value: string) => void;
  onSend: () => void;
}) {
  return <div className="brief-rewrite-prompt">
    <textarea className="brief-rewrite-instruction paragraph-s" rows={1}
      aria-label={label} placeholder={followUp ? "Ask for another change…" : "Ask for a change…"}
      value={instruction} maxLength={maxRewriteInstruction} readOnly={busy}
      onChange={event => onChange(event.target.value)}
      onKeyDown={event => {
        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
          event.preventDefault();
          if (!busy && instruction.trim()) onSend();
        }
      }} />
    <AskBriskSendButton busy={busy} disabled={!instruction.trim()} onClick={onSend} />
  </div>;
}
