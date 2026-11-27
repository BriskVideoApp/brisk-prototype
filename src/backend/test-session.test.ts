import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestClient, createTestSession, type TestSessionPort } from "./test-session";
import { prepareBriefSave, readBriefDraft } from "./brief-draft-boundary";
import { prepareProjectCreation } from "./project-creation-boundary";
import { createInitialBriefFields } from "@/data/brief";

afterEach(() => vi.useRealTimers());

const studio = "50000000-0000-0000-0000-000000000001";
const project = "50000000-0000-0000-0000-000000000002";
const user = "50000000-0000-0000-0000-000000000003";
function harness() {
  let id: string | null = user;
  let memberships: unknown[] = [{ studio_id: studio, access_level: "studio_admin" }];
  let listener: (id: string | null) => void = () => {};
  const operation = vi.fn<TestSessionPort["rpc"]>().mockResolvedValue({ data: {}, error: null });
  const port: TestSessionPort = {
    getUser: async () => id ? { id } : null,
    rpc: async (command, parameters) => command === "read_session_access"
      ? { data: { user_id: id, studio_memberships: memberships }, error: null }
      : operation(command, parameters),
    onIdentityChange(callback) { listener = callback; return vi.fn(); },
  };
  const clear = vi.fn();
  const session = createTestSession(port, clear);
  return { session, operation, clear, port,
    identity(next: string | null) { id = next; listener(next); },
    memberships(next: unknown[]) { memberships = next; },
  };
}

