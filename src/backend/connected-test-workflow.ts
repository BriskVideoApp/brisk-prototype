import type { BriefDraft } from "@/data/brief";
import { prepareBriefSave, readBriefDraft, type BriefSnapshot } from "./brief-draft-boundary";
import { internalCut, type InternalCutDraft, type InternalCutNote } from "./internal-cut-review";
import { prepareProjectCreation } from "./project-creation-boundary";
import { createTestSession, supabaseSessionPort, TestSessionError, type TestSdkClient, type TestSessionPort } from "./test-session";

// Existing hosted bootstrap identifiers, not mock identities or permission grants.
export const testStudioId = "62f440e0-dc70-43c0-8692-8cb381e0540b";
export const testClientId = "52abad1d-26e5-443b-93b1-7cde780ed41e";
const testTemplateId = "e2f866ec-ac23-40c6-a851-1a9535b33791";

export type TestConnectionConfig = {
  enabled?: string; url?: string; publishableKey?: string;
  deploymentMode?: string; publicTestOrigin?: string;
  simulatedAi?: string;
  liveBriefAi?: string;
  durableFakeAi?: string;
  internalChat?: string;
  internalReview?: string;
  runtimeEnvironment?: string;
};
export function testConnectionReady(config: TestConnectionConfig, origin: string) {
  try {
    const deployment = new URL(config.publicTestOrigin ?? "");
    return config.enabled === "true" && config.deploymentMode === "public-synthetic-test"
      && config.url === "https://ujfxeoyfpobxvvhdxqnu.supabase.co"
      && /^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey ?? "")
      && deployment.protocol === "https:" && deployment.origin === config.publicTestOrigin
      && !deployment.hostname.includes("*")
      && deployment.origin === origin && deployment.origin !== config.url;
  } catch { return false; }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Unexpected test response. Reload before continuing.");
  return value as Record<string, unknown>;
}
function id(value: unknown): string {
  if (typeof value !== "string" || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)) throw new Error("Unexpected test identifier.");
  return value;
}
function revision(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new Error("Unexpected test revision.");
  return value;
}
function name(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("Missing test name.");
  return value;
}
function defaults(value: unknown) {
  const d = object(value); const flow = object(d.flow);
  if (d.videoType !== "liveAction" || d.videoLengthSeconds !== 60 || d.deadlineEditingEnabled !== false
    || JSON.stringify(d.defaultTeam) !== "[]" || JSON.stringify(flow.stages) !== '["brief","script","shoot","edit","masters"]'
    || flow.postProductionTerm !== "edit" || Object.keys(object(flow.hiddenStageLocations)).length !== 0) {
    throw new Error("Unsupported test production defaults. Reload before continuing.");
  }
}

export type CreationContext = { studioRevision: number; clientName: string; templateRevisionId: string; templateName: string };
export function parseCreationContext(value: unknown): CreationContext {
  const data = object(value); const template = object(data.template);
  const clients = data.clients;
  if (data.studio_id !== testStudioId || !Array.isArray(clients) || template.template_id !== testTemplateId
    || template.schema_version !== 1) throw new Error("The saved test setup is unavailable.");
  const client = clients.map(object).find((c) => c.client_company_id === testClientId);
  if (!client) throw new Error("The test Client is unavailable.");
  defaults(template.production_defaults);
  const savedTemplate = object(template.template);
  if (JSON.stringify(savedTemplate.videoTypeIds) !== '["Live Action"]') throw new Error("Unsupported test template.");
  return { studioRevision: revision(data.studio_revision), clientName: name(client.name),
    templateRevisionId: id(template.template_revision_id), templateName: name(savedTemplate.name) };
}

