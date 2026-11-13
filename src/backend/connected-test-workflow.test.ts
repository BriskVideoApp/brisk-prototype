import { describe, expect, it, vi } from "vitest";
import type { TestSdkClient } from "./test-session";
import { connectedWorkflow, parseCreationContext, parseInitialSnapshot, testConnectionReady, testStudioId, testClientId } from "./connected-test-workflow";
import { fixtureBrief, fixtureContext, fixtureDefaults, fixtureProjectId, fixtureRevisionId, fixtureSnapshot, fixtureTemplateId } from "./connected-test-fixtures";

function harness(side: "studio" | "client" | "freelancer" = "studio") {
  let changed: (event: string, session: { user: { id: string } } | null) => void = () => {};
  let active = true;
  let stored = fixtureBrief();
  const writes: unknown[] = [];
  const rpc = vi.fn(async (command: string, params: Record<string, unknown>): Promise<{data: unknown; error: {code: string} | null}> => {
    if (command === "read_project_access") return { data: active ? { project_id: fixtureProjectId, studio_id: testStudioId, client_company_id: testClientId, user_id: "synthetic-user", side, name: "Synthetic film", project_code: "synth001" } : null, error: null };
    if (command === "read_session_access") return { data: { user_id: "synthetic-user", studio_memberships: active ? [{ studio_id: testStudioId, access_level: "studio_admin" }] : [] }, error: null };
    if (command === "read_creation_context") return { data: fixtureContext, error: null };
    if (command === "read_project_initial_snapshot") return { data: fixtureSnapshot(), error: null };
    if (command === "read_brief_draft") return { data: structuredClone(stored), error: null };
    if (command === "read_brief_workflow") return { data: { shared: false, handoff: null, approved_revision_id: null }, error: null };
    writes.push(structuredClone({ command, params }));
    if (["share_brief", "make_brief_private", "transition_brief"].includes(command)) return { data: { project_revision: ++stored.project_revision }, error: null };
    if (command === "create_project_from_template") return { data: { project_id: fixtureProjectId, project_code: "synth001", project_revision: 1,
      studio_revision: 4, brief_revision_id: fixtureRevisionId, template_id: fixtureTemplateId, template_revision_id: fixtureRevisionId }, error: null };
    if (command === "save_brief_draft") {
      if (params.p_expected_project_revision !== stored.project_revision) return { data: null, error: { code: "40001" } };
      stored = { ...stored, project_revision: stored.project_revision + 1, brief: { ...stored.brief, content: structuredClone(params.p_content) as typeof stored.brief.content } };
      return { data: { revision_id: fixtureRevisionId, revision_number: 2, project_revision: stored.project_revision }, error: null };
    }
    throw new Error("Unexpected test command");
  });
  const signIn = vi.fn(async () => ({ data: { user: { id: "synthetic-user" } }, error: null }));
  const schema = vi.fn((_schema: string) => ({ rpc }));
  const client = { schema, auth: { signInWithPassword: signIn, getUser: async () => ({ data: { user: { id: "synthetic-user" } }, error: null }),
    onAuthStateChange: (callback: typeof changed) => { changed = callback; return { data: { subscription: { unsubscribe: vi.fn() } } }; },
    signOut: vi.fn(async () => { changed("SIGNED_OUT", null); return { error: null }; }), stopAutoRefresh: vi.fn() } } as unknown as TestSdkClient;
  const invalidate = vi.fn();
  return { workflow: connectedWorkflow(client, invalidate, () => true), client, rpc, writes, schema, signIn, invalidate,
    revoke() { active = false; }, changeIdentity() { changed("SIGNED_IN", { user: { id: "another-user" } }); } };
}

