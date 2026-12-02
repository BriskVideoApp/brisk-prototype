import { Suspense } from "react";
import { StudioConnectionsPage } from "@/components/settings/StudioConnectionsPage";
import { StudioSettingsShell } from "@/components/settings/StudioSettingsShell";
import { askBriskBriefDraftEnabled } from "@/backend/ask-brisk-draft-api";
import { hasMagnificKey } from "@/backend/magnific-stock";

export const dynamic = "force-dynamic";

export default function StudioConnectionsRoute() {
  const magnificStatus = !askBriskBriefDraftEnabled() ? "unavailable"
    : hasMagnificKey(process.env.BRISK_MAGNIFIC_API_KEY) ? "configured" : "needs-key";
  return <StudioSettingsShell sectionId="connections">
    <Suspense fallback={null}><StudioConnectionsPage magnificStatus={magnificStatus} /></Suspense>
  </StudioSettingsShell>;
}
