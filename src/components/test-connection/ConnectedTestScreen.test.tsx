import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, act } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ConnectedTestScreen } from "./ConnectedTestScreen";
import { parseCreationContext, parseInitialSnapshot, type ConnectedWorkflow, type ConnectedProject } from "@/backend/connected-test-workflow";
import { fixtureBrief, fixtureContext, fixtureProjectId, fixtureSnapshot } from "@/backend/connected-test-fixtures";
import { TestSessionError } from "@/backend/test-session";

const config = { enabled: "true", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_synthetic",
  deploymentMode: "public-synthetic-test", publicTestOrigin: "https://synthetic-test.example.test" };
function harness(shared = false, side: "studio" | "client" | "freelancer" = "studio") {
  const raw = fixtureBrief();
  const project: ConnectedProject & { brief: { brief: NonNullable<ConnectedProject["brief"]["brief"]> } } = { side, ...(shared ? { collaboration: { shared: true, handoff: { id: fixtureProjectId, revisionId: fixtureBrief().brief.revision_id, recipient: "client" as const }, approvedRevisionId: null } } : {}), ...parseInitialSnapshot(fixtureSnapshot(), fixtureProjectId), brief: {
    projectId: fixtureProjectId, projectRevision: 1, brief: { revisionId: raw.brief.revision_id, revisionNumber: 1,
      schemaVersion: 1 as const, content: raw.brief.content } } };
  const workflow = {
    signIn: vi.fn<ConnectedWorkflow["signIn"]>().mockResolvedValue(parseCreationContext(fixtureContext)),
    signOut: vi.fn<ConnectedWorkflow["signOut"]>().mockResolvedValue(),
    create: vi.fn<ConnectedWorkflow["create"]>().mockResolvedValue(project),
    retryCreate: vi.fn<ConnectedWorkflow["retryCreate"]>().mockResolvedValue(project),
    open: vi.fn<ConnectedWorkflow["open"]>().mockResolvedValue(project),
    save: vi.fn<ConnectedWorkflow["save"]>().mockImplementation(async (_project, content) => ({ ...project.brief, projectRevision: 2,
      brief: { ...project.brief.brief, content } })),
    retrySave: vi.fn<ConnectedWorkflow["retrySave"]>().mockResolvedValue(project.brief),
    loadContext: vi.fn<ConnectedWorkflow["loadContext"]>().mockResolvedValue(parseCreationContext(fixtureContext)),
    signInProject: vi.fn<ConnectedWorkflow["signInProject"]>().mockResolvedValue(project),
    act: vi.fn<ConnectedWorkflow["act"]>().mockResolvedValue(project),
    retryAction: vi.fn<ConnectedWorkflow["retryAction"]>().mockResolvedValue(project),
    revalidateAccess: vi.fn<ConnectedWorkflow["revalidateAccess"]>().mockResolvedValue(),
    dispose: vi.fn(),
  };
  let invalidate = () => {};
  const factory = vi.fn((callback: () => void) => { invalidate = callback; return workflow; });
  const result = render(<ConnectedTestScreen config={config} createWorkflow={factory} />);
  return { ...result, workflow, factory, project, invalidate: () => invalidate() };
}
async function signIn() {
  fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "admin@example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "synthetic-test-placeholder" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByLabelText("Project name");
}
async function create() {
  fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Synthetic film" } });
  fireEvent.click(screen.getByRole("button", { name: "Create project" }));
  await screen.findByLabelText("Logline");
}
beforeEach(() => {
  vi.stubGlobal("location", new URL("https://synthetic-test.example.test"));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("connected test UI", () => {
  it.each([
    { publicTestOrigin: undefined }, { deploymentMode: undefined }, { deploymentMode: "private" },
    { publicTestOrigin: "https://other.example.test" }, { url: "https://another-project.supabase.co" },
    { publishableKey: "sb_secret_synthetic" },
  ])("shows no password form and creates no client when public-test config fails: %j", (invalid) => {
    const factory = vi.fn();
    render(<ConnectedTestScreen config={{ ...config, ...invalid }} createWorkflow={factory} />);
    expect(screen.getByText("Connected test unavailable")).toBeVisible();
    expect(screen.queryByLabelText("Password")).toBeNull(); expect(factory).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Open mock workflow" })).toHaveAttribute("href", "/studio-onboard");
  });

  it("labels the configured site as publicly reachable and synthetic-only", async () => {
    harness();
    expect(await screen.findByText("This is a publicly reachable test site. Use an existing synthetic account and synthetic content only.")).toBeVisible();
    expect(screen.getByText("Brisk · Public test")).toBeVisible();
  });

  it("clears the password field immediately and prevents duplicate sign-in submissions", async () => {
    const h = harness(); let finish!: (value: ReturnType<typeof parseCreationContext>) => void;
    h.workflow.signIn.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "admin@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "synthetic-test-placeholder" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
    await act(async () => finish(parseCreationContext(fixtureContext)));
    expect(h.workflow.signIn).toHaveBeenCalledOnce();
  });

  it("creates and saves partial content through the existing deliverables editor without deadline or release controls", async () => {
    const h = harness(); await signIn(); await create();
    fireEvent.change(screen.getByLabelText("Logline"), { target: { value: "Synthetic partial logline" } });
    fireEvent.click(screen.getByRole("button", { name: "Add version" }));
    fireEvent.change(screen.getByLabelText("Deliverable name"), { target: { value: "Synthetic cutdown" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Brief saved. No handoff or approval was made.");
    expect(h.workflow.save).toHaveBeenCalledOnce();
    const content = h.workflow.save.mock.calls[0][1];
    expect(content.logline).toBe("Synthetic partial logline");
    expect(content.fields.deliverables.value).toContain("Synthetic cutdown");
    expect(JSON.parse(content.fields.deliverables.value)[0].duration).toBe("60s");
    expect(content.fields.deadline.value).toBe("");
    expect(screen.queryByRole("button", { name: /Send to Client|Invite|Approve|Choose.*date/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Test mode/i })).toBeNull();
  });

  it("saves only when the Brief differs from the saved draft", async () => {
    const h = harness(); await signIn(); await create();
    const savedLogline = h.project.brief.brief.content.logline;
    const save = screen.getByRole("button", { name: "Save draft" });
    const logline = screen.getByLabelText("Logline");

    expect(save).toBeDisabled();
    fireEvent.change(logline, { target: { value: "An edited logline" } });
    expect(save).toBeEnabled();
    fireEvent.change(logline, { target: { value: savedLogline } });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(h.workflow.save).not.toHaveBeenCalled();

    fireEvent.change(logline, { target: { value: "An edited logline" } });
    fireEvent.click(save);
    await screen.findByText("Brief saved. No handoff or approval was made.");
    expect(h.workflow.save).toHaveBeenCalledOnce();
    expect(save).toBeDisabled();
  });

  it("locks edits after an uncertain creation and uses the original retry operation", async () => {
    const h = harness(); h.workflow.create.mockRejectedValueOnce(new TestSessionError("NETWORK"));
    await signIn();
    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Original name" } });
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry project creation" }));
    await screen.findByLabelText("Logline");
    expect(h.workflow.create).toHaveBeenCalledOnce(); expect(h.workflow.retryCreate).toHaveBeenCalledOnce();
  });

  it("requires explicit reload after stale-save rejection", async () => {
    const h = harness(); await signIn(); await create();
    fireEvent.change(screen.getByLabelText("Logline"), { target: { value: "A stale edit" } });
    h.workflow.save.mockRejectedValueOnce(new TestSessionError("40001"));
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText(/This work changed/);
    expect(screen.getByLabelText("Logline")).toBeDisabled();
    expect(h.workflow.open).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reload saved Brief" }));
    await screen.findByLabelText("Latest saved logline");
    expect(screen.getByLabelText("Logline")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Use my edits on latest Brief" }));
    await waitFor(() => expect(screen.getByLabelText("Logline")).toBeEnabled());
    expect(h.workflow.open).toHaveBeenCalledWith(fixtureProjectId);
  });

  it("reopens a saved ID after a fresh sign-in", async () => {
    const h = harness(); await signIn();
    fireEvent.change(screen.getByLabelText("Saved project ID"), { target: { value: fixtureProjectId } });
    fireEvent.click(screen.getByRole("button", { name: "Reopen project" }));
    await screen.findByLabelText("Logline"); expect(h.workflow.open).toHaveBeenCalledWith(fixtureProjectId);
  });

  it("preserves unsupported saved deliverables instead of substituting mock defaults", async () => {
    const h = harness(); await signIn();
    h.project.brief.brief.content.fields.deliverables.value = '[{"unexpected":"preserve me"}]';
    await create();
    expect(screen.getByRole("alert")).toHaveTextContent("saved content has been preserved");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(screen.queryByText("Main Video")).toBeNull();
    expect(h.workflow.save).not.toHaveBeenCalled();
  });

  it("removes the editor on invalidation and ignores a late result", async () => {
    const h = harness(); await signIn();
    let finish!: (value: typeof h.project) => void;
    h.workflow.open.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    fireEvent.change(screen.getByLabelText("Saved project ID"), { target: { value: fixtureProjectId } });
    fireEvent.click(screen.getByRole("button", { name: "Reopen project" }));
    await act(async () => { h.invalidate(); finish(h.project); });
    expect(screen.queryByLabelText("Logline")).toBeNull(); expect(screen.getByLabelText("Password")).toHaveValue("");
  });
});

it("keeps unsaved text through conflict and reload until deliberate reconciliation", async () => {
  const h = harness(); await signIn(); await create();
  fireEvent.change(screen.getByLabelText("Logline"), { target: { value: "My unsaved text" } });
  h.workflow.save.mockRejectedValueOnce(new TestSessionError("40001"));
  fireEvent.click(screen.getByRole("button", { name: "Save draft" })); await screen.findByText(/This work changed/);
  const latest = structuredClone(h.project); latest.brief.projectRevision = 7;
  latest.brief.brief.content.logline = "Their saved text"; latest.brief.brief.content.fields.purpose.value = "Remote purpose";
  h.workflow.open.mockResolvedValue(latest);
  fireEvent.click(screen.getByRole("button", { name: "Reload saved Brief" }));
  expect(await screen.findByLabelText("Latest saved logline")).toHaveValue("Their saved text");
  expect(screen.getByLabelText("Logline")).toHaveValue("My unsaved text");
  expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Use my edits on latest Brief" }));
  expect(screen.getByLabelText("Logline")).toHaveValue("My unsaved text");
  expect(h.workflow.save).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() => expect(h.workflow.save).toHaveBeenCalledTimes(2));
  const [project, content] = h.workflow.save.mock.calls[1];
  expect(project.brief.projectRevision).toBe(7); expect(content.logline).toBe("My unsaved text");
  expect(content.fields.purpose.value).toBe("Remote purpose");
});
it("lets a named Client enter only their shared project route", async () => {
  const h = harness();
  fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "client@example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "in-memory-fixture" } });
  fireEvent.change(screen.getByLabelText("Project ID (Client or assigned Freelancer)"), { target: { value: fixtureProjectId } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" })); await screen.findByLabelText("Logline");
  expect(h.workflow.signIn).not.toHaveBeenCalled(); expect(h.workflow.signInProject).toHaveBeenCalledOnce();
  expect(screen.queryByLabelText("Project name")).toBeNull(); expect(screen.queryByLabelText("Password")).toBeNull();
});

it("separates Save, Send and exact-revision approval for the Client", async () => {
  const h = harness(true, "client"); await signIn(); await create();
  expect(screen.queryByRole("button", { name: "Brief options" })).toBeNull();
  expect(screen.getByRole("button", { name: "Send to Studio" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Approve this saved revision" })).toBeEnabled();
  fireEvent.change(screen.getByLabelText("Logline"), { target: { value: "Unsaved Client edit" } });
  expect(screen.getByRole("button", { name: "Send to Studio" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Approve this saved revision" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await screen.findByText("Brief saved. No handoff or approval was made."); expect(h.workflow.act).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Send to Studio" }));
  await waitFor(() => expect(h.workflow.act).toHaveBeenCalledWith(expect.anything(), "send"));
});
it("keeps the Brief available without privacy or sharing controls", async () => {
  const h = harness(true); await signIn(); await create();
  expect(screen.queryByRole("button", { name: "Brief options" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Share with project clients" })).toBeNull();
  expect(screen.getByRole("button", { name: "Send to Client" })).toBeEnabled();
  await screen.findByText(/Visible to every client/);
  expect(h.workflow.act).not.toHaveBeenCalled();
});

it("keeps a rejected Send editable without an impossible retry", async () => {
  const h = harness(true); await signIn(); await create();
  h.workflow.act.mockRejectedValueOnce(new TestSessionError("23505"));
  fireEvent.click(screen.getByRole("button", { name: "Send to Client" }));
  await screen.findByText(/request was not accepted/);
  expect(screen.getByRole("button", { name: "Send to Client" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Retry original Brief action" })).toBeNull();
  expect(screen.getByRole("button", { name: "Reload saved Brief" })).toBeEnabled();
});
it("hides but retains unsaved text until same-session access is reverified", async () => {
  const h = harness(true); await signIn(); await create();
  fireEvent.change(screen.getByLabelText("Logline"), { target: { value: "Held unsaved text" } });
  h.workflow.save.mockRejectedValueOnce(new TestSessionError("ACCESS_UNVERIFIED"));
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await screen.findByText("Verify access to continue");
  expect(screen.queryByLabelText("Logline")).toBeNull(); expect(screen.queryByText(h.project.name)).toBeNull();
  expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
  h.workflow.revalidateAccess.mockRejectedValueOnce(new TestSessionError("ACCESS_UNVERIFIED"));
  fireEvent.click(screen.getByRole("button", { name: "Verify access again" }));
  await waitFor(() => expect(h.workflow.revalidateAccess).toHaveBeenCalledOnce());
  await waitFor(() => expect(screen.getByRole("button", { name: "Verify access again" })).toBeEnabled());
  expect(screen.queryByLabelText("Logline")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Verify access again" }));
  expect(await screen.findByLabelText("Logline")).toHaveValue("Held unsaved text");
  expect(h.workflow.save).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Retry draft save" })).toBeEnabled();
  expect(h.workflow.open).not.toHaveBeenCalled();
});
it("discards the held draft on confirmed identity/access invalidation", async () => {
  const h = harness(); await signIn(); await create();
  fireEvent.change(screen.getByLabelText("Logline"), { target: { value: "Old identity text" } });
  h.workflow.save.mockRejectedValueOnce(new TestSessionError("ACCESS_UNVERIFIED"));
  fireEvent.click(screen.getByRole("button", { name: "Save draft" })); await screen.findByText("Verify access to continue");
  act(() => h.invalidate());
  expect(screen.queryByText("Old identity text")).toBeNull(); expect(screen.queryByLabelText("Logline")).toBeNull();
  expect(screen.getByLabelText("Password")).toHaveValue("");
  expect(screen.queryByRole("button", { name: "Verify access again" })).toBeNull();
});
it("does not trap an initially unverifiable sign-in in recovery without a scope", async () => {
  const h = harness(); h.workflow.signIn.mockRejectedValueOnce(new TestSessionError("ACCESS_UNVERIFIED"));
  fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "studio@example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "fixture" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByText(/Sign-in access could not be verified/);
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Verify access again" })).toBeNull();
});
it("offers an assigned Freelancer Save but no sharing, Send or approval powers", async () => {
  harness(true,"freelancer"); await signIn(); await create();
  fireEvent.change(screen.getByLabelText("Logline"), { target: { value: "An assigned Freelancer edit" } });
  expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: /Brief options|Send to Client|Send to Studio|Approve this saved revision/ })).toBeNull();
});

it("requires saving or reloading unsaved edits before Send", async () => {
  const h = harness(true); await signIn(); await create();
  fireEvent.change(screen.getByLabelText("Logline"), { target: { value: "Not saved yet" } });
  expect(screen.getByRole("button", { name: "Send to Client" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Send to Client" }));
  expect(h.workflow.act).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Logline")).toHaveValue("Not saved yet");
});

it.each(["studio", "client", "freelancer"] as const)("keeps the live Brief entry scoped to Studio: %s", async side => {
  const h = harness(true, side);
  h.project.id = "d31eaa64-c2e8-4002-bd9c-8d16ee1bb415";
  h.project.brief.projectId = h.project.id; h.project.brief.projectRevision = 13;
  h.project.brief.brief.revisionId = "95ac11f1-5a34-4666-89de-c487ad74ba7c";
  const run = vi.fn(); Object.assign(h.workflow, { liveBrief: run });
  await signIn(); await create();
  if (side === "studio") expect(screen.getByRole("button", { name: "Count fixed test input" })).toBeVisible();
  else expect(screen.queryByRole("button", { name: "Count fixed test input" })).toBeNull();
  expect(run).not.toHaveBeenCalled();
});
