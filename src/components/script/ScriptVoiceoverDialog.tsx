"use client";

import { useEffect, useRef, useState } from "react";
import { magnificVoices, maxVoiceoverCharacters, type MagnificVoice } from "@/data/magnific-voiceover";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { EditingDialog } from "../../../Brisk DS/src/app/components/EditingDialog";
import { BriskSelect } from "../../../Brisk DS/src/app/components/Select";
import { Textarea } from "../../../Brisk DS/src/app/components/Textarea";

type VoiceoverJob = { taskId: string; ticket: string; fileName: string };

const voiceOptions = Object.entries(magnificVoices).map(([value, voice]) => ({
  value: value as MagnificVoice,
  label: `${voice.name} (${voice.label})`,
}));

const messages: Record<string, string> = {
  AUTH_REQUIRED: "Sign in to Brisk again to continue.",
  ACCESS_DENIED: "You need Studio access to this project to generate a voiceover.",
  MAGNIFIC_KEY_REQUIRED: "Connect Magnific in Studio settings under Connections to generate a voiceover.",
  GENERATION_FAILED: "Magnific couldn’t generate this take. You can try again.",
  INVALID_VOICEOVER_TICKET: "This take has expired. You can generate a new one.",
  VOICEOVER_AUDIO_UNAVAILABLE: "Magnific finished the take, but Brisk couldn’t fetch the audio. Try resuming it.",
  VOICEOVER_TOO_LARGE: "This audio file is too large to save in Preview. Try a shorter take.",
};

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
  saveAudio: (projectId: string, taskId: string, name: string, audio: Blob) => Promise<string>;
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
    let current = job;
    try {
      const bearer = await getBearer();
      if (!bearer) throw new Error(messages.AUTH_REQUIRED);
      const request = async (input: Record<string, unknown>) => {
        const reply = await fetch("/api/test/voiceover", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
          body: JSON.stringify({ workspaceId, projectId, ...input }),
          signal: controller.signal,
        });
        if (reply.ok) return reply;
        const body = await reply.json().catch(() => null);
        const code = typeof body?.error === "string" ? body.error : "";
        if (["GENERATION_FAILED", "INVALID_VOICEOVER_TICKET", "VOICEOVER_TOO_LARGE"].includes(code)) rememberJob(null);
        throw new Error(Object.hasOwn(messages, code) ? messages[code] : current
          ? "Brisk couldn’t check the voiceover. Try resuming it."
          : "Brisk couldn’t start the voiceover. Check Magnific and try again.");
      };
      if (!current) {
        const reply = await request({ action: "generate", text: text.trim(), voice });
        const result = await reply.json();
        if (typeof result?.taskId !== "string" || typeof result?.ticket !== "string") {
          throw new Error("Brisk couldn’t get the take details from Magnific.");
        }
        current = { taskId: result.taskId, ticket: result.ticket,
          fileName: `Voiceover - ${versionLabel} - ${magnificVoices[voice].name}.mp3` };
        rememberJob(current);
      }
      for (let attempt = 0; attempt < 60; attempt++) {
        const reply = await request({ action: "status", ticket: current.ticket });
        if (reply.status === 202) {
          await new Promise(resolve => setTimeout(resolve, 3000));
          continue;
        }
        const audio = await reply.blob();
        controller.signal.throwIfAborted();
        if (!audio.size || audio.type !== "audio/mpeg") throw new Error(messages.VOICEOVER_AUDIO_UNAVAILABLE);
        const id = await saveAudio(projectId, current.taskId, current.fileName, audio)
          .catch(() => { throw new Error("Brisk couldn’t save the audio in this browser. Free up space and try resuming it."); });
        rememberJob(null);
        setAssetId(id);
        return;
      }
      setError("Magnific is still working on this take. Resume it in a moment.");
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error && cause.name !== "TypeError" ? cause.message
        : current ? "Brisk lost its connection. Try resuming the voiceover." : "Brisk lost its connection while starting the voiceover.");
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
