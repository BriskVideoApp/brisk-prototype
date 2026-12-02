import { googleStudioPreviewEnabled, studioPreviewConnection } from "@/backend/google-studio-preview-config";
import { createScriptVideoApi } from "@/backend/script-video-api";

export const runtime = "nodejs";

export function POST(request: Request) {
  return createScriptVideoApi(studioPreviewConnection(), {
    enabled: googleStudioPreviewEnabled(),
    auth: process.env.BRISK_SCRIPT_MUX_BASIC_AUTH,
    keyId: process.env.BRISK_TEST_MUX_SIGNING_KEY_ID,
    privateKey: process.env.BRISK_TEST_MUX_PRIVATE_KEY,
  })(request);
}
