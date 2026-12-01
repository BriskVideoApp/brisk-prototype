import { createAskBriskDraftApi } from "@/backend/ask-brisk-draft-api";
import { productionStudioConnection } from "@/backend/production-studio-config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const connection = productionStudioConnection();
  if (!connection) return Response.json({ error: { code: "DRAFTING_UNAVAILABLE" } }, { status: 503 });
  return createAskBriskDraftApi(connection, {
    enabled: process.env.BRISK_PRODUCTION_BRIEF_DRAFT === "enabled",
    production: true,
    getServerKey: () => process.env.BRISK_OPENAI_API_KEY ?? "",
  })(request);
}
