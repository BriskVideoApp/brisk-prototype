"use client";

import { Suspense } from "react";
import { PrototypeRoleProvider } from "@/components/navigation/PrototypeRoleContext";
import { PrototypeScenarioProvider } from "@/components/prototype-scenarios/PrototypeScenarioContext";
import { PrototypeStateProvider } from "@/components/prototype-state/PrototypeStateContext";
import { ProjectCompletionProvider } from "@/components/project/ProjectCompletionContext";
import { ProjectFilesProvider } from "@/components/project/ProjectFilesContext";
import { ProjectStageStatusProvider } from "@/components/project/ProjectStageStatusContext";
import { ProjectFlowProvider } from "@/components/project/ProjectFlowContext";
import { SearchProvider } from "@/components/search/SearchContext";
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
import { usePathname } from "next/navigation";
import type { TestConnectionConfig } from "@/backend/connected-test-workflow";

export function AppSurface({ children, production, studioConnection }: {
  children: React.ReactNode;
  production: boolean;
  studioConnection?: TestConnectionConfig;
}) {
  const pathname = usePathname();
  if (pathname === "/brisk-admin" || pathname.startsWith("/brisk-admin/")) return children;

  return (
        <PrototypeScenarioProvider production={production}>
          <PrototypeStateProvider previewSessionConfig={studioConnection}>
          <PrototypeRoleProvider production={production}>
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
  );
}
