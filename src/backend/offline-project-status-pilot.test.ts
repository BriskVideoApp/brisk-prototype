import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, afterAll, expect, it, vi } from "vitest";
import { fixtureBrief, fixtureProjectId, fixtureRevisionId } from "./connected-test-fixtures";
import { testClientId, testStudioId } from "./connected-test-workflow";
import type { TestSessionPort } from "./test-session";
import { createOfflineProjectStatusPilot, projectStatusQuestion, type ProjectStatusAnswer } from "./offline-project-status-pilot";

const older = "60000000-0000-0000-0000-000000000009";
const examples: { scenario: string; answer: ProjectStatusAnswer }[] = [];
const directories: string[] = [];
afterEach(async () => {
  vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map(path => rm(path, { recursive: true, force: true })));
});
afterAll(async () => {
  const report = process.env.BRISK_OFFLINE_STATUS_REPORT;
  if (report) await writeFile(report, JSON.stringify({ mode: "offline deterministic fake, not a model evaluation", question: projectStatusQuestion, examples }, null, 2));
});
async function fixture(role = "studio_admin") {
  const directory = await mkdtemp(join(tmpdir(), "brisk-status-trial-")); directories.push(directory);
  const file = join(directory, "saved.json");
  const brief = fixtureBrief(); brief.brief.content.logline = "Synthetic dogs playing at the beach";
  brief.brief.content.fields.deliverables.value = JSON.stringify([{ name: "Main Video", duration: "60s", platform: "", format: "Landscape", captions: false }]);
  const data = { brief, workflow: { shared: true, handoff: { id: older, revision_id: fixtureRevisionId, recipient: "client" }, approved_revision_id: fixtureRevisionId as string | null } };
  await writeFile(file, JSON.stringify(data));
  let currentRole = role; let reads = 0; let changeDuringRead = false; let failWorkflow = false;
  const calls: string[] = []; const unsubscribe = vi.fn();
  const access = { user_id: "fixture-user", project_id: fixtureProjectId, studio_id: testStudioId, client_company_id: testClientId, side: "studio", name: "Synthetic dogs", project_code: "synth001" };
  const port: TestSessionPort = {
    getUser: async () => ({ id: "fixture-user" }), onIdentityChange: () => unsubscribe,
    async rpc(command) {
      calls.push(command);
      if (command === "read_session_access") return { error: null, data: { user_id: "fixture-user", studio_memberships: [{ studio_id: testStudioId, access_level: currentRole }] } };
      if (command === "read_project_access") return { error: null, data: access };
      const saved = JSON.parse(await readFile(file, "utf8"));
      if (command === "read_brief_draft") {
        if (changeDuringRead && ++reads === 2) saved.brief.project_revision++;
        return { error: null, data: saved.brief };
      }
      if (command === "read_brief_workflow") {
        if (failWorkflow) return { data: null, error: { code: "NETWORK" } };
        return { error: null, data: saved.workflow };
      }
      throw new Error("Mutation or unapproved read attempted");
    },
  };
  const fetch = vi.fn(() => { throw new Error("Network forbidden in offline trial"); }); vi.stubGlobal("fetch", fetch);
  return { file, data, access, calls, fetch, unsubscribe, port, ask: createOfflineProjectStatusPilot(() => port, { enabled: true }),
    persist: () => writeFile(file, JSON.stringify(data)), revoke: () => { currentRole = "client_owner"; },
    changeDuringRead: () => { changeDuringRead = true; }, failWorkflow: () => { failWorkflow = true; } };
}
const words = (answer: ProjectStatusAnswer) => answer.claims.map(x => x.text).join("\n");

