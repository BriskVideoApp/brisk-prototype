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

export function StudioConnectionsPage({ magnificStatus }: { magnificStatus: "unavailable" | "configured" | "needs-key" }) {
  const { studio, stockConnections, updateStockConnection, hasHydrated } = useStudioSettings();
  const { hasLoadedRole, canManageStudio } = usePrototypeRole();
  const { workspaceStorage } = useMediaLibrary();
  const returnTo = stockReturnPath(useSearchParams().get("returnTo"));
  const [disconnecting, setDisconnecting] = useState(false);
  const [showMagnificSetup, setShowMagnificSetup] = useState(false);
  useEffect(() => {
    if (hasHydrated && hasLoadedRole && canManageStudio && window.location.hash === "#creative-resources") {
      document.getElementById("creative-resources")?.scrollIntoView({ block: "start" });
    }
  }, [hasHydrated, hasLoadedRole, canManageStudio]);
  if (!hasHydrated || !hasLoadedRole || !canManageStudio) return null;

  const storage = mediaStorageOptions.find(option => option.provider === workspaceStorage.provider);
  const artgridStatus = stockConnections.artgrid;
  const artgridAction = artgridStatus === "Connected" ? "Disconnect" : artgridStatus === "Needs attention" ? "Reconnect" : "Connect";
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
      {returnTo && <Link className="customer-message-templates-back label-s-semibold" href={returnTo}>
        Back to {returnTo.split(/[?#]/)[0].endsWith("/script") ? "Script" : "Storyboard"}
      </Link>}
    </>}>
      <SettingsSummaryRow title="Magnific" action={magnificStatus === "unavailable" ? null
        : <Button size="S" variant="secondary" aria-expanded={showMagnificSetup} onClick={() => setShowMagnificSetup(!showMagnificSetup)}>
          {magnificStatus === "configured" ? "Connection details" : "Set up Magnific"}
        </Button>}>
        <strong className="label-s-semibold">{magnificStatus === "configured" ? "API key configured"
          : magnificStatus === "needs-key" ? "Waiting for an API key" : "Available in Studio Preview"}</strong>
        <p className="paragraph-s">Find Magnific stock footage and add clip references to Script visuals.</p>
        {showMagnificSetup && <div>
          <p className="paragraph-s">Save a Magnific API key as the <code>BRISK_MAGNIFIC_API_KEY</code> secret in the brisk-prototype Preview settings for <code>codex/backend-foundation</code>.</p>
          <p className="paragraph-s"><a href="https://www.magnific.com/user/organization/api-keys" target="_blank" rel="noreferrer">Magnific API keys</a>
            {" · "}<a href="https://vercel.com/brisk1/brisk-prototype/settings/environment-variables" target="_blank" rel="noreferrer">Vercel Preview settings</a></p>
        </div>}
      </SettingsSummaryRow>
      <SettingsSummaryRow title="Artgrid" action={<Button size="S" variant="secondary" aria-label={artgridAction + " Artgrid (simulation)"}
        onClick={() => artgridStatus === "Connected" ? setDisconnecting(true) : updateStockConnection("artgrid", "Connected")}>{artgridAction}</Button>}>
        <strong className="label-s-semibold" aria-live="polite">{artgridStatus}</strong>
        <p className="paragraph-s">Simulated account. Changes are saved in this browser.</p>
      </SettingsSummaryRow>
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
    {disconnecting && <ConfirmationDialog title="Disconnect Artgrid?"
      description="This changes the simulated status for your Studio in this browser." confirmLabel="Disconnect" tone="danger"
      onCancel={() => setDisconnecting(false)} onConfirm={() => { updateStockConnection("artgrid", "Not connected"); setDisconnecting(false); }} />}
  </div>;
}
