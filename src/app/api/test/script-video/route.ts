import { productionStudioConnection } from "@/backend/production-studio-config";
import { googleStudioPreviewEnabled, studioPreviewConnection } from "@/backend/google-studio-preview-config";
import { createScriptVideoApi } from "@/backend/script-video-api";

export const runtime = "nodejs";

export function POST(request: Request) {
  const production = productionStudioConnection();
  return createScriptVideoApi(production ?? studioPreviewConnection(), {
    enabled: production ? process.env.NEXT_PUBLIC_BRISK_SHARED_SCRIPT === "enabled" : googleStudioPreviewEnabled(),
    auth: process.env.BRISK_SCRIPT_MUX_BASIC_AUTH ?? (production ? process.env.BRISK_EDIT_MUX_BASIC_AUTH : undefined),
    keyId: production ? process.env.BRISK_EDIT_MUX_SIGNING_KEY_ID : process.env.BRISK_TEST_MUX_SIGNING_KEY_ID,
    privateKey: production ? process.env.BRISK_EDIT_MUX_PRIVATE_KEY : process.env.BRISK_TEST_MUX_PRIVATE_KEY,
  })(request);
}
