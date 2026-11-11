import { describe, expect, it, vi } from "vitest";
import { connectedWorkflow, testStudioId } from "./connected-test-workflow";
import { fixtureContext } from "./connected-test-fixtures";
import { createTestSession, type TestSdkClient, type TestSessionPort } from "./test-session";

const userId = "synthetic-user";
type User = { id: string };
type AuthSession = { user: User } | null;
type Listener = (event: string, session: AuthSession) => void;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

// No SDK network transport or credentials. Like GoTrueClient, registration
// returns synchronously and INITIAL_SESSION is delivered asynchronously.
function harness() {
  let current: AuthSession = { user: { id: userId } };
  const listeners = new Set<Listener>();
  const unsubscribe = vi.fn();
  const initial = vi.fn();
  const getUser = vi.fn(async () => ({ data: { user: current?.user ?? null }, error: null }));
  const rpc = vi.fn(async (command: string) => ({
    data: command === "read_session_access"
      ? { user_id: userId, studio_memberships: [{ studio_id: testStudioId, access_level: "studio_admin" }] }
      : fixtureContext,
    error: null,
  }));
  function emit(event: string, session: AuthSession) {
    current = session;
    for (const listener of listeners) listener(event, session);
  }
  const client = { auth: {
    signInWithPassword: vi.fn(async () => ({ data: { user: { id: userId } }, error: null })),
    getUser,
    onAuthStateChange(callback: Listener) {
      listeners.add(callback);
      queueMicrotask(() => {
        if (listeners.has(callback)) { initial(); callback("INITIAL_SESSION", current); }
      });
      return { data: { subscription: { unsubscribe() { listeners.delete(callback); unsubscribe(); } } } };
    },
    signOut: vi.fn(async () => { emit("SIGNED_OUT", null); return { error: null }; }),
    stopAutoRefresh: vi.fn(),
  }, schema: () => ({ rpc }) } as unknown as TestSdkClient;
  const invalidate = vi.fn();
  const workflow = connectedWorkflow(client, invalidate, () => true);
  return { workflow, getUser, rpc, emit, initial, unsubscribe, invalidate, listeners };
}

function signIn(h: ReturnType<typeof harness>) {
  return h.workflow.signIn("synthetic@example.test", "in-memory-fixture");
}

