import { internalPilotPlayback } from "@/backend/internal-cut-playback-api";
import { internalPilotEnvironment } from "@/backend/internal-review-pilot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ projectId: string; cutId: string }> }) {
  const { projectId, cutId } = await context.params;
  return internalPilotPlayback(request, internalPilotEnvironment(), projectId, cutId, () => ({
    keyId: process.env.BRISK_INTERNAL_MUX_SIGNING_KEY_ID ?? "",
    privateKey: process.env.BRISK_INTERNAL_MUX_PRIVATE_KEY ?? "",
  }));
}
