/** Server transport for the isolated synthetic slice. No browser session storage,
 * service-role key, arbitrary RPC forwarding or automatic mutation retry. */
import { createClient } from "@supabase/supabase-js";
import { resolveBriskTestOrigin } from "./google-studio-preview-config";
import type { BriefDraft } from "@/data/brief";
import { prepareBriefSave, readBriefDraft } from "./brief-draft-boundary";
import { prepareProjectCreation } from "./project-creation-boundary";
import { testClientId, testConnectionReady, testStudioId, type TestConnectionConfig } from "./connected-test-workflow";
import { createTestSession, TestSessionError, type TestSessionPort } from "./test-session";

const rpcNames = new Set(["read_session_access", "read_project_access", "create_project_from_template", "read_brief_draft", "save_brief_draft", "reserve_fake_brief_ai_attempt", "reserve_brief_ai_count", "record_brief_ai_count", "read_brief_ai_count", "reserve_brief_ai_generation"]);
const statusTrialRpcNames = new Set(["reserve_project_status_ai_count", "record_project_status_ai_count",
  "read_project_status_ai_count", "reserve_project_status_ai_generation"]);
const mutations = new Set(["create_project_from_template", "save_brief_draft", "reserve_fake_brief_ai_attempt"]);
const maxBodyBytes = 128 * 1024;
type Outcome = "not_submitted" | "rejected" | "unknown";
export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "INVALID_REQUEST");
  return value as Record<string, unknown>;
}
function keys(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).some((key) => !allowed.includes(key)) || allowed.some((key) => !(key in value))) {
    throw new HttpError(400, "INVALID_REQUEST");
  }
}
function uuid(value: unknown): string {
  if (typeof value !== "string" || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)) throw new HttpError(400, "INVALID_REQUEST");
  return value.toLowerCase();
}
function revision(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new HttpError(400, "INVALID_REQUEST");
  return value;
}
function content(value: unknown): BriefDraft {
  const draft = record(value); keys(draft, ["logline", "fields"]);
  for (const field of Object.values(record(draft.fields))) {
    keys(record(field), ["id", "label", "value", "required", "confidence", "source"]);
  }
  // The shared command boundary validates every field/value and excluded deadline.
  return draft as BriefDraft;
}
export async function readTestJsonBody(request: Pick<Request, "headers" | "body">, limit = maxBodyBytes) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new HttpError(415, "JSON_REQUIRED");
  }
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) throw new HttpError(413, "BODY_TOO_LARGE");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "INVALID_REQUEST");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new HttpError(413, "BODY_TOO_LARGE"); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return record(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "INVALID_REQUEST");
  } finally { reader.releaseLock(); }
}
function response(status: number, value: unknown) {
  return Response.json(value, { status, headers: {
    "Cache-Control": "private, no-store", "Vary": "Authorization, Origin", "X-Content-Type-Options": "nosniff",
  } });
}

/** A new SDK client per HTTP request. The JWT is verified by Auth, and the same
 * bearer token reaches PostgREST so RLS/SQL use the caller, not an admin identity. */
export function bearerSessionPort(config: TestConnectionConfig, token: string, fetcher: typeof fetch = fetch): TestSessionPort {
  if (!testConnectionReady(config, config.publicTestOrigin ?? "")) throw new HttpError(503, "TEST_UNAVAILABLE");
  const permittedRpc = (name: string) => rpcNames.has(name) || statusTrialRpcNames.has(name) || name === "check_internal_cut_playback";
  return createScopedBearerSessionPort(config.url!, config.publishableKey!, token, permittedRpc, fetcher);
}

