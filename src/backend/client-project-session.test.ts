import { describe, expect, it, vi } from "vitest";
import { createTestSession, type TestSessionPort } from "./test-session";
const studio = "studio", client = "client", project = "project", user = "user";
function harness() {
  let access: Record<string, unknown> | null = { studio_id: studio, client_company_id: client, project_id: project, user_id: user, side: "client" };
  let identity: string | null = user;
  let listener!: Parameters<TestSessionPort["onIdentityChange"]>[0];
  const operation = vi.fn(async () => ({ data: { content: "synthetic" } as unknown, error: null }));
  const rpc = vi.fn(async (command: string) => command === "read_project_access" ? { data: access, error: null } : operation());
  const clear = vi.fn(); const unsubscribe = vi.fn();
  const session = createTestSession({ getUser: async () => identity ? { id: identity } : null, rpc,
    onIdentityChange(cb) { listener = cb; return unsubscribe; } }, clear, user);
  return { session, rpc, operation, clear, unsubscribe,
    access(value: typeof access) { access = value; },
    emit(next: string | null, event: string) { identity = next; listener(next, event); } };
}
describe("restricted named Client project scope", () => {
  it("uses live project access without Studio creation membership and checks before/after RPC", async () => {
    const h = harness(); const s = await h.session.openProject(studio, client, project);
    h.rpc.mockClear();
    await s.briefRpc("save_brief_draft", { p_project_id: project });
    expect(h.rpc.mock.calls.map(([c]) => c)).toEqual(["read_project_access", "save_brief_draft", "read_project_access"]);
  });
  it.each([null, { user_id: "other", project_id: project, studio_id: studio, client_company_id: client, side: "client" },
    { user_id: user, project_id: "other", studio_id: studio, client_company_id: client, side: "client" },
    { user_id: user, project_id: project, studio_id: "other", client_company_id: client, side: "client" },
    { user_id: user, project_id: project, studio_id: studio, client_company_id: "other", side: "client" },
    { user_id: user, project_id: project, studio_id: studio, client_company_id: client, side: "studio" }])("rejects missing/mismatched project authority %j", async (access) => {
    const h = harness(); h.access(access);
    await expect(h.session.openProject(studio, client, project)).rejects.toMatchObject({ code: "42501" });
    expect(h.operation).not.toHaveBeenCalled();
  });
  it.each(["create_project_from_template", "read_creation_context", "read_project_initial_snapshot", "share_brief", "invite", "arbitrary"])("blocks command %s before transport", async (command) => {
    const h = harness(); const s = await h.session.openProject(studio, client, project); h.rpc.mockClear();
    await expect(s.workflowRpc(command, { p_project_id: project })).rejects.toMatchObject({ code: "42501" });
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it.each([{ p_project_id: "other" }, { p_project_id: project, p_studio_id: studio }, {}])("rejects unbound request %j", async (params) => {
    const h = harness(); const s = await h.session.openProject(studio, client, project); h.rpc.mockClear();
    await expect(s.briefRpc("save_brief_draft", params)).rejects.toMatchObject({ code: "42501" });
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("rejects revoked access before a write", async () => {
    const h = harness(); const s = await h.session.openProject(studio, client, project); h.access(null);
    await expect(s.briefRpc("save_brief_draft", { p_project_id: project })).rejects.toMatchObject({ code: "42501" });
    expect(h.operation).not.toHaveBeenCalled(); expect(h.clear).toHaveBeenCalledOnce();
  });
  it("drops response after in-flight membership revocation", async () => {
    const h = harness(); const s = await h.session.openProject(studio, client, project);
    h.operation.mockImplementation(async () => { h.access(null); return { data: "old content", error: null }; });
    await expect(s.briefRpc("read_brief_draft", { p_project_id: project })).rejects.toMatchObject({ code: "42501" });
  });
  it.each([[null, "SIGNED_OUT"], ["other-user", "SIGNED_IN"]] as const)("drops late response for %s %s", async (next, event) => {
    const h = harness(); const s = await h.session.openProject(studio, client, project);
    h.operation.mockImplementation(async () => { h.emit(next,event); return { data: "old content", error: null }; });
    await expect(s.briefRpc("read_brief_draft", { p_project_id: project })).rejects.toMatchObject({ code: "SESSION_CHANGED" });
    h.session.dispose(); h.session.dispose(); expect(h.unsubscribe).toHaveBeenCalledOnce();
  });
  it("retains INITIAL_SESSION identity without invalidating the scope", async () => {
    const h = harness(); const s = await h.session.openProject(studio, client, project); h.emit(user,"INITIAL_SESSION");
    await s.briefRpc("read_brief_draft", { p_project_id: project }); expect(h.clear).not.toHaveBeenCalled();
  });
});
