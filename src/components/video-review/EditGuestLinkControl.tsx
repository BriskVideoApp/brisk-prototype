"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";

type LinkAction = "status" | "create" | "revoke";

export function EditGuestLinkControl({ manage, unavailableMessage = "Guest review is available for shared uploads." }: {
  unavailableMessage?: string;
  manage?: (action: LinkAction, signal?: AbortSignal) => Promise<string | null>;
}) {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(Boolean(manage));
  const [message, setMessage] = useState("");
  const [copyFallback, setCopyFallback] = useState("");
  useEffect(() => {
    if (!manage) return;
    const controller = new AbortController();
    void manage("status", controller.signal).then(value => {
      if (!controller.signal.aborted) setToken(value);
    }).catch(() => {
      if (!controller.signal.aborted) setMessage("Brisk couldn’t check the review link.");
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false);
    });
    return () => controller.abort();
  }, [manage]);

  async function copyLink() {
    if (!manage || busy) return;
    setBusy(true);
    setMessage("");
    setCopyFallback("");
    try {
      const value = await manage("create");
      if (!value) throw new Error("Missing review link");
      setToken(value);
      const url = new URL("/share/edit", window.location.origin);
      url.hash = value;
      try {
        await navigator.clipboard.writeText(url.href);
        setMessage("Review link copied.");
      } catch {
        setCopyFallback(url.href);
      }
    } catch {
      setMessage("Brisk couldn’t create the review link. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeLink() {
    if (!manage || busy || !token) return;
    setBusy(true);
    setMessage("");
    try {
      await manage("revoke");
      setToken(null);
      setCopyFallback("");
      setMessage("Review link turned off.");
    } catch {
      setMessage("Brisk couldn’t turn off the link. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const actions: ReactNode = manage ? <>
    <div className="guest-edit-comment-actions">
      <Button size="S" variant="secondary" type="button" onClick={copyLink} disabled={busy}>Copy review link</Button>
      {token ? <Button size="S" variant="ghost" type="button" onClick={revokeLink} disabled={busy}>Turn off link</Button> : null}
    </div>
    {copyFallback ? <Input size="S" label="Review link" readOnly value={copyFallback} onFocus={event => event.currentTarget.select()} /> : null}
    {message ? <p className="label-xs" role="status">{message}</p> : null}
  </> : <p className="label-xs">{unavailableMessage}</p>;

  return <section className="guest-edit-link-control" aria-label="Guest review">
    <p className="label-s-semibold">Anyone with the review link can watch and comment</p>
    {actions}
  </section>;
}
