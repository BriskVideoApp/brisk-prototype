import { describe, expect, it, vi } from "vitest";
import { createInitialBriefFields } from "@/data/brief";
import { createRecommendedStudioBriefConfiguration } from "@/data/studio-onboard";
import { createOnboardingEmptyFixture, commitStudioSetupState, addClientToPrototypeState, createProjectFromStudioTemplateState } from "@/data/prototype-state";
import { productionFlowTemplates } from "@/data/production-flow";
import fixture from "../../supabase/tests/fixtures/first-slice-template.json";
import { prepareProjectCreation, prepareStudioTemplateSave, type FirstSliceTemplate, type ProjectCreationRpc } from "./project-creation-boundary";

const id = "50000000-0000-0000-0000-000000000001";
const template: FirstSliceTemplate = {
  name: "Synthetic Studio Brief", fields: createInitialBriefFields(), configuration: createRecommendedStudioBriefConfiguration(),
  videoTypeIds: ["Live Action"], customVideoTypes: [], customVideoType: null,
};
const request = () => ({ studioId: id, clientId: id, templateRevisionId: id, name: " Synthetic film ", expectedStudioRevision: 3, idempotencyKey: "synthetic-project-0001" });
const receipt = { project_id: id, project_code: "synth001", project_revision: 1, studio_revision: 4, brief_revision_id: id, template_id: id, template_revision_id: id };

describe("first-slice project creation preparation", () => {
  it("uses the approved 14-field/template configuration in the actual SQL fixture", () => {
    expect(fixture).toEqual(template);
    expect(productionFlowTemplates.scripted.stages).toEqual(["brief", "script", "shoot", "edit", "masters"]);
    expect(productionFlowTemplates.scripted.postProductionTerm).toBe("edit");
  });

  it("matches approved creation defaults without importing mock identities", () => {
    const initial = commitStudioSetupState(createOnboardingEmptyFixture(), {
      view: "studio-setup", studioName: "Synthetic Creation Studio", logoPreviewUrl: null, logoOptions: [],
      brandAccentId: "purple", studioType: "Full-service production Studio", studioDescription: "Synthetic test only",
      videoTypeIds: ["Live Action"], customVideoTypes: [], customVideoType: null,
      briefConfiguration: createRecommendedStudioBriefConfiguration(),
    });
    const { state, client } = addClientToPrototypeState(initial, { name: "Synthetic Client" }, "synthetic-client");
    const first = createProjectFromStudioTemplateState(state, { clientId: client.id, name: " Synthetic film " });
    expect(first?.project).toMatchObject({ name: "Synthetic film", code: "synth001", videoType: "liveAction", videoLengthSeconds: 60,
      deadlineAt: "", isCritical: false, status: "In Production", briefStatus: "Not sent", team: [], clientMemberIds: [], file_locations: [], timeEntries: [],
      stages: { brief: { state: "in_progress", assignedTo: "Synthetic Creation Studio", inputRequired: true }, script: { state: "not_started" }, shoot: { state: "not_started" }, media: { state: "not_started" }, edit: { state: "not_started" }, masters: { state: "not_started" } },
    });
    const second = createProjectFromStudioTemplateState(first!.state, { clientId: client.id, name: "Second synthetic film" });
    expect(second?.project).toMatchObject({ code: "synth002", status: "Queued", briefStatus: "Not sent" });
  });

  it("freezes template contents across uncertain retries", async () => {
    const input = structuredClone(template);
    const command = prepareStudioTemplateSave({ studioId: id, template: input, expectedStudioRevision: 1, idempotencyKey: "synthetic-template-01" });
    input.fields.purpose.value = "Later edit";
    const rpc = vi.fn<ProjectCreationRpc>().mockRejectedValueOnce(new Error("Lost response"))
      .mockResolvedValue({ template_id: id, template_revision_id: id, template_revision_number: 1, studio_revision: 2 });
    await expect(command.execute(rpc)).rejects.toThrow("Lost response");
    await command.execute(rpc);
    expect(rpc.mock.calls[0]).toEqual(rpc.mock.calls[1]);
    expect((rpc.mock.calls[1][1].p_template as FirstSliceTemplate).fields.purpose.value).toBe("");
  });

  it("retries creation with the same name, key, version and scope", async () => {
    const input = request();
    const command = prepareProjectCreation(input);
    input.name = "Changed editor";
    input.expectedStudioRevision = 99;
    input.templateRevisionId = "50000000-0000-0000-0000-000000000099";
    const rpc = vi.fn<ProjectCreationRpc>().mockRejectedValueOnce(new Error("Lost response")).mockResolvedValue(receipt);
    await expect(command.execute(rpc)).rejects.toThrow();
    await expect(command.execute(rpc)).resolves.toMatchObject({ projectCode: "synth001", projectRevision: 1 });
    expect(rpc.mock.calls[0]).toEqual(rpc.mock.calls[1]);
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_name: "Synthetic film", p_expected_studio_revision: 3 });
  });

  it.each(["40001", "42501", "23505"])("preserves %s failures without inventing success or rebasing", async (code) => {
    const error = Object.assign(new Error("Rejected"), { code });
    const rpc = vi.fn<ProjectCreationRpc>().mockRejectedValue(error);
    await expect(prepareProjectCreation(request()).execute(rpc)).rejects.toBe(error);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("rejects missing names, unsafe revisions, keys and malformed receipts", async () => {
    expect(() => prepareProjectCreation({ ...request(), name: " " })).toThrow();
    expect(() => prepareProjectCreation({ ...request(), expectedStudioRevision: NaN })).toThrow();
    expect(() => prepareProjectCreation({ ...request(), idempotencyKey: "" })).toThrow();
    await expect(prepareProjectCreation(request()).execute(async () => ({}))).rejects.toThrow();
  });
});
