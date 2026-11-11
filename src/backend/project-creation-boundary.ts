import type { BriefFields } from "@/data/brief";
import type { StudioBriefConfiguration } from "@/data/studio-onboard";

/** Offline boundary only. No mock role, user ID, credentials or provider state.
 * A future transport must target brisk_test_api, pass the real signed-in
 * session and throw RPC errors. Do not expose the broader brisk_api schema.
 */
export type ProjectCreationRpc = (
  command: "save_studio_brief_template" | "create_project_from_template" | "read_project_initial_snapshot",
  parameters: Readonly<Record<string, unknown>>,
) => Promise<unknown>;

export type FirstSliceTemplate = {
  name: string;
  fields: BriefFields;
  configuration: StudioBriefConfiguration;
  videoTypeIds: ["Live Action"];
  customVideoTypes: [];
  customVideoType: null;
};

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid creation response");
  return value as Record<string, unknown>;
}

function uuid(value: unknown): string {
  if (typeof value !== "string" || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)) throw new Error("Invalid identifier");
  return value;
}

function revision(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new Error("Invalid revision");
  return value;
}

function key(value: string): string {
  if (value.length < 16 || value.length > 200) throw new Error("Idempotency key must have 16 to 200 characters");
  return value;
}

export function prepareStudioTemplateSave(input: {
  studioId: string; template: FirstSliceTemplate; expectedStudioRevision: number; idempotencyKey: string;
}) {
  const payload = JSON.stringify({
    p_studio_id: uuid(input.studioId), p_template: input.template,
    p_expected_studio_revision: revision(input.expectedStudioRevision), p_idempotency_key: key(input.idempotencyKey),
  });
  return Object.freeze({
    async execute(rpc: ProjectCreationRpc) {
      const result = record(await rpc("save_studio_brief_template", JSON.parse(payload) as Record<string, unknown>));
      return {
        templateId: uuid(result.template_id), templateRevisionId: uuid(result.template_revision_id),
        templateRevisionNumber: revision(result.template_revision_number), studioRevision: revision(result.studio_revision),
      };
    },
  });
}

/** Keep the same prepared command on uncertain retries. A stale revision or
 * template requires a user-visible reload, never silent rebasing/recreation.
 */
export function prepareProjectCreation(input: {
  studioId: string; clientId: string; templateRevisionId: string; name: string;
  expectedStudioRevision: number; idempotencyKey: string;
}) {
  if (!input.name.trim()) throw new Error("Project name is required");
  const templateRevisionId = uuid(input.templateRevisionId);
  const payload = JSON.stringify({
    p_studio_id: uuid(input.studioId), p_client_company_id: uuid(input.clientId),
    p_template_revision_id: templateRevisionId, p_name: input.name.trim(),
    p_expected_studio_revision: revision(input.expectedStudioRevision), p_idempotency_key: key(input.idempotencyKey),
  });
  return Object.freeze({
    async execute(rpc: ProjectCreationRpc) {
      const result = record(await rpc("create_project_from_template", JSON.parse(payload) as Record<string, unknown>));
      if (typeof result.project_code !== "string" || !result.project_code) throw new Error("Missing project code");
      if (uuid(result.template_revision_id) !== templateRevisionId) throw new Error("Unexpected template revision");
      return {
        projectId: uuid(result.project_id), projectCode: result.project_code,
        projectRevision: revision(result.project_revision), studioRevision: revision(result.studio_revision),
        initialBriefRevisionId: uuid(result.brief_revision_id), templateId: uuid(result.template_id),
        templateRevisionId: uuid(result.template_revision_id),
      };
    },
  });
}
