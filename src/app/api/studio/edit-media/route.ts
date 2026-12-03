import { productionStudioConnection } from "@/backend/production-studio-config";
import { studioPreviewConnection } from "@/backend/google-studio-preview-config";
import { sharedEditMediaHandler } from "@/backend/shared-edit-media";

export const runtime = "nodejs";
export function POST(request: Request) {
  return sharedEditMediaHandler(productionStudioConnection() ?? studioPreviewConnection(), {
    enabled: process.env.NEXT_PUBLIC_BRISK_SHARED_EDIT === "enabled",
    muxAuth: process.env.BRISK_EDIT_MUX_BASIC_AUTH,
    signingKeyId: process.env.BRISK_EDIT_MUX_SIGNING_KEY_ID,
    signingPrivateKey: process.env.BRISK_EDIT_MUX_PRIVATE_KEY,
    serviceKey: process.env.BRISK_EDIT_SUPABASE_SERVICE_ROLE_KEY,
  })(request);
}
