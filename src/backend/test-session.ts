import { createClient } from "@supabase/supabase-js";
import type { SupportedStorage } from "@supabase/supabase-js";
import type { BriefRpc } from "./brief-draft-boundary";
import type { ProjectCreationRpc } from "./project-creation-boundary";
import { withTestRequestDeadline } from "./test-request-deadline";
import { productionStudioDatabase, productionStudioReady } from "./production-studio-config";
import type { TestConnectionConfig } from "./connected-test-workflow";

const testUrl = "https://ujfxeoyfpobxvvhdxqnu.supabase.co";
const commands = new Set([
  "read_project_access", "read_brief_workflow", "share_brief", "transition_brief",
  "read_session_access", "read_creation_context", "create_project_from_template",
  "read_project_initial_snapshot", "read_brief_draft", "save_brief_draft",
  "read_internal_project_chat", "send_internal_project_message",
  "read_internal_cut_review", "add_internal_cut_note",
]);

/** Disabled until explicitly configured. No client, storage or network side
 * effects on ordinary mock routes. Use only the existing publishable key.
 * This factory alone does not authorise password entry. The public-test mode
 * and exact HTTPS origin are checked by the connected workflow.
 */
export function createTestClient(config: { enabled?: string; url?: string; publishableKey?: string },
  googlePkce?: { storageKey: string; storage: SupportedStorage }) {
  if (config.enabled !== "true") return null;
  if (config.url !== testUrl || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey ?? "")) {
    throw new Error("The isolated test connection is not configured");
  }
  return studioClient(testUrl, config.publishableKey!, googlePkce);
}

export function createStudioClient(config: TestConnectionConfig, origin: string,
  googlePkce: { storageKey: string; storage: SupportedStorage }) {
  if (config.deploymentMode !== "production") return createTestClient(config, googlePkce);
  return productionStudioReady(config, origin) ? studioClient(productionStudioDatabase, config.publishableKey!, googlePkce) : null;
}

function studioClient(url: string, key: string, googlePkce?: { storageKey: string; storage: SupportedStorage }) {
  return createClient(url, key, {
    db: { schema: "brisk_test_api" },
    auth: { persistSession: Boolean(googlePkce), autoRefreshToken: true, detectSessionInUrl: false,
      ...(googlePkce ? { flowType: "pkce" as const, ...googlePkce } : {}) },
  });
}

type Reply = { data: unknown; error: { code?: string; revalidate?: boolean } | null };
export type TestSessionPort = {
  getUser(): Promise<{ id: string; email?: string } | null>;
  rpc(command: string, parameters: Readonly<Record<string, unknown>>, signal?: AbortSignal): PromiseLike<Reply>;
  onIdentityChange(callback: (id: string | null, event?: string) => void): () => void;
};

export type TestSdkClient = NonNullable<ReturnType<typeof createTestClient>>;

export function supabaseSessionPort(client: TestSdkClient): TestSessionPort {
  return {
    async getUser() {
      const { data, error } = await client.auth.getUser();
      if (error) {
        // Absence/rejection is different from an unreachable Auth service.
        if (error.status === 401 || error.status === 403 || error.name === "AuthSessionMissingError"
          || ["bad_jwt", "session_not_found", "user_not_found", "refresh_token_not_found", "refresh_token_already_used"].includes(error.code ?? "")) return null;
        throw new TestSessionError("ACCESS_UNVERIFIED");
      }
      return data.user ? { id: data.user.id, ...(data.user.email_confirmed_at ? { email: data.user.email } : {}) } : null;
    },
    rpc(command, parameters, signal) {
      const call = client.schema("brisk_test_api").rpc(command, parameters);
      if (["send_internal_project_message", "read_internal_project_chat", "read_internal_cut_review", "add_internal_cut_note", "read_internal_review_pilot"].includes(command)) {
        call.retry(false);
        if (signal) call.abortSignal(signal);
      }
      return call;
    },
    onIdentityChange(callback) {
      const { data } = client.auth.onAuthStateChange((event, session) => callback(session?.user.id ?? null, event));
      return () => data.subscription.unsubscribe();
    },
  };
}

export class TestSessionError extends Error {
  constructor(readonly code: string) {
    super(code === "40001" ? "This work changed. Reload before saving again."
      : code === "42501" ? "Active workspace access is required."
      : code === "SESSION_CHANGED" ? "The signed-in session changed. Reopen this work."
      : "The test request failed. No success was confirmed.");
    this.name = "TestSessionError";
  }
}

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

