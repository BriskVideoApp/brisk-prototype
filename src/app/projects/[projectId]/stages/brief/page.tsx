import { CanonicalProjectBriefRoute } from "@/components/project/CanonicalProjectRoutes";
import { askBriskBriefDraftEnabled } from "@/backend/ask-brisk-draft-api";
import { productionStudioConnection } from "@/backend/production-studio-config";

export default async function BriefRoute({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <CanonicalProjectBriefRoute projectId={projectId} askBriskDraft={askBriskBriefDraftEnabled()}
    production={Boolean(productionStudioConnection())} />;
}
