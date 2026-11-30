"use client";

import { useEffect, useRef, useState } from "react";
import { EditSyncError, type SharedEditAccess } from "@/backend/shared-edit";

export function useEditUpload(access: SharedEditAccess | null, key: string, ready: (id: string) => Promise<void>) {
  const [pending, setPending] = useState<string | null>(null);
  const [transferring, setTransferring] = useState(false);
  const [message, setMessage] = useState("");
  const transfer = useRef<AbortController | null>(null);
  const onReady = useRef(ready);
  useEffect(() => { onReady.current = ready; }, [ready]);

  useEffect(() => {
    if (!access) return;
    try {
      const saved = localStorage.getItem(key);
      if (saved && /^[\da-f-]{36}$/i.test(saved)) setPending(saved);
    } catch {}
    return () => { transfer.current?.abort(); transfer.current = null; };
  }, [key, access]);

  useEffect(() => {
    if (!access || !pending) return;
    const controller = new AbortController();
    let timer: number | undefined;
    setMessage("Processing the review video…");
    async function check() {
      if (!access || !pending) return;
      try {
        if (await access.finish(pending, controller.signal)) {
          if (controller.signal.aborted) return;
          await onReady.current(pending);
          if (controller.signal.aborted) return;
          setMessage("Review version ready");
          try { localStorage.removeItem(key); } catch {}
          setPending(null);
          return;
        }
        setMessage("Processing the review video…");
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof EditSyncError && ["42501", "UPLOAD_FAILED", "INVALID_ASSET", "RENDITION_FAILED", "PRIVATE_ASSET_REQUIRED"].includes(error.code)) {
          setMessage("Brisk couldn’t finish processing this cut. Upload a new review version.");
          try { localStorage.removeItem(key); } catch {}
          setPending(null);
          return;
        }
        setMessage("Brisk is checking whether the review cut is ready…");
      }
      timer = window.setTimeout(check, 4000);
    }
    void check();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [access, pending, key]);

  return {
    busy: transferring || pending !== null,
    message,
    async upload(file: File) {
      if (!access || transfer.current || pending) return;
      const controller = new AbortController();
      transfer.current = controller;
      const id = crypto.randomUUID();
      setTransferring(true);
      setMessage("Uploading review video…");
      let sent = false;
      try {
        await access.upload(file, id, controller.signal, () => {
          sent = true;
          // A navigation or a lost browser receipt can interrupt a successful upload.
          try { localStorage.setItem(key, id); } catch {}
        });
        if (!controller.signal.aborted) setPending(id);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (sent && !(error instanceof EditSyncError)) {
          setPending(id);
          return;
        }
        if (sent) try { localStorage.removeItem(key); } catch {}
        setMessage(error instanceof EditSyncError && error.code === "UPLOAD_UNAVAILABLE"
          ? "Private review uploads are unavailable. Check the Mux connection."
          : "Brisk couldn’t upload this cut. Try again.");
      } finally {
        if (transfer.current === controller) { transfer.current = null; setTransferring(false); }
      }
    },
  };
}