describe("connected workflow", () => {
  it("requires explicit public-synthetic-test approval and an exact HTTPS origin", () => {
    const config = { enabled: "true", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_synthetic",
      deploymentMode: "public-synthetic-test", publicTestOrigin: "https://synthetic-test.example.test" };
    expect(testConnectionReady(config, "https://synthetic-test.example.test")).toBe(true);
    for (const bad of [{ enabled: undefined }, { deploymentMode: undefined }, { deploymentMode: "private" },
      { deploymentMode: "production" }, { publicTestOrigin: undefined }, { publishableKey: "sb_secret_synthetic" },
      { publishableKey: "eyJ.legacy.credential" }, { url: "https://another-project.supabase.co" },
      { publicTestOrigin: "http://synthetic-test.example.test" }, { publicTestOrigin: "https://synthetic-test.example.test/path" },
      { publicTestOrigin: "https://synthetic-test.example.test?mode=public" }, { publicTestOrigin: "https://user@synthetic-test.example.test" }]) {
      expect(testConnectionReady({ ...config, ...bad }, "https://synthetic-test.example.test")).toBe(false);
    }
    expect(testConnectionReady(config, "https://other.example.test")).toBe(false);
    expect(testConnectionReady({ ...config, publicTestOrigin: "https://*.vercel.app" }, "https://*.vercel.app")).toBe(false);
    expect(testConnectionReady({ ...config, publicTestOrigin: config.url }, config.url)).toBe(false);
    const legacy = { enabled: "true", url: config.url, publishableKey: config.publishableKey, verifiedPreviewOrigin: config.publicTestOrigin };
    expect(testConnectionReady(legacy, config.publicTestOrigin)).toBe(false);
  });

  it("never invokes password Auth when the public-test gate is closed", async () => {
    const h = harness(); const workflow = connectedWorkflow(h.client, vi.fn(), () => false);
    await expect(workflow.signIn("admin@example.test", "synthetic-test-placeholder")).rejects.toThrow("not available");
    expect(h.signIn).not.toHaveBeenCalled();
  });

  it("maps the saved template and initial defaults without a mock fallback", () => {
    expect(parseCreationContext(fixtureContext)).toMatchObject({ studioRevision: 3, templateRevisionId: fixtureRevisionId });
    expect(parseInitialSnapshot(fixtureSnapshot(), fixtureProjectId)).toMatchObject({ status: "In Production" });
    expect(() => parseCreationContext({ ...fixtureContext, studio_id: fixtureProjectId })).toThrow();
    expect(() => parseCreationContext({ ...fixtureContext, template: { ...fixtureContext.template,
      production_defaults: { ...fixtureDefaults, deadlineEditingEnabled: true } } })).toThrow();
    const snapshot = fixtureSnapshot(); snapshot.initial_state.briefStatus = "Sent";
    expect(() => parseInitialSnapshot(snapshot, fixtureProjectId)).toThrow();
  });

  it("creates, saves a partial Brief and reopens it through a fresh SDK session", async () => {
    const h = harness(); const context = await h.workflow.signIn("admin@example.test", "synthetic-test-placeholder");
    const project = await h.workflow.create(context, "Synthetic film");
    const content = structuredClone(project.brief.brief!.content); content.logline = "A synthetic partial draft";
    content.fields.deliverables.value = JSON.stringify([{ name: "Main Video", deadline: "", usesProjectDeadline: false }]);
    await h.workflow.save(project, content); await h.workflow.signOut(); h.workflow.dispose();
    const fresh = connectedWorkflow(h.client, vi.fn(), () => true);
    await fresh.signIn("admin@example.test", "synthetic-test-placeholder");
    expect((await fresh.open(fixtureProjectId)).brief.brief?.content).toEqual(content);
    expect(h.schema.mock.calls.every(([schema]) => schema === "brisk_test_api")).toBe(true);
    expect(h.writes).toHaveLength(2); // Only create and draft save; no invitation/release.
  });

  it("keeps the original creation payload when the response is lost", async () => {
    const h = harness(); const context = await h.workflow.signIn("admin@example.test", "synthetic-test-placeholder");
    const original = h.rpc.getMockImplementation()!; let lost = false;
    h.rpc.mockImplementation(async (command, params) => {
      const result = await original(command, params);
      if (command === "create_project_from_template" && !lost) { lost = true; throw new Error("Response lost"); }
      return result;
    });
    await expect(h.workflow.create(context, "Original name")).rejects.toMatchObject({ code: "NETWORK" });
    await h.workflow.retryCreate();
    expect(h.writes[0]).toEqual(h.writes[1]);
  });

  it("rejects stale saves and permits an explicit reload before a new save", async () => {
    const h = harness(); await h.workflow.signIn("admin@example.test", "synthetic-test-placeholder");
    const project = await h.workflow.open(fixtureProjectId); const content = project.brief.brief!.content;
    await h.workflow.save(project, content);
    await expect(h.workflow.save(project, content)).rejects.toMatchObject({ code: "40001" });
    const reloaded = await h.workflow.open(fixtureProjectId);
    await expect(h.workflow.save(reloaded, content)).resolves.toMatchObject({ projectRevision: 3 });
  });

  it("clears connected state when membership is revoked or the account changes", async () => {
    const h = harness(); await h.workflow.signIn("admin@example.test", "synthetic-test-placeholder");
    h.invalidate.mockClear(); h.revoke();
    await expect(h.workflow.open(fixtureProjectId)).rejects.toMatchObject({ code: "42501" });
    expect(h.invalidate).toHaveBeenCalledOnce();
    const other = harness(); await other.workflow.signIn("admin@example.test", "synthetic-test-placeholder");
    other.changeIdentity(); await expect(other.workflow.open(fixtureProjectId)).rejects.toMatchObject({ code: "SESSION_CHANGED" });
  });
});

