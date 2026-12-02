"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { EditingDialog } from "../../../Brisk DS/src/app/components/EditingDialog";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { magnificClipId, type MagnificClipReference } from "@/data/stock-footage";
import { scriptMediaHref } from "@/data/script-visuals";

export function ScriptLinkDialog({ initialHref, onClose, onAdd, resolveClip }: {
  initialHref?: string;
  onClose: () => void;
  onAdd: (href: string, clip?: MagnificClipReference) => boolean;
  resolveClip?: (href: string, signal: AbortSignal) => Promise<MagnificClipReference | null>;
}) {
  const formId = useId();
  const [input, setInput] = useState(initialHref ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const add = useRef(onAdd);
  add.current = onAdd;
  useEffect(() => () => request.current?.abort(), []);

  const href = scriptMediaHref(input);

  function complete(url: string, clip?: MagnificClipReference) {
    if (add.current(url, clip)) onClose();
    else setError("This Script row has changed. Open its menu and try again.");
  }

  function close() {
    request.current?.abort();
    onClose();
  }

  async function submit() {
    if (request.current) return;
    if (!href) {
      setError("Enter a valid web address.");
      return;
    }
    setError("");
    if (!resolveClip || !magnificClipId(href)) {
      complete(href);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      // A slow or unavailable preview must not hold up saving the link.
      const clip = await Promise.race([
        resolveClip(href, controller.signal).catch(() => null),
        new Promise<null>(resolve => { timeout = setTimeout(() => resolve(null), 3000); }),
      ]);
      if (!controller.signal.aborted) complete(href, clip ?? undefined);
    } finally {
      clearTimeout(timeout);
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
      controller.abort();
    }
  }

  return <EditingDialog title={initialHref ? "Edit link" : "Add link"} onCancel={close} size="compact" actions={<>
    <Button size="S" variant="secondary" onClick={close}>Cancel</Button>
    <Button size="S" type="submit" form={formId} disabled={!input.trim() || busy}>
      {busy ? "Adding link…" : initialHref ? "Save link" : "Add link"}
    </Button>
  </>}>
    <form id={formId} noValidate onSubmit={event => { event.preventDefault(); void submit(); }}>
      <Input label="Link" type="url" placeholder="Paste a web link" autoComplete="off" value={input} readOnly={busy}
        error={Boolean(error)} hint={error && <span role="alert">{error}</span>}
        onChange={event => { setInput(event.target.value); setError(""); }} />
    </form>
  </EditingDialog>;
}
