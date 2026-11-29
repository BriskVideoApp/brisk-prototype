import { it, expect } from "vitest";
import { studioDay } from "@/data/today/studio-schedule";
import { createPopulatedStudioFixture, createProjectFromStudioTemplateState } from "@/data/prototype-state";
it("uses the Studio date at midnight even when UTC is still yesterday", () => {
  expect(studioDay("Australia/Sydney", new Date("2026-11-28T13:05:00Z"))).toBe("2026-11-29");
});
it("a repeated email intake opens the same project with the same brief", () => {
  const state = createPopulatedStudioFixture();
  const input = {
    clientId: state.clients.find((c) => c.workspaceId === state.session.activeWorkspaceId)!.id,
    name: "Synthetic video",
    intakeKey: "synthetic-thread",
  };
  const first = createProjectFromStudioTemplateState(state, input)!;
  expect(first.project.name).toBe(input.name);
  const repeat = createProjectFromStudioTemplateState(first.state, input)!;
  expect(repeat.project.id).toBe(first.project.id);
  expect(repeat.state).toBe(first.state);
});
