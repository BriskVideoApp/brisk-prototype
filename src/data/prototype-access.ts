import type { Project, StageKey } from "@/components/active-videos/types";
import type { PortalAccess, PrototypeState } from "@/data/prototype-state";
import type { ContractorOffer } from "@/data/costs";

export type PrototypeViewer = {
  role: "Studio Staff" | "Studio Freelancer" | "Customer";
  id: string;
  name: string;
  email: string;
  workspaceId: string;
  clientId: string | null;
  personId: string | null;
  chatUserId: string;
  /** In-memory Test mode scope, set only by the explicit project role switcher. */
  testPreviewProjectId?: string;
};

export type ProjectAction = "status" | "upload" | "send" | "approve" | "comment" | "edit" | "mark-ready-to-edit";

export function getClientPortalAccess(viewer: PrototypeViewer | null): PortalAccess | null {
  if (viewer?.role === "Studio Staff") return { kind: "studio-preview", viewerId: viewer.id };
  if (viewer?.role === "Customer") return { kind: "external", viewerId: viewer.id };
  return null;
}

export function canViewProject(viewer: PrototypeViewer | null, project: Project, state: PrototypeState): boolean {
  if (!viewer || viewer.workspaceId !== state.session.activeWorkspaceId) return false;
  const scoped = state.projects.find((candidate) => candidate.id === project.id && candidate.workspaceId === viewer.workspaceId);
  if (!scoped) return false;
  if (viewer.role === "Studio Staff") return true;
  if (viewer.role === "Studio Freelancer") {
    if (viewer.testPreviewProjectId === project.id) return true;
    return scoped.team.some((slot) => slot.invitations.some((invitation) =>
      invitation.personId === viewer.personId && invitation.status === "accepted" && slot.acceptedInvitationId === invitation.id));
  }
  if (scoped.clientId !== viewer.clientId) return false;
  const client = state.clients.find((candidate) => candidate.id === viewer.clientId && candidate.workspaceId === viewer.workspaceId);
  if (!client) return false;
  if (viewer.testPreviewProjectId === project.id) return true;
  if (!scoped.clientMemberIds.includes(viewer.id) || client.contacts.find((contact) => contact.id === viewer.id)?.portalAccess === "Paused") return false;
  return state.invitations.some((invitation) => invitation.workspaceId === viewer.workspaceId
    && invitation.clientId === viewer.clientId && invitation.userId === viewer.id
    && invitation.projectIds.includes(project.id) && invitation.status !== "Expired");
}

/** Mock visibility only. Real requests are checked by the database. */
export function canViewBrief(viewer: PrototypeViewer | null, project: Project, state: PrototypeState): boolean {
  // Brief privacy is deferred. Older saved mock flags do not hide project content.
  return canViewProject(viewer, project, state);
}

export function canViewClientBrandKit(viewer: PrototypeViewer | null, clientId: string, state: PrototypeState): boolean {
  if (!viewer || viewer.workspaceId !== state.session.activeWorkspaceId) return false;
  const client = state.clients.find((candidate) => candidate.id === clientId && candidate.workspaceId === viewer.workspaceId);
  if (!client) return false;
  if (viewer.role === "Studio Staff") return true;
  if (viewer.role === "Customer") return viewer.clientId === clientId;
  return state.projects.some((project) => project.clientId === clientId && canViewProject(viewer, project, state));
}

export function canViewPendingOfferBrief(
  viewer: PrototypeViewer | null,
  project: Project,
  state: PrototypeState,
  offers: readonly ContractorOffer[],
): boolean {
  if (viewer?.role !== "Studio Freelancer" || !viewer.personId
    || viewer.workspaceId !== state.session.activeWorkspaceId) return false;
  const scoped = state.projects.find((candidate) => candidate.id === project.id && candidate.workspaceId === viewer.workspaceId);
  if (!scoped) return false;
  const pendingOffer = offers.some((offer) => offer.projectId === project.id
    && offer.contractorId === viewer.personId && offer.state === "Pending");
  return pendingOffer && scoped.team.some((slot) => !slot.archivedAt
    && slot.invitations.some((invitation) => invitation.personId === viewer.personId
      && (invitation.status === "invited" || invitation.status === "seen")));
}

export function canActOnProject(
  viewer: PrototypeViewer | null,
  project: Project,
  state: PrototypeState,
  action: ProjectAction,
  stage?: StageKey,
): boolean {
  if (!canViewProject(viewer, project, state) || !viewer) return false;
  if (stage === "brief" && !canViewBrief(viewer, project, state)) return false;
  if (action === "mark-ready-to-edit") return stage === "edit"
    && (viewer.role === "Studio Staff" || viewer.role === "Customer");
  if (viewer.role === "Studio Staff") return true;
  if (viewer.role === "Customer") return action === "comment" || action === "approve" || action === "send"
    || (stage === "media" && (action === "upload" || action === "edit"));
  if (action === "status" || action === "approve") return false;
  if (stage === "media") return true;
  if (!stage) return action === "comment";
  const team = state.projects.find((candidate) => candidate.id === project.id && candidate.workspaceId === viewer.workspaceId)?.team ?? [];
  return team.some((slot) => slot.stages.some((assignment) => assignment.stageId === stage)
    && slot.invitations.some((invitation) => invitation.personId === viewer.personId
      && invitation.status === "accepted" && slot.acceptedInvitationId === invitation.id));
}