it.each(["studio_admin", "studio_staff"])("answers from persisted facts for %s, with sources and no writes/network/logs", async role => {
  const h = await fixture(role); const original = await readFile(h.file, "utf8");
  const log = vi.spyOn(console, "log"); const warn = vi.spyOn(console, "warn"); const error = vi.spyOn(console, "error");
  const answer = await h.ask();
  expect(words(answer)).toContain("Saved Brief revision 1 is approved.");
  expect(words(answer)).toContain("Responsibility: Client for this saved revision.");
  expect(words(answer)).toContain("Review these missing deliverable details with the Studio: Main Video: platform.");
  expect(words(answer)).toContain("Brief approval alone does not establish that production is ready.");
  for (const claim of answer.claims) {
    expect(claim.source).toMatchObject({ projectId: fixtureProjectId, projectRevision: 1, briefRevisionId: fixtureRevisionId, savedAt: null });
    expect(claim.source.reader).toMatch(/^read_(project_access|brief_draft|brief_workflow)$/);
    expect(claim.source.field).toBeTruthy();
  }
  expect(answer.limitation).toContain("Chat, private notes");
  expect(await readFile(h.file, "utf8")).toBe(original);
  expect(new Set(h.calls)).toEqual(new Set(["read_session_access", "read_project_access", "read_brief_draft", "read_brief_workflow"]));
  expect(h.fetch).not.toHaveBeenCalled(); expect(log).not.toHaveBeenCalled(); expect(warn).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
  expect(h.unsubscribe).toHaveBeenCalledOnce();
  if (role === "studio_admin") examples.push({ scenario: "Approved Brief with missing deliverable platform", answer });
});
it("does not carry approval or handoff forward from an earlier revision", async () => {
  const h = await fixture(); h.data.workflow.approved_revision_id = older; h.data.workflow.handoff.revision_id = older; await h.persist();
  const answer = await h.ask();
  expect(words(answer)).toContain("the current saved revision is not approved");
  expect(words(answer)).toContain("last handoff refers to an earlier Brief revision");
  expect(words(answer)).not.toContain("Responsibility: Client for this saved revision");
  examples.push({ scenario: "Earlier approval and handoff, newer saved Brief", answer });
});
it("suggests Client review only for a current Client handoff without approval", async () => {
  const h = await fixture(); h.data.workflow.approved_revision_id = null; await h.persist();
  const answer = await h.ask(); expect(words(answer)).toContain("saved Brief is with the Client");
  examples.push({ scenario: "Current Brief awaiting Client review", answer });
});
it("handles missing Brief evidence without inventing status", async () => {
  const h = await fixture(); await writeFile(h.file, JSON.stringify({ ...h.data, brief: { ...h.data.brief, brief: null } }));
  const answer = await h.ask(); expect(words(answer)).toContain("No saved Brief is available");
  expect(words(answer)).not.toContain("is approved"); expect(answer.claims.every(x => x.source.briefRevisionId === null)).toBe(true);
  examples.push({ scenario: "No saved Brief", answer });
});
it.each(["", "broken JSON", "[{}]"])("reports incomplete deliverables honestly: %s", async value => {
  const h = await fixture(); h.data.brief.brief.content.fields.deliverables.value = value; await h.persist();
  const answer = await h.ask(); expect(words(answer)).toMatch(/No deliverables|could not be interpreted|unspecified/);
  expect(words(answer)).not.toContain("60s");
});
it("does not send unrelated saved fields, notes or chat to the answer", async () => {
  const h = await fixture(); h.data.brief.brief.content.fields.purpose.value = "PRIVATE_OTHER_FIELD";
  await h.persist(); const raw = JSON.parse(await readFile(h.file, "utf8")); raw.workflow.internal_comments = "PRIVATE_CHAT";
  await writeFile(h.file, JSON.stringify(raw)); const answer = await h.ask();
  expect(JSON.stringify(answer)).not.toMatch(/PRIVATE_OTHER_FIELD|PRIVATE_CHAT/);
});
it.each(["client_owner", "client_user", "studio_freelancer"])("refuses non-Studio trial access: %s", async role => {
  const h = await fixture(role); await expect(h.ask()).rejects.toThrow("No answer was generated");
  expect(h.calls).not.toContain("read_brief_draft");
});
it("refuses another project even when the caller is Studio staff", async () => {
  const h = await fixture(); h.access.project_id = older;
  await expect(h.ask()).rejects.toThrow("No answer was generated"); expect(h.calls).not.toContain("read_brief_draft");
});
it("refuses changed evidence, unavailable workflow and revoked membership instead of caching an answer", async () => {
  const h = await fixture(); await h.ask(); h.changeDuringRead(); await expect(h.ask()).rejects.toThrow("No answer was generated");
  h.failWorkflow(); await expect(h.ask()).rejects.toThrow("No answer was generated");
  h.revoke(); await expect(h.ask()).rejects.toThrow("No answer was generated");
});
it("is disabled by default and outside the offline test runner", async () => {
  const makePort = vi.fn(); await expect(createOfflineProjectStatusPilot(makePort)()).rejects.toThrow("disabled");
  vi.stubEnv("NODE_ENV", "production"); await expect(createOfflineProjectStatusPilot(makePort, { enabled: true })()).rejects.toThrow("disabled");
  expect(makePort).not.toHaveBeenCalled();
});

