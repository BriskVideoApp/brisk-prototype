import { SharedScriptError, type SharedScriptAccess } from "@/backend/shared-script";
import { parseVoiceoverValue } from "@/data/brief";
import { getProjectStageHref } from "@/data/project-fixtures";
import { getNextScriptVersionLabel, type SharedScriptDocument } from "@/data/shared-script";
import type { ScriptRow, ScriptVersion } from "@/data/script";
import { attachMagnificClip } from "@/data/script-visuals";
import { readMagnificClipReference } from "@/data/stock-footage";
import { readVideoDraftPlan } from "@/data/video-draft";
import type { MagnificVoice } from "@/data/magnific-voiceover";

export type SavedVideoDraft = {
  label: string;
  scriptHref: string;
  footage: number;
  searched: number;
  narration: string;
  voice?: MagnificVoice;
};

export async function makeVideoDraft({ workspaceId, projectId, projectName, prompt, brief, guidance, voicePreference,
  access, flush, getBearer, onSaving, signal }: {
  workspaceId: string;
  projectId: string;
  projectName: string;
  prompt: string;
  brief: string;
  guidance: string;
  voicePreference: string;
  access: SharedScriptAccess;
  flush?: () => Promise<number>;
  getBearer: () => Promise<string | null>;
  onSaving: () => void;
  signal: AbortSignal;
}): Promise<SavedVideoDraft> {
  const token = await getBearer();
  signal.throwIfAborted();
  if (!token) throw new Error("Sign in to Brisk again to create a video draft.");
  const reply = await fetch("/api/test/ask-brisk/stage", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ workspaceId, projectId, projectName, prompt, studioGuidance: guidance,
      stage: "script", videoDraft: true, records: brief ? [{ label: "Working Brief", text: brief }] : [], history: [] }),
    signal, redirect: "error", mode: "same-origin", cache: "no-store",
  });
  const body = await reply.json().catch(() => null);
  if (!reply.ok) {
    const code = body?.error?.code;
    throw new Error(code === "VIDEO_DRAFT_EMPTY" ? "Tell me what the video is about, or fill in the Brief, and I’ll make the draft."
      : reply.status === 403 ? "Brisk couldn’t verify access to edit this project’s Script."
      : reply.status === 409 ? "The Preview AI budget is unavailable or too low for this draft."
      : "Brisk couldn’t prepare the video draft. Try again.");
  }
  const data = body?.videoDraft;
  const plan = readVideoDraftPlan(data);
  if (!plan) throw new Error("Brisk couldn’t read the draft it received. Try again.");

  let rows: ScriptRow[] = plan.rows.map(({ words, visuals }) => ({
    id: crypto.randomUUID(), words, visuals, durationSeconds: words ? Math.max(1, Math.ceil(words.split(/\s+/u).length / 2.5)) : 4,
    elementType: "action", media: [],
  }));
  const matchedRows = new Set<number>();
  const clipIds = new Set<number>();
  if (Array.isArray(data.footage)) {
    for (const match of data.footage) {
      const row = match?.row;
      const clip = readMagnificClipReference(match?.clip);
      if (!clip?.preview || !plan.stockSearches.some(search => search.row === row) || matchedRows.has(row) || clipIds.has(clip.id)) continue;
      rows = attachMagnificClip(rows, rows[row - 1].id, clip) ?? rows;
      clipIds.add(clip.id);
      matchedRows.add(row);
    }
  }

  onSaving();
  if (flush) await flush();
  const version: ScriptVersion = { id: crypto.randomUUID(), label: "", snapshotName: "Brisk video draft",
    approvedSnapshot: false, createdBy: "Studio", createdAt: new Date().toISOString(), rows };
  let head = await access.read();
  for (let attempt = 0; attempt < 2; attempt++) {
    signal.throwIfAborted();
    const previous = head.document;
    const versions = previous?.versions ?? [];
    if (versions.length >= 200) throw new Error("This Script has reached its version limit.");
    version.label = getNextScriptVersionLabel(versions);
    const next: SharedScriptDocument = {
      started: true, versions: [...versions, version], comments: previous?.comments ?? [],
      versionMetaById: { ...previous?.versionMetaById, [version.id]: { isMaster: false } },
    };
    try {
      await access.save(head.revision, next);
      break;
    } catch (error) {
      // Recover a save whose acknowledgement was lost, and retry a teammate's intervening edit once.
      head = await access.read().catch(() => { throw error; });
      const saved = head.document?.versions.find(candidate => candidate.id === version.id);
      if (saved) { version.label = saved.label; break; }
      if (attempt || !(error instanceof SharedScriptError) || error.code !== "40001") throw error;
    }
  }
  const preferences = parseVoiceoverValue(voicePreference);
  const voice = plan.voiceover === "skip" || (plan.voiceover === "brief"
    && (preferences.choice === "No" || preferences.choice === "We'll do our own"))
    ? undefined : plan.voiceover === "female" || (plan.voiceover === "brief" && preferences.gender === "Female")
      ? "talia" : "baxter";
  return {
    label: version.label.toUpperCase(),
    scriptHref: `${getProjectStageHref(projectId, "script")}?version=${encodeURIComponent(version.id)}&videoDraft=1`,
    footage: matchedRows.size, searched: plan.stockSearches.length,
    narration: rows.map(row => row.words).filter(Boolean).join("\n\n"), voice,
  };
}
