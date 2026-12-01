import { productionStudioConnection } from "@/backend/production-studio-config";
import { MediaStorageSettingsPage } from "@/components/settings/MediaStorageSettingsPage";
import { SettingsSummaryRow } from "@/components/settings/SettingsSummaryRow";
import { StudioSettingsShell } from "@/components/settings/StudioSettingsShell";
import "@/components/settings/media-storage-settings.css";

export default function StudioStorageSettingsRoute() {
  return (
    <StudioSettingsShell sectionId="storage">
      {productionStudioConnection() ? (
        <div className="studio-setup-settings-panel">
          <SettingsSummaryRow title="Storage usage" headingAs="h2" action={null}>
            <p className="paragraph-s">Storage usage and provider settings aren’t available in Brisk yet.</p>
          </SettingsSummaryRow>
        </div>
      ) : <MediaStorageSettingsPage />}
    </StudioSettingsShell>
  );
}