/** A scope is bound to one signed-in identity and one session generation.
 * Callers must clear their editor/retry state through onInvalidate. All requests
 * recheck live membership; database authorisation remains authoritative.
 * No mock identities, cached drafts, invitation or release endpoints are used.
 */
export function createTestSession(port: TestSessionPort, onInvalidate: () => void, initialIdentity: string | null = null) {
  let generation = 0;
  // Seed only the identity returned by successful Auth. Its asynchronous
  // INITIAL_SESSION notification is not a change; live user and membership
  // verification below still authorise every scope and request.
  let identity: string | null = initialIdentity;
  let disposed = false;
  let suspended = false;
  function invalidate() {
    generation += 1;
    onInvalidate();
  }
  const unsubscribe = port.onIdentityChange((next, event) => {
    if (disposed) return;
    // Sign-out invalidates even before an identity has been established.
    if (event === "SIGNED_OUT" || next !== identity) {
      identity = next;
      invalidate();
    }
  });
  function check(version: number) {
    if (disposed || generation !== version) throw new TestSessionError("SESSION_CHANGED");
  }
  async function currentUser(version: number) {
    try {
      const user = await withTestRequestDeadline(() => port.getUser());
      check(version);
      return user;
    } catch {
      check(version);
      suspended = true;
      throw new TestSessionError("ACCESS_UNVERIFIED");
    }
  }
  function requireVerified(version: number) {
    check(version);
    if (suspended) throw new TestSessionError("ACCESS_UNVERIFIED");
  }
  async function authority(version: number, command: string, parameters: Readonly<Record<string, unknown>>) {
    try { return await call(version, command, parameters); }
    catch (error) {
      // This is an authority READ, not the user's mutation. A cancelled query,
      // unavailable schema or other service error cannot prove lost membership
      // or rollback of a mutation that already completed before this check.
      if (error instanceof TestSessionError && ["SESSION_CHANGED", "42501", "PGRST301", "PGRST302", "PGRST303"].includes(error.code)) throw error;
      suspended = true; throw new TestSessionError("ACCESS_UNVERIFIED");
    }
  }
  async function call(version: number, command: string, parameters: Readonly<Record<string, unknown>>) {
    check(version);
    if (!commands.has(command)) throw new TestSessionError("42501");
    let result: Reply;
    try {
      result = await withTestRequestDeadline(signal => port.rpc(command, parameters, signal));
    } catch {
      check(version);
      throw new TestSessionError("NETWORK");
    }
    check(version);
    if (result.error) {
      // HTTP can report lost authority after a write was submitted. Hide the
      // draft and preserve the original retry until live access is rechecked.
      if (result.error.revalidate) {
        suspended = true;
        throw new TestSessionError("ACCESS_UNVERIFIED");
      }
      const rawCode = result.error.code ?? "";
      // A transport failure returned by the SDK has no confirmed SQL outcome.
      // PT409 is the Brief RPC's non-retryable stale-input rejection. Keep the
      // existing internal conflict marker and HTTP/UI contract during rollout.
      const code = rawCode === "PT409" && command === "save_brief_draft" ? "40001"
        : /^(?:[0-9A-Z]{5}|PGRST[0-9]{3})$/.test(rawCode) ? rawCode : "NETWORK";
      if (["PGRST301", "PGRST302", "PGRST303"].includes(code)
        || (code === "42501" && !["share_brief", "transition_brief"].includes(command))) invalidate();
      throw new TestSessionError(code);
    }
    return result.data;
  }
  async function verify(version: number, userId: string, studioId: string) {
    check(version);
    const user = await currentUser(version);
    check(version);
    if (!user || user.id !== userId) {
      identity = user?.id ?? null;
      invalidate();
      throw new TestSessionError("SESSION_CHANGED");
    }
    const access = object(await authority(version, "read_session_access", {}));
    const memberships = access?.studio_memberships;
    if (access?.user_id !== userId || !Array.isArray(memberships)
      || !memberships.some((value) => {
        const member = object(value);
        return member?.studio_id === studioId && ["studio_admin", "studio_staff"].includes(String(member.access_level));
      })) {
      invalidate();
      throw new TestSessionError("42501");
    }
  }
  return {
    async openStudio(studioId: string) {
      if (disposed) throw new TestSessionError("SESSION_CHANGED");
      const before = generation;
      const user = await currentUser(before);
      check(before);
      if (!user) {
        invalidate();
        throw new TestSessionError("42501");
      }
      if (identity !== null && identity !== user.id) {
        invalidate();
        throw new TestSessionError("SESSION_CHANGED");
      }
      if (identity !== user.id) {
        identity = user.id;
        invalidate();
      }
      const version = generation;
      await verify(version, user.id, studioId);
      const rpc = async (command: string, parameters: Readonly<Record<string, unknown>>) => {
        requireVerified(version);
        await verify(version, user.id, studioId);
        if (parameters.p_studio_id !== undefined && parameters.p_studio_id !== studioId) {
          throw new TestSessionError("42501");
        }
        requireVerified(version);
        const result = await call(version, command, parameters).catch(async (error: unknown) => {
          if (["share_brief", "transition_brief"].includes(command) && error instanceof TestSessionError && error.code !== "NETWORK") {
            await verify(version, user.id, studioId);
          }
          throw error;
        });
        // Do not display data after revocation while a request was in flight.
        await verify(version, user.id, studioId);
        requireVerified(version);
        if (result === null) invalidate();
        return result;
      };
      return Object.freeze({
        revalidate: async () => { await verify(version, user.id, studioId); check(version); suspended = false; },
        briefRpc: rpc as BriefRpc,
        creationRpc: rpc as ProjectCreationRpc,
        workflowRpc: rpc,
        readCreationContext: () => rpc("read_creation_context", { p_studio_id: studioId }),
        readInitialSnapshot: (projectId: string) => rpc("read_project_initial_snapshot", { p_project_id: projectId }),
      });
    },
    /** Project Client / assigned Freelancer scope; no Studio setup or sharing authority. */
    async openProject(studioId: string, clientId: string, projectId: string) {
      if (disposed) throw new TestSessionError("SESSION_CHANGED");
      const before = generation;
      const user = await currentUser(before); check(before);
      if (!user) { invalidate(); throw new TestSessionError("42501"); }
      if (identity !== null && identity !== user.id) { invalidate(); throw new TestSessionError("SESSION_CHANGED"); }
      if (identity !== user.id) { identity = user.id; invalidate(); }
      const version = generation;
      let scopeSide: "client" | "freelancer" | null = null;
      const verifyProject = async () => {
        const live = await currentUser(version); check(version);
        if (!live || live.id !== user.id) { invalidate(); throw new TestSessionError("SESSION_CHANGED"); }
        const access = object(await authority(version, "read_project_access", { p_project_id: projectId }));
        if (access?.user_id !== user.id || access.project_id !== projectId || access.studio_id !== studioId
          || access.client_company_id !== clientId || !["client", "freelancer"].includes(String(access.side))
          || (scopeSide !== null && access.side !== scopeSide)) {
          invalidate(); throw new TestSessionError("42501");
        }
        return access;
      };
      const initialAccess = await verifyProject(); scopeSide = initialAccess.side as "client" | "freelancer";
      const projectCommands = new Set(["read_project_access", "read_brief_draft", "save_brief_draft", "read_brief_workflow", "transition_brief"]);
      const rpc = async (command: string, parameters: Readonly<Record<string, unknown>>) => {
        requireVerified(version);
        if ((scopeSide === "freelancer" && command === "transition_brief") || !projectCommands.has(command) || parameters.p_project_id !== projectId || parameters.p_studio_id !== undefined) {
          throw new TestSessionError("42501");
        }
        await verifyProject();
        requireVerified(version);
        const result = await call(version, command, parameters).catch(async (error: unknown) => {
          if (command === "transition_brief" && error instanceof TestSessionError && error.code !== "NETWORK") await verifyProject();
          throw error;
        });
        await verifyProject();
        requireVerified(version);
        if (result === null) invalidate();
        return result;
      };
      return Object.freeze({ revalidate: async () => { await verifyProject(); check(version); suspended = false; },
        briefRpc: rpc as BriefRpc, workflowRpc: rpc,
        readProjectAccess: () => rpc("read_project_access", { p_project_id: projectId }) });
    },
    /** Invoke synchronously before awaiting SDK sign-out or a new sign-in. */
    clear: invalidate,
    dispose() { if (disposed) return; disposed = true; invalidate(); unsubscribe(); },
  };
}
