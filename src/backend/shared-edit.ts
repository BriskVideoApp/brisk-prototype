import type { TestSdkClient } from "./test-session";
import { withTestRequestDeadline } from "./test-request-deadline";
import type { ReviewComment, ReviewVersionStatus } from "@/components/video-review/types";

export type EditScope = { studio: string; project: string } | { clientProject: string };
export type SharedEditVersion = {
  id: string;
  label: string;
  number: number;
  fileName: string;
  bytes: number;
  durationSeconds: number;
  uploadedAt: string;
  uploadedBy: string;
  releasedToClient: boolean;
};
export type EditNotes = { comments: ReviewComment[]; statuses: Record<string, ReviewVersionStatus> };
export type EditSnapshot = EditNotes & { revision: number; versions: SharedEditVersion[]; people: Record<string, string> };
export const emptyEditNotes: EditNotes = { comments: [], statuses: {} };

export class EditSyncError extends Error {
  constructor(readonly code: string) {
    super(code === "40001" ? "This review changed in another session."
      : code === "42501" ? "This account can’t access the review."
      : "Brisk couldn’t verify the shared review.");
  }
}

type WithClient = <T>(run: (client: TestSdkClient) => Promise<T>) => Promise<T>;
type CutMediaRequest = { action: "start" | "finish" | "playback"; version: string; name?: string; bytes?: number };

export function sharedEditAccess(withClient: WithClient, scope: EditScope, actor?: string, syncProject?: () => Promise<void>) {
  let projectLoaded = false;
  const clientScope = "clientProject" in scope;
  const keys = clientScope ? { p_client_project: scope.clientProject } : { p_studio: scope.studio, p_project: scope.project };

  async function command(name: string, params: Record<string, unknown> = {}, signal?: AbortSignal) {
    return withClient(async client => {
      if (actor) {
        const session = await client.auth.getSession();
        if (session.error || session.data.session?.user.id !== actor) throw new EditSyncError("42501");
      }
      const result = await withTestRequestDeadline(deadline => client.schema("brisk_test_api")
        .rpc(name, { ...keys, ...params }).retry(false).abortSignal(signal ? AbortSignal.any([signal, deadline]) : deadline));
      if (result.error) throw new EditSyncError(result.status === 401 ? "42501" : result.error.code);
      return result.data;
    });
  }

  async function media(request: CutMediaRequest, signal?: AbortSignal) {
    return withClient(async client => {
      const session = await client.auth.getSession();
      if (session.error || !session.data.session || (actor && session.data.session.user.id !== actor)) throw new EditSyncError("42501");
      return withTestRequestDeadline(async deadline => {
        const response = await fetch("/api/studio/edit-media", {
          method: "POST", redirect: "error", credentials: "same-origin", cache: "no-store",
          headers: { Authorization: `Bearer ${session.data.session!.access_token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ ...scope, ...request }),
          signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        });
        const data = await response.json();
        if (!response.ok) throw new EditSyncError(response.status === 401 || response.status === 403 ? "42501" : data.code);
        return data;
      });
    });
  }

  return {
    async read(signal?: AbortSignal): Promise<EditSnapshot> {
      if (!projectLoaded) await syncProject?.();
      const result = await command("read_work_edit", {}, signal);
      if (!Number.isSafeInteger(result?.revision) || !Array.isArray(result.versions) || !Array.isArray(result.comments)
        || !result.statuses || !result.people) throw new EditSyncError("INVALID_RESPONSE");
      projectLoaded = true;
      return result;
    },
    async save(revision: number, document: EditNotes): Promise<number> {
      const result = await command("save_work_edit_notes", { p_revision: revision, p_document: document });
      if (!Number.isSafeInteger(result)) throw new EditSyncError("INVALID_RESPONSE");
      return result;
    },
    async reviewLink(version: string, action: "status" | "create" | "revoke", signal?: AbortSignal): Promise<string | null> {
      if (clientScope) throw new EditSyncError("42501");
      return withClient(async client => {
        const session = await client.auth.getSession();
        if (session.error || !session.data.session || (actor && session.data.session.user.id !== actor)) throw new EditSyncError("42501");
        return withTestRequestDeadline(async deadline => {
          const response = await fetch("/api/studio/edit-review-link", {
            method: "POST", redirect: "error", credentials: "same-origin", cache: "no-store",
            headers: { Authorization: `Bearer ${session.data.session!.access_token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ ...scope, action, version }),
            signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
          });
          const data = await response.json();
          if (!response.ok) throw new EditSyncError(data.code);
          return data.token;
        });
      });
    },
    async release(version: string) { await command("release_work_edit", { p_version: version }); },
    async comment(version: string, id: string, body: string, seconds?: number) {
      await command("add_released_edit_note", { p_version: version, p_note: id, p_body: body, p_seconds: seconds });
    },
    async upload(file: File, version: string, signal: AbortSignal, started: () => void) {
      const result = await media({ action: "start", version, name: file.name, bytes: file.size }, signal);
      const address = new URL(result.url);
      if (address.protocol !== "https:" || !["storage.googleapis.com", "uploads.mux.com"].includes(address.hostname))
        throw new EditSyncError("INVALID_UPLOAD");
      started();
      const transfer = await fetch(address, { method: "PUT", body: file, credentials: "omit", redirect: "error", signal });
      if (!transfer.ok) throw new EditSyncError("UPLOAD_FAILED");
    },
    async finish(version: string, signal?: AbortSignal) {
      const result = await media({ action: "finish", version }, signal);
      return result.ready === true;
    },
    async playback(version: string, signal?: AbortSignal): Promise<{ url: string; expiresAt: string }> {
      const result = await media({ action: "playback", version }, signal);
      const url = new URL(result.url);
      if (url.origin !== "https://stream.mux.com" || !Number.isFinite(Date.parse(result.expiresAt))) throw new EditSyncError("INVALID_PLAYBACK");
      return { url: url.href, expiresAt: result.expiresAt };
    },
  };
}
export type SharedEditAccess = ReturnType<typeof sharedEditAccess>;

export function editNotesFingerprint(notes: EditNotes) {
  return JSON.stringify(notes, (_key, value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const object = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(object).sort().map(key => [key, object[key]]));
  });
}
