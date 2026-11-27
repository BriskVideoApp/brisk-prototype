import { createFirstStudioApi } from "@/backend/first-studio-api";
import { googleStudioSignupEnabled, studioOwnerNameEnabled } from "@/backend/google-studio-preview-config";
import { httpTestEnvironment } from "@/backend/http-test-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function handle(request: Request) {
  return createFirstStudioApi(httpTestEnvironment(), googleStudioSignupEnabled(), undefined, studioOwnerNameEnabled()).ownerName(request);
}

export { handle as GET, handle as POST };
