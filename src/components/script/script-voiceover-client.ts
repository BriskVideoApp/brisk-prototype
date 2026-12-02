import { magnificVoices, type MagnificVoice } from "@/data/magnific-voiceover";

export type VoiceoverJob = { taskId: string; ticket: string; fileName: string };
export type SaveVoiceover = (projectId: string, taskId: string, fileName: string, audio: Blob) => Promise<string>;

const errors: Record<string, string> = {
  AUTH_REQUIRED: "Sign in to Brisk again to continue.",
  ACCESS_DENIED: "You need Studio access to this project to generate a voiceover.",
  MAGNIFIC_KEY_REQUIRED: "Connect Magnific to generate a voiceover.",
  GENERATION_FAILED: "Magnific couldn’t generate this take. You can try again.",
  INVALID_VOICEOVER_TICKET: "This take has expired. You can generate a new one.",
  VOICEOVER_AUDIO_UNAVAILABLE: "Brisk couldn’t fetch the finished audio. Try resuming the take.",
  VOICEOVER_TOO_LARGE: "This audio file is too large to save in Preview. Try a shorter take.",
};

function waitForVoiceover(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => { window.clearTimeout(timer); reject(signal.reason); };
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, 3000);
    signal.addEventListener("abort", abort, { once: true });
  });
}

export async function generateScriptVoiceover({ workspaceId, projectId, versionLabel, text, voice, job,
  getBearer, saveAudio, onJob, signal }: {
  workspaceId: string;
  projectId: string;
  versionLabel: string;
  text: string;
  voice: MagnificVoice;
  job: VoiceoverJob | null;
  getBearer: () => Promise<string | null>;
  saveAudio: SaveVoiceover;
  onJob: (job: VoiceoverJob | null) => void;
  signal: AbortSignal;
}) {
  const bearer = await getBearer();
  signal.throwIfAborted();
  if (!bearer) throw new Error(errors.AUTH_REQUIRED);
  const request = async (input: Record<string, unknown>) => {
    const reply = await fetch("/api/test/voiceover", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
      body: JSON.stringify({ workspaceId, projectId, ...input }),
      signal, redirect: "error", mode: "same-origin", cache: "no-store",
    });
    if (reply.ok) return reply;
    const body = await reply.json().catch(() => null);
    const code = typeof body?.error === "string" ? body.error : "";
    if (["GENERATION_FAILED", "INVALID_VOICEOVER_TICKET", "VOICEOVER_TOO_LARGE"].includes(code)) onJob(null);
    throw new Error(Object.hasOwn(errors, code) ? errors[code] : job
      ? "Brisk couldn’t check the voiceover. Try resuming it."
      : "Brisk couldn’t start the voiceover. Check Magnific and try again.");
  };

  if (!job) {
    const result = await (await request({ action: "generate", text: text.trim(), voice })).json();
    if (typeof result?.taskId !== "string" || typeof result?.ticket !== "string")
      throw new Error("Brisk couldn’t get the take details from Magnific.");
    job = { taskId: result.taskId, ticket: result.ticket,
      fileName: `Voiceover - ${versionLabel} - ${magnificVoices[voice].name}.mp3` };
    onJob(job);
  }

  for (let attempt = 0; attempt < 60; attempt++) {
    const reply = await request({ action: "status", ticket: job.ticket });
    if (reply.status === 202) {
      await waitForVoiceover(signal);
      continue;
    }
    const audio = await reply.blob();
    signal.throwIfAborted();
    if (!audio.size || audio.type !== "audio/mpeg") throw new Error(errors.VOICEOVER_AUDIO_UNAVAILABLE);
    const assetId = await saveAudio(projectId, job.taskId, job.fileName, audio)
      .catch(() => { throw new Error("Brisk couldn’t save the audio in this browser. Free up space and try resuming it."); });
    onJob(null);
    return assetId;
  }
  throw new Error("Magnific is still working on this take. Resume it in a moment.");
}
