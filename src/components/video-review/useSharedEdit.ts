"use client";

import { useEffect, useRef, useState } from "react";
import { EditSyncError, editNotesFingerprint, emptyEditNotes, type EditNotes, type EditSnapshot, type SharedEditAccess } from "@/backend/shared-edit";

type Draft = { revision: number; notes: EditNotes };
function pendingNotes(key: string): Draft | null {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Number.isSafeInteger(raw?.revision) && Array.isArray(raw.notes?.comments) && raw.notes.statuses) return raw;
  } catch { /* Unreadable recovery data never replaces the server review. */ }
  return null;
}

export function useSharedEdit(access: SharedEditAccess | null, key: string, notes: EditNotes,
  apply: (snapshot: EditSnapshot, notes?: EditNotes) => void) {
  const [status, setStatus] = useState<"loading" | "saved" | "saving" | "conflict" | "error" | "denied">("loading");
  const [retryCount, setRetryCount] = useState(0);
  const callbacks = useRef(apply);
  useEffect(() => { callbacks.current = apply; }, [apply]);

  const sync = useRef<{ edit(notes: EditNotes): void; save(): Promise<number>; refresh(): Promise<EditSnapshot | null> } | null>(null);
  useEffect(() => {
    if (!access) return;
    const io = access;
    let active = true;
    let base: number | null = null;
    let blocked = false;
    let saved = editNotesFingerprint(emptyEditNotes);
    let pending: EditNotes | null = null;
    let saving: Promise<number> | null = null;
    let lastRead = 0;

    function backup() {
      try {
        if (pending) localStorage.setItem(key, JSON.stringify({ revision: base, notes: pending }));
        else localStorage.removeItem(key);
      } catch { /* Keep the draft in memory if the browser quota is exhausted. */ }
    }
    function report(error: unknown) {
      const code = error instanceof EditSyncError ? error.code : "";
      if (code === "40001" || code === "42501") blocked = true;
      if (active) setStatus(code === "40001" ? "conflict" : code === "42501" ? "denied" : "error");
    }
    async function write() {
      try {
        while (pending && base !== null && !blocked) {
          const sent = pending;
          const digest = editNotesFingerprint(sent);
          if (saved !== digest) {
            base = await io.save(base, sent);
            saved = digest;
          }
          if (pending === sent) pending = null;
          backup();
        }
        if (active && !blocked) setStatus("saved");
        return base!;
      } catch (error) { report(error); throw error; }
    }
    async function save() {
      if (base === null || blocked) throw new EditSyncError(blocked ? "40001" : "42501");
      if (!saving) {
        if (active && pending) setStatus("saving");
        saving = write().finally(() => { saving = null; });
      }
      return saving;
    }
    async function refresh() {
      const request = ++lastRead;
      try {
        const snapshot = await io.read();
        if (!active || request !== lastRead || (base !== null && snapshot.revision < base)) return null;
        const remote = { comments: snapshot.comments, statuses: snapshot.statuses };
        if (base === null) {
          const recovery = pendingNotes(key);
          base = snapshot.revision;
          saved = editNotesFingerprint(remote);
          if (recovery && editNotesFingerprint(recovery.notes) !== saved) {
            base = recovery.revision;
            pending = recovery.notes;
            blocked = recovery.revision !== snapshot.revision;
          }
          callbacks.current(snapshot, pending ?? remote);
          if (blocked) setStatus("conflict");
          else if (pending) void save().catch(() => {});
          else setStatus("saved");
        } else {
          if (pending || saving || blocked) callbacks.current(snapshot);
          else {
            base = snapshot.revision;
            saved = editNotesFingerprint(remote);
            callbacks.current(snapshot, remote);
            setStatus("saved");
          }
        }
        return snapshot;
      } catch (error) { report(error); return null; }
    }

    sync.current = {
      edit(document) {
        if (base === null) return;
        const digest = editNotesFingerprint(document);
        if ((!pending && digest === saved) || (pending && digest === editNotesFingerprint(pending))) return;
        pending = document;
        backup();
        if (!blocked) void save().catch(() => {});
      },
      refresh,
      save,
    };
    setStatus("loading");
    void refresh();
    const refreshInBackground = () => { void refresh(); };
    const timer = window.setInterval(refreshInBackground, 15000);
    window.addEventListener("focus", refreshInBackground);
    return () => {
      active = false;
      sync.current = null;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshInBackground);
    };
  }, [access, key, retryCount]);

  useEffect(() => { if (access) sync.current?.edit(notes); }, [access, notes]);
  return {
    status,
    refresh: () => sync.current?.refresh() ?? Promise.resolve(null),
    async flush(notesNow: EditNotes) {
      if (!sync.current) throw new EditSyncError("42501");
      sync.current.edit(notesNow);
      return sync.current.save();
    },
    retry() {
      if (!sync.current || status === "denied") return;
      void sync.current.save().catch(() => { if (status === "error") void sync.current?.refresh(); });
    },
    openSaved() {
      try {
        const draft = localStorage.getItem(key);
        if (draft) localStorage.setItem(`${key}:previous`, draft);
        localStorage.removeItem(key);
      } catch { return false; }
      setRetryCount(count => count + 1);
      return true;
    },
  };
}
