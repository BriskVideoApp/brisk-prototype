import { httpTestEnvironment } from "@/backend/http-test-api";
import { createLiveBriefApi, liveBriefRuntime } from "@/backend/live-brief-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function POST(request: Request, context: { params: Promise<{ projectId: string; action: string }> }) {
  const { projectId, action } = await context.params;
  // Lazy runtime binding only. Disabled/wrong-scope requests never resolve a key.
  return createLiveBriefApi(httpTestEnvironment(), liveBriefRuntime(), {
    getServerKey: () => process.env.BRISK_OPENAI_API_KEY ?? "",
  })(request, projectId, action);
}
export const GET = POST;
