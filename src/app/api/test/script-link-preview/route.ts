import { googleStudioPreviewEnabled } from "@/backend/google-studio-preview-config";
import { httpTestEnvironment } from "@/backend/http-test-api";
import { createScriptLinkPreviewApi } from "@/backend/script-link-preview";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function POST(request: Request) {
  return createScriptLinkPreviewApi(httpTestEnvironment(), { enabled: googleStudioPreviewEnabled() })(request);
}
