import { TestSessionError, type TestSdkClient } from "./test-session";
import type { InternalProjectChatMessage } from "./studio-review-actions";
import { withTestRequestDeadline } from "./test-request-deadline";

export const projectRoleLabels = {
  studio_admin: "Studio Admin",
  studio_staff: "Studio Staff",
  studio_freelancer: "Freelancer",
  client_owner: "Client Owner",
  client_user: "Client Teammate",
} as const;
export type ProjectRole = keyof typeof projectRoleLabels;
type InvitedItem = { id: string; name: string; role: ProjectRole };
export type InvitedWork = { invitations: InvitedItem[]; projects: (InvitedItem & { brief: Record<string, string> })[] };

async function command(client: TestSdkClient, name: string, params: Record<string, unknown> = {}) {
  const result = await withTestRequestDeadline(signal => client.schema("brisk_test_api")
    .rpc(name, params).retry(false).abortSignal(signal));
  if (result.error) {
    if (result.error.code === "22023" || result.error.code === "PT409") throw new TestSessionError(result.error.code);
    if (result.error.code === "42501") throw new Error("This account doesn't have access to that invitation or project.");
    if (result.error.code === "23505") throw new Error("Check existing access. This person already has a membership or a different invitation.");
    throw new Error("Brisk couldn’t update project access. Please try again.");
  }
  return result.data;
}

export function inviteStudioMember(client: TestSdkClient, studio: string, email: string, role: "studio_admin" | "studio_staff") {
  return command(client, "invite_work_teammate", { p_studio: studio, p_email: email, p_role: role });
}
export function inviteWorkProjects(client: TestSdkClient, studio: string, projects: string[], email: string, role: ProjectRole) {
  return command(client, "invite_work_projects", { p_studio: studio, p_projects: projects, p_email: email, p_role: role });
}
export async function readInvitedWork(client: TestSdkClient): Promise<InvitedWork> {
  const data = await command(client, "read_invited_work");
  if (!Array.isArray(data?.projects) || !Array.isArray(data?.invitations)) throw new Error("Project access is unavailable.");
  return data;
}
export function changeWorkProjectAccess(client: TestSdkClient, studio: string, company: string | null,
  email: string, remove: string[] | null, add: string[] = [], role: ProjectRole = "client_user") {
  return command(client, "change_work_project_access", { p_studio: studio, p_client: company, p_email: email,
    p_remove: remove, p_add: add, p_role: role });
}
export function inviteProjectTeammate(client: TestSdkClient, project: string, email: string) {
  return command(client, "invite_project_teammate", { p_project: project, p_email: email });
}
export function acceptWorkInvitation(client: TestSdkClient, invitation: string) {
  return command(client, "accept_work_invitation", { p_invitation: invitation });
}


export async function readClientProjectChat(client: TestSdkClient, project: string): Promise<InternalProjectChatMessage[]> {
  const data = await command(client, "read_client_project_chat", { p_project: project });
  if (!Array.isArray(data)) throw new Error("This conversation is unavailable.");
  return data;
}

export async function sendClientProjectMessage(client: TestSdkClient, project: string, request: string, body: string) {
  await command(client, "send_client_project_message", { p_project: project, p_request: request, p_body: body });
}
