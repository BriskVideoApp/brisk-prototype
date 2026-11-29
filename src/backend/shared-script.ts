import { isSharedScriptDocument, type ReleasedScript, type SharedScriptDocument, type SharedScriptSnapshot } from "@/data/shared-script";
import type { TestSdkClient } from "./test-session";
import { withTestRequestDeadline } from "./test-request-deadline";

export class SharedScriptError extends Error {
  constructor(readonly code: string) {
    super(code === "40001" ? "A teammate saved a newer Script. Your edits are kept in this browser."
      : code === "42501" ? "This account can’t open this Script."
      : code === "22023" ? "The Script could not be saved or sent. Check the version content."
      : "Brisk couldn’t reach the shared Script. Try again.");
  }
}

export type SharedScriptAccess = {
  read(): Promise<SharedScriptSnapshot>;
  save(revision: number, document: SharedScriptDocument): Promise<{ revision: number; savedAt: string }>;
  release(revision: number, version: string): Promise<void>;
};

async function scriptCommand(client: TestSdkClient, name: string, args: Record<string, unknown>) {
  const result = await withTestRequestDeadline(signal => client.schema("brisk_test_api")
    .rpc(name, args).retry(false).abortSignal(signal));
  if (result.error) throw new SharedScriptError(result.status === 401 ? "42501" : result.error.code);
  return result.data;
}

export function sharedScriptAccess(withClient: <U>(run: (client: TestSdkClient) => Promise<U>) => Promise<U>,
  studio: string, project: string, actor: string, syncProject: () => Promise<void>): SharedScriptAccess {
  let verifiedProject = false;
  function inSession<T>(run: (client: TestSdkClient) => Promise<T>) {
    return withClient(async client => {
      const session = await client.auth.getSession();
      if (session.error || session.data.session?.user.id !== actor) throw new SharedScriptError("42501");
      return run(client);
    });
  }
  const keys = { p_studio: studio, p_project: project };
  return {
    read: () => inSession(async client => {
      if (!verifiedProject) await syncProject();
      const result = await scriptCommand(client, "read_work_script", keys);
      if (!result || !Number.isSafeInteger(result.revision) || result.revision < 0
        || (result.revision === 0 ? result.document !== null : !isSharedScriptDocument(result.document))
        || (result.revision > 0 && typeof result.savedAt !== "string")) {
        throw new SharedScriptError("BAD_SNAPSHOT");
      }
      verifiedProject = true;
      return result as SharedScriptSnapshot;
    }),
    save: (revision, document) => inSession(async client => {
      const result = await scriptCommand(client, "save_work_script", { ...keys, p_revision: revision, p_document: document });
      if (!result || !Number.isSafeInteger(result.revision) || result.revision < 1 || typeof result.savedAt !== "string") {
        throw new SharedScriptError("BAD_RECEIPT");
      }
      return { revision: result.revision, savedAt: result.savedAt };
    }),
    release: (revision, version) => inSession(async client => {
      const result = await scriptCommand(client, "release_work_script", { ...keys, p_revision: revision, p_version: version });
      if (!result || typeof result.releasedAt !== "string") throw new SharedScriptError("BAD_RECEIPT");
    }),
  };
}

export async function readReleasedScript(client: TestSdkClient, project: string): Promise<ReleasedScript | null> {
  const result = await scriptCommand(client, "read_released_work_script", { p_project: project });
  if (result === null) return null;
  if (typeof result?.label !== "string" || typeof result?.releasedAt !== "string" || !Array.isArray(result?.rows)) {
    throw new SharedScriptError("BAD_SNAPSHOT");
  }
  return result;
}
