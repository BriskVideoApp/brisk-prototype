import { connectedWorkflow, testClientId, testConnectionReady, testStudioId, type TestConnectionConfig, type ConnectedWorkflow } from "./connected-test-workflow";
import { supabaseSessionPort, type TestSdkClient, type TestSessionPort } from "./test-session";
import { withTestRequestDeadline } from "./test-request-deadline";
import { internalCut } from "./internal-cut-review";

const httpCommands = new Set(["create_project_from_template", "read_brief_draft", "save_brief_draft"]);
const auxiliaryCommands = new Set(["read_session_access", "read_project_access", "read_creation_context",
  "read_project_initial_snapshot", "read_brief_workflow", "share_brief", "transition_brief",
  "read_internal_project_chat", "send_internal_project_message", "read_internal_cut_review", "add_internal_cut_note"]);

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid HTTP test response");
  return value as Record<string, unknown>;
}

/** Adapt the three HTTP operations to the existing validated command/session
 * interfaces. Other scoped operations retain their existing SDK path. No HTTP
 * failure falls back to a direct database write, and no request is auto-retried.
 */
export function httpBrowserSessionPort(client: TestSdkClient, userId: string, config: TestConnectionConfig,
  origin: () => string, fetcher: typeof fetch = fetch): TestSessionPort {
  const sdk = supabaseSessionPort(client);
  let active = true;
  const failed = (code: string, revalidate = false) => ({ data: null, error: { code, revalidate } });
  const allowed = () => active && testConnectionReady(config, origin());
  return {
    getUser: () => sdk.getUser(),
    onIdentityChange(callback) {
      const unsubscribe = sdk.onIdentityChange((id, event) => {
        if (id !== userId || event === "SIGNED_OUT") active = false;
        callback(id, event);
      });
      return () => { active = false; unsubscribe(); };
    },
    async rpc(command, parameters, requestSignal) {
      requestSignal?.throwIfAborted();
      if (!allowed()) return failed("ACCESS_UNVERIFIED", true);
      if (!httpCommands.has(command)) {
        return auxiliaryCommands.has(command) ? sdk.rpc(command, parameters, requestSignal) : failed("42501");
      }
      const create = command === "create_project_from_template";
      const write = command !== "read_brief_draft";
      const projectId = parameters.p_project_id;
      if (create ? parameters.p_studio_id !== testStudioId || parameters.p_client_company_id !== testClientId
        : typeof projectId !== "string" || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(projectId)) return failed("42501");
      // Read the SDK's in-memory token afresh for refresh support. This is not
      // authorisation: the server independently verifies it with Supabase Auth.
      const { data, error } = await withTestRequestDeadline(() => client.auth.getSession());
      // The enclosing session wait may expire while Auth is still pending.
      // Never submit a delayed write after that wait has already failed.
      requestSignal?.throwIfAborted();
      if (!allowed()) return failed("ACCESS_UNVERIFIED", true);
      if (error) return failed("ACCESS_UNVERIFIED", true);
      if (!data.session || data.session.user.id !== userId) return failed("PGRST301");
      const token = data.session.access_token;
      if (!/^[A-Za-z0-9._~-]{1,8192}$/.test(token)) return failed("PGRST301");
      const headers: Record<string, string> = { Authorization: `Bearer ${token}`, Accept: "application/json" };
      let body: string | undefined;
      if (write) {
        const key = parameters.p_idempotency_key;
        if (typeof key !== "string" || key.length < 16 || key.length > 200 || /[^\x21-\x7e]/.test(key)) return failed("22023");
        headers["Idempotency-Key"] = key;
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(create ? { name: parameters.p_name, templateRevisionId: parameters.p_template_revision_id,
          expectedStudioRevision: parameters.p_expected_studio_revision }
          : { content: parameters.p_content, expectedProjectRevision: parameters.p_expected_project_revision,
            expectedBriefRevisionId: parameters.p_expected_brief_revision_id });
      }
      const path = create ? "/api/test/projects" : `/api/test/projects/${projectId}/brief`;
      const { response, envelope } = await withTestRequestDeadline(async signal => {
        const response = await fetcher(new URL(path, config.publicTestOrigin), {
          method: create ? "POST" : write ? "PUT" : "GET", headers, body,
          // Preserve the outer Vercel protection cookie on this exact origin.
          // The API itself still requires and verifies the caller's bearer token.
          credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store",
          signal: requestSignal ? AbortSignal.any([signal, requestSignal]) : signal,
        });
        return { response, envelope: record(await response.json()) };
      });
      if (!response.ok) {
        const failure = record(envelope.error);
        if (!["not_submitted", "rejected", "unknown"].includes(String(failure.outcome))
          || !["none", "same_request", "reconcile", "revalidate_then_same_request"].includes(String(failure.retry))) return failed("NETWORK");
        // Even a 401/403 after submission does not establish rollback. The
        // existing suspended-session flow rechecks identity/membership first.
        if (failure.retry === "revalidate_then_same_request" || response.status >= 500) return failed("ACCESS_UNVERIFIED", true);
        if (failure.outcome === "unknown") return failed("NETWORK");
        if (response.status === 401) return failed("PGRST301");
        if (response.status === 403 && ["42501", "ACCESS_DENIED"].includes(String(failure.code))) return failed("42501");
        if (response.status === 409 && ["40001", "23505"].includes(String(failure.code))) return failed(String(failure.code));
        if (response.status === 404 && failure.code === "NOT_FOUND") return failed("P0002");
        if ([400, 413, 415, 422].includes(response.status)) return failed("22023");
        return failed("ACCESS_UNVERIFIED", true);
      }
      if (response.status !== (create ? 201 : 200)) return failed("NETWORK");
      const result = record(envelope.data);
      // Existing command parsers check every returned identifier, revision and
      // supported Brief field. Convert transport names only; invent no defaults.
      if (create) return { error: null, data: { project_id: result.projectId, project_code: result.projectCode,
        project_revision: result.projectRevision, studio_revision: result.studioRevision,
        brief_revision_id: result.initialBriefRevisionId, template_id: result.templateId, template_revision_id: result.templateRevisionId } };
      if (write) return { error: null, data: { revision_id: result.revisionId,
        revision_number: result.revisionNumber, project_revision: result.projectRevision } };
      const brief = result.brief === null ? null : record(result.brief);
      return { error: null, data: { project_id: result.projectId, project_revision: result.projectRevision,
        brief: brief === null ? null : { revision_id: brief.revisionId, revision_number: brief.revisionNumber,
          schema_version: brief.schemaVersion, content: brief.content } } };
    },
  };
}

