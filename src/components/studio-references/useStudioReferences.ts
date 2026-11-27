"use client";

import { useCallback, useEffect, useState } from "react";
import type { BriskAiSource } from "@/data/brisk-ai";
import { studioBrowserSessionKey } from "@/backend/google-studio-sign-in";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";

export const aspects = ["Storytelling", "Sound design", "Music", "Graphics and motion", "Visual style", "Editing and pacing", "Other"] as const;
export type Aspect = typeof aspects[number];
export type Moment = { start: number; end: number; note: string };
export type ReferenceNote = { aspect: Aspect; note: string; moments: Moment[] };
export type StudioReference = { id: string; url: string; title: string; notes: ReferenceNote[]; featured: boolean; revision: number; selected: Aspect[] };
export type ReferenceDraft = Pick<StudioReference, "url" | "title" | "notes" | "featured">;
export function sourceUrl(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
export function timecode(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
export function referenceExcerpt(ref: StudioReference) {
  return ref.notes.filter(note => ref.selected.includes(note.aspect)).map(note => [
    note.aspect + " · " + note.note,
    ...note.moments.map(m => timecode(m.start) + "–" + timecode(m.end) + " · " + m.note),
  ].join("\n")).join("\n");
}

type Studio = { id: string; name: string };
type Library = { key: string; studio: string; studios: Studio[]; rows: StudioReference[]; error?: string };
const refreshIntervalMs = 15_000;
const changeEvent = "brisk-studio-reference-change";
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export function useStudioReferences(enabled: boolean, project?: string, requestedStudio?: string) {
  const { hasLoadedRole, selectedRole, selectedAccessLevel, projectRolePreview } = usePrototypeRole();
  const { state, hasHydrated, studioPreviewAccess, referenceCommand } = usePrototypeState();
  const workspace = state.session.activeWorkspaceId;
  const allowed = enabled && hasHydrated && hasLoadedRole && selectedRole === "Studio Staff" && !projectRolePreview;
  const remoteProject = project && uuid.test(project) ? project : undefined;
  const key = JSON.stringify([allowed, state.session.activeUserId, workspace, requestedStudio, project, selectedAccessLevel, studioPreviewAccess]);
  const [snapshot, setSnapshot] = useState<Library>();
  const [sequence, setSequence] = useState(0);
  const refresh = useCallback(() => setSequence(n => n + 1), []);
  const localKey = (studio: string, id: string) => `brisk-ref-choice:${studio}:${project}:${id}`;
  useEffect(() => {
    if (!allowed) { setSnapshot(undefined); return; }
    let current = true;
    let timer: number | undefined;
    async function load() {
      const studios = await referenceCommand(null, "studios") as Studio[];
      const matching = studios.find(s => s.id === (requestedStudio || workspace));
      const studio = matching?.id || (!project && !requestedStudio && studios.length === 1 ? studios[0].id : "");
      const rows = studio ? await referenceCommand(studio, "list", { project: remoteProject }) as StudioReference[] : [];
      if (project && !remoteProject) for (const ref of rows) {
        const selected: unknown = JSON.parse(localStorage.getItem(localKey(studio, ref.id)) || "[]");
        ref.selected = ref.notes.map(n => n.aspect).filter(a => Array.isArray(selected) && selected.includes(a));
      }
      if (!current) return;
      setSnapshot({ key, studios, studio, rows });
      if (studio) timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") refresh();
      }, refreshIntervalMs);
    }
    void load().catch((e: Error) => { if (current) setSnapshot({ key, studios: [], studio: "", rows: [], error: e.message }); });
    return () => { current = false; window.clearTimeout(timer); };
  }, [key, sequence, referenceCommand, refresh]); // key includes the complete workspace, role and project scope
  useEffect(() => {
    if (!allowed) return;
    const storage = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith("brisk-ref-choice:") || e.key === studioBrowserSessionKey) {
        setSnapshot(undefined);
        refresh();
      }
    };
    window.addEventListener(changeEvent, refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener(changeEvent, refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", storage);
    };
  }, [allowed, refresh]);
  const library = allowed && snapshot?.key === key ? snapshot : undefined;
  async function save(action: string, data: Record<string, unknown>) {
    if (!library?.studio) throw new Error("Choose an accessible Studio first.");
    if (action === "select" && project && !remoteProject) {
      const latest = await referenceCommand(library.studio, "list") as StudioReference[];
      if (!latest.some(ref => ref.id === data.id && ref.revision === data.revision)) {
        refresh();
        throw new Error("A teammate changed this reference. Review the current aspects and try again.");
      }
      localStorage.setItem(localKey(library.studio, String(data.id)), JSON.stringify(data.aspects));
    } else {
      await referenceCommand(library.studio, action, { ...data, project: remoteProject });
    }
    window.dispatchEvent(new Event(changeEvent));
  }
  return { library, save, refresh, allowed, localProject: Boolean(project && !remoteProject) };
}

export function useProjectReferenceSources(enabled: boolean, project?: string): BriskAiSource[] {
  const { library } = useStudioReferences(enabled && Boolean(project), project);
  return (library?.rows ?? []).filter(ref => ref.selected.length > 0).map(ref => ({
    id: "studio-reference-" + ref.id, label: ref.title, kind: "record", context: "automatic",
    required: false, selected: true, available: true, clientVisible: false,
    preview: "Studio notes · " + ref.selected.join(", "),
    detail: [ref.url, referenceExcerpt(ref)].join("\n"),
  }));
}
