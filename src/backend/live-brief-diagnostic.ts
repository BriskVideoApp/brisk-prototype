/** Server-only, count-failure metadata. Never accept or serialise an error,
 * request, response, header, receipt or arbitrary extra property. */
const stages = ["preflight", "reservation", "transport", "upstream_http", "response_parse",
  "response_validation", "receipt_sign", "receipt_record", "final_read"] as const;
export type CountFailureStage = typeof stages[number];
export type CountFailureDiagnostic = Readonly<{
  stage: CountFailureStage | "unknown";
  status: number | null;
  elapsed_ms: number;
}>;
export function reportCountFailure(stage: unknown, status: unknown, elapsed: unknown,
  sink: (event: CountFailureDiagnostic) => void = event => console.warn(JSON.stringify(event))): void {
  if (typeof window !== "undefined") return;
  const event: CountFailureDiagnostic = Object.freeze({
    stage: typeof stage === "string" && stages.some(value => value === stage) ? stage as CountFailureStage : "unknown",
    status: typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599 ? status : null,
    elapsed_ms: typeof elapsed === "number" && Number.isFinite(elapsed) ? Math.min(60000, Math.max(0, Math.floor(elapsed))) : 0,
  });
  // Diagnostics must not change the response, retry a request or restore a claim.
  try { sink(event); } catch { /* No raw logging fallback. */ }
}
