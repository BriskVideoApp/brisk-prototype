import { productionStudioConnection } from "@/backend/production-studio-config";
import { createVoiceoverApi } from "@/backend/magnific-voiceover";
import { googleStudioPreviewEnabled } from "@/backend/google-studio-preview-config";
import { httpTestEnvironment } from "@/backend/http-test-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function POST(request: Request) {
  const production = productionStudioConnection();
  return createVoiceoverApi(production ?? httpTestEnvironment(), {
    enabled: Boolean(production) || googleStudioPreviewEnabled(),
    getKey: () => process.env.BRISK_MAGNIFIC_API_KEY ?? "",
  })(request);
}
