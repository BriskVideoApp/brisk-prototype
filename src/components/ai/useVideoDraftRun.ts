"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SharedScriptAccess } from "@/backend/shared-script";
import { generateScriptVoiceover, type SaveVoiceover, type VoiceoverJob } from "@/components/script/script-voiceover-client";
import { getProjectStageHref } from "@/data/project-fixtures";
import { makeVideoDraft, type SavedVideoDraft } from "./video-draft-run";

type Run = {
  projectId: string;
  prompt: string;
  progress?: string;
  draft?: SavedVideoDraft;
  job?: VoiceoverJob | null;
  mediaHref?: string;
  error?: string;
};

export function useVideoDraftRun(workspaceId: string, getBearer: () => Promise<string | null>, saveAudio: SaveVoiceover, magnificEnabled: boolean) {
  const [run, setRun] = useState<Run | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  const execute = useCallback(async (initial: Run, openScript: (href: string) => void,
    prepare?: (signal: AbortSignal, onSaving: () => void) => Promise<SavedVideoDraft>) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    let current = { ...initial, error: undefined as string | undefined };
    const update = (patch: Partial<Run>) => {
      current = { ...current, ...patch };
      if (!controller.signal.aborted) setRun(current);
    };

    try {
      if (prepare) {
        update({ progress: magnificEnabled ? "Writing the Script and looking for opening footage…" : "Writing the Script…" });
        const draft = await prepare(controller.signal, () => update({ progress: "Saving the new Script version…" }));
        controller.signal.throwIfAborted();
        update({ draft: magnificEnabled ? draft : { ...draft, voice: undefined, searched: 0 } });
      }
      if (magnificEnabled && current.draft?.voice && !current.mediaHref) {
        update({ progress: "Generating the voiceover and saving it to Media…" });
        const assetId = await generateScriptVoiceover({
          workspaceId, projectId: current.projectId, versionLabel: current.draft.label,
          text: current.draft.narration, voice: current.draft.voice, job: current.job ?? null,
          getBearer, saveAudio, onJob: job => update({ job }), signal: controller.signal,
        });
        update({ mediaHref: `${getProjectStageHref(current.projectId, "media")}?asset=${encodeURIComponent(assetId)}` });
      }
      update({ progress: undefined });
    } catch (error) {
      update({ progress: undefined, error: error instanceof Error && error.name !== "TypeError"
        ? error.message : "Brisk lost its connection. Try again." });
    } finally {
      active.current = null;
    }
    if (current.draft && prepare && !controller.signal.aborted) openScript(current.draft.scriptHref);
  }, [getBearer, magnificEnabled, saveAudio, workspaceId]);

  const start = useCallback((options: {
    projectId: string;
    projectName: string;
    prompt: string;
    brief: string;
    guidance: string;
    voicePreference: string;
    access: SharedScriptAccess;
    flush?: () => Promise<number>;
    openScript: (href: string) => void;
  }) => {
    const { openScript, ...context } = options;
    void execute({ projectId: context.projectId, prompt: context.prompt }, openScript, (signal, onSaving) =>
      makeVideoDraft({ ...context, workspaceId, getBearer, onSaving, signal }));
  }, [execute, getBearer, workspaceId]);

  const resume = () => {
    if (run?.draft?.voice && !run.mediaHref) void execute(run, () => {});
  };

  return { run, start, resume };
}
