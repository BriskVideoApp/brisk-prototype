import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { SimulatedBriefPanel } from "./SimulatedBriefPanel";
import { answerVerifiedBrief } from "@/backend/offline-brief-pilot";
import { fixtureBrief, fixtureRevisionId } from "@/backend/connected-test-fixtures";
import type { ConnectedProject } from "@/backend/connected-test-workflow";

afterEach(cleanup);
const raw = fixtureBrief();
const project: ConnectedProject = { side: "studio", id: "d31eaa64-c2e8-4002-bd9c-8d16ee1bb415", name: "dogs", code: "chopc003",
  status: "Queued", templateRevisionId: fixtureRevisionId, brief: { projectId: "d31eaa64-c2e8-4002-bd9c-8d16ee1bb415", projectRevision: 1,
    brief: { revisionId: fixtureRevisionId, revisionNumber: 1, schemaVersion: 1, content: raw.brief.content } } };
it("asks explicitly, displays the source and stops after three attempts", async () => {
  const ask = vi.fn(async () => answerVerifiedBrief(project.brief));
  render(<SimulatedBriefPanel project={project} ask={ask} disabled={false} />);
  expect(ask).not.toHaveBeenCalled();
  for (let i = 1; i <= 3; i++) {
    fireEvent.click(screen.getByRole("button", { name: "Ask about saved Brief" }));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(i));
    await screen.findByText(`Source: Saved Brief revision 1 (${fixtureRevisionId})`);
  }
  expect(screen.getByRole("button", { name: "Ask about saved Brief" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
});
it("clears an answer when editing/access state disables the panel", async () => {
  const ask = vi.fn(async () => answerVerifiedBrief(project.brief));
  const view = render(<SimulatedBriefPanel project={project} ask={ask} disabled={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Ask about saved Brief" }));
  await screen.findByText(`Source: Saved Brief revision 1 (${fixtureRevisionId})`);
  view.rerender(<SimulatedBriefPanel project={project} ask={ask} disabled />);
  expect(screen.queryByText(`Source: Saved Brief revision 1 (${fixtureRevisionId})`)).toBeNull();
  expect(screen.getByRole("button", { name: "Ask about saved Brief" })).toBeDisabled();
});
it("does not retry failures and aborts pending work on unmount", async () => {
  const ask = vi.fn(async () => { throw new Error("Synthetic failure"); });
  const view = render(<SimulatedBriefPanel project={project} ask={ask} disabled={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Ask about saved Brief" }));
  await screen.findByRole("status"); expect(ask).toHaveBeenCalledOnce(); view.unmount();
  let signal: AbortSignal | undefined;
  const pending = render(<SimulatedBriefPanel project={project} disabled={false} ask={async (_project, s) => {
    signal = s; return new Promise(() => {});
  }} />);
  fireEvent.click(screen.getByRole("button", { name: "Ask about saved Brief" }));
  pending.unmount(); expect(signal?.aborted).toBe(true);
});
it("explains a consumed durable allowance without retrying or enabling another attempt", async () => {
  const ask = vi.fn(async () => { throw new Error("SIMULATED_ALLOWANCE_CONSUMED"); });
  render(<SimulatedBriefPanel project={project} ask={ask} disabled={false} durable />);
  fireEvent.click(screen.getByRole("button", { name: "Ask about saved Brief" }));
  expect(await screen.findByRole("status")).toHaveTextContent("one-use allowance has already been consumed");
  expect(screen.getByRole("button", { name: "Ask about saved Brief" })).toBeDisabled();
  expect(ask).toHaveBeenCalledOnce();
});
