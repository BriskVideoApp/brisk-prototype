import { createVoiceoverApi } from "@/backend/magnific-voiceover";
import { googleStudioPreviewEnabled } from "@/backend/google-studio-preview-config";
import { httpTestEnvironment } from "@/backend/http-test-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function POST(request: Request) {
  return createVoiceoverApi(httpTestEnvironment(), {
    enabled: googleStudioPreviewEnabled(),
    getKey: () => process.env.BRISK_MAGNIFIC_API_KEY ?? "",
  })(request);
}
