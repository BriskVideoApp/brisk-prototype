import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { LiveBriefPanel } from "./LiveBriefPanel";
import type { ConnectedProject, ConnectedWorkflow } from "@/backend/connected-test-workflow";
import type { LiveBriefResult } from "@/backend/live-brief-preflight";
import { fixtureBrief } from "@/backend/connected-test-fixtures";
const project: ConnectedProject = { id: "d31eaa64-c2e8-4002-bd9c-8d16ee1bb415", side: "studio", name: "dogs", code: "chopc003", status: "Queued",
  templateRevisionId: "fixture", brief: { projectId: "d31eaa64-c2e8-4002-bd9c-8d16ee1bb415", projectRevision: 13,
    brief: { revisionId: "95ac11f1-5a34-4666-89de-c487ad74ba7c", revisionNumber: 10, schemaVersion: 1, content: fixtureBrief().brief.content } } };
function fixture() {
  const count = { inputTokens: 117, payloadSha256: "a".repeat(64), expiresAt: new Date(Date.now()+900000).toISOString() };
  const run = vi.fn<NonNullable<ConnectedWorkflow["liveBrief"]>>(async (_project, action) => action === "count"
    ? { ok: true, phase: "count", ...count } : action === "status" ? { ok: true, phase: "status", count, generationAvailable: true, generationConsumed: false }
    : { ok: true, phase: "generation", text: "Review the saved synthetic beach logline.", source: { projectId: project.id, briefRevisionId: project.brief.brief!.revisionId, revision: 10, savedAt: null } });
  return { count, run };
}
afterEach(cleanup);
it("shows precise count and requires availability plus a distinct generation click; never auto-transmits", async () => {
  const h = fixture(); const before = JSON.stringify(project); render(<LiveBriefPanel project={project} run={h.run} disabled={false} />);
  expect(h.run).not.toHaveBeenCalled(); expect(screen.getByRole("button", { name: "Generate one test answer" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Count fixed test input" }));
  await screen.findByText(/Confirmed input: 117 of 1,024 tokens/);
  expect(h.run).toHaveBeenCalledOnce(); expect(screen.getByRole("button", { name: "Count fixed test input" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Generate one test answer" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Check generation availability" }));
  await screen.findByText("The counted input is ready for one separately requested answer.");
  expect(h.run.mock.calls.map(c => c[1])).toEqual(["count", "status"]);
  fireEvent.click(screen.getByRole("button", { name: "Generate one test answer" }));
  await screen.findByText(/Source: Saved Brief revision 10/);
  expect(h.run.mock.calls.map(c => c[1])).toEqual(["count", "status", "generation"]);
  expect(screen.getByRole("button", { name: "Generate one test answer" })).toBeDisabled(); expect(JSON.stringify(project)).toBe(before);
});
it("restores only a verified count through an explicit read, without recounting", async () => {
  const h = fixture(); render(<LiveBriefPanel project={project} run={h.run} disabled={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Check generation availability" }));
  await screen.findByText(/Confirmed input: 117/); expect(h.run.mock.calls.map(c => c[1])).toEqual(["status"]);
  expect(screen.getByRole("button", { name: "Count fixed test input" })).toBeDisabled();
});
it("leaves generation disabled while its separate activation is absent", async () => {
  const h = fixture(); h.run.mockResolvedValue({ ok: true, phase: "status", count: h.count, generationAvailable: false, generationConsumed: false });
  render(<LiveBriefPanel project={project} run={h.run} disabled={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Check generation availability" }));
  await screen.findByText("Generation is not available. No provider request was made by this check.");
  expect(screen.getByRole("button", { name: "Generate one test answer" })).toBeDisabled();
});
it("does not retry an unconfirmed count, including an immediate double click", async () => {
  const h = fixture(); h.run.mockRejectedValue(new Error("Test timeout")); render(<LiveBriefPanel project={project} run={h.run} disabled={false} />);
  const button = screen.getByRole("button", { name: "Count fixed test input" }); fireEvent.click(button); fireEvent.click(button);
  await screen.findByText(/No success was confirmed. Stop here/);
  expect(h.run).toHaveBeenCalledOnce(); expect(button).toBeDisabled(); expect(screen.getByRole("button", { name: "Generate one test answer" })).toBeDisabled();
});
it("clears result/availability on dirty or suspended state and ignores a late reply", async () => {
  const h = fixture(); const view = render(<LiveBriefPanel project={project} run={h.run} disabled={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Check generation availability" })); await screen.findByText(/Confirmed input: 117/);
  let finish!: (r: LiveBriefResult) => void;
  h.run.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByRole("button", { name: "Generate one test answer" }));
  view.rerender(<LiveBriefPanel project={project} run={h.run} disabled />);
  expect(h.run.mock.lastCall![2].aborted).toBe(true); expect(screen.queryByText(/Confirmed input/)).toBeNull();
  await act(async () => finish({ ok: true, phase: "generation", text: "Late hidden result", source: { projectId: project.id, briefRevisionId: project.brief.brief!.revisionId, revision: 10, savedAt: null } }));
  expect(screen.queryByText("Late hidden result")).toBeNull();
});
it("refuses an expired count even if status erroneously says ready", async () => {
  const h = fixture(); h.run.mockResolvedValue({ ok: true, phase: "status", count: { ...h.count, expiresAt: new Date(Date.now()-1).toISOString() }, generationAvailable: true, generationConsumed: false });
  render(<LiveBriefPanel project={project} run={h.run} disabled={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Check generation availability" })); await screen.findByText(/Confirmed input/);
  expect(screen.getByRole("button", { name: "Generate one test answer" })).toBeDisabled();
});
it("labels the status scenario and its sources separately from the hosted Brief", async () => {
  const h = fixture();
  h.run.mockResolvedValueOnce({ ok: true, phase: "count", ...h.count })
    .mockResolvedValueOnce({ ok: true, phase: "status", count: h.count, generationAvailable: true, generationConsumed: false })
    .mockResolvedValueOnce({ ok: true, phase: "generation", scenario: "synthetic-status-v1", text: "Synthetic scenario: reconcile v2 with approved v1 [brief-v2, approval-v1].",
      source: { projectId: project.id, briefRevisionId: project.brief.brief!.revisionId, revision: 10, savedAt: null } });
  render(<LiveBriefPanel project={project} run={h.run} disabled={false} trial="project-status" />);
  expect(screen.getByText(/evaluation fixtures, not this project/)).toBeInTheDocument();
  expect(h.run).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Count fixed test input" })); await screen.findByText(/Confirmed input/);
  fireEvent.click(screen.getByRole("button", { name: "Check generation availability" })); await screen.findByText(/ready for one separately requested answer/);
  fireEvent.click(screen.getByRole("button", { name: "Generate one test answer" }));
  await screen.findByText(/Sources: synthetic-status-v1 fixtures/);
  expect(screen.queryByText(/Source: Saved Brief revision 10/)).not.toBeInTheDocument();
  expect(h.run.mock.calls.map(c => c[1])).toEqual(["count", "status", "generation"]);
});