describe("shared working workflow", () => {
  it("opens a Client Brief without Studio setup and saves the exact loaded Brief base", async () => {
    const h = harness("client");
    const project = await h.workflow.signInProject("client@example.test", "in-memory-fixture", fixtureProjectId);
    expect(project.side).toBe("client");
    await h.workflow.save(project, { ...project.brief.brief!.content, logline: "Client edit" });
    const commands = h.rpc.mock.calls.map(([c]) => c);
    expect(commands).not.toContain("read_creation_context"); expect(commands).not.toContain("read_project_initial_snapshot");
    expect(commands).not.toContain("read_session_access");
    expect(h.rpc.mock.calls.find(([c]) => c === "save_brief_draft")?.[1].p_expected_brief_revision_id).toBe(fixtureRevisionId);
    await expect(h.workflow.loadContext()).rejects.toMatchObject({ code: "SESSION_CHANGED" });
  });
  it("shares or sends only through an explicit action, retrying the identical payload", async () => {
    const h = harness(); await h.workflow.signIn("studio@example.test", "in-memory-fixture");
    const project = await h.workflow.open(fixtureProjectId); const original = h.rpc.getMockImplementation()!;
    let lost = false;
    h.rpc.mockImplementation(async (cmd, args) => {
      const result = await original(cmd,args);
      if (cmd === "share_brief" && !lost) { lost = true; throw new Error("response lost"); }
      return result;
    });
    await expect(h.workflow.act(project,"share")).rejects.toMatchObject({ code: "NETWORK" });
    await h.workflow.retryAction();
    const shares = h.rpc.mock.calls.filter(([c]) => c === "share_brief");
    expect(shares).toHaveLength(2); expect(shares[0][1]).toEqual(shares[1][1]);
    expect(h.rpc.mock.calls.some(([c]) => c === "transition_brief")).toBe(false);
  });
  it("does not replace text with a collaborator's newer save during read-back", async () => {
    const h = harness(); await h.workflow.signIn("studio@example.test", "in-memory-fixture");
    const project = await h.workflow.open(fixtureProjectId); const original = h.rpc.getMockImplementation()!;
    h.rpc.mockImplementation(async (cmd,args) => {
      const result = await original(cmd,args);
      if (cmd === "read_brief_draft") return { data: { ...fixtureBrief(), project_revision: 3, brief: { ...fixtureBrief().brief, revision_id: "60000000-0000-0000-0000-000000000099" } }, error: null };
      return result;
    });
    await expect(h.workflow.save(project,{ ...project.brief.brief!.content, logline: "local" })).rejects.toMatchObject({ code: "40001" });
    await expect(h.workflow.retrySave()).rejects.toThrow("No Brief save to retry");
  });
});

it("does not retain an action for invalid input or a confirmed server rejection", async () => {
  const h = harness(); await h.workflow.signIn("studio@example.test","fixture");
  const project = await h.workflow.open(fixtureProjectId);
  await expect(h.workflow.act({ ...project, id: "invalid" },"share")).rejects.toThrow("identifier");
  await expect(h.workflow.retryAction()).rejects.toThrow("No Brief action");
  const original = h.rpc.getMockImplementation()!; let reject = true;
  h.rpc.mockImplementation(async (cmd,params) => cmd === "share_brief" && reject
    ? { data: null, error: { code: "23514" } } : original(cmd,params));
  await expect(h.workflow.act(project,"share")).rejects.toMatchObject({ code: "23514" });
  await expect(h.workflow.retryAction()).rejects.toThrow("No Brief action");
  reject = false; await expect(h.workflow.act(project,"share")).resolves.toMatchObject({id:fixtureProjectId});
});
it("opens an assigned Freelancer without Studio setup privileges", async () => {
  const h = harness("freelancer");
  const p = await h.workflow.signInProject("freelancer@example.test","fixture",fixtureProjectId);
  expect(p.side).toBe("freelancer");
  await h.workflow.save(p,p.brief.brief!.content);
  await expect(h.workflow.act(await h.workflow.open(fixtureProjectId),"send")).rejects.toMatchObject({code:"42501"});
  expect(h.rpc.mock.calls.some(([c])=>c === "transition_brief" || c === "read_creation_context")).toBe(false);
});