describe("asynchronous initial session lifecycle", () => {
  it("invalidates an initially null identity on genuine SIGNED_OUT during getUser", async () => {
    const lookup = deferred<User | null>();
    let notify!: Parameters<TestSessionPort["onIdentityChange"]>[0];
    const rpc = vi.fn(); const unsubscribe = vi.fn();
    const session = createTestSession({ getUser: () => lookup.promise, rpc,
      onIdentityChange(callback) { notify = callback; return unsubscribe; } }, vi.fn());
    const checked = expect(session.openStudio(testStudioId)).rejects.toMatchObject({ code: "SESSION_CHANGED" });
    notify(null, "SIGNED_OUT"); lookup.resolve({ id: userId });
    await checked; expect(rpc).not.toHaveBeenCalled(); session.dispose();
  });

  it("treats INITIAL_SESSION(null) as startup but still rejects a missing live user", async () => {
    const lookup = deferred<User | null>();
    let notify!: Parameters<TestSessionPort["onIdentityChange"]>[0];
    const rpc = vi.fn(); const invalidate = vi.fn();
    const session = createTestSession({ getUser: () => lookup.promise, rpc,
      onIdentityChange(callback) { notify = callback; return vi.fn(); } }, invalidate);
    const checked = expect(session.openStudio(testStudioId)).rejects.toMatchObject({ code: "42501" });
    notify(null, "INITIAL_SESSION"); expect(invalidate).not.toHaveBeenCalled();
    lookup.resolve(null); await checked; expect(rpc).not.toHaveBeenCalled(); session.dispose();
  });

  it("ignores delayed callbacks after disposal and unsubscribes exactly once", () => {
    let notify!: Parameters<TestSessionPort["onIdentityChange"]>[0];
    const unsubscribe = vi.fn(); const invalidate = vi.fn();
    const session = createTestSession({ getUser: async () => null, rpc: vi.fn(),
      onIdentityChange(callback) { notify = callback; return unsubscribe; } }, invalidate);
    session.dispose(); invalidate.mockClear();
    notify(userId, "INITIAL_SESSION"); notify(null, "SIGNED_OUT"); notify("other-user", "SIGNED_IN");
    session.dispose();
    expect(invalidate).not.toHaveBeenCalled(); expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("accepts INITIAL_SESSION during the first pending getUser before membership RPC", async () => {
    const h = harness(); const lookup = deferred<Awaited<ReturnType<typeof h.getUser>>>();
    h.getUser.mockReturnValueOnce(lookup.promise);
    const result = signIn(h);
    const checked = expect(result).resolves.toMatchObject({ studioRevision: 3 });
    await vi.waitFor(() => expect(h.initial).toHaveBeenCalledOnce());
    expect(h.getUser).toHaveBeenCalledOnce(); expect(h.rpc).not.toHaveBeenCalled();
    lookup.resolve({ data: { user: { id: userId } }, error: null });
    await checked;
    expect(h.rpc.mock.calls[0][0]).toBe("read_session_access");
    expect(h.rpc.mock.calls.some(([command]) => command === "read_creation_context")).toBe(true);
    h.workflow.dispose();
  });

  it.each([
    ["SIGNED_OUT", null],
    ["SIGNED_IN", { user: { id: "other-user" } }],
  ] as const)("rejects %s during the first user lookup", async (event, session) => {
    const h = harness(); const lookup = deferred<Awaited<ReturnType<typeof h.getUser>>>();
    h.getUser.mockReturnValueOnce(lookup.promise);
    const checked = expect(signIn(h)).rejects.toMatchObject({ code: "SESSION_CHANGED" });
    await vi.waitFor(() => expect(h.initial).toHaveBeenCalledOnce());
    h.emit(event, session); lookup.resolve({ data: { user: { id: userId } }, error: null });
    await checked; expect(h.rpc).not.toHaveBeenCalled(); h.workflow.dispose();
  });

  it("rejects sign-out and return to the same identity during initialisation", async () => {
    const h = harness(); const lookup = deferred<Awaited<ReturnType<typeof h.getUser>>>();
    h.getUser.mockReturnValueOnce(lookup.promise);
    const checked = expect(signIn(h)).rejects.toMatchObject({ code: "SESSION_CHANGED" });
    await vi.waitFor(() => expect(h.initial).toHaveBeenCalledOnce());
    h.emit("SIGNED_OUT", null); h.emit("SIGNED_IN", { user: { id: userId } });
    lookup.resolve({ data: { user: { id: userId } }, error: null });
    await checked; expect(h.rpc).not.toHaveBeenCalled(); h.workflow.dispose();
  });

  it.each([
    ["SIGNED_OUT", null],
    ["SIGNED_IN", { user: { id: "other-user" } }],
  ] as const)("drops a pending workspace response after %s", async (event, session) => {
    const h = harness(); await signIn(h);
    const response = deferred<Awaited<ReturnType<typeof h.rpc>>>();
    const original = h.rpc.getMockImplementation()!;
    h.rpc.mockImplementation((command) => command === "read_creation_context" ? response.promise : original(command));
    h.rpc.mockClear(); h.invalidate.mockClear();
    const checked = expect(h.workflow.loadContext()).rejects.toMatchObject({ code: "SESSION_CHANGED" });
    await vi.waitFor(() => expect(h.rpc.mock.calls.some(([command]) => command === "read_creation_context")).toBe(true));
    h.emit(event, session); response.resolve({ data: fixtureContext, error: null });
    await checked; expect(h.invalidate).toHaveBeenCalledOnce(); h.workflow.dispose();
  });

  it("unsubscribes and rejects a pending lookup on disposal", async () => {
    const h = harness(); const lookup = deferred<Awaited<ReturnType<typeof h.getUser>>>();
    h.getUser.mockReturnValueOnce(lookup.promise);
    const checked = expect(signIn(h)).rejects.toMatchObject({ code: "SESSION_CHANGED" });
    await vi.waitFor(() => expect(h.getUser).toHaveBeenCalledOnce());
    h.workflow.dispose(); expect(h.unsubscribe).toHaveBeenCalledOnce(); expect(h.listeners.size).toBe(0);
    h.invalidate.mockClear(); h.emit("SIGNED_OUT", null);
    lookup.resolve({ data: { user: { id: userId } }, error: null });
    await checked; expect(h.invalidate).not.toHaveBeenCalled(); expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each([
    [null, "42501"],
    [{ id: "other-user" }, "SESSION_CHANGED"],
  ] as const)("does not trust the Auth seed when live user verification returns %s", async (user, code) => {
    const h = harness();
    h.getUser.mockResolvedValueOnce({ data: { user }, error: null });
    await expect(signIn(h)).rejects.toMatchObject({ code });
    expect(h.rpc).not.toHaveBeenCalled(); h.workflow.dispose();
  });

  it("cancels the scheduled initial callback when disposed before its delivery", async () => {
    const h = harness();
    h.getUser.mockImplementationOnce(async () => {
      h.workflow.dispose();
      return { data: { user: { id: userId } }, error: null };
    });
    await expect(signIn(h)).rejects.toMatchObject({ code: "SESSION_CHANGED" });
    expect(h.initial).not.toHaveBeenCalled(); expect(h.unsubscribe).toHaveBeenCalledOnce();
    expect(h.listeners.size).toBe(0); expect(h.rpc).not.toHaveBeenCalled();
  });

  it("replaces the subscription on repeated sign-in without leaking old scopes", async () => {
    const h = harness(); await signIn(h); await signIn(h);
    expect(h.unsubscribe).toHaveBeenCalledOnce(); expect(h.listeners.size).toBe(1);
    expect(h.initial).toHaveBeenCalledTimes(2);
    h.workflow.dispose(); expect(h.unsubscribe).toHaveBeenCalledTimes(2); expect(h.listeners.size).toBe(0);
  });
});
