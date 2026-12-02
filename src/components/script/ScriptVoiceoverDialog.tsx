"use client";

import { useEffect, useRef, useState } from "react";
import { magnificVoices, maxVoiceoverCharacters, type MagnificVoice } from "@/data/magnific-voiceover";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { EditingDialog } from "../../../Brisk DS/src/app/components/EditingDialog";
import { BriskSelect } from "../../../Brisk DS/src/app/components/Select";
import { Textarea } from "../../../Brisk DS/src/app/components/Textarea";

import { generateScriptVoiceover, type SaveVoiceover, type VoiceoverJob } from "./script-voiceover-client";

const voiceOptions = Object.entries(magnificVoices).map(([value, voice]) => ({
  value: value as MagnificVoice,
  label: `${voice.name} (${voice.label})`,
}));

function storedJob(key: string): VoiceoverJob | null {
  try {
    const job = JSON.parse(sessionStorage.getItem(key) ?? "null");
    return typeof job?.taskId === "string" && typeof job?.ticket === "string" && typeof job?.fileName === "string" ? job : null;
  } catch {
    return null;
  }
}

export function ScriptVoiceoverDialog({ workspaceId, actorId, projectId, versionLabel, words, initialVoice,
  voiceDirection, getBearer, saveAudio, onClose, onOpenMedia }: {
  workspaceId: string;
  actorId: string;
  projectId: string;
  versionLabel: string;
  words: string;
  initialVoice: MagnificVoice;
  voiceDirection: string[];
  getBearer: () => Promise<string | null>;
  saveAudio: SaveVoiceover;
  onClose: () => void;
  onOpenMedia: (assetId: string) => void;
}) {
  const jobKey = `brisk-voiceover-job:${workspaceId}:${actorId}:${projectId}`;
  const [job, setJob] = useState(() => storedJob(jobKey));
  const [text, setText] = useState(words);
  const [voice, setVoice] = useState(initialVoice);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [assetId, setAssetId] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => requestRef.current?.abort(), []);

  function rememberJob(next: VoiceoverJob | null) {
    setJob(next);
    try {
      if (next) sessionStorage.setItem(jobKey, JSON.stringify(next));
      else sessionStorage.removeItem(jobKey);
    } catch {
      // The open dialog can continue polling if session storage is unavailable.
    }
  }

  async function generate() {
    if (requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    setError("");
    try {
      const id = await generateScriptVoiceover({
        workspaceId, projectId, versionLabel, text, voice, job, getBearer, saveAudio,
        onJob: rememberJob, signal: controller.signal,
      });
      setAssetId(id);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error && cause.name !== "TypeError" ? cause.message
        : "Brisk lost its connection. Reopen the voiceover to resume a take.");
    } finally {
      requestRef.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const tooLong = text.trim().length > maxVoiceoverCharacters;
  return <EditingDialog
    title="Generate voiceover"
    description={assetId ? "Your MP3 is ready in this project’s Media tab." : "Create a spoken take with Magnific."}
    onCancel={onClose}
    actions={<>
      <Button size="S" variant="secondary" onClick={onClose}>{assetId ? "Done" : "Close"}</Button>
      {assetId
        ? <Button size="S" onClick={() => onOpenMedia(assetId)}>Open Media</Button>
        : <Button size="S" disabled={busy || (!job && (!text.trim() || tooLong))} onClick={() => void generate()}>
          {busy ? "Generating…" : job ? "Resume voiceover" : "Generate voiceover"}
        </Button>}
    </>}
  >
    <div className="script-voiceover-fields">
      {assetId ? <p>Play or download it in Media. This Preview saves the audio in this browser.</p> : job
        ? <p role="status">{busy ? "Magnific is generating your audio…" : "You have a take in progress. Resume it to save the audio to Media."}</p>
        : <>
          <Textarea label="Narration" rows={7} value={text} onChange={event => setText(event.target.value)}
            readOnly={busy} error={tooLong} hint={tooLong ? "Use up to 4,000 characters per take." : "Keep only the words you want spoken."} />
          <BriskSelect ariaLabel="Voice" value={voice} placeholder="Choose a voice" options={voiceOptions}
            onChange={value => { if (value) setVoice(value); }} clearable={false} searchable={false} disabled={busy} />
          {voiceDirection.length > 0 && <p>Voice direction from the Brief · {voiceDirection.join(" · ")}</p>}
          <p>Generating uses Magnific credits. This Preview saves the MP3 in this browser.</p>
        </>}
      {error && <p role="alert">{error}</p>}
    </div>
  </EditingDialog>;
}
