import type { TestSdkClient } from "@/backend/test-session";
import { captureVideoContactSheet } from "@/lib/video-poster";
import type { ReferenceNote } from "./useStudioReferences";

const bucket = "studio-reference-videos";
const base = process.env.NEXT_PUBLIC_SUPABASE_URL + "/storage/v1/object/authenticated/" + bucket + "/";
const extensions: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" };
const maxVideoSizeMB = 200;

export function videoError(file: File) {
  if (!Object.hasOwn(extensions, file.type)) return "Choose an MP4, WebM or MOV video.";
  if (!file.size) return "This video file is empty. Choose another video.";
  if (file.size > maxVideoSizeMB * 1024 * 1024) return `This video exceeds the ${maxVideoSizeMB} MB limit. Choose a smaller video or add a link.`;
  return "";
}
export function videoPath(url: string, studio: string) {
  if (!url.startsWith(base + studio + "/")) return null;
  const path = url.slice(base.length);
  return /^[a-f\d-]{36}\/[a-f\d-]{36}\.(mp4|webm|mov)$/.test(path) ? path : null;
}
export async function uploadVideo(client: TestSdkClient, studio: string, file: File) {
  const path = studio + "/" + crypto.randomUUID() + "." + extensions[file.type];
  const result = await client.storage.from(bucket).upload(path, file, {contentType: file.type, upsert: false});
  if (result.error && (result.error.status === 413 || result.error.statusCode === "413" || result.error.message.toLowerCase().includes("maximum allowed size"))) {
    throw new Error("Storage rejected this video’s size. Add a link or try a smaller file.");
  }
  if (result.error) throw new Error("Upload failed. Check your connection and try again.");
  return base + path;
}
export async function playVideo(client: TestSdkClient, path: string) {
  const result = await client.storage.from(bucket).createSignedUrl(path, 3600);
  if (result.error) throw new Error("Couldn’t open this video. Try again.");
  return result.data.signedUrl;
}
export async function removeVideo(client: TestSdkClient, path: string) {
  const result = await client.storage.from(bucket).remove([path]);
  if (result.error) throw new Error("Couldn’t remove the uploaded file. Please try again.");
}
export async function analyseVideo(client: TestSdkClient, studioId: string, file: Blob, signal: AbortSignal): Promise<ReferenceNote[]> {
  const referenceImage = await captureVideoContactSheet(file);
  signal.throwIfAborted();
  if (!referenceImage) throw new Error("Brisk couldn’t read frames from this video. You can still add your own notes.");
  const {data} = await client.auth.getSession();
  if (!data.session) throw new Error("Sign in again to analyse this video.");
  const response = await fetch("/api/test/ask-brisk/reference-analysis", {method: "POST", signal,
    headers: {"Content-Type": "application/json", Authorization: "Bearer " + data.session.access_token},
    body: JSON.stringify({studioId, referenceImage})});
  if (!response.ok) throw new Error("Brisk couldn’t analyse the video. You can retry or add your own notes.");
  const { features } = await response.json() as {features: Pick<ReferenceNote,"aspect"|"note">[]};
  return features.map(feature => ({...feature, moments: []}));
}

export async function analyseSavedVideo(client: TestSdkClient, studio: string, path: string, signal: AbortSignal) {
  const { data, error } = await client.storage.from(bucket).download(path, {}, { signal });
  if (error) throw new Error("Couldn’t load the video for analysis. Try again.");
  signal.throwIfAborted();
  return analyseVideo(client, studio, data, signal);
}
