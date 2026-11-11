// Synthetic response fixtures for automated tests only; never a runtime fallback.
import template from "../../supabase/tests/fixtures/first-slice-template.json";
import { testClientId, testStudioId } from "./connected-test-workflow";
import { createInitialBriefFields } from "@/data/brief";

export const fixtureProjectId = "60000000-0000-0000-0000-000000000001";
export const fixtureRevisionId = "60000000-0000-0000-0000-000000000002";
export const fixtureTemplateId = "e2f866ec-ac23-40c6-a851-1a9535b33791";
export const fixtureDefaults = { videoType: "liveAction", videoLengthSeconds: 60, defaultTeam: [],
  flow: { stages: ["brief", "script", "shoot", "edit", "masters"], postProductionTerm: "edit", hiddenStageLocations: {} }, deadlineEditingEnabled: false };
export const fixtureContext = { studio_id: testStudioId, studio_revision: 3,
  clients: [{ client_company_id: testClientId, name: "Synthetic Client" }],
  template: { template_id: fixtureTemplateId, template_revision_id: fixtureRevisionId,
    template_revision_number: 1, schema_version: 1, template, production_defaults: fixtureDefaults } };
export function fixtureSnapshot() {
  return { project_id: fixtureProjectId, studio_id: testStudioId, client_company_id: testClientId,
    name: "Synthetic film", project_code: "synth001", template_id: fixtureTemplateId, template_revision_id: fixtureRevisionId,
    initial_state: { videoType: "liveAction", videoLengthSeconds: 60, deadlineAt: "", isCritical: false,
      status: "In Production", briefStatus: "Not sent", team: [], clientMemberIds: [], file_locations: [], timeEntries: [],
      stages: { brief: { state: "in_progress", inputRequired: true, assignedTo: "Synthetic Studio" },
        ...Object.fromEntries(["script", "shoot", "media", "edit", "masters"].map((stage) => [stage, { state: "not_started" }])) },
      productionDefaults: fixtureDefaults, briefTemplate: template } };
}
export function fixtureBrief() {
  return { project_id: fixtureProjectId, project_revision: 1,
    brief: { revision_id: fixtureRevisionId, revision_number: 1, schema_version: 1,
      content: { logline: "", fields: createInitialBriefFields() } } };
}