describe("isolated test session transport", () => {
  it("has no client in mock mode and rejects other hosts and privileged key formats", () => {
    expect(createTestClient({})).toBeNull();
    expect(() => createTestClient({ enabled: "true", url: "https://elsewhere.test", publishableKey: "sb_publishable_fixture" })).toThrow();
    for (const publishableKey of ["sb_secret_fixture", "eyJ.fixture", ""]) {
      expect(() => createTestClient({ enabled: "true", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey })).toThrow();
    }
  });

  it.each([{ memberships: [] }, { memberships: [{ studio_id: studio, access_level: "client_owner" }] },
    { memberships: [{ studio_id: project, access_level: "studio_admin" }] }])("denies absent or out-of-scope active membership $memberships", async ({ memberships }) => {
    const h = harness(); h.memberships(memberships);
    await expect(h.session.openStudio(studio)).rejects.toMatchObject({ code: "42501" });
    expect(h.operation).not.toHaveBeenCalled();
  });

  it("denies a revoked membership before sending a command and clears the editor", async () => {
    const h = harness(); const scope = await h.session.openStudio(studio);
    h.clear.mockClear(); h.memberships([]);
    await expect(scope.readCreationContext()).rejects.toMatchObject({ code: "42501" });
    expect(h.operation).not.toHaveBeenCalled(); expect(h.clear).toHaveBeenCalledOnce();
  });

  it.each(["identity", "membership"])("times out stalled %s verification without sending a mutation", async stalled => {
    const h = harness(); const scope = await h.session.openStudio(studio);
    let release!: () => void;
    if (stalled === "identity") vi.spyOn(h.port, "getUser").mockImplementationOnce(() => new Promise(resolve => { release = () => resolve({ id: user }); }));
    else vi.spyOn(h.port, "rpc").mockImplementationOnce(() => new Promise(resolve => {
      release = () => resolve({ data: { user_id: user, studio_memberships: [{ studio_id: studio, access_level: "studio_admin" }] }, error: null });
    }));
    vi.useFakeTimers();
    const checked = expect(scope.briefRpc("save_brief_draft", { p_project_id: project })).rejects.toMatchObject({ code: "ACCESS_UNVERIFIED" });
    await vi.advanceTimersByTimeAsync(30_001); await checked;
    release(); await vi.advanceTimersByTimeAsync(1);
    expect(h.operation).not.toHaveBeenCalled();
    await expect(scope.briefRpc("save_brief_draft", { p_project_id: project })).rejects.toMatchObject({ code: "ACCESS_UNVERIFIED" });
    await scope.revalidate();
    await scope.briefRpc("save_brief_draft", { p_project_id: project });
    expect(h.operation).toHaveBeenCalledOnce(); h.session.dispose();
  });

  it("drops a late response after account switching", async () => {
    const h = harness(); const scope = await h.session.openStudio(studio);
    let finish!: (result: { data: unknown; error: null }) => void;
    h.operation.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const pending = scope.readInitialSnapshot(project);
    await vi.waitFor(() => expect(h.operation).toHaveBeenCalledOnce());
    h.identity(project); finish({ data: { secret: "old session content" }, error: null });
    await expect(pending).rejects.toMatchObject({ code: "SESSION_CHANGED" });
  });

  it("invalidates old retry handles after signing out and back into the same account", async () => {
    const h = harness(); const scope = await h.session.openStudio(studio);
    h.identity(null); h.identity(user);
    await expect(scope.readCreationContext()).rejects.toMatchObject({ code: "SESSION_CHANGED" });
    expect(h.operation).not.toHaveBeenCalled();
  });

  it("drops results when membership is revoked during a request", async () => {
    const h = harness(); const scope = await h.session.openStudio(studio);
    h.operation.mockImplementation(async () => { h.memberships([]); return { data: {}, error: null }; });
    await expect(scope.readInitialSnapshot(project)).rejects.toMatchObject({ code: "42501" });
  });

  it("retries the exact prepared creation after an uncertain network failure", async () => {
    const h = harness(); const scope = await h.session.openStudio(studio);
    const command = prepareProjectCreation({ studioId: studio, clientId: project, templateRevisionId: studio,
      name: "Synthetic test", expectedStudioRevision: 3, idempotencyKey: "creation-retry-0001" });
    h.operation.mockRejectedValueOnce(new Error("Potentially sensitive transport detail"))
      .mockResolvedValueOnce({ data: { project_id: project, project_code: "synth001", project_revision: 1,
        studio_revision: 4, brief_revision_id: studio, template_id: studio, template_revision_id: studio }, error: null });
    await expect(command.execute(scope.creationRpc)).rejects.toMatchObject({ code: "NETWORK" });
    await expect(command.execute(scope.creationRpc)).resolves.toMatchObject({ projectId: project });
    expect(h.operation.mock.calls[0]).toEqual(h.operation.mock.calls[1]);
  });

  it.each(["40001", "PT409"])("preserves stale-save rejection %s without rebasing or another write", async code => {
    const h = harness(); const scope = await h.session.openStudio(studio);
    h.operation.mockResolvedValue({ data: null, error: { code } });
    const save = prepareBriefSave({ projectId: project, expectedProjectRevision: 2, expectedBriefRevisionId: null,
      idempotencyKey: "partial-brief-0001", content: { logline: "Partial", fields: createInitialBriefFields() } });
    await expect(save.execute(scope.briefRpc)).rejects.toMatchObject({ code: "40001" });
    expect(h.operation).toHaveBeenCalledOnce();
  });

  it("reads the partial Brief afresh in an independent session", async () => {
    const content = { logline: "Synthetic partial Brief", fields: createInitialBriefFields() };
    content.fields.deliverables.value = JSON.stringify([{ name: "Main Video", deadline: "", usesProjectDeadline: false }]);
    let stored: typeof content | null = null;
    const first = harness(); const scope = await first.session.openStudio(studio);
    first.operation.mockImplementation(async (_command, parameters) => {
      stored = parameters.p_content as typeof content;
      return { data: { revision_id: studio, revision_number: 2, project_revision: 3 }, error: null };
    });
    await prepareBriefSave({ projectId: project, expectedProjectRevision: 2, expectedBriefRevisionId: null, idempotencyKey: "partial-brief-0002", content }).execute(scope.briefRpc);
    first.session.dispose();
    const second = harness(); const fresh = await second.session.openStudio(studio);
    second.operation.mockResolvedValue({ data: { project_id: project, project_revision: 3,
      brief: { revision_id: studio, revision_number: 2, schema_version: 1, content: stored } }, error: null });
    expect((await readBriefDraft(fresh.briefRpc, project))?.brief?.content).toEqual(content);
    expect(first.operation.mock.calls.map(([command]) => command)).toEqual(["save_brief_draft"]);
    expect(second.operation.mock.calls.map(([command]) => command)).toEqual(["read_brief_draft"]);
  });

  it("denies unsupported commands and foreign Studio parameters before transport", async () => {
    const h = harness(); const scope = await h.session.openStudio(studio);
    await expect(scope.creationRpc("save_studio_brief_template", { p_studio_id: studio })).rejects.toMatchObject({ code: "42501" });
    await expect(scope.creationRpc("create_project_from_template", { p_studio_id: project })).rejects.toMatchObject({ code: "42501" });
    expect(h.operation).not.toHaveBeenCalled();
  });

  it("clears state on backend denial and returns no previously fetched data", async () => {
    const h = harness(); const scope = await h.session.openStudio(studio); h.clear.mockClear();
    h.operation.mockResolvedValue({ data: null, error: { code: "42501" } });
    await expect(scope.readInitialSnapshot(project)).rejects.toMatchObject({ code: "42501" });
    expect(h.clear).toHaveBeenCalledOnce();
    await expect(scope.readInitialSnapshot(project)).rejects.toMatchObject({ code: "SESSION_CHANGED" });
  });
});
