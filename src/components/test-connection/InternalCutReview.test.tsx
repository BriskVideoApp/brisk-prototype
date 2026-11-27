import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { internalCut, type InternalCutDraft, type InternalCutNote } from "@/backend/internal-cut-review";
import { InternalCutReview } from "./InternalCutReview";

afterEach(cleanup);

it.each([
  { durationMs: internalCut.durationMs, seconds: 4.125, timecode: "0:04.125", synthetic: true },
  { durationMs: 70_000, seconds: 64.125, timecode: "1:04.125", synthetic: false },
])("captures and reopens the note at $timecode", async ({ durationMs, seconds, timecode, synthetic }) => {
  const notes: InternalCutNote[] = [];
  const open = async () => ({ url: "https://stream.mux.com/playbackFixture/highest.mp4?token=fixture", expiresAt: new Date(Date.now()+600000).toISOString() });
  const save = vi.fn(async (draft: InternalCutDraft) => {
    notes.push({ id: draft.requestId, timeMs: draft.timeMs, body: draft.body, author: "Studio Staff" });
  });
  const playerLabel = synthetic ? "Synthetic Studio cut" : "Studio cut";
  const mount = () => render(<InternalCutReview synthetic={synthetic} durationMs={durationMs} disabled={false}
    open={open} read={async () => [...notes]} save={save} />);
  const first = mount();
  fireEvent.click(screen.getByRole("button", { name: "Open cut" }));
  const player = await screen.findByLabelText<HTMLVideoElement>(playerLabel);
  Object.defineProperty(player,"readyState",{ value: 1 });
  player.currentTime = seconds;
  fireEvent.loadedMetadata(player);
  fireEvent.change(screen.getByLabelText("Studio review note"), { target: { value: "Hold this frame." } });
  fireEvent.click(screen.getByRole("button", { name: `Save note at ${timecode}` }));
  await screen.findByText("Studio note saved.");
  expect(save).toHaveBeenCalledOnce();
  expect(notes[0]).toMatchObject({ timeMs: seconds * 1000, body: "Hold this frame." });
  first.unmount();
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Open cut" }));
  const reopened = await screen.findByLabelText<HTMLVideoElement>(playerLabel);
  Object.defineProperty(reopened,"readyState",{ value: 1 });
  fireEvent.loadedMetadata(reopened);
  fireEvent.click(screen.getByRole("button", { name: `Go to ${timecode}` }));
  expect(reopened.currentTime).toBe(seconds);
  expect(screen.getAllByText("Hold this frame.")).toHaveLength(1);
});
