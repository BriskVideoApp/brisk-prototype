"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { EditingDialog } from "../../../Brisk DS/src/app/components/EditingDialog";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { magnificClipId, magnificUrl, type MagnificClipReference } from "@/data/stock-footage";
import { scriptMediaHref } from "@/data/script-visuals";

export function ScriptLinkDialog({ onClose, onAdd, resolveClip }: {
  onClose: () => void;
  onAdd: (href: string, clip?: MagnificClipReference) => boolean;
  resolveClip?: (href: string, signal: AbortSignal) => Promise<MagnificClipReference>;
}) {
  const formId = useId();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const add = useRef(onAdd);
  add.current = onAdd;
  useEffect(() => () => request.current?.abort(), []);

  const href = scriptMediaHref(input.trim());
  const clipId = magnificClipId(href);
  const needsClipPage = magnificUrl(href) && !clipId;

  function complete(url: string, clip?: MagnificClipReference) {
    if (add.current(url, clip)) onClose();
    else setError("This Script row has changed. Open its menu and try again.");
  }

  async function submit() {
    if (!href || needsClipPage || request.current) return;
    setError("");
    if (!clipId) {
      complete(href);
      return;
    }
    if (!resolveClip) {
      setError("Magnific previews are unavailable here. You can still add the link.");
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const clip = await resolveClip(href, controller.signal);
      if (!controller.signal.aborted) complete(href, clip);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "Brisk couldn’t look up this clip. Try again or add the link only.");
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }

  return <EditingDialog title="Add link" onCancel={onClose} size="compact" actions={<>
    <Button size="S" variant="secondary" onClick={onClose}>Cancel</Button>
    {error && href && clipId && !busy && <Button size="S" variant="tertiary" onClick={() => complete(href)}>Add link only</Button>}
    <Button size="S" type="submit" form={formId} disabled={!href || Boolean(needsClipPage) || busy}>
      {busy ? "Looking up clip…" : "Add link"}
    </Button>
  </>}>
    <form id={formId} onSubmit={event => { event.preventDefault(); void submit(); }}>
      <Input label="Link" type="url" placeholder="Paste a link" autoComplete="off" maxLength={2048} value={input} readOnly={busy}
        hint={needsClipPage ? "Open an individual Magnific clip and copy its page link." : "Paste a Magnific clip page to add its preview."}
        error={Boolean(needsClipPage)} onChange={event => { setInput(event.target.value); setError(""); }} />
      {error && <p className="paragraph-s" role="alert">{error}</p>}
    </form>
  </EditingDialog>;
}
