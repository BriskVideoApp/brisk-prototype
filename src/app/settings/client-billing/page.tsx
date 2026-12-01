import { Suspense } from "react";
import { productionStudioConnection } from "@/backend/production-studio-config";
import { ClientBillingPage } from "@/components/settings/ClientBillingPage";
import { SettingsSummaryRow } from "@/components/settings/SettingsSummaryRow";
import { StudioSettingsShell } from "@/components/settings/StudioSettingsShell";

export default function ClientBillingRoute() {
  return (
    <StudioSettingsShell sectionId="client-billing">
      {productionStudioConnection() ? (
        <div className="studio-setup-settings-panel">
          <SettingsSummaryRow title="Client billing" headingAs="h2" action={null}>
            <p className="paragraph-s">Client billing in Brisk is off. You can continue invoicing Clients outside Brisk.</p>
          </SettingsSummaryRow>
        </div>
      ) : <Suspense fallback={null}><ClientBillingPage embedded /></Suspense>}
    </StudioSettingsShell>
  );
}
