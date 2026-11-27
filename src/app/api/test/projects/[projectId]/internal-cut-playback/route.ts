import { httpTestEnvironment } from "@/backend/http-test-api";
import { createInternalCutPlaybackApi } from "@/backend/internal-cut-playback-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await context.params;
  return createInternalCutPlaybackApi({ ...httpTestEnvironment(), internalReview: process.env.BRISK_TEST_INTERNAL_REVIEW },
    process.env.VERCEL_GIT_COMMIT_REF ?? "", () => ({
      keyId: process.env.BRISK_TEST_MUX_SIGNING_KEY_ID ?? "",
      privateKey: process.env.BRISK_TEST_MUX_PRIVATE_KEY ?? "",
    }))(request, projectId);
}
