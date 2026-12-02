import type { PrototypeRole } from "@/components/navigation/PrototypeRoleContext";
import type { PrototypeViewer } from "@/data/prototype-access";
import {
  selectScopedClient,
  type PrototypeState,
} from "@/data/prototype-state";

export type AppShellPresentation = "standalone" | "clean-entry" | "product";

const scopedClientPortalPattern = /^\/workspaces\/[^/]+\/clients\/[^/]+\/portal$/u;

export function getAppShellPresentation(
  pathname: string,
  testModeIsActive: boolean,
  role?: PrototypeRole,
  studioPreview = false,
): AppShellPresentation {
  const isStandaloneDocument = pathname === "/test-connection"
    || pathname === "/internal-review"
    || pathname === "/shoot-file"
    || pathname.startsWith("/print/")
    || pathname.startsWith("/share/call-sheet/")
    || pathname === "/share/edit";

  if (isStandaloneDocument) return "standalone";

  if (pathname === "/studio-onboard") return "clean-entry";

  const isEntryRoute = pathname === "/prototype/journey-entry";
  const isClientPortal = scopedClientPortalPattern.test(pathname)
    || pathname === "/customer-dashboard";

  if (isClientPortal) return "product";

  if (!testModeIsActive && (isEntryRoute || isClientPortal)) return "clean-entry";

  return "product";
}

export function shouldHideLegacyCurrentVideo(
  pathname: string,
  scenarioState: "new" | "active" | "edge" | null,
  contextualProjectId: string | null,
) {
  const isEntryRoute = pathname === "/studio-onboard"
    || pathname === "/prototype/journey-entry"
    || pathname === "/prototype/scenarios";
  const isClientPortal = scopedClientPortalPattern.test(pathname)
    || pathname === "/customer-dashboard";

  return scenarioState === "new"
    || Boolean(contextualProjectId)
    || isEntryRoute
    || isClientPortal;
}

export function getClientPortalDestination(state: PrototypeState, preferredClientId?: string | null) {
  const workspaceId = state.session.activeWorkspaceId;
  const activeUser = state.users.find((user) => user.id === state.session.activeUserId);

  if (!activeUser || activeUser.workspaceId !== workspaceId) return null;

  if (activeUser.role === "Client") {
    const clientId = state.session.activeClientId;

    if (!clientId || activeUser.clientId !== clientId
      || !selectScopedClient(state, workspaceId, clientId)) return null;

    return `/workspaces/${encodeURIComponent(workspaceId)}/clients/${encodeURIComponent(clientId)}/portal`;
  }

  const clientId = [
    preferredClientId,
    state.onboarding.clientId,
    state.clients.find((client) => client.workspaceId === workspaceId
      && state.projects.some((project) => project.workspaceId === workspaceId && project.clientId === client.id))?.id,
    state.clients.find((client) => client.workspaceId === workspaceId)?.id,
  ].find((candidate): candidate is string => Boolean(candidate && selectScopedClient(state, workspaceId, candidate)));

  if (!clientId) return null;

  return `/workspaces/${encodeURIComponent(workspaceId)}/clients/${encodeURIComponent(clientId)}/portal?studio-preview=1`;
}

export function getActiveClientPortalDestination(state: PrototypeState, viewer: PrototypeViewer | null) {
  if (!viewer) return null;
  if (viewer.role !== "Customer") return getClientPortalDestination(state);
  if (!viewer.clientId || viewer.workspaceId !== state.session.activeWorkspaceId
    || !selectScopedClient(state, viewer.workspaceId, viewer.clientId)
    || !state.users.some((user) => user.id === viewer.id && user.role === "Client"
      && user.workspaceId === viewer.workspaceId && user.clientId === viewer.clientId)) return null;

  return `/workspaces/${encodeURIComponent(viewer.workspaceId)}/clients/${encodeURIComponent(viewer.clientId)}/portal`;
}

export function getScopedRoleHome(
  role: PrototypeRole,
  clientPortalDestination: string | null,
) {
  if (role === "Customer") return clientPortalDestination ?? "/prototype/scenarios";
  return role === "Studio Freelancer" ? "/active-videos" : "/today";
}