/** The actual test screen uses this factory; the SDK-only factory remains useful
 * for isolated session tests, never as a runtime fallback for HTTP errors. */
export function connectedHttpWorkflow(client: TestSdkClient, invalidate: () => void, config: TestConnectionConfig,
  origin: () => string, fetcher: typeof fetch = fetch) {
  let epoch = 0; let identity: string | undefined;
  const workflow: ConnectedWorkflow = connectedWorkflow(client, () => { epoch++; identity = undefined; invalidate(); },
    () => testConnectionReady(config, origin()), (sdk, userId) => {
      epoch++; identity = userId;
      return httpBrowserSessionPort(sdk, userId, config, origin, fetcher);
    }, config.internalChat === "enabled", config.internalReview === "enabled");
  if (config.internalReview === "enabled") workflow.openInternalCut = (project) => withTestRequestDeadline(async signal => {
    const version = epoch;
    const user = identity;
    const check = () => {
      signal.throwIfAborted();
      if (!user || epoch !== version || identity !== user || !testConnectionReady(config, origin())
        || project.side !== "studio" || project.id !== internalCut.projectId) throw new Error("Studio cut unavailable");
    };
    check();
    await workflow.revalidateAccess();
    check();
    const { data, error } = await client.auth.getSession();
    check();
    if (error || !data.session || data.session.user.id !== user) throw new Error("Session unavailable");
    const path = new URL(`/api/test/projects/${internalCut.projectId}/internal-cut-playback`, config.publicTestOrigin);
    const response = await fetcher(path, { method: "GET", headers: { Authorization: `Bearer ${data.session.access_token}` },
      credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store", signal });
    check();
    if (!response.ok) throw new Error("Studio cut unavailable");
    const result = record(await response.json());
    check();
    if (result.cutId !== internalCut.id || typeof result.url !== "string" || result.url.length > 2048
      || typeof result.expiresAt !== "string") throw new Error("Invalid playback response");
    const url = new URL(result.url);
    const expiry = Date.parse(result.expiresAt);
    if (url.origin !== "https://stream.mux.com" || url.username || url.password || url.hash
      || !/^\/[a-z0-9_-]{8,128}\/(360p|highest)\.mp4$/i.test(url.pathname)
      || url.searchParams.size !== 1 || !url.searchParams.get("token")
      || !Number.isFinite(expiry) || expiry <= Date.now() || expiry > Date.now()+660000) throw new Error("Invalid playback response");
    await workflow.revalidateAccess();
    check();
    return { url: url.href, expiresAt: result.expiresAt };
  });
  if (config.simulatedAi === "enabled") workflow.askSimulatedBrief = (project, callerSignal) => withTestRequestDeadline(async deadlineSignal => {
    const signal = AbortSignal.any([callerSignal, deadlineSignal]);
    const version = epoch; const userId = identity; const brief = project.brief.brief;
    const check = () => {
      signal.throwIfAborted();
      if (version !== epoch || !userId || identity !== userId || !testConnectionReady(config, origin())) throw new Error("Session changed");
    };
    check();
    if (project.side !== "studio" || project.id !== "d31eaa64-c2e8-4002-bd9c-8d16ee1bb415" || !brief) throw new Error("Simulation unavailable");
    await workflow.revalidateAccess(); check();
    const { data, error } = await client.auth.getSession(); check();
    if (error || !data.session || data.session.user.id !== userId) throw new Error("Session unavailable");
    const url = new URL(`/api/test/projects/${project.id}/simulated-brief`, config.publicTestOrigin);
    url.searchParams.set("projectRevision", String(project.brief.projectRevision));
    url.searchParams.set("briefRevision", brief.revisionId);
    const durable = config.durableFakeAi === "enabled";
    const response = await fetcher(url, { method: durable ? "POST" : "GET",
      headers: { Authorization: `Bearer ${data.session.access_token}` }, signal,
      credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store" });
    check();
    if (!response.ok) {
      const error = record(await response.json()); check();
      if (durable && error.code === "allowance_consumed") throw new Error("SIMULATED_ALLOWANCE_CONSUMED");
      throw new Error("Verified saved evidence unavailable");
    }
    const envelope = record(await response.json()); check();
    const answer = record(envelope.answer); const source = record(answer.source);
    if (envelope.ok !== true || answer.provider !== "deterministic-fake"
      || source.projectId !== project.id || source.projectRevision !== project.brief.projectRevision
      || source.briefRevisionId !== brief.revisionId || source.briefRevisionNumber !== brief.revisionNumber
      || source.savedAt !== null || answer.question !== "What is the saved Brief, and what should I review next?"
      || [answer.summary, answer.nextStep, answer.limitation, source.label].some(value => typeof value !== "string")
      || new TextEncoder().encode(JSON.stringify(answer)).byteLength > 4096) throw new Error("Invalid simulation response");
    await workflow.revalidateAccess(); check();
    return answer as unknown as import("./offline-brief-pilot").OfflineBriefAnswer;
  });
  if (config.liveBriefAi === "enabled") workflow.liveBrief = (project, action, callerSignal) => withTestRequestDeadline(async deadlineSignal => {
    const signal = AbortSignal.any([callerSignal, deadlineSignal]);
    const version = epoch; const userId = identity;
    const check = () => {
      signal.throwIfAborted();
      if (version !== epoch || !userId || identity !== userId || !testConnectionReady(config, origin())) throw new Error("Session changed");
    };
    check();
    if (!["status", "count", "generation"].includes(action) || project.side !== "studio"
      || project.id !== "d31eaa64-c2e8-4002-bd9c-8d16ee1bb415" || project.brief.projectRevision !== 13
      || project.brief.brief?.revisionId !== "95ac11f1-5a34-4666-89de-c487ad74ba7c") throw new Error("Fixed saved Brief unavailable");
    await workflow.revalidateAccess(); check();
    const { data, error } = await client.auth.getSession(); check();
    if (error || !data.session || data.session.user.id !== userId) throw new Error("Session unavailable");
    // No browser prompt, count, receipt, model, source text or generation parameters.
    const url = new URL(`/api/test/projects/${project.id}/live-brief/${action}`, config.publicTestOrigin);
    const response = await fetcher(url, { method: action === "status" ? "GET" : "POST",
      headers: { Authorization: `Bearer ${data.session.access_token}` }, signal,
      credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store" });
    check(); const result = record(await response.json()); check();
    if (!response.ok || result.ok !== true || result.phase !== action) throw new Error("No live test success confirmed");
    const checkCount = (v: unknown) => {
      const c = record(v);
      if (!Number.isSafeInteger(c.inputTokens) || Number(c.inputTokens) < 1 || Number(c.inputTokens) > 1024
        || typeof c.payloadSha256 !== "string" || !/^[a-f0-9]{64}$/.test(c.payloadSha256)
        || typeof c.expiresAt !== "string" || !Number.isFinite(Date.parse(c.expiresAt))) throw new Error("Invalid count result");
    };
    if (action === "count") checkCount(result);
    if (action === "status") {
      if (result.count !== null) checkCount(result.count);
      if (typeof result.generationAvailable !== "boolean" || typeof result.generationConsumed !== "boolean") throw new Error("Invalid test state");
    }
    if (action === "generation") {
      const source = record(result.source);
      if (typeof result.text !== "string" || new TextEncoder().encode(result.text).byteLength > 16384
        || source.projectId !== project.id || source.briefRevisionId !== project.brief.brief.revisionId
        || source.revision !== 10 || source.savedAt !== null) throw new Error("Invalid answer source");
    }
    await workflow.revalidateAccess(); check();
    return result as unknown as import("./live-brief-preflight").LiveBriefResult;
  });
  return workflow;
}
