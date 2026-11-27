import { createFirstStudioApi } from "@/backend/first-studio-api";
import { fullStudioOnboardingEnabled, googleStudioSignupEnabled, studioOwnerNameEnabled } from "@/backend/google-studio-preview-config";
import { httpTestEnvironment } from "@/backend/http-test-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function handle(request: Request) {
  return createFirstStudioApi(httpTestEnvironment(), googleStudioSignupEnabled(), undefined,
    studioOwnerNameEnabled(), fullStudioOnboardingEnabled()).setup(request);
}

export { handle as GET, handle as POST };
