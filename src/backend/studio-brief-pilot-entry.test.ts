// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { fixtureBrief, fixtureProjectId, fixtureRevisionId } from "./connected-test-fixtures";
import { testClientId, testStudioId } from "./connected-test-workflow";
import type { TestSessionPort } from "./test-session";
import { createStudioBriefPilotEntry, studioPilotLimits } from "./studio-brief-pilot-entry";

const pin = { projectId: fixtureProjectId, expectedProjectRevision: 1, expectedBriefRevisionId: fixtureRevisionId };
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
function fixture(role = "studio_staff", enabled = true) {
  let currentRole = role; const saved = fixtureBrief(); saved.brief.content.logline = "Synthetic dogs at the beach";
  const calls: string[] = []; let member = true; let unavailable = false;
  const unsubscribe = vi.fn();
  const port: TestSessionPort = {
    getUser: vi.fn(async () => ({ id: "fixture-user" })), onIdentityChange: () => unsubscribe,
    async rpc(command) {
      calls.push(command);
      if (unavailable) throw new Error("Private synthetic diagnostic must not appear in output");
      if (command === "read_session_access") return { error: null, data: { user_id: "fixture-user",
        studio_memberships: member ? [{ studio_id: testStudioId, access_level: currentRole }] : [] } };
      if (command === "read_project_access") return { error: null, data: { user_id: "fixture-user", studio_id: testStudioId,
        client_company_id: testClientId, project_id: fixtureProjectId,
        side: currentRole.startsWith("client_") ? "client" : currentRole === "studio_freelancer" ? "freelancer" : "studio" } };
      if (command === "read_brief_draft") return { error: null, data: structuredClone(saved) };
      throw new Error("Unexpected write");
    },
  };
  const makePort = vi.fn(() => port);
  const network = vi.fn(() => { throw new Error("No network in offline fixtures"); }); vi.stubGlobal("fetch", network);
  return { ask: createStudioBriefPilotEntry(makePort, { enabled }), makePort, port, saved, calls, unsubscribe, network,
    revoke() { member = false; }, role(value: string) { currentRole = value; }, fail() { unavailable = true; } };
}

it("is disabled by default and unavailable outside the offline runner", async () => {
  const makePort = vi.fn(); expect(await createStudioBriefPilotEntry(makePort)(pin)).toMatchObject({ ok: false, code: "disabled" });
  const h = fixture(); vi.stubEnv("NODE_ENV", "production");
  expect(await h.ask(pin)).toMatchObject({ ok: false, code: "disabled" });
  expect(makePort).not.toHaveBeenCalled(); expect(h.makePort).not.toHaveBeenCalled();
});
it.each(["studio_admin", "studio_staff"])("answers for active %s with exact source, no writes, network or logging", async role => {
  const h = fixture(role); const before = structuredClone(h.saved);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const result = await h.ask(pin);
  expect(result).toMatchObject({ ok: true, answer: { provider: "deterministic-fake", source: {
    projectId: pin.projectId, projectRevision: 1, briefRevisionId: pin.expectedBriefRevisionId, savedAt: null } } });
  expect(h.calls.filter(c => c === "read_brief_draft")).toHaveLength(1);
  expect(new Set(h.calls)).toEqual(new Set(["read_project_access", "read_session_access", "read_brief_draft"]));
  expect(h.saved).toEqual(before); expect(h.network).not.toHaveBeenCalled();
  expect(log).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled(); expect(h.unsubscribe).toHaveBeenCalledOnce();
});
it.each(["client_owner", "client_user", "studio_freelancer"])("does not answer for %s", async role => {
  const h = fixture(role); expect(await h.ask(pin)).toMatchObject({ ok: false, code: "unavailable" });
  expect(h.calls).not.toContain("read_brief_draft");
});
it("rechecks current membership instead of reusing earlier Studio authority", async () => {
  const h = fixture(); expect((await h.ask(pin)).ok).toBe(true); h.revoke();
  expect(await h.ask(pin)).toMatchObject({ ok: false, code: "unavailable" });
  expect(h.calls.filter(c => c === "read_brief_draft")).toHaveLength(1);
});
it("accepts only the fixed project and revision pin, without prompt or draft input", async () => {
  const h = fixture();
  for (const input of [{ ...pin, projectId: fixtureRevisionId }, { ...pin, question: "Anything else" },
    { ...pin, draft: "Unsaved text" }, { ...pin, expectedProjectRevision: null }]) {
    expect(await h.ask(input)).toMatchObject({ ok: false, code: "invalid_scope" });
  }
  expect(h.makePort).not.toHaveBeenCalled();
});
it.each(["project", "brief"])("refuses changed %s evidence instead of silently using a new revision", async kind => {
  const h = fixture(); if (kind === "project") h.saved.project_revision = 2;
  else h.saved.brief.revision_id = "60000000-0000-0000-0000-000000000003";
  const result = await h.ask(pin); expect(result).toMatchObject({ ok: false, code: "evidence_changed" });
  expect(result).not.toHaveProperty("answer");
});
it("bounds UTF-8 evidence size without truncating it", async () => {
  const h = fixture(); h.saved.brief.content.logline = "犬".repeat(342);
  expect(await h.ask(pin)).toMatchObject({ ok: false, code: "input_limit" });
  expect(h.saved.brief.content.logline).toHaveLength(342);
});
it("bounds encoded answer size as well as input size", async () => {
  const h = fixture(); h.saved.brief.content.logline = "\u0001".repeat(1024);
  expect(await h.ask(pin)).toMatchObject({ ok: false, code: "output_limit" });
});
it("limits attempts per entry and never automatically retries a failed read", async () => {
  const h = fixture(); h.fail();
  for (let i = 0; i < studioPilotLimits.attemptsPerEntry; i++) expect((await h.ask(pin)).ok).toBe(false);
  expect(h.calls).toHaveLength(3);
  expect(await h.ask(pin)).toMatchObject({ ok: false, code: "budget_exhausted" });
  expect(h.calls).toHaveLength(3);
});
it("bounds a pending read, refuses overlap and ignores a late result", async () => {
  vi.useFakeTimers(); const h = fixture();
  let resolve!: (value: { id: string }) => void;
  vi.mocked(h.port.getUser).mockImplementationOnce(() => new Promise(r => { resolve = r; }));
  const pending = h.ask(pin);
  expect(await h.ask(pin)).toMatchObject({ ok: false, code: "busy" });
  await vi.advanceTimersByTimeAsync(studioPilotLimits.timeoutMs + 1);
  expect(await pending).toMatchObject({ ok: false, code: "unavailable" });
  resolve({ id: "fixture-user" }); await vi.advanceTimersByTimeAsync(1);
  expect(h.calls).toHaveLength(0); expect(h.network).not.toHaveBeenCalled();
});
