import { describe, expect, it, vi } from "vitest";
import { createInitialBriefFields, type BriefDraft } from "@/data/brief";
import { prepareBriefSave, readBriefDraft, type BriefRpc } from "./brief-draft-boundary";

const projectId = "40000000-0000-0000-0000-000000000001";
const revisionId = "40000000-0000-0000-0000-000000000002";
const receipt = { revision_id: revisionId, revision_number: 1, project_revision: 2 };
const draft = (): BriefDraft => ({ logline: "Synthetic film, partial draft", fields: createInitialBriefFields() });
const prepare = (content = draft()) => prepareBriefSave({
  projectId, expectedProjectRevision: 1, expectedBriefRevisionId: revisionId, idempotencyKey: "synthetic-save-0001", content,
});

describe("unused first-slice Brief boundary", () => {
  it("captures partial content and replays exactly the original payload after a lost response", async () => {
    const content = draft();
    content.fields.deliverables.value = JSON.stringify([{
      id: "main-video", name: "Main Video", subtitle: "Primary campaign asset", notes: "",
      platform: "YouTube (Main)", format: "Landscape", customFormat: "", duration: "3m",
      customMinutes: "", customSeconds: "", captions: true, captionOptions: ["Baked in captions"],
      deadline: "", usesProjectDeadline: false, isMain: true,
    }]);
    const command = prepare(content);
    content.logline = "Changed after clicking Save";
    const requests: unknown[] = [];
    const rpc: BriefRpc = vi.fn(async (name, args) => {
      requests.push(JSON.parse(JSON.stringify({ name, args })));
      (args.p_content as BriefDraft).logline = "Transport mutation";
      if (requests.length === 1) throw new Error("Response lost");
      return receipt;
    });
    await expect(command.execute(rpc)).rejects.toThrow("Response lost");
    await expect(command.execute(rpc)).resolves.toEqual({ revisionId, revisionNumber: 1, projectRevision: 2 });
    expect(requests[0]).toEqual(requests[1]);
    expect(JSON.stringify(requests[0])).toContain("Synthetic film, partial draft");
  });

  it.each(["40001", "42501"])("preserves backend %s errors without retrying or advancing revision", async (code) => {
    const error = Object.assign(new Error("Backend rejected save"), { code });
    const rpc = vi.fn<BriefRpc>().mockRejectedValue(error);
    await expect(prepare().execute(rpc)).rejects.toBe(error);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("returns no cached draft when a fresh session loses access", async () => {
    const content = draft();
    const rpc = vi.fn<BriefRpc>().mockResolvedValueOnce({
      project_id: projectId, project_revision: 2,
      brief: { revision_id: revisionId, revision_number: 1, schema_version: 1, content },
    }).mockResolvedValueOnce(null);
    const first = await readBriefDraft(rpc, projectId);
    expect(first?.brief?.content).toEqual(content);
    content.logline = "Mutated transport object";
    expect(first?.brief?.content.logline).toBe("Synthetic film, partial draft");
    expect(await readBriefDraft(rpc, projectId)).toBeNull();
  });

  it("distinguishes an accessible project without a visible Brief from no access", async () => {
    expect(await readBriefDraft(async () => ({ project_id: projectId, project_revision: 1, brief: null }), projectId))
      .toEqual({ projectId, projectRevision: 1, brief: null });
  });

  it.each([0, -1, NaN, Number.MAX_SAFE_INTEGER + 1])("rejects unsafe expected revision %s", (value) => {
    expect(() => prepareBriefSave({ projectId, expectedProjectRevision: value, expectedBriefRevisionId: revisionId, idempotencyKey: "synthetic-save-0001", content: draft() })).toThrow();
  });

  it.each(["2026-12-01", null])("does not accept a deadline in the first-slice draft", (value) => {
    const content = draft();
    Object.assign(content.fields.deadline, { value });
    expect(() => prepare(content)).toThrow();
  });

  it.each([{ deadline: "2026-12-01" }, { deadline: null }, { usesProjectDeadline: true }])("rejects nested timing %j", (timing) => {
    const content = draft();
    content.fields.deliverables.value = JSON.stringify([{ id: "main-video", ...timing }]);
    expect(() => prepare(content)).toThrow("excluded");
  });

  it("fails closed on unsupported read schema and malformed response", async () => {
    await expect(readBriefDraft(async () => ({}), projectId)).rejects.toThrow();
    await expect(readBriefDraft(async () => ({
      project_id: projectId, project_revision: 1, brief: { schema_version: 2 },
    }), projectId)).rejects.toThrow("Unsupported");
    const content = draft();
    Reflect.deleteProperty(content.fields, "workingTitle");
    expect(() => prepare(content)).toThrow();
  });
});
