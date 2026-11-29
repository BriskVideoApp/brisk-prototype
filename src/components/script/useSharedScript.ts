"use client";

import { useEffect, useRef, useState } from "react";
import { ScriptDraftSync } from "@/backend/script-draft-sync";
import { SharedScriptError, type SharedScriptAccess } from "@/backend/shared-script";
import { fingerprintScript, isSharedScriptDocument, type SharedScriptDocument, type SharedScriptSnapshot } from "@/data/shared-script";

type Pending = { revision: number; document: SharedScriptDocument };

function readPending(key: string): Pending | null {
  try {
    const pending = JSON.parse(localStorage.getItem(key) ?? "null");
    if (pending && Number.isSafeInteger(pending.revision) && isSharedScriptDocument(pending.document)) return pending;
  } catch { /* The saved server Script still opens if the browser recovery file is damaged. */ }
  return null;
}

export function useSharedScript(access: SharedScriptAccess | null, key: string,
  draft: SharedScriptDocument, onLoad: (snapshot: SharedScriptSnapshot, document: SharedScriptDocument | null, first: boolean) => void) {
  const [status, setStatus] = useState<"loading" | "saved" | "saving" | "error" | "conflict" | "denied">("loading");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const load = useRef(onLoad);
  const initial = useRef(draft);
  const writer = useRef<ScriptDraftSync | null>(null);
  useEffect(() => { load.current = onLoad; }, [onLoad]);

  useEffect(() => {
    if (!access) return;
    let live = true;
    let sync: ScriptDraftSync | null = null;
    setStatus("loading");
    const report = (error: unknown) => {
      if (live) setStatus(error instanceof SharedScriptError && error.code === "40001" ? "conflict"
        : error instanceof SharedScriptError && error.code === "42501" ? "denied" : "error");
    };
    void access.read().then(snapshot => {
      if (!live) return;
      const pending = readPending(key);
      const saved = snapshot.document ?? initial.current;
      const unsaved = pending && fingerprintScript(pending.document) !== fingerprintScript(snapshot.document);
      const stale = unsaved && pending.revision !== snapshot.revision;
      sync = new ScriptDraftSync(access, stale ? { ...snapshot, revision: pending.revision } : snapshot, saved, {
        pending(doc, revision) {
          try {
            if (doc) localStorage.setItem(key, JSON.stringify({ document: doc, revision }));
            else localStorage.removeItem(key);
          } catch { /* The in-memory draft remains available while this editor is open. */ }
          if (live && !doc) setStatus("saved");
        },
        saved: date => { if (live) setSavedAt(date); },
        changed: remote => {
          if (!live) return;
          setSavedAt(remote.savedAt);
          setStatus("saved");
          load.current(remote, remote.document, false);
        },
        error: report,
      });
      writer.current = sync;
      setSavedAt(snapshot.savedAt);
      setStatus("saved");
      if (unsaved) {
        sync.edit(pending.document);
        if (stale) {
          // Leave the recovered edits attached to their original server revision.
          sync.markConflict();
          setStatus("conflict");
        } else {
          setStatus("saving");
          void sync.flush().catch(() => {});
        }
      }
      load.current(snapshot, unsaved ? pending.document : snapshot.document, true);
    }).catch(report);

    function refresh() {
      void sync?.refresh().then(available => {
        if (live && available) setStatus("saved");
      });
    }
    function guard(event: BeforeUnloadEvent) { if (sync?.dirty) event.preventDefault(); }
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    window.addEventListener("beforeunload", guard);
    return () => {
      live = false;
      writer.current = null;
      void sync?.close().catch(() => {});
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("beforeunload", guard);
    };
  }, [access, key, attempt]);

  useEffect(() => {
    const sync = writer.current;
    if (!access || !sync || status === "loading" || status === "denied") return;
    sync.edit(draft);
    if (!sync.dirty || status === "conflict") return;
    if (status !== "error") setStatus("saving");
    const timer = window.setTimeout(() => { void sync.flush().catch(() => {}); }, 450);
    return () => window.clearTimeout(timer);
    // Status updates describe the request. They must not requeue a failed write on their own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access, draft]);

  return {
    status, savedAt,
    async flush(document: SharedScriptDocument) {
      if (!writer.current) throw new SharedScriptError("42501");
      writer.current.edit(document);
      return writer.current.flush();
    },
    async release(version: string, document: SharedScriptDocument) {
      if (!writer.current) throw new SharedScriptError("42501");
      await writer.current.release(version, document);
    },
    retry() {
      if (!writer.current) setAttempt(ordinal => ordinal + 1);
      else if (writer.current.dirty) void writer.current.flush().catch(() => {});
      else void writer.current.refresh().then(available => { if (available) setStatus("saved"); });
    },
    openSaved() {
      try {
        const pending = localStorage.getItem(key);
        if (pending) localStorage.setItem(`${key}:previous`, pending);
        localStorage.removeItem(key);
      } catch { return false; }
      setAttempt(ordinal => ordinal + 1);
      return true;
    },
  };
}
