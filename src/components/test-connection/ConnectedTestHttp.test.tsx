import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ConnectedTestScreen } from "./ConnectedTestScreen";
import * as sessions from "@/backend/test-session";
import { fixtureBrief, fixtureContext, fixtureProjectId, fixtureRevisionId, fixtureSnapshot, fixtureTemplateId } from "@/backend/connected-test-fixtures";
import { createHttpTestApi } from "@/backend/http-test-api";
import { testClientId, testStudioId } from "@/backend/connected-test-workflow";

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it.each(["save", "stalled", "conflict", "chat"])("uses the signed-in test screen for %s", async mode => {
  const stalled = mode === "stalled";
  const origin = "https://synthetic-test.example.test";
  vi.stubGlobal("location", new URL(origin));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const raw = fixtureBrief(); let revision = 1; let content = raw.brief.content;
  const fetcher = vi.fn<typeof fetch>(async (_input, init) => {
    if (init?.method === "POST") return Response.json({ data: { projectId: fixtureProjectId, projectCode: "synth001", projectRevision: 1,
      studioRevision: 4, initialBriefRevisionId: fixtureRevisionId, templateId: fixtureTemplateId, templateRevisionId: fixtureRevisionId } }, { status: 201 });
    if (init?.method === "PUT") {
      if (mode === "conflict") {
        // A different tab has saved; the actual HTTP handler receives PT409
        // from this synthetic SQL port. No network or PostgREST is simulated.
        content = { ...content, logline: "Saved by the other tab" };
        const api = createHttpTestApi({ enabled: "true", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co",
          publishableKey: "sb_publishable_synthetic", deploymentMode: "public-synthetic-test", publicTestOrigin: origin }, () => ({
          getUser: async () => ({ id: "staff" }), onIdentityChange: () => () => {},
          rpc: async command => command === "read_project_access" ? { error: null, data: {
            user_id: "staff", project_id: fixtureProjectId, studio_id: testStudioId, client_company_id: testClientId, side: "studio" } }
            : command === "save_brief_draft" ? { data: null, error: { code: "PT409" } } : rpc(command, {}),
        }));
        return api(new Request(_input, init), fixtureProjectId);
      }
      const input = JSON.parse(String(init.body)); content = input.content; revision++;
      return Response.json({ data: { revisionId: fixtureRevisionId, revisionNumber: revision, projectRevision: revision } });
    }
    return Response.json({ data: { projectId: fixtureProjectId, projectRevision: revision, brief: {
      revisionId: fixtureRevisionId, revisionNumber: revision, schemaVersion: 1, content } } });
  });
  vi.stubGlobal("fetch", fetcher);
  const normalFetch = fetcher.getMockImplementation()!;
  let posted: Readonly<Record<string, unknown>> | undefined;
  const rpc = vi.fn(async (command: string, parameters: Readonly<Record<string, unknown>>) => {
    if (command === "read_session_access") return { error: null, data: { user_id: "staff", studio_memberships: [{ studio_id: testStudioId, access_level: "studio_staff" }] } };
    if (command === "read_creation_context") return { error: null, data: fixtureContext };
    if (command === "read_project_initial_snapshot") return { error: null, data: fixtureSnapshot() };
    if (command === "read_brief_workflow") return { error: null, data: { shared: true, handoff: null, approved_revision_id: null } };
    if (mode === "chat" && command === "send_internal_project_message") {
      if (!posted) {
        posted = parameters;
        return { error: { code: "NETWORK" }, data: null };
      }
      expect(parameters).toEqual(posted);
      return { error: null, data: { project_id: fixtureProjectId, message_id: fixtureRevisionId } };
    }
    if (mode === "chat" && command === "read_internal_project_chat") return { error: null, data: { project_id: fixtureProjectId,
      messages: posted ? [{ id: fixtureRevisionId, author: "Studio Staff", body: posted.p_body, created_at: "2026-11-23T00:00:00Z" }] : [] } };
    throw new Error("Create/read/save must go through HTTP");
  });
  const retries = vi.fn();
  const client = { schema: () => ({ rpc: (command: string, parameters: Readonly<Record<string, unknown>>) =>
    Object.assign(rpc(command, parameters), { retry: retries, abortSignal: () => {} }) }), auth: {
    signInWithPassword: async () => ({ data: { user: { id: "staff" } }, error: null }),
    getUser: async () => ({ data: { user: { id: "staff" } }, error: null }),
    getSession: async () => ({ data: { session: { user: { id: "staff" }, access_token: "synthetic-staff" } }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }), stopAutoRefresh: () => {},
  } } as unknown as sessions.TestSdkClient;
  vi.spyOn(sessions, "createTestClient").mockReturnValue(client);
  render(<ConnectedTestScreen config={{ enabled: "true", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co",
    publishableKey: "sb_publishable_synthetic", deploymentMode: "public-synthetic-test", publicTestOrigin: origin,
    internalChat: mode === "chat" ? "enabled" : undefined }} />);
  fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "staff@example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "synthetic" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  fireEvent.change(await screen.findByLabelText("Project name"), { target: { value: "Synthetic film" } });
  fireEvent.click(screen.getByRole("button", { name: "Create project" }));
  const logline = await screen.findByLabelText("Logline");
  if (mode === "chat") {
    fireEvent.click(screen.getByRole("button", { name: "Refresh messages" }));
    await screen.findByText("No messages yet.");
    const composer = screen.getByLabelText("Message to Studio");
    fireEvent.change(composer, { target: { value: "Check the last title card." } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByRole("button", { name: "Retry original message" });
    expect(composer).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry original message" }));
    await screen.findByText(/Message sent/);
    fireEvent.click(screen.getByRole("button", { name: "Refresh messages" }));
    expect(await screen.findAllByText("Check the last title card.")).toHaveLength(1);
    expect(logline).toHaveValue(raw.brief.content.logline);
    expect(retries.mock.calls).toEqual([[false], [false], [false], [false]]);
    expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(["POST", "GET"]);
    return;
  }
  expect(screen.queryByRole("region", { name: "Studio project chat" })).not.toBeInTheDocument();
  fireEvent.change(logline, { target: { value: "Saved from the actual screen" } });
  if (stalled) {
    vi.useFakeTimers();
    fetcher.mockImplementationOnce(async (input, init) => {
      await normalFetch(input, init);
      return new Promise<Response>(() => {});
    });
  }
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  if (stalled) {
    expect(screen.getByRole("button", { name: "Sign out" })).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(30_001); });
    expect(screen.getByRole("button", { name: "Sign out" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Retry draft save" })).toBeEnabled();
    expect(screen.getByLabelText("Logline")).toHaveValue("Saved from the actual screen");
    // Return the committed receipt without making another synthetic write.
    fetcher.mockImplementationOnce(async () => Response.json({ data: {
      revisionId: fixtureRevisionId, revisionNumber: revision, projectRevision: revision } }));
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "Retry draft save" }));
  }
  if (mode === "conflict") {
    await screen.findByText("This work changed. Your text is preserved. Load the latest saved Brief and resolve the differences before saving again.");
    expect(screen.getByLabelText("Logline")).toHaveValue("Saved from the actual screen");
    expect(screen.queryByRole("button", { name: "Retry draft save" })).toBeNull();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Reload saved Brief" }));
    expect(await screen.findByLabelText("Latest saved logline")).toHaveValue("Saved by the other tab");
    expect(screen.getByLabelText("Logline")).toHaveValue("Saved from the actual screen");
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(1);
    return;
  }
  await screen.findByText("Brief saved. No handoff or approval was made.");
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(stalled ? ["POST", "GET", "PUT", "PUT", "GET"] : ["POST", "GET", "PUT", "GET"]);
  expect(screen.getByLabelText("Logline")).toHaveValue("Saved from the actual screen");
  expect(screen.queryByRole("button", { name: /make private/i })).toBeNull();
  expect(rpc.mock.calls.some(([name]) => ["save_brief_draft", "read_brief_draft", "create_project_from_template"].includes(name))).toBe(false);
});