export function createScopedBearerSessionPort(url: string, publishableKey: string, token: string,
  permittedRpc: (name: string) => boolean, fetcher: typeof fetch = fetch): TestSessionPort {
  const client = createClient(url, publishableKey, {
    db: { schema: "brisk_test_api", retry: false },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: (input, init) => {
      const destination = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      const rpc = destination.pathname.startsWith("/rest/v1/rpc/") ? destination.pathname.slice("/rest/v1/rpc/".length) : null;
      if (destination.origin !== url || (destination.pathname !== "/auth/v1/user" && !permittedRpc(rpc ?? ""))) {
        throw new Error("Unsupported session destination");
      }
      return fetcher(input, { ...init, redirect: "error", cache: "no-store" });
    } },
  });
  return {
    async getUser() {
      const { data, error } = await client.auth.getUser(token);
      if (error) {
        if (error.status === 401 || error.status === 403 || error.name === "AuthSessionMissingError"
          || ["bad_jwt", "session_not_found", "user_not_found", "refresh_token_not_found", "refresh_token_already_used"].includes(error.code ?? "")) return null;
        throw new TestSessionError("ACCESS_UNVERIFIED");
      }
      return data.user ? { id: data.user.id, ...(data.user.email_confirmed_at ? { email: data.user.email } : {}) } : null;
    },
    rpc(command, parameters, signal) {
      if (!permittedRpc(command)) throw new TestSessionError("42501");
      const call = client.schema("brisk_test_api").rpc(command, parameters).retry(false);
      return signal ? call.abortSignal(signal) : call;
    },
    // Immutable bearer token and fresh client per request: no persistent session
    // or background subscription. Every operation still performs live checks.
    onIdentityChange: () => () => {},
  };
}