export type BriefWorkflowState = { shared: boolean; handoff: null | { id: string; revisionId: string; recipient: "studio" | "client" }; approvedRevisionId: string | null };
export type ConnectedProject = { side?: "studio" | "client" | "freelancer"; collaboration?: BriefWorkflowState; id: string; name: string; code: string; status: string; templateRevisionId: string; brief: BriefSnapshot };
export function parseInitialSnapshot(value: unknown, projectId: string) {
  const data = object(value); const state = object(data.initial_state);
  if (data.project_id !== projectId || data.studio_id !== testStudioId || data.client_company_id !== testClientId
    || data.template_id !== testTemplateId) throw new Error("This project is outside the test setup.");
  defaults(state.productionDefaults);
  if (state.videoType !== "liveAction" || state.videoLengthSeconds !== 60 || state.deadlineAt !== ""
    || state.isCritical !== false || state.briefStatus !== "Not sent" || !["In Production", "Queued"].includes(String(state.status))
    || ["team", "clientMemberIds", "file_locations", "timeEntries"].some((key) => JSON.stringify(state[key]) !== "[]")) {
    throw new Error("Unexpected initial project defaults.");
  }
  const stages = object(state.stages); const brief = object(stages.brief);
  if (brief.state !== "in_progress" || brief.inputRequired !== true || typeof brief.assignedTo !== "string"
    || ["script", "shoot", "media", "edit", "masters"].some((key) => object(stages[key]).state !== "not_started")) {
    throw new Error("Unexpected initial production stages.");
  }
  return { id: projectId, name: name(data.name), code: name(data.project_code), status: String(state.status),
    templateRevisionId: id(data.template_revision_id) };
}

export type InternalProjectChatMessage = { id: string; author: string; body: string; createdAt: string };

export interface ConnectedWorkflow {
  openInternalCut?(project: ConnectedProject): Promise<{ url: string; expiresAt: string }>;
  readInternalCut?(project: ConnectedProject): Promise<InternalCutNote[]>;
  saveInternalCutNote?(project: ConnectedProject, draft: InternalCutDraft): Promise<void>;
  readInternalChat?(project: ConnectedProject): Promise<InternalProjectChatMessage[]>;
  sendInternalChat?(project: ConnectedProject, requestId: string, body: string): Promise<void>;
  liveBrief?(project: ConnectedProject, action: "status" | "count" | "generation", signal: AbortSignal): Promise<import("./live-brief-preflight").LiveBriefResult>;
  askSimulatedBrief?(project: ConnectedProject, signal: AbortSignal): Promise<import("./offline-brief-pilot").OfflineBriefAnswer>;
  signIn(email: string, password: string): Promise<CreationContext>;
  resumeStudioSession?(): Promise<CreationContext>;
  signInProject(email: string, password: string, projectId: string): Promise<ConnectedProject>;
  act(project: ConnectedProject, action: "share" | "send" | "approve"): Promise<ConnectedProject>;
  retryAction(): Promise<ConnectedProject>;
  revalidateAccess(): Promise<void>;
  signOut(): Promise<void>;
  loadContext(): Promise<CreationContext>;
  create(context: CreationContext, projectName: string): Promise<ConnectedProject>;
  retryCreate(): Promise<ConnectedProject>;
  open(projectId: string): Promise<ConnectedProject>;
  save(project: ConnectedProject, content: BriefDraft): Promise<BriefSnapshot>;
  retrySave(): Promise<BriefSnapshot>;
  dispose(): void;
}

