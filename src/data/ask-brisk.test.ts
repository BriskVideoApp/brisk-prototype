import { expect, it } from "vitest";
import { isProjectProgressQuestion } from "./ask-brisk";
import { studioFilmmakerInstructions } from "./studio-ai-playbook";

it("distinguishes project status requests from interview questions inside film notes", () => {
  expect(isProjectProgressQuestion("Where’s my project up to?")).toBe(true);
  expect(isProjectProgressQuestion("What are you waiting on from me?")).toBe(true);
  expect(isProjectProgressQuestion("Ask the apprentice what happens next.")).toBe(false);
  expect(isProjectProgressQuestion("Where are the cats at night?")).toBe(false);
});

it("combines relevant production advice for mixed studios", () => {
  const directions = studioFilmmakerInstructions(["Animation", "Documentary"], "Post-production Studio");
  expect(directions).toContain("storyboard");
  expect(directions).toContain("interview-led");
  expect(directions).toContain("already exist");
  expect(studioFilmmakerInstructions(["Event"])).not.toContain("storyboard");
});