export function createHttpTestApi(config: TestConnectionConfig,
  makePort: (config: TestConnectionConfig, token: string) => TestSessionPort = bearerSessionPort) {
  return async (request: Request, projectId?: string): Promise<Response> => {
    let session: ReturnType<typeof createTestSession> | undefined;
    const submission: { outcome: Outcome } = { outcome: "not_submitted" };
    try {
      const url = new URL(request.url);
      if (!testConnectionReady(config, url.origin)) throw new HttpError(503, "TEST_UNAVAILABLE");
      if ((request.headers.has("origin") && request.headers.get("origin") !== config.publicTestOrigin)
        || request.headers.get("sec-fetch-site") === "cross-site") throw new HttpError(403, "ORIGIN_DENIED");
      if (url.search) throw new HttpError(400, "INVALID_REQUEST");
      const create = projectId === undefined;
      if (create ? request.method !== "POST" : !["GET", "PUT"].includes(request.method)) throw new HttpError(405, "METHOD_NOT_ALLOWED");
      const match = /^Bearer ([A-Za-z0-9._~-]{1,8192})$/i.exec(request.headers.get("authorization") ?? "");
      if (!match) throw new HttpError(401, "AUTH_REQUIRED");
      const project = create ? undefined : uuid(projectId);
      const write = request.method !== "GET";
      const key = request.headers.get("idempotency-key") ?? "";
      if (write && (key.length < 16 || key.length > 200 || /[^\x21-\x7e]/.test(key))) throw new HttpError(400, "INVALID_IDEMPOTENCY_KEY");
      const input = write ? await readTestJsonBody(request) : null;
      // All untrusted input is validated before a mutation can be submitted.
      let preparedCreate: ReturnType<typeof prepareProjectCreation> | undefined;
      let preparedSave: ReturnType<typeof prepareBriefSave> | undefined;
      try {
        if (create) {
          keys(input!, ["name", "templateRevisionId", "expectedStudioRevision"]);
          if (typeof input!.name !== "string" || input!.name.length > 500) throw new HttpError(400, "INVALID_REQUEST");
          preparedCreate = prepareProjectCreation({ studioId: testStudioId, clientId: testClientId,
            name: input!.name, templateRevisionId: uuid(input!.templateRevisionId),
            expectedStudioRevision: revision(input!.expectedStudioRevision), idempotencyKey: key });
        } else if (write) {
          keys(input!, ["content", "expectedProjectRevision", "expectedBriefRevisionId"]);
          preparedSave = prepareBriefSave({ projectId: project!, content: content(input!.content),
            expectedProjectRevision: revision(input!.expectedProjectRevision),
            expectedBriefRevisionId: input!.expectedBriefRevisionId === null ? null : uuid(input!.expectedBriefRevisionId), idempotencyKey: key });
        }
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(422, "INVALID_COMMAND");
      }
      const port = makePort(config, match[1]);
      const user = await port.getUser();
      if (!user) throw new HttpError(401, "AUTH_REQUIRED");
      const guarded: TestSessionPort = { ...port, async rpc(command, parameters) {
        if (!rpcNames.has(command)) throw new TestSessionError("42501");
        if (mutations.has(command)) submission.outcome = "unknown";
        const reply = await port.rpc(command, parameters);
        if (mutations.has(command) && reply.error && /^(?:[0-9A-Z]{5}|PGRST[0-9]{3})$/.test(reply.error.code ?? "")) submission.outcome = "rejected";
        return reply;
      } };
      session = createTestSession(guarded, () => {}, user.id);
      if (preparedCreate) {
        const scope = await session.openStudio(testStudioId);
        // Do not compare to the latest template/revision before replaying an
        // idempotent creation: the database owns the original captured snapshot.
        const receipt = await preparedCreate.execute(scope.creationRpc);
        return response(201, { data: receipt });
      }
      const accessReply = await guarded.rpc("read_project_access", { p_project_id: project! });
      if (accessReply.error) throw new TestSessionError(accessReply.error.code ?? "ACCESS_UNVERIFIED");
      if (!accessReply.data || typeof accessReply.data !== "object" || Array.isArray(accessReply.data)) throw new HttpError(403, "ACCESS_DENIED");
      const access = accessReply.data as Record<string, unknown>;
      if (access.user_id !== user.id || access.project_id !== project || access.studio_id !== testStudioId
        || access.client_company_id !== testClientId || !["studio", "client", "freelancer"].includes(String(access.side))) throw new HttpError(403, "ACCESS_DENIED");
      const scope = access.side === "studio" ? await session.openStudio(testStudioId)
        : await session.openProject(testStudioId, testClientId, project!);
      if (preparedSave) return response(200, { data: await preparedSave.execute(scope.briefRpc) });
      const snapshot = await readBriefDraft(scope.briefRpc, project!);
      if (!snapshot) throw new HttpError(403, "ACCESS_DENIED");
      if (snapshot.brief) {
        // Never return unexpected internal fields or excluded deadline content.
        try { prepareBriefSave({ projectId: project!, expectedProjectRevision: snapshot.projectRevision,
          expectedBriefRevisionId: snapshot.brief.revisionId, content: content(snapshot.brief.content), idempotencyKey: "read-validation-only" });
        } catch { throw new HttpError(503, "INVALID_RESPONSE"); }
      }
      return response(200, { data: snapshot });
    } catch (error) {
      let status = 503; let code = "ACCESS_UNVERIFIED"; let retry = "same_request";
      if (error instanceof HttpError) { status = error.status; code = error.code; retry = "none"; }
      else if (error instanceof TestSessionError) {
        if (error.code === "40001") { status = 409; code = "40001"; retry = "reconcile"; }
        else if (error.code === "23505") { status = 409; code = "23505"; retry = "none"; }
        else if (["42501", "SESSION_CHANGED", "PGRST301", "PGRST302", "PGRST303"].includes(error.code)) {
          status = error.code === "42501" ? 403 : 401; code = error.code; retry = "none";
        } else if (["22023", "22P02", "23514", "23502"].includes(error.code)) { status = 422; code = error.code; retry = "none"; }
        else if (error.code === "P0002") { status = 404; code = "NOT_FOUND"; retry = "none"; }
      }
      if (submission.outcome === "unknown" && (status === 401 || status === 403)) retry = "revalidate_then_same_request";
      return response(status, { error: { code, retry, outcome: submission.outcome,
        message: status === 409 ? "Saved work changed. Preserve your draft and reconcile before another save."
          : "The request could not be confirmed. Keep unsaved work; no automatic retry was made." } });
    } finally { session?.dispose(); }
  };
}

export function httpTestEnvironment(): TestConnectionConfig {
  return { enabled: process.env.NEXT_PUBLIC_BRISK_TEST_ENABLED, url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    deploymentMode: process.env.BRISK_TEST_DEPLOYMENT_MODE, publicTestOrigin: resolveBriskTestOrigin(),
    simulatedAi: process.env.BRISK_TEST_SIMULATED_AI,
    durableFakeAi: process.env.BRISK_TEST_DURABLE_AI_FAKE, runtimeEnvironment: process.env.VERCEL_ENV };
}
