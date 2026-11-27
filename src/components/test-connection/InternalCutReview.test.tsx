import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { fixtureBrief } from "@/backend/connected-test-fixtures";
import { internalCut, type InternalCutNote } from "@/backend/internal-cut-review";
import type { ConnectedProject } from "@/backend/connected-test-workflow";
import { InternalCutReview } from "./InternalCutReview";

afterEach(cleanup);

it("captures the playhead once, persists the note and seeks to it after reopening", async () => {
  const fixture = fixtureBrief();
  const project: ConnectedProject = { id: internalCut.projectId, name: "Synthetic QC", code: "test", side: "studio",
    status: "In Production", templateRevisionId: fixture.brief.revision_id, brief: { projectId: internalCut.projectId,
      projectRevision: 1, brief: { revisionId: fixture.brief.revision_id, revisionNumber: 1, schemaVersion: 1, content: fixture.brief.content } } };
  const notes: InternalCutNote[] = [];
  const open = async () => ({ url: "https://stream.mux.com/playbackFixture/highest.mp4?token=fixture", expiresAt: new Date(Date.now()+600000).toISOString() });
  const save = vi.fn<NonNullable<import("@/backend/connected-test-workflow").ConnectedWorkflow["saveInternalCutNote"]>>(async (_project, draft) => {
    notes.push({ id: draft.requestId, timeMs: draft.timeMs, body: draft.body, author: "Studio Staff" });
  });
  const mount = () => render(<InternalCutReview project={project} disabled={false} open={open} read={async () => [...notes]} save={save} />);
  const first = mount();
  fireEvent.click(screen.getByRole("button", { name: "Open cut" }));
  const player = await screen.findByLabelText<HTMLVideoElement>("Synthetic Studio cut");
  Object.defineProperty(player,"readyState",{ value: 1 });
  player.currentTime = 4.125;
  fireEvent.loadedMetadata(player);
  fireEvent.change(screen.getByLabelText("Studio review note"), { target: { value: "Hold this frame." } });
  fireEvent.click(screen.getByRole("button", { name: "Save note at 0:04.125" }));
  await screen.findByText("Studio note saved.");
  expect(save).toHaveBeenCalledOnce();
  expect(notes[0]).toMatchObject({ timeMs: 4125, body: "Hold this frame." });
  first.unmount();
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Open cut" }));
  const reopened = await screen.findByLabelText<HTMLVideoElement>("Synthetic Studio cut");
  Object.defineProperty(reopened,"readyState",{ value: 1 });
  fireEvent.loadedMetadata(reopened);
  fireEvent.click(screen.getByRole("button", { name: "Go to 0:04.125" }));
  expect(reopened.currentTime).toBe(4.125);
  expect(screen.getAllByText("Hold this frame.")).toHaveLength(1);
});
