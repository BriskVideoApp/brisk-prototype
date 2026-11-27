import { httpTestEnvironment } from "@/backend/http-test-api";
import { createSimulatedBriefApi } from "@/backend/simulated-brief-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET(request: Request, context: { params: Promise<{ projectId: string }> }) {
  return createSimulatedBriefApi(httpTestEnvironment())(request, (await context.params).projectId);
}

export const POST = GET;
