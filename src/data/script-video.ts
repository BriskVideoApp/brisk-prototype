export type ScriptMuxUpload = {
  uploadId: string;
  proof: string;
};

export const muxVideoIdPattern = /^[a-z0-9_-]{8,128}$/i;

export function readScriptMuxUpload(value: unknown): ScriptMuxUpload | undefined {
  if (!value || typeof value !== "object") return;
  const { uploadId, proof } = value as Partial<ScriptMuxUpload>;
  if (typeof uploadId === "string" && muxVideoIdPattern.test(uploadId)
    && typeof proof === "string" && /^[\w-]{43}$/.test(proof)) return { uploadId, proof };
}

export function muxUploadAddress(value: unknown) {
  if (typeof value !== "string" || !URL.canParse(value)) return;
  const address = new URL(value);
  if (address.protocol === "https:" && ["storage.googleapis.com", "uploads.mux.com"].includes(address.hostname)
    && !address.username && !address.password && !address.port && !address.hash) return address.href;
}

export type ScriptVideoRequest = { action: "start"; mediaId: string; bytes: number } | { action: "playback"; mediaId: string };

export type ScriptVideoStream = { playbackId: string; token: string; thumbnailToken: string; expiresAt: string };
export type ScriptVideoLookup = (mediaId: string, signal: AbortSignal) => Promise<ScriptVideoStream | "processing">;

export function readScriptVideoStream(value: unknown): ScriptVideoStream | undefined {
  if (!value || typeof value !== "object") return;
  const { playbackId, token, thumbnailToken, expiresAt } = value as Partial<ScriptVideoStream>;
  const jwt = /^[\w-]+\.[\w-]+\.[\w-]+$/u;
  if (typeof playbackId === "string" && muxVideoIdPattern.test(playbackId)
    && typeof token === "string" && jwt.test(token) && typeof thumbnailToken === "string" && jwt.test(thumbnailToken)
    && typeof expiresAt === "string" && Date.parse(expiresAt) > Date.now()) return { playbackId, token, thumbnailToken, expiresAt };
}
