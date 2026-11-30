import "@/components/studio-references/references.css";
import type { Metadata } from "next";
import "./plus-jakarta-sans.css";
import { Suspense } from "react";
import "./globals.css";
import "@/components/video-review/video-review.css";
import "@/components/active-videos/active-videos.css";
import "@/components/active-videos/freelancer-videos.css";
import "@/components/today/today.css";
import "@/components/active-videos/freelancer-time-dialog.css";
import "@/components/project/team/team-panel.css";
import "@/components/notifications/project-history.css";
import "@/components/notifications/notification-inbox.css";
import "@/components/notifications/email-delivery.css";
import "@/components/project/project-stage-header.css";
import "@/components/project/project-files.css";
import "@/components/share/share-action-row.css";
import "@/components/script/script.css";
import "@/components/script-transcripts/script-transcripts.css";
import "@/components/brief/brief.css";
import "@/components/media/media.css";
import "@/components/masters/masters.css";
import "@/components/chat/chat.css";
import "@/components/navigation/workspace-sidebar.css";
import "@/components/customer-dashboard/customer-dashboard.css";
import "@/components/brand-kits/brand-kits.css";
import "@/components/form/brisk-select.css";
import "@/components/shoot/shoot.css";
import "@/components/studio-onboard/studio-onboard.css";
import "@/components/navigation/app-shell.css";
import "@/components/clients/clients.css";
import "@/components/people/people.css";
import "@/components/invitations/invitations.css";
import "@/components/document-export/document-export.css";
import "@/components/settings/plan-billing.css";
import "@/components/settings/client-billing.css";
import "@/components/settings/studio-settings.css";
import "@/components/settings/notification-settings.css";
import "@/components/settings/client-account-settings.css";
import "@/components/costs/costs.css";
import "@/components/ai/brisk-ai.css";
import "@/components/prototype-scenarios/prototype-scenarios.css";
import "@/components/production-flow/production-flow.css";
import "@/components/storyboard/storyboard.css";
import "@/components/navigation/hybrid-navigation.css";
import { PrototypeRoleProvider } from "@/components/navigation/PrototypeRoleContext";
import { PrototypeScenarioProvider } from "@/components/prototype-scenarios/PrototypeScenarioContext";
import { PrototypeStateProvider } from "@/components/prototype-state/PrototypeStateContext";
import { askBriskBriefDraftEnabled } from "@/backend/ask-brisk-draft-api";
import { fullStudioOnboardingEnabled, studioPreviewConnection } from "@/backend/google-studio-preview-config";
import { productionStudioConnection } from "@/backend/production-studio-config";
import { ProjectCompletionProvider } from "@/components/project/ProjectCompletionContext";
import { ProjectFilesProvider } from "@/components/project/ProjectFilesContext";
import { ProjectStageStatusProvider } from "@/components/project/ProjectStageStatusContext";
import { ProjectFlowProvider } from "@/components/project/ProjectFlowContext";
import { SearchProvider } from "@/components/search/SearchContext";
import "@/components/search/global-search.css";
import { AppShell } from "@/components/navigation/AppShell";
import { NotificationInboxProvider } from "@/components/notifications/NotificationInboxContext";
import { ClientDataProvider } from "@/components/clients/ClientDataContext";
import { PeopleDataProvider } from "@/components/people/PeopleDataContext";
import { InvitationProvider } from "@/components/invitations/InvitationContext";
import { ProjectTeamDataProvider } from "@/components/project/team/ProjectTeamDataContext";
import { StudioSettingsProvider } from "@/components/settings/StudioSettingsContext";
import { ClientBillingProvider } from "@/components/settings/ClientBillingContext";
import { ClientAccountSettingsProvider } from "@/components/settings/ClientAccountSettingsContext";
import { CostsDataProvider } from "@/components/costs/CostsDataContext";
import { MediaLibraryProvider } from "@/components/media/MediaLibraryContext";
import { BriskAiProvider } from "@/components/ai/BriskAiContext";
import { StoryboardProvider } from "@/components/storyboard/StoryboardContext";
import { TurnaroundProvider } from "@/components/project-timing/TurnaroundContext";
import { ProjectTimingProvider } from "@/components/project-timing/ProjectTimingContext";
import { DeadlineDialogProvider } from "@/components/project-timing/DeadlineDialogContext";
import "@/components/project-timing/project-timing.css";

export const metadata: Metadata = {
  title: "Brisk Prototype",
  description: "Studio production screens for the Brisk prototype",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const production = productionStudioConnection();
  const studioConnection = production ?? (fullStudioOnboardingEnabled() && askBriskBriefDraftEnabled()
    ? studioPreviewConnection() : undefined);
  return (
    <html lang="en-AU" className="brisk-font-loaded" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/plus-jakarta-sans/latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body suppressHydrationWarning>
        <PrototypeScenarioProvider production={Boolean(production)}>
          <PrototypeStateProvider previewSessionConfig={studioConnection}>
          <PrototypeRoleProvider production={Boolean(production)}>
            <NotificationInboxProvider>
              <StudioSettingsProvider>
                <ClientBillingProvider>
                  <Suspense fallback={null}>
                    <ClientAccountSettingsProvider>
                    <ProjectCompletionProvider>
                      <ProjectFlowProvider>
                        <StoryboardProvider>
                          <ProjectStageStatusProvider>
                          <ProjectFilesProvider>
                          <MediaLibraryProvider>
                          <ClientDataProvider>
                            <PeopleDataProvider>
                              <ProjectTeamDataProvider>
                                <CostsDataProvider>
                                  <InvitationProvider>
                                    <BriskAiProvider>
                                      <TurnaroundProvider><ProjectTimingProvider>
                                        <Suspense fallback={null}>
                                          <DeadlineDialogProvider><SearchProvider><AppShell>{children}</AppShell></SearchProvider></DeadlineDialogProvider>
                                        </Suspense>
                                      </ProjectTimingProvider></TurnaroundProvider>
                                    </BriskAiProvider>
                                  </InvitationProvider>
                                </CostsDataProvider>
                              </ProjectTeamDataProvider>
                            </PeopleDataProvider>
                          </ClientDataProvider>
                          </MediaLibraryProvider>
                          </ProjectFilesProvider>
                          </ProjectStageStatusProvider>
                        </StoryboardProvider>
                      </ProjectFlowProvider>
                    </ProjectCompletionProvider>
                    </ClientAccountSettingsProvider>
                  </Suspense>
                </ClientBillingProvider>
              </StudioSettingsProvider>
            </NotificationInboxProvider>
          </PrototypeRoleProvider>
          </PrototypeStateProvider>
        </PrototypeScenarioProvider>
      </body>
    </html>
  );
}
