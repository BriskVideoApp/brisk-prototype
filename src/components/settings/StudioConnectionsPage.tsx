"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { ConfirmationDialog } from "../../../Brisk DS/src/app/components/ConfirmationDialog";
import { getSourceLabel, SourceLogo } from "@/components/chat/SourceLogo";
import { useMediaLibrary } from "@/components/media/MediaLibraryContext";
import { mediaStorageOptions } from "@/data/media";
import { stockReturnPath } from "@/data/stock-connections";
import { stockProviderNames, type StockProvider } from "@/data/studio-settings";
import { SettingsSummaryRow } from "./SettingsSummaryRow";
import { useStudioSettings } from "./StudioSettingsContext";
import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";

function ConnectionGroup({ id, title, note, children }: { id: string; title: string; note?: ReactNode; children: ReactNode }) {
  return <section id={id} className="studio-settings-section" aria-labelledby={id + "-title"}>
    <h2 id={id + "-title"} className="headings-xs-bold">{title}</h2>
    {note}
    <div className="studio-setup-settings-panel">{children}</div>
  </section>;
}

export function StudioConnectionsPage() {
  const { studio, stockConnections, updateStockConnection, hasHydrated } = useStudioSettings();
  const { hasLoadedRole, canManageStudio } = usePrototypeRole();
  const { workspaceStorage } = useMediaLibrary();
  const returnTo = stockReturnPath(useSearchParams().get("returnTo"));
  const [disconnecting, setDisconnecting] = useState<StockProvider | null>(null);
  useEffect(() => {
    if (hasHydrated && hasLoadedRole && canManageStudio && window.location.hash === "#creative-resources") {
      document.getElementById("creative-resources")?.scrollIntoView({ block: "start" });
    }
  }, [hasHydrated, hasLoadedRole, canManageStudio]);
  if (!hasHydrated || !hasLoadedRole || !canManageStudio) return null;

  const storage = mediaStorageOptions.find(option => option.provider === workspaceStorage.provider);
  return <div className="studio-settings-section">
    <ConnectionGroup id="messaging" title="Messaging">
      {(["slack", "whatsapp"] as const).map(id => <SettingsSummaryRow key={id}
        title={<SourceLogo source={id} size={20} withLabel tooltipFocusable={false} />}
        action={<Link className="client-secondary-button label-s-semibold" href={"/settings/studio/integrations#" + id}>
          Manage {getSourceLabel(id)}
          </Link>}>
        <strong className="label-s-semibold">{studio.integrations[id].connected ? "Connected" : "Needs attention"}</strong>
        <p className="paragraph-s">{id === "slack" ? "Link a Slack channel to a project’s External Chat." : "Link a WhatsApp Business conversation to a project’s External Chat."}</p>
      </SettingsSummaryRow>)}
    </ConnectionGroup>
    <ConnectionGroup id="creative-resources" title="Creative resources" note={<>
      <p className="paragraph-s studio-review-dialog-note">Simulated accounts. Changes are saved in this browser.</p>
      {returnTo && <Link className="customer-message-templates-back label-s-semibold" href={returnTo}>
        Back to {returnTo.split(/[?#]/)[0].endsWith("/script") ? "Script" : "Storyboard"}
      </Link>}
    </>}>
      {(Object.keys(stockProviderNames) as StockProvider[]).map(id => {
        const status = stockConnections[id];
        const action = status === "Connected" ? "Disconnect" : status === "Needs attention" ? "Reconnect" : "Connect";
        return <SettingsSummaryRow key={id} title={stockProviderNames[id]} action={<Button size="S" variant="secondary"
          aria-label={action + " " + stockProviderNames[id] + " (simulation)"}
          onClick={() => status === "Connected" ? setDisconnecting(id) : updateStockConnection(id, "Connected")}>
          {action}
        </Button>}>
          <strong className="label-s-semibold" aria-live="polite">{status}</strong>
          <p className="paragraph-s">{id === "magnific" ? "Explore imagery for a visual reference." : "Explore stock footage for a scene."} A provider account or subscription may be required.</p>
        </SettingsSummaryRow>;
      })}
    </ConnectionGroup>
    <ConnectionGroup id="editing" title="Editing">
      <SettingsSummaryRow title="Premiere Pro" action={null}>
        <strong className="label-s-semibold">Editing handoff</strong>
        <p className="paragraph-s">Prepare project files for your editor to open in Premiere Pro. No plug-in setup is available.</p>
      </SettingsSummaryRow>
    </ConnectionGroup>
    <ConnectionGroup id="storage" title="Storage">
      <SettingsSummaryRow title="Where new uploads are saved" action={<Link href="/settings/studio/storage" className="client-secondary-button label-s-semibold">Manage storage</Link>}>
        <strong className="label-s-semibold">{storage?.label}</strong>
        <p className="paragraph-s">{mediaStorageOptions.map(option => option.provider === "remote-studio" ? option.label + " (Shade)" : option.label).join(" · ")}</p>
      </SettingsSummaryRow>
    </ConnectionGroup>
    <p className="paragraph-s studio-review-dialog-note"><strong>AI models · Provided by Brisk.</strong> Use Brisk AI without connecting a personal model account.</p>
    {disconnecting && <ConfirmationDialog title={"Disconnect " + stockProviderNames[disconnecting] + "?"}
      description="This changes the simulated status for your Studio in this browser." confirmLabel="Disconnect" tone="danger"
      onCancel={() => setDisconnecting(null)} onConfirm={() => { updateStockConnection(disconnecting, "Not connected"); setDisconnecting(null); }} />}
  </div>;
}
