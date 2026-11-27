import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { fixtureBrief, fixtureProjectId } from "./connected-test-fixtures";
import { testClientId, testStudioId } from "./connected-test-workflow";
import type { TestSessionPort } from "./test-session";
import { createOfflineBriefPilot, offlinePilotQuestion } from "./offline-brief-pilot";
import { OfflineBriefAnswer } from "@/components/test-connection/OfflineBriefAnswer";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "brisk-offline-brief-"));
  const file = join(directory, "saved-brief.json");
  const saved = fixtureBrief(); saved.brief.content.logline = "Synthetic dogs playing in the park";
  await writeFile(file, JSON.stringify(saved));
  const calls: string[] = [];
  let available = true;
  const port: TestSessionPort = {
    getUser: async () => ({ id: "synthetic-studio-user" }),
    onIdentityChange: () => () => {},
    async rpc(command) {
      calls.push(command);
      if (command === "read_session_access") return { error: null, data: {
        user_id: "synthetic-studio-user", studio_memberships: [{ studio_id: testStudioId, access_level: "studio_staff" }],
      } };
      if (command === "read_project_access") return { error: null, data: {
        user_id: "synthetic-studio-user", studio_id: testStudioId, client_company_id: testClientId,
        project_id: fixtureProjectId, side: "studio",
      } };
      if (command === "read_brief_draft") {
        if (!available) throw new Error("Synthetic read unavailable");
        return { error: null, data: JSON.parse(await readFile(file, "utf8")) };
      }
      throw new Error(`Unexpected operation: ${command}`);
    },
  };
  const network = vi.fn(() => { throw new Error("Offline fixture must not use network"); });
  vi.stubGlobal("fetch", network);
  return { ask: createOfflineBriefPilot(() => port), file, saved, calls, network,
    unavailable() { available = false; }, dispose: () => rm(directory, { recursive: true, force: true }) };
}

it("answers from a persisted synthetic Brief via the existing server read path and renders its source", async () => {
  const h = await fixture();
  try {
    const before = await readFile(h.file, "utf8");
    const answer = await h.ask();
    expect(answer.provider).toBe("deterministic-fake");
    expect(answer.source).toEqual({ projectId: fixtureProjectId, projectRevision: 1,
      briefRevisionId: h.saved.brief.revision_id, briefRevisionNumber: 1, savedAt: null,
      label: `Saved Brief revision 1 (${h.saved.brief.revision_id})` });
    render(<OfflineBriefAnswer answer={answer} />);
    expect(screen.getByRole("heading", { name: offlinePilotQuestion })).toBeVisible();
    expect(screen.getByText("Saved Brief revision 1: Synthetic dogs playing in the park")).toBeVisible();
    expect(screen.getByText(`Source: ${answer.source.label}`)).toBeVisible();
    expect(screen.getByText(/The saved timestamp is unavailable/)).toBeVisible();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(await readFile(h.file, "utf8")).toBe(before);
    expect(new Set(h.calls)).toEqual(new Set(["read_session_access", "read_project_access", "read_brief_draft"]));
    expect(h.network).not.toHaveBeenCalled();
  } finally { await h.dispose(); }
});

it("uses the newly persisted revision on each question, never a cached answer or unsaved editor copy", async () => {
  const h = await fixture();
  try {
    const unsavedEditor = structuredClone(h.saved); unsavedEditor.brief.content.logline = "Unsaved forest draft";
    const first = await h.ask();
    h.saved.project_revision = 2; h.saved.brief.revision_number = 2;
    h.saved.brief.revision_id = "60000000-0000-0000-0000-000000000003";
    h.saved.brief.content.logline = "Synthetic dogs playing at the beach";
    await writeFile(h.file, JSON.stringify(h.saved));
    const second = await h.ask();
    expect(first.source.briefRevisionNumber).toBe(1);
    expect(second.source.briefRevisionNumber).toBe(2);
    expect(second.summary).toContain("Synthetic dogs playing at the beach");
    expect(second.summary).not.toContain(unsavedEditor.brief.content.logline);
    expect(await h.ask()).toEqual(second);
    expect(h.network).not.toHaveBeenCalled();
  } finally { await h.dispose(); }
});

it("reports missing saved content honestly without inventing approval or production progress", async () => {
  const h = await fixture();
  try {
    const empty = await h.ask();
    expect(empty.limitation).toContain("does not include Send, approval, deadlines or later production stages");
    h.saved.brief.content.logline = ""; await writeFile(h.file, JSON.stringify(h.saved));
    expect((await h.ask()).nextStep).toContain("complete the logline");
    await writeFile(h.file, JSON.stringify({ ...h.saved, brief: null }));
    const missing = await h.ask();
    expect(missing.summary).toBe("No saved Brief is available.");
    expect(missing.source.briefRevisionId).toBeNull();
    expect(h.network).not.toHaveBeenCalled();
  } finally { await h.dispose(); }
});

it("does not produce a cached answer when the ordinary read fails", async () => {
  const h = await fixture();
  try {
    await h.ask(); h.unavailable();
    await expect(h.ask()).rejects.toThrow("No answer was generated");
    expect(h.network).not.toHaveBeenCalled();
  } finally { await h.dispose(); }
});
