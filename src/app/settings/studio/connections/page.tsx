import { Suspense } from "react";
import { StudioConnectionsPage } from "@/components/settings/StudioConnectionsPage";
import { StudioSettingsShell } from "@/components/settings/StudioSettingsShell";

export default function StudioConnectionsRoute() {
  return <StudioSettingsShell sectionId="connections"><Suspense fallback={null}><StudioConnectionsPage /></Suspense></StudioSettingsShell>;
}