async function realisticFixture() {
  const h = await fixture();
  h.data.brief.project_revision = 4;
  h.data.brief.brief.revision_number = 2;
  h.data.workflow.approved_revision_id = older;
  h.data.workflow.handoff.revision_id = older;
  h.data.brief.brief.content.fields.deadline.value = "";
  h.data.brief.brief.content.fields.deliverables.value = JSON.stringify([
    { name: "Main Video", duration: "30s", platform: "Website", format: "Landscape", captions: false },
  ]);
  await h.persist();
  const extraFile = join(h.file, "..", "cut.json");
  const extra = { projectId: fixtureProjectId, projectRevision: 4,
    approvedBrief: { id: older, number: 1 },
    cut: { id: "60000000-0000-0000-0000-000000000010", number: 1, durationSeconds: 30,
      status: "in_review", releasedToClient: false, uploadedAt: "2026-11-20T08:00:00Z" } };
  const persistExtra = () => writeFile(extraFile, JSON.stringify(extra));
  await persistExtra();
  const readOfflineSupplement = () => readFile(extraFile, "utf8").then(JSON.parse);
  return { ...h, extra, extraFile, persistExtra,
    ask: createOfflineProjectStatusPilot(() => h.port, { enabled: true, readOfflineSupplement }) };
}
it("grounds the first action in v1 approval, unapproved v2 and an unreleased 30s cut", async () => {
  const h = await realisticFixture();
  const before = await Promise.all([h.file, h.extraFile].map(p => readFile(p, "utf8")));
  const answer = await h.ask(); const output = words(answer);
  expect(output).toContain("Brief revision 1 is approved; saved revision 2 is not approved.");
  expect(output).toContain("last handoff refers to an earlier Brief revision");
  expect(output).toContain("30s, under internal Studio review (QC), not released to the Client");
  expect(answer.claims.find(c => c.kind === "suggestion")?.text).toMatch(/^First: review saved Brief revision 2/);
  expect(output).toContain("Saving alone did not approve or hand off revision 2");
  expect(output).toContain("QC does not itself release it");
  expect(output).toContain("No deadline is recorded in this saved Brief; deadlines elsewhere are unknown");
  expect(output).toContain("this does not mean no feedback exists");
  expect(answer.claims.find(c => c.source.field === "approved_revision_id")?.source).toMatchObject({ recordId: older, recordRevisionNumber: 1 });
  expect(answer.claims.find(c => c.source.reader === "offline_fixture")?.source).toMatchObject({ recordId: h.extra.cut.id, savedAt: h.extra.cut.uploadedAt });
  expect(await Promise.all([h.file, h.extraFile].map(p => readFile(p, "utf8")))).toEqual(before);
  expect(h.fetch).not.toHaveBeenCalled();
  examples.push({ scenario: "Approved Brief v1, saved unapproved v2, unreleased 30s cut awaiting Studio QC", answer });
});
it("does not infer QC when no offline cut record is supplied", async () => {
  const h = await fixture(); const answer = await h.ask();
  expect(words(answer)).toContain("Cut progress and Studio QC are unavailable");
  expect(words(answer)).not.toContain("under internal Studio review");
});
it.each(["project", "revision", "approval", "released", "changed"])("rejects inconsistent offline cut evidence: %s", async variant => {
  const h = await realisticFixture();
  if (variant === "project") h.extra.projectId = older;
  if (variant === "revision") h.extra.projectRevision++;
  if (variant === "approval") h.extra.approvedBrief.id = fixtureRevisionId;
  if (variant === "released") h.extra.cut.releasedToClient = true;
  await h.persistExtra();
  let reads = 0;
  const ask = variant !== "changed" ? h.ask : createOfflineProjectStatusPilot(() => h.port, {
    enabled: true, readOfflineSupplement: async () => {
      const data = JSON.parse(await readFile(h.extraFile, "utf8"));
      if (++reads === 2) data.cut.durationSeconds = 31;
      return data;
    },
  });
  await expect(ask()).rejects.toThrow("No answer was generated");
  expect(h.fetch).not.toHaveBeenCalled();
});