export function connectedWorkflow(client: TestSdkClient, onInvalidate: () => void, allowed: () => boolean,
  makePort: (client: TestSdkClient, userId: string) => TestSessionPort = supabaseSessionPort,
  internalChat = false, internalReview = false): ConnectedWorkflow {
  let session: ReturnType<typeof createTestSession> | null = null;
  let scope: Awaited<ReturnType<ReturnType<typeof createTestSession>["openStudio"]>> | null = null;
  let projectScope: Awaited<ReturnType<ReturnType<typeof createTestSession>["openProject"]>> | null = null;
  let actionAttempt: { projectId: string; command: string; payload: string } | null = null;
  let generation = 0;
  let createAttempt: ReturnType<typeof prepareProjectCreation> | null = null;
  let saveAttempt: ReturnType<typeof prepareBriefSave> | null = null;
  let savedProjectId: string | null = null;
  let studioAccessUnverified = false;
  function clear() { generation++; scope = null; projectScope = null; actionAttempt = null; createAttempt = null; saveAttempt = null; savedProjectId = null; studioAccessUnverified = false; onInvalidate(); }
  function current() { if (!scope) throw new TestSessionError("SESSION_CHANGED"); return scope; }
  function working() { const active = projectScope ?? scope; if (!active) throw new TestSessionError("SESSION_CHANGED"); return active; }
  function check(version: number) { if (version !== generation) throw new TestSessionError("SESSION_CHANGED"); }
  async function loadContext() { return parseCreationContext(await current().readCreationContext()); }
  async function open(projectId: string): Promise<ConnectedProject> {
    const active = working(); const version = generation;
    let initial: Omit<ConnectedProject, "brief">;
    if (projectScope) {
      const access = object(await projectScope.readProjectAccess());
      if (access.project_id !== id(projectId) || access.studio_id !== testStudioId || access.client_company_id !== testClientId || !["client", "freelancer"].includes(String(access.side))) throw new TestSessionError("42501");
      initial = { id: projectId, name: name(access.name), code: name(access.project_code), status: access.side === "client" ? "Shared Brief" : "Assigned Brief", templateRevisionId: "", side: access.side as "client" | "freelancer" };
    } else initial = { ...parseInitialSnapshot(await current().readInitialSnapshot(id(projectId)), projectId), side: "studio" };
    const brief = await readBriefDraft(active.briefRpc, projectId); check(version);
    if (!brief?.brief) throw new Error("This Brief is unavailable. Reopen the project.");
    // Validate the supported draft/deadline contract before presenting editable data.
    prepareBriefSave({ projectId, expectedProjectRevision: brief.projectRevision, expectedBriefRevisionId: brief.brief.revisionId,
      idempotencyKey: "read-validation-only", content: brief.brief.content });
    const state = object(await active.workflowRpc("read_brief_workflow", { p_project_id: projectId })); check(version);
    if (typeof state.shared !== "boolean") throw new Error("Invalid sharing state");
    const h = state.handoff === null ? null : object(state.handoff);
    if (h && !["studio", "client"].includes(String(h.recipient))) throw new Error("Invalid handoff");
    const collaboration: BriefWorkflowState = { shared: state.shared,
      handoff: h ? { id: id(h.id), revisionId: id(h.revision_id), recipient: h.recipient as "studio" | "client" } : null,
      approvedRevisionId: state.approved_revision_id === null ? null : id(state.approved_revision_id) };
    return { ...initial, brief, collaboration };
  }
  async function submit<T>(write: () => Promise<T>): Promise<T> {
    try { return await write(); }
    catch (error) {
      // Preparation/validation happens before this boundary. An unparseable
      // response after submission cannot prove rollback; retain the same key.
      if (error instanceof TestSessionError) throw error;
      throw new TestSessionError("NETWORK");
    }
  }
  async function confirmRead<T>(read: () => Promise<T>): Promise<T> {
    try { return await read(); }
    catch (error) {
      // The write may already have committed. Keep its original retry handle
      // when confirmation is unavailable, even for malformed read responses.
      if (error instanceof TestSessionError && ["ACCESS_UNVERIFIED", "SESSION_CHANGED", "42501", "PGRST301", "PGRST302", "PGRST303", "40001"].includes(error.code)) throw error;
      throw new TestSessionError("NETWORK");
    }
  }
  async function retryCreate() {
    if (!createAttempt) throw new Error("No project creation to retry.");
    const result = await submit(() => createAttempt!.execute(current().creationRpc)).catch((error: unknown) => {
      if (error instanceof TestSessionError && !["NETWORK", "ACCESS_UNVERIFIED"].includes(error.code)) createAttempt = null;
      throw error;
    });
    const project = await confirmRead(() => open(result.projectId));
    if (project.templateRevisionId !== result.templateRevisionId) throw new Error("Unexpected saved template revision.");
    createAttempt = null;
    return project;
  }
  async function retrySave() {
    if (!saveAttempt || !savedProjectId) throw new Error("No Brief save to retry.");
    const active = working(); const projectId = savedProjectId;
    const receipt = await submit(() => saveAttempt!.execute(active.briefRpc)).catch((error: unknown) => {
      if (error instanceof TestSessionError && !["NETWORK", "ACCESS_UNVERIFIED"].includes(error.code)) { saveAttempt = null; savedProjectId = null; }
      throw error;
    });
    const fresh = await confirmRead(() => readBriefDraft(active.briefRpc, projectId));
    if (!fresh?.brief) throw new Error("Saved Brief is unavailable. Reopen the project.");
    saveAttempt = null; savedProjectId = null;
    // A second collaborator may save between our commit and read-back. Do not
    // replace the editor with their text or silently adopt their base.
    if (fresh.brief.revisionId !== receipt.revisionId) throw new TestSessionError("40001");
    return fresh;
  }
  async function authenticate<T>(identify: () => Promise<string>, enter: (active: ReturnType<typeof createTestSession>, version: number) => Promise<T>) {
    if (!allowed()) throw new Error("Approved public-test sign-in is not available.");
    session?.dispose(); session = null; clear(); const version = generation;
    const userId = await identify().catch((error: unknown) => { check(version); throw error; });
    check(version);
    session = createTestSession(makePort(client, userId), () => { if (scope || projectScope) clear(); }, userId);
    return enter(session, version);
  }
  async function passwordIdentity(email: string, password: string) {
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data?.user) throw new Error("Test sign-in failed. Check your details and try again.");
    return data.user.id;
  }
  async function enterStudio(active: ReturnType<typeof createTestSession>, version: number) {
    const opened = await active.openStudio(testStudioId); check(version); scope = opened;
    return loadContext();
  }
  async function retryAction() {
    if (!actionAttempt) throw new Error("No Brief action to retry.");
    const attempt = actionAttempt;
    await working().workflowRpc(attempt.command, JSON.parse(attempt.payload) as Record<string, unknown>).catch((error: unknown) => {
      if (error instanceof TestSessionError && !["NETWORK", "ACCESS_UNVERIFIED"].includes(error.code)) actionAttempt = null;
      throw error;
    });
    const project = await confirmRead(() => open(attempt.projectId)); actionAttempt = null; return project;
  }
  function chatProject(project: ConnectedProject) {
    if (!allowed() || project.side !== "studio") throw new TestSessionError("42501");
    return id(project.id);
  }
  async function studioProjectRpc(command: "read_internal_project_chat" | "send_internal_project_message" | "read_internal_cut_review" | "add_internal_cut_note", parameters: Record<string, string | number>) {
    const active = current();
    const version = generation;
    if (studioAccessUnverified) await active.revalidate();
    try {
      const result = await active.workflowRpc(command, parameters);
      check(version);
      studioAccessUnverified = false;
      return object(result);
    } catch (error) {
      if (version === generation && error instanceof TestSessionError && error.code === "ACCESS_UNVERIFIED") studioAccessUnverified = true;
      throw error;
    }
  }
  function cutParameters(project: ConnectedProject) {
    const projectId = chatProject(project);
    if (projectId !== internalCut.projectId) throw new TestSessionError("42501");
    return { p_project_id: projectId, p_cut_id: internalCut.id };
  }
  function checkCutReceipt(value: Record<string, unknown>, project: ConnectedProject) {
    if (value.project_id !== project.id || value.cut_id !== internalCut.id) throw new Error("Invalid cut response");
  }
  return {
    ...(internalReview ? {
      async readInternalCut(project: ConnectedProject) {
        const result = await studioProjectRpc("read_internal_cut_review", cutParameters(project));
        checkCutReceipt(result, project);
        if (!Array.isArray(result.notes) || result.notes.length > 50) throw new Error("Invalid review notes");
        return result.notes.map(value => {
          const note = object(value);
          if (typeof note.author !== "string" || note.author.length > 320 || typeof note.body !== "string"
            || !note.body.trim() || new TextEncoder().encode(note.body).length > 4000
            || typeof note.time_ms !== "number" || !Number.isSafeInteger(note.time_ms)
            || note.time_ms < 0 || note.time_ms > internalCut.durationMs) throw new Error("Invalid review note");
          return { id: id(note.id), author: note.author, body: note.body, timeMs: note.time_ms };
        });
      },
      async saveInternalCutNote(project: ConnectedProject, draft: InternalCutDraft) {
        const body = draft.body.trim();
        if (!body || body.includes("\u0000") || new TextEncoder().encode(body).length > 4000
          || !Number.isSafeInteger(draft.timeMs) || draft.timeMs < 0 || draft.timeMs > internalCut.durationMs) throw new TestSessionError("22023");
        const result = await studioProjectRpc("add_internal_cut_note", { ...cutParameters(project),
          p_request_id: id(draft.requestId), p_body: body, p_time_ms: draft.timeMs });
        checkCutReceipt(result, project);
        id(result.note_id);
      },
    } : {}),
    ...(internalChat ? {
      async readInternalChat(project: ConnectedProject) {
        const projectId = chatProject(project);
        const result = await studioProjectRpc("read_internal_project_chat", { p_project_id: projectId });
        if (result.project_id !== projectId || !Array.isArray(result.messages) || result.messages.length > 50) {
          throw new Error("Invalid chat response");
        }
        return result.messages.map(value => {
          const message = object(value);
          if (typeof message.author !== "string" || message.author.length > 320
            || typeof message.body !== "string" || !message.body.trim() || new TextEncoder().encode(message.body).length > 4000
            || typeof message.created_at !== "string" || !Number.isFinite(Date.parse(message.created_at))) {
            throw new Error("Invalid chat message");
          }
          return { id: id(message.id), author: message.author, body: message.body, createdAt: message.created_at };
        });
      },
      async sendInternalChat(project: ConnectedProject, requestId: string, body: string) {
        const projectId = chatProject(project);
        const text = body.trim();
        if (!text || new TextEncoder().encode(text).length > 4000 || text.includes("\u0000")) {
          throw new TestSessionError("22023");
        }
        const receipt = await studioProjectRpc("send_internal_project_message", {
          p_project_id: projectId, p_request_id: id(requestId), p_body: text,
        });
        if (receipt.project_id !== projectId) throw new Error("Invalid chat receipt");
        id(receipt.message_id);
      },
    } : {}),
    async signIn(email, password) {
      return authenticate(() => passwordIdentity(email, password), enterStudio);
    },
    async resumeStudioSession() {
      return authenticate(async () => {
        const user = await supabaseSessionPort(client).getUser();
        if (!user) throw new TestSessionError("42501");
        return user.id;
      }, enterStudio);
    },
    async signInProject(email, password, projectId) {
      id(projectId);
      return authenticate(() => passwordIdentity(email, password), async (active, version) => {
        const opened = await active.openProject(testStudioId, testClientId, projectId); check(version); projectScope = opened;
        return open(projectId);
      });
    },
    async act(project, action) {
      if (actionAttempt || saveAttempt || createAttempt) throw new Error("Resolve the pending request first.");
      if (!["share", "send", "approve"].includes(action)) throw new Error("Unsupported Brief action");
      const params = { p_project_id: id(project.id), p_expected_project_revision: project.brief.projectRevision,
        p_expected_brief_revision_id: id(project.brief.brief?.revisionId), p_idempotency_key: crypto.randomUUID(),
        ...(action === "share" ? {} : { p_action: action }) };
      actionAttempt = { projectId: project.id, command: action === "share" ? "share_brief" : "transition_brief", payload: JSON.stringify(params) };
      return retryAction();
    },
    retryAction,
    async revalidateAccess() { await working().revalidate(); },
    async signOut() { session?.dispose(); session = null; clear(); await client.auth.signOut({ scope: "local" }); },
    loadContext,
    async create(context, projectName) {
      if (createAttempt) throw new Error("Retry or reload the pending creation first.");
      createAttempt = prepareProjectCreation({ studioId: testStudioId, clientId: testClientId,
        templateRevisionId: context.templateRevisionId, name: projectName,
        expectedStudioRevision: context.studioRevision, idempotencyKey: crypto.randomUUID() });
      return retryCreate();
    },
    retryCreate, open,
    async save(project, content) {
      if (saveAttempt) throw new Error("Retry or reload the pending save first.");
      saveAttempt = prepareBriefSave({ projectId: project.id, expectedProjectRevision: project.brief.projectRevision, expectedBriefRevisionId: project.brief.brief?.revisionId ?? null,
        idempotencyKey: crypto.randomUUID(), content });
      savedProjectId = project.id;
      return retrySave();
    },
    retrySave,
    dispose() { session?.dispose(); session = null; clear(); client.auth.stopAutoRefresh(); },
  };
}
