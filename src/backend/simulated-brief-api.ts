import { hasEmptyBody } from "./test-empty-body";
import { bearerSessionPort, createHttpTestApi } from "./http-test-api";
import { testConnectionReady, type TestConnectionConfig } from "./connected-test-workflow";
import type { BriefSnapshot } from "./brief-draft-boundary";
import { answerVerifiedBrief } from "./offline-brief-pilot";
import { createBoundedStudioBriefPilot } from "./studio-brief-pilot-entry";

export const simulatedBriefProjectId = "d31eaa64-c2e8-4002-bd9c-8d16ee1bb415";
function response(status: number, value: unknown) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization, Origin" } });
}

/** Deployment-only flag plus existing test gate. Reuses caller Auth and SQL
 * reads. Optional fake-only reservation changes only the one-use test allowance.
 * No service key, live model provider or content logging. */
export function createSimulatedBriefApi(config: TestConnectionConfig,
  makePort: typeof bearerSessionPort = bearerSessionPort) {
  return async (request: Request, projectId: string): Promise<Response> => {
    const url = new URL(request.url);
    if (config.simulatedAi !== "enabled" || !testConnectionReady(config, url.origin)) return response(503, { ok: false });
    const durable = config.durableFakeAi === "enabled";
    if (durable && config.runtimeEnvironment !== "preview") return response(503, { ok: false });
    if (request.method !== (durable ? "POST" : "GET")) return response(405, { ok: false });
    if (durable && request.headers.get("origin") !== url.origin) return response(400, { ok: false });
    if (projectId !== simulatedBriefProjectId) return response(403, { ok: false });
    if ([...url.searchParams.keys()].sort().join() !== "briefRevision,projectRevision") return response(400, { ok: false });
    const token = /^Bearer ([A-Za-z0-9._~-]{1,8192})$/i.exec(request.headers.get("authorization") ?? "");
    if (!token) return response(401, { ok: false });
    const pin = { projectId, expectedProjectRevision: Number(url.searchParams.get("projectRevision")),
      expectedBriefRevisionId: url.searchParams.get("briefRevision") };
    let readStatus = 503;
    let reservationCode: string | null = null;
    const ask = createBoundedStudioBriefPilot(() => makePort(config, token[1]), {
      enabled: true, projectId: simulatedBriefProjectId,
      reader: (guardedPort, signal) => async () => {
        if (durable && !await hasEmptyBody(request, signal)) {
          readStatus = 400;
          throw new Error("Empty request body required");
        }
        const readUrl = new URL(`/api/test/projects/${projectId}/brief`, config.publicTestOrigin);
        const read = await createHttpTestApi(config, guardedPort)(new Request(readUrl, { headers: request.headers }), projectId);
        readStatus = read.status;
        if (!read.ok) throw new Error("Verified read unavailable");
        const envelope = await read.json() as { data: BriefSnapshot };
        signal.throwIfAborted();
        if (durable) {
          // Commit the one-use allowance before evaluating the fake provider.
          // A lost response consumes the allowance; it never grants a retry.
          const claim = await makePort(config, token[1]).rpc("reserve_fake_brief_ai_attempt", {
            p_project_id: projectId, p_expected_project_revision: pin.expectedProjectRevision,
            p_expected_brief_revision_id: pin.expectedBriefRevisionId,
          }, signal);
          signal.throwIfAborted();
          if (claim.error) {
            readStatus = claim.error.code === "PT409" ? 409 : claim.error.code === "42501" ? 403 : 503;
            throw new Error("Reservation unconfirmed");
          }
          const data = claim.data as { claimed?: unknown; provider_mode?: unknown } | null;
          if (!data || data.provider_mode !== "fake" || data.claimed !== true) {
            if (data?.provider_mode === "fake" && data.claimed === false) reservationCode = "allowance_consumed";
            else readStatus = 503;
            throw new Error("Reservation unavailable");
          }
        }
        signal.throwIfAborted();
        return answerVerifiedBrief(envelope.data);
      },
    });
    const result = await ask(pin);
    if (result.ok) return response(200, result);
    if (reservationCode) return response(409, { ok: false, code: reservationCode });
    return response(result.code === "evidence_changed" ? 409 : result.code === "invalid_scope" ? 400
      : ["input_limit", "output_limit"].includes(result.code) ? 422 : readStatus >= 400 ? readStatus : 503, result);
  };
}
