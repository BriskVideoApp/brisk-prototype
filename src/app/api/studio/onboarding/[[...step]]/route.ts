import { createFirstStudioApi } from "@/backend/first-studio-api";
import { productionStudioConnection } from "@/backend/production-studio-config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function handle(request: Request, context: { params: Promise<{ step?: string[] }> }) {
  const config = productionStudioConnection();
  if (!config) return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  const { step = [] } = await context.params;
  const api = createFirstStudioApi(config, true, undefined, true, true);
  if (step.length === 0) return api.http(request);
  if (step.length === 1 && step[0] === "flow") return api.setup(request);
  if (step.length === 1 && step[0] === "owner-name") return api.ownerName(request);
  return new Response(null, { status: 404 });
}

export { handle as GET, handle as POST };