it("retains the same frozen save after Auth fails before submission", async () => {
  const h=harness();await h.workflow.signIn("studio@example.test","fixture");const project=await h.workflow.open(fixtureProjectId);
  vi.spyOn(h.client.auth,"getUser").mockRejectedValueOnce(new Error("temporary Auth failure"));
  const content={...project.brief.brief!.content,logline:"Held local content"};
  await expect(h.workflow.save(project,content)).rejects.toMatchObject({code:"ACCESS_UNVERIFIED"});
  content.logline="Mutation after clicking save";
  expect(h.rpc.mock.calls.some(([c])=>c==="save_brief_draft")).toBe(false);
  await h.workflow.revalidateAccess();const saved=await h.workflow.retrySave();
  expect(saved.brief?.content.logline).toBe("Held local content");
  expect(h.rpc.mock.calls.filter(([c])=>c==="save_brief_draft")).toHaveLength(1);
});
it("reconciles a committed save after final Auth verification failed using the same operation", async () => {
  const h=harness();await h.workflow.signIn("studio@example.test","fixture");const project=await h.workflow.open(fixtureProjectId);
  const getUser=vi.spyOn(h.client.auth,"getUser");const original=h.rpc.getMockImplementation()!;
  let receipt: Awaited<ReturnType<typeof original>>|null=null;
  h.rpc.mockImplementation(async(cmd,args)=>{
    if(cmd==="save_brief_draft") {
      if(receipt)return receipt;
      receipt=await original(cmd,args);getUser.mockRejectedValueOnce(new Error("temporary after write"));return receipt;
    }
    return original(cmd,args);
  });
  await expect(h.workflow.save(project,{...project.brief.brief!.content,logline:"Committed local text"})).rejects.toMatchObject({code:"ACCESS_UNVERIFIED"});
  await h.workflow.revalidateAccess();expect((await h.workflow.retrySave()).brief?.content.logline).toBe("Committed local text");
  const writes=h.rpc.mock.calls.filter(([c])=>c==="save_brief_draft");expect(writes).toHaveLength(2);expect(writes[0][1]).toEqual(writes[1][1]);
  expect(h.writes).toHaveLength(1);
});

it("retains a submitted operation after an unparseable write receipt", async () => {
  const h=harness();await h.workflow.signIn("studio@example.test","fixture");const p=await h.workflow.open(fixtureProjectId);
  const original=h.rpc.getMockImplementation()!;let sent=false;
  h.rpc.mockImplementation(async(cmd,args)=>{
    if(cmd==="save_brief_draft" && !sent){sent=true;await original(cmd,args);return {data:{unexpected:"receipt"},error:null};}
    if(cmd==="save_brief_draft")return {data:{revision_id:fixtureRevisionId,revision_number:2,project_revision:2},error:null};
    return original(cmd,args);
  });
  await expect(h.workflow.save(p,p.brief.brief!.content)).rejects.toMatchObject({code:"NETWORK"});
  await h.workflow.retrySave();
  const writes=h.rpc.mock.calls.filter(([c])=>c==="save_brief_draft");expect(writes).toHaveLength(2);expect(writes[0][1]).toEqual(writes[1][1]);
});

it.each(["57014","PGRST002"])("retains the write's original operation after post-write authority read %s", async(code)=>{
  const h=harness();await h.workflow.signIn("studio@example.test","fixture");const p=await h.workflow.open(fixtureProjectId);
  const original=h.rpc.getMockImplementation()!;let failAuthority=false;let receipt:Awaited<ReturnType<typeof original>>|null=null;
  h.rpc.mockImplementation(async(cmd,args)=>{
    if(cmd==="read_session_access"&&failAuthority){failAuthority=false;return {data:null,error:{code}};}
    if(cmd==="save_brief_draft"){
      if(receipt)return receipt;
      receipt=await original(cmd,args);failAuthority=true;return receipt;
    }
    return original(cmd,args);
  });
  await expect(h.workflow.save(p,{...p.brief.brief!.content,logline:"Retain after authority failure"})).rejects.toMatchObject({code:"ACCESS_UNVERIFIED"});
  await h.workflow.revalidateAccess();expect((await h.workflow.retrySave()).brief?.content.logline).toBe("Retain after authority failure");
  const writes=h.rpc.mock.calls.filter(([c])=>c==="save_brief_draft");expect(writes).toHaveLength(2);expect(writes[0][1]).toEqual(writes[1][1]);expect(h.writes).toHaveLength(1);
});

it("rejects the removed privacy action before any database call", async () => {
  const h = harness(); await h.workflow.signIn("studio@example.test", "fixture");
  const project = await h.workflow.open(fixtureProjectId);
  h.rpc.mockClear();
  await expect(Reflect.apply(h.workflow.act, h.workflow, [project, "make-private"]))
    .rejects.toThrow("Unsupported Brief action");
  expect(h.rpc).not.toHaveBeenCalled();
  await expect(h.workflow.retryAction()).rejects.toThrow("No Brief action");
});
