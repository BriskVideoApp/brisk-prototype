import { createInitialBriefFields, type BriefDraft } from "@/data/brief";

/** Connected test transport must use a verified Auth
 * session, never the Test mode role switcher or a caller-supplied user ID.
 * Use only the restricted brisk_test_api schema. Transport errors (including
 * SQLSTATE 40001/42501) must reject, not return data.
 */
export type BriefRpc = (
  command: "read_brief_draft" | "save_brief_draft",
  parameters: Readonly<Record<string, unknown>>,
) => Promise<unknown>;

export type BriefSnapshot = {
  projectId: string;
  projectRevision: number;
  brief: null | {
    revisionId: string;
    revisionNumber: number;
    schemaVersion: 1;
    content: BriefDraft;
  };
};

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid backend response");
  }
  return value as Record<string, unknown>;
}

function identifier(value: unknown): string {
  if (typeof value !== "string" || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)) {
    throw new Error("Invalid backend identifier");
  }
  return value;
}

function revision(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    throw new Error("Invalid backend revision");
  }
  return value;
}

function briefContent(value: unknown): BriefDraft {
  const content = object(value);
  const fields = object(content.fields);
  const fieldIds = Object.keys(createInitialBriefFields());
  if (typeof content.logline !== "string" || Object.keys(fields).length !== fieldIds.length) {
    throw new Error("Invalid Brief content");
  }
  for (const id of fieldIds) {
    const field = object(fields[id]);
    if (field.id !== id || typeof field.label !== "string" || typeof field.value !== "string"
      || typeof field.required !== "boolean"
      || typeof field.confidence !== "string" || !["confident", "guess", "missing"].includes(field.confidence)
      || typeof field.source !== "string" || !["client_input", "ai_inferred", "manual_edit", "missing"].includes(field.source)) {
      throw new Error("Invalid Brief field");
    }
  }
  // Everything is JSON data and has been checked above. Copy before returning
  // so a transport cache or editor mutation cannot change another snapshot.
  return JSON.parse(JSON.stringify(content)) as BriefDraft;
}

export async function readBriefDraft(rpc: BriefRpc, projectId: string): Promise<BriefSnapshot | null> {
  const response = await rpc("read_brief_draft", { p_project_id: identifier(projectId) });
  // RLS deliberately does not distinguish an inaccessible project from absence.
  if (response === null) return null;
  const data = object(response);
  if (identifier(data.project_id) !== projectId) throw new Error("Unexpected project response");
  const projectRevision = revision(data.project_revision);
  if (data.brief === null) return { projectId, projectRevision, brief: null };
  const brief = object(data.brief);
  if (brief.schema_version !== 1) throw new Error("Unsupported Brief schema");
  return {
    projectId, projectRevision,
    brief: {
      revisionId: identifier(brief.revision_id), revisionNumber: revision(brief.revision_number),
      schemaVersion: 1, content: briefContent(brief.content),
    },
  };
}

/** Prepare once per user save, then retry this same command after uncertain
 * network failure. Never retry a stale save with a newly fetched revision.
 * A conflict needs a deliberate reload/reconciliation, not silent overwrite.
 */
export function prepareBriefSave(input: {
  projectId: string;
  expectedProjectRevision: number;
  expectedBriefRevisionId: string | null;
  idempotencyKey: string;
  content: BriefDraft;
}) {
  const projectId = identifier(input.projectId);
  const expectedRevision = revision(input.expectedProjectRevision);
  const expectedBrief = input.expectedBriefRevisionId === null ? null : identifier(input.expectedBriefRevisionId);
  if (input.idempotencyKey.length < 16 || input.idempotencyKey.length > 200) {
    throw new Error("An idempotency key of 16 to 200 characters is required");
  }
  const content = briefContent(input.content);
  if (content.fields.deadline.value !== "") throw new Error("Deadline editing is excluded from this slice");
  if (content.fields.deliverables.value !== "") {
    const rows: unknown = JSON.parse(content.fields.deliverables.value);
    if (!Array.isArray(rows)) throw new Error("Deliverables must be a JSON array");
    for (const value of rows) {
      const row = object(value);
      if (("deadline" in row && row.deadline !== "")
        || ("usesProjectDeadline" in row && row.usesProjectDeadline !== false)) {
        throw new Error("Deliverable deadline editing is excluded from this slice");
      }
    }
  }
  // Serialisation closes over the original content and revision. Even a
  // transport that mutates its parameters cannot alter a subsequent retry.
  const payload = JSON.stringify({
    p_project_id: projectId, p_content: content,
    p_expected_project_revision: expectedRevision, p_expected_brief_revision_id: expectedBrief, p_idempotency_key: input.idempotencyKey,
  });
  return Object.freeze({
    async execute(rpc: BriefRpc) {
      const data = object(await rpc("save_brief_draft", JSON.parse(payload) as Record<string, unknown>));
      return {
        revisionId: identifier(data.revision_id), revisionNumber: revision(data.revision_number),
        projectRevision: revision(data.project_revision),
      };
    },
  });
}
