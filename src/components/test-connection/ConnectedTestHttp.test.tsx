import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ConnectedTestScreen } from "./ConnectedTestScreen";
import * as sessions from "@/backend/test-session";
import { fixtureBrief, fixtureContext, fixtureProjectId, fixtureRevisionId, fixtureSnapshot, fixtureTemplateId } from "@/backend/connected-test-fixtures";
import { testStudioId } from "@/backend/connected-test-workflow";

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("uses HTTP in the actual screen factory for create, open and save, without changing the controls", async () => {
  const origin = "https://synthetic-test.example.test";
  vi.stubGlobal("location", new URL(origin));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const raw = fixtureBrief(); let revision = 1; let content = raw.brief.content;
  const fetcher = vi.fn<typeof fetch>(async (_input, init) => {
    if (init?.method === "POST") return Response.json({ data: { projectId: fixtureProjectId, projectCode: "synth001", projectRevision: 1,
      studioRevision: 4, initialBriefRevisionId: fixtureRevisionId, templateId: fixtureTemplateId, templateRevisionId: fixtureRevisionId } }, { status: 201 });
    if (init?.method === "PUT") {
      const input = JSON.parse(String(init.body)); content = input.content; revision++;
      return Response.json({ data: { revisionId: fixtureRevisionId, revisionNumber: revision, projectRevision: revision } });
    }
    return Response.json({ data: { projectId: fixtureProjectId, projectRevision: revision, brief: {
      revisionId: fixtureRevisionId, revisionNumber: revision, schemaVersion: 1, content } } });
  });
  vi.stubGlobal("fetch", fetcher);
  const rpc = vi.fn(async (command: string) => {
    if (command === "read_session_access") return { error: null, data: { user_id: "staff", studio_memberships: [{ studio_id: testStudioId, access_level: "studio_staff" }] } };
    if (command === "read_creation_context") return { error: null, data: fixtureContext };
    if (command === "read_project_initial_snapshot") return { error: null, data: fixtureSnapshot() };
    if (command === "read_brief_workflow") return { error: null, data: { shared: true, handoff: null, approved_revision_id: null } };
    throw new Error("Create/read/save must go through HTTP");
  });
  const client = { schema: () => ({ rpc }), auth: {
    signInWithPassword: async () => ({ data: { user: { id: "staff" } }, error: null }),
    getUser: async () => ({ data: { user: { id: "staff" } }, error: null }),
    getSession: async () => ({ data: { session: { user: { id: "staff" }, access_token: "synthetic-staff" } }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }), stopAutoRefresh: () => {},
  } } as unknown as sessions.TestSdkClient;
  vi.spyOn(sessions, "createTestClient").mockReturnValue(client);
  render(<ConnectedTestScreen config={{ enabled: "true", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co",
    publishableKey: "sb_publishable_synthetic", deploymentMode: "public-synthetic-test", publicTestOrigin: origin }} />);
  fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "staff@example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "synthetic" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  fireEvent.change(await screen.findByLabelText("Project name"), { target: { value: "Synthetic film" } });
  fireEvent.click(screen.getByRole("button", { name: "Create project" }));
  fireEvent.change(await screen.findByLabelText("Logline"), { target: { value: "Saved from the actual screen" } });
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await screen.findByText("Brief saved. No handoff or approval was made.");
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(["POST", "GET", "PUT", "GET"]);
  expect(screen.getByLabelText("Logline")).toHaveValue("Saved from the actual screen");
  expect(screen.queryByRole("button", { name: /make private/i })).toBeNull();
  expect(rpc.mock.calls.some(([name]) => ["save_brief_draft", "read_brief_draft", "create_project_from_template"].includes(name))).toBe(false);
});
