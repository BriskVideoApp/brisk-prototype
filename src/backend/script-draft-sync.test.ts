// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { ScriptDraftSync } from "./script-draft-sync";
import { SharedScriptError, type SharedScriptAccess } from "./shared-script";
import { stageModelContext } from "./ask-brisk-stage";
import type { TestSessionPort } from "./test-session";
import type { SharedScriptDocument } from "@/data/shared-script";

const savedAt = "2026-11-29T10:00:00.000Z";
function doc(words: string): SharedScriptDocument {
  return { started: true, comments: [], versionMetaById: {}, versions: [{
    id: "V1", label: "V1", snapshotName: "First draft", approvedSnapshot: false, createdBy: "Studio", createdAt: savedAt,
    rows: [{ id: "first-line", words, visuals: "", durationSeconds: 3, elementType: "dialogue", media: [] }],
  }] };
}
function harness(access: Partial<SharedScriptAccess> = {}) {
  const initial = doc("Original");
  const io = { read: vi.fn(async () => ({ document: initial, revision: 1, savedAt })),
    save: vi.fn(async (revision: number, _document: SharedScriptDocument) => ({ revision: revision + 1, savedAt })),
    release: vi.fn(async () => {}) };
  const events = { pending: vi.fn(), changed: vi.fn(), saved: vi.fn(), error: vi.fn() };
  const writer = new ScriptDraftSync({ ...io, ...access }, { document: initial, revision: 1, savedAt }, initial, events);
  return { writer, io, events };
}

describe("shared Script writer", () => {
  it("uses the acknowledged revision when edits arrive while a save runs", async () => {
    let acknowledge!: () => void;
    const save = vi.fn<SharedScriptAccess["save"]>().mockImplementationOnce(() => new Promise(resolve => {
      acknowledge = () => resolve({ revision: 2, savedAt });
    })).mockResolvedValue({ revision: 3, savedAt });
    const { writer, events } = harness({ save });
    writer.edit(doc("Edited"));
    const first = writer.flush();
    writer.edit(doc("Edited again"));
    expect(writer.flush()).toBe(first);
    acknowledge();
    await expect(first).resolves.toBe(3);
    expect(save.mock.calls).toEqual([[1, doc("Edited")], [2, doc("Edited again")]]);
    expect(events.pending).toHaveBeenLastCalledWith(null, 3);
  });

  it("preserves a conflicting local draft and never releases it", async () => {
    const save = vi.fn<SharedScriptAccess["save"]>().mockRejectedValue(new SharedScriptError("40001"));
    const { writer, events, io } = harness({ save });
    const local = doc("Keep in my browser");
    await expect(writer.release("V1", local)).rejects.toMatchObject({ code: "40001" });
    expect(events.pending).toHaveBeenLastCalledWith(local, 1);
    expect(writer.dirty).toBe(true);
    await expect(writer.flush()).rejects.toMatchObject({ code: "40001" });
    await expect(writer.close()).rejects.toMatchObject({ code: "40001" });
    expect(save).toHaveBeenCalledOnce();
    expect(io.release).not.toHaveBeenCalled();
  });

  it("releases an exact saved revision", async () => {
    const { writer, io } = harness();
    await writer.release("V1", doc("Approved for client review"));
    expect(io.release).toHaveBeenCalledWith(2, "V1");
  });
});

it("Ask Brisk resolves the selected version through the authenticated Script read", async () => {
  const workspaceId = "aaa11111-0000-4321-0000-abcdef111111";
  const document = doc("Opening line from the saved editor");
  const read = vi.fn(async () => ({ error: null, data: { revision: 8, document: {
    ...document,
    comments: [{ body: "Studio-only feedback" }],
    versions: [...document.versions, { ...doc("Previous version").versions[0], id: "V0" }],
  } } }));
  const port: TestSessionPort = { rpc: read, getUser: async () => ({ id: "staff" }), onIdentityChange: () => () => {} };
  const input = { workspaceId, projectId: "fixture-film", stage: "script", prompt: "What is this about?", projectName: "Film",
    studioGuidance: "", records: [], history: [], sharedScriptVersion: "V1", sharedScriptRevision: 8 };
  const signal = new AbortController().signal;
  const result = await stageModelContext(input, "gpt-6.2-sol", port, "staff", signal);
  expect(read).toHaveBeenCalledWith("read_work_script", { p_studio: workspaceId, p_project: "fixture-film" }, signal);
  expect(JSON.stringify(result)).toContain("Opening line from the saved editor");
  expect(JSON.stringify(result)).not.toMatch(/Studio-only feedback|Previous version/);
  await expect(stageModelContext({ ...input, sharedScriptRevision: 7 }, "gpt-6.2-sol", port, "staff", signal))
    .rejects.toMatchObject({ status: 409, code: "SCRIPT_CHANGED" });
});
