import { productionStudioConnection } from "@/backend/production-studio-config";
import { askBriskBriefDraftEnabled, createAskBriskDraftApi } from "@/backend/ask-brisk-draft-api";
import { httpTestEnvironment } from "@/backend/http-test-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ surface: string }> }) {
  const { surface } = await context.params;
  if (surface !== "chat-draft" && surface !== "studio" && surface !== "brief-draft" && surface !== "mcp" && surface !== "stage" && surface !== "brief-rewrite" && surface !== "draft-rewrite" && surface !== "reference-analysis") return new Response(null, { status: 404 });
  const production = productionStudioConnection();
  const magnificEnabled = !production || process.env.NEXT_PUBLIC_BRISK_PRODUCTION_MAGNIFIC === "enabled";
  const productionAssistant = process.env.NEXT_PUBLIC_BRISK_PRODUCTION_ASK_BRISK === "enabled";
  if (production && (surface === "mcp" || surface === "brief-draft")) return new Response(null, { status: 404 });
  return createAskBriskDraftApi(production ?? httpTestEnvironment(), {
    enabled: production ? productionAssistant : askBriskBriefDraftEnabled(),
    production: Boolean(production),
    productionAssistant,
    budgetId: process.env.BRISK_TEST_ASK_BRISK_BUDGET_ID ?? "",
    model: production ? process.env.BRISK_PRODUCTION_ASK_BRISK_MODEL : process.env.BRISK_TEST_ASK_BRISK_MODEL,
    getServerKey: () => process.env.BRISK_OPENAI_API_KEY ?? "",
    getMagnificKey: () => magnificEnabled ? process.env.BRISK_MAGNIFIC_API_KEY ?? "" : "",
  })(request, surface);
}
