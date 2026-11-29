"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { ClientModal } from "@/components/clients/ClientPrimitives";
import { inviteStudioMember, inviteWorkProjects } from "@/backend/invited-work";
import { workFor } from "@/data/studio-work";
import { InvitePersonModal, type InvitePersonSubmission } from "@/components/invitations/InvitePersonModal";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { makeClientContactPerson, usePeople } from "@/components/people/PeopleDataContext";
import { DsIcon } from "@/components/video-review/DsIcon";
import { activeVideoProjects } from "@/data/active-videos/mockData";
import {
  seededInvitationStatusByPersonId,
  type InvitationRole,
  type InvitationStatus,
  type InvitePersonPrefill,
} from "@/data/invitations";
import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";
import { usePrototypeViewer } from "@/components/prototype-state/usePrototypeViewer";
import { canActOnProject } from "@/data/prototype-access";
import { selectProject, selectScopedClient } from "@/data/prototype-state";
import type { Person } from "@/data/people";

export type { InvitationRole, InvitationStatus, InvitePersonPrefill } from "@/data/invitations";

type InvitationRecord = {
  id: string;
  personId: string;
  email: string;
  role: InvitationRole;
  clientIds: string[];
  projectIds: string[];
  status: InvitationStatus;
  destination: string;
  sentAt: string;
};

type InvitationContextValue = {
  openInvitePerson: (prefill?: InvitePersonPrefill, onComplete?: InvitePersonCompleteHandler) => void;
  getInvitationStatus: (person: Person) => InvitationStatus;
  resendInvitation: (person: Person) => void;
  resendStudioStaffInvitation: (recipient: { id: string; email: string }) => void;
};

type InvitePersonCompleteHandler = (person: Person, submission: InvitePersonSubmission) => void;

type OpenInvitation = {
  id: number;
  prefill: InvitePersonPrefill;
  onComplete?: InvitePersonCompleteHandler;
};

const invitationEmailEnabled = process.env.NEXT_PUBLIC_BRISK_INVITATION_EMAIL === "enabled";

const InvitationContext = createContext<InvitationContextValue | null>(null);

export function InvitationProvider({ children }: { children: ReactNode }) {
  const { selectedAccessLevel, selectedRole, canManageStudio, canManageClientAccount } = usePrototypeRole();
  const viewer = usePrototypeViewer();
  const { state, inviteClient, inviteClientTeammate, studioPreviewAccess, withReferenceClient } = usePrototypeState();
  const {
    createPerson,
    people,
    setPersonStatus,
    updatePersonIdentity,
    updatePersonProjectAccess,
    updatePersonStudioDetails,
    updatePersonClientMembershipRole,
  } = usePeople();
  const [openInvitation, setOpenInvitation] = useState<OpenInvitation | null>(null);
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [receipt, setReceipt] = useState<{ studio: string; email: string; url: string } | null>(null);
  const [emailState, setEmailState] = useState<"idle" | "sending" | "accepted" | "error">("idle");

  async function emailInvitation() {
    if (!receipt || emailState === "sending" || emailState === "accepted") return;
    setEmailState("sending");
    try {
      await withReferenceClient(async client => {
        const { data, error } = await client.auth.getSession();
        if (error || !data.session) throw new Error("Sign-in required");
        const response = await fetch("/api/studio/invitations/email", {
          method: "POST", credentials: "same-origin", mode: "same-origin", redirect: "error",
          headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ studio: receipt.studio, email: receipt.email }),
        });
        if (response.status !== 202) throw new Error("Delivery unconfirmed");
      });
      setEmailState("accepted");
    } catch { setEmailState("error"); }
  }

  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => { setOpenInvitation(null); }, [selectedAccessLevel]);

  const openInvitePerson = useCallback((prefill: InvitePersonPrefill = {}, onComplete?: InvitePersonCompleteHandler) => {
    setOpenInvitation({ id: Date.now(), prefill: normalisePrefill(prefill), onComplete });
  }, []);

  const getInvitationStatus = useCallback((person: Person): InvitationStatus => {
    const email = normaliseEmail(person.email);
    const current = [...invitations].reverse().find((invitation) => normaliseEmail(invitation.email) === email);
    if (current) return current.status;
    if (seededInvitationStatusByPersonId[person.id]) return seededInvitationStatusByPersonId[person.id];
    if (person.status === "Invited") return "Pending";
    return "Accepted";
  }, [invitations]);

  const addInvitationRecord = useCallback((record: Omit<InvitationRecord, "id" | "sentAt">) => {
    const sentAt = new Date().toISOString();
    setInvitations((current) => [
      ...current,
      {
        ...record,
        id: `${record.personId}-${Date.now()}`,
        sentAt,
      },
    ]);
  }, []);

  const sendInvitation = useCallback(async (submission: InvitePersonSubmission, { prefill, onComplete }: OpenInvitation) => {
    const connected = studioPreviewAccess === "ready";
    if (submission.role === "Studio Staff" && !canManageStudio && !connected) return;
    if (selectedRole === "Studio Staff" && !canManageStudio && !connected && !submission.projectIds.length) return;
    if (selectedRole === "Customer" && (!canManageClientAccount || submission.role !== "Customer"
      || submission.clientIds.some((clientId) => clientId !== viewer?.clientId))) return;
    if (selectedRole === "Studio Freelancer") return;
    const email = normaliseEmail(submission.email);
    const existingPerson = people.find((person) => normaliseEmail(person.email) === email);
    // Project invites may retain an existing Owner, but cannot promote a Teammate.
    if (submission.role === "Customer" && submission.clientMembershipRole === "Client Admin"
      && !canManageStudio && !canManageClientAccount && existingPerson?.clientMembershipRole !== "Client Admin") return;
    const name = submission.name.trim() || makeNameFromEmail(email);
    const jobTitle = submission.jobTitle.trim();
    let person = existingPerson;

    const sendBrief = prefill.purpose === "brief-send";
    const project = sendBrief ? selectProject(state, prefill.projectId ?? "") : undefined;
    const client = sendBrief ? selectScopedClient(state, state.session.activeWorkspaceId, prefill.clientId ?? "") : undefined;
    if (sendBrief) {
      if (!project || !client || client.status === "Archived" || project.status === "Archived"
        || project.clientId !== client.id || !canActOnProject(viewer, project, state, "send", "brief")
        || submission.role !== "Customer" || submission.projectIds.length !== 1 || submission.projectIds[0] !== project.id
        || submission.clientIds.length !== 1 || submission.clientIds[0] !== client.id) return;
      if (person && (person.type !== "Client contact" || person.clientId !== client.id || person.status === "Archived"
        || person.status === "Paused" || person.clientMembershipRole !== submission.clientMembershipRole)) return;
    }
    if (connected) {
      const studio = state.session.activeWorkspaceId;
      const work = workFor(studio);
      if (!work) throw new Error("Open your Studio again to create an invitation.");
      await work.sync();
      await withReferenceClient(client => submission.role === "Studio Staff"
        ? inviteStudioMember(client, studio, submission.email, submission.studioPermission === "Studio Owner" ? "studio_admin" : "studio_staff")
        : inviteWorkProjects(client, studio, submission.projectIds, submission.email, submission.role === "Studio Freelancer"
          ? "studio_freelancer" : submission.clientMembershipRole === "Client Admin" ? "client_owner" : "client_user"));
      setEmailState("idle");
      setReceipt({ studio, email: submission.email, url: new URL("/studio-onboard?view=invitations", location.origin).href });
    }
    if (sendBrief && client && project) {
      const contact = inviteClient({ clientId: client.id, projectId: project.id, name: submission.name.trim() || person?.name || name,
        email, role: submission.clientMembershipRole, sendBrief: true });
      if (!contact) return;
      person = makeClientContactPerson(client, contact, false);
    } else if (person) {
      if (submission.name.trim() || jobTitle) {
        updatePersonIdentity(person.id, {
          ...(submission.name.trim() ? { name: submission.name.trim() } : {}),
          ...(jobTitle ? { jobTitles: [jobTitle] } : {}),
        });
      }
      if (submission.projectIds.length) {
        updatePersonProjectAccess(person.id, unique([...person.projectAccessIds, ...submission.projectIds]));
      }
      if (getInvitationStatus(person) !== "Accepted") setPersonStatus(person.id, "Invited");
    } else if (submission.role === "Customer") {
      const clientId = submission.clientIds[0];
      if (!clientId) return;
      person = createPerson({
        type: "Client contact",
        name,
        email,
        clientId,
        projectIds: submission.projectIds,
      });
    } else {
      person = createPerson({
        type: submission.role === "Studio Staff" ? "Team" : "Freelancer",
        name,
        email,
        jobTitle: jobTitle || submission.role,
        skills: jobTitle ? [jobTitle] : [],
        location: "",
        inviteNow: true,
      });
      if (submission.projectIds.length) updatePersonProjectAccess(person.id, submission.projectIds);
    }

    if (submission.role === "Studio Staff") updatePersonStudioDetails(person.id, { studioPermission: submission.studioPermission });
    if (!sendBrief && submission.role === "Customer") updatePersonClientMembershipRole(person.id, submission.clientMembershipRole);

    const status = existingPerson && getInvitationStatus(existingPerson) === "Accepted" ? "Accepted" : "Pending";
    addInvitationRecord({
      personId: person.id,
      email,
      role: submission.role,
      clientIds: submission.clientIds,
      projectIds: submission.projectIds,
      status,
      destination: getInvitationDestination(submission.role, submission.clientIds, submission.projectIds),
    });
    if (!sendBrief && submission.role === "Customer" && submission.clientIds[0]) {
      if (submission.projectIds[0]) {
        inviteClient({
          clientId: submission.clientIds[0],
          projectId: submission.projectIds[0],
          name,
          email,
          role: submission.clientMembershipRole,
        });
      } else {
        inviteClientTeammate({
          clientId: submission.clientIds[0],
          name,
          email,
          role: submission.clientMembershipRole,
        });
      }
    }
    onComplete?.(person, submission);
    setOpenInvitation(null);
    if (!connected) setToast(`Invite sent to ${email}.`);
  }, [studioPreviewAccess, withReferenceClient, canManageClientAccount, canManageStudio, selectedRole, state, viewer, updatePersonClientMembershipRole, updatePersonStudioDetails, addInvitationRecord, createPerson, getInvitationStatus, inviteClient, inviteClientTeammate, people, setPersonStatus, updatePersonIdentity, updatePersonProjectAccess]);

  const resendInvitation = useCallback((person: Person) => {
    if (studioPreviewAccess === "ready") {
      openInvitePerson({ email: person.email, name: person.name, role: person.accessRole ?? undefined,
        clientIds: person.clientId ? [person.clientId] : [], projectIds: person.projectAccessIds });
      return;
    }
    if (person.accessRole === "Studio Staff" && !canManageStudio) return;
    if (selectedRole === "Studio Freelancer" || (selectedRole === "Customer" && (!canManageClientAccount || person.clientId !== viewer?.clientId))) return;
    if (!person.accessRole || !person.email) return;
    const projectIds = unique([
      ...person.projectAccessIds,
      ...person.workloads.map((workload) => workload.projectId),
    ]);
    const clientIds = unique([
      ...(person.clientId ? [person.clientId] : []),
      ...projectIds.map((projectId) => activeVideoProjects.find((project) => project.id === projectId)?.clientId).filter((clientId): clientId is string => Boolean(clientId)),
    ]);
    const role = person.accessRole;
    setPersonStatus(person.id, "Invited");
    addInvitationRecord({
      personId: person.id,
      email: person.email,
      role,
      clientIds,
      projectIds,
      status: "Pending",
      destination: getInvitationDestination(role, clientIds, projectIds),
    });
    setToast(`Invite sent to ${person.email}.`);
  }, [studioPreviewAccess, openInvitePerson, addInvitationRecord, canManageClientAccount, canManageStudio, selectedRole, setPersonStatus, viewer?.clientId]);

  const resendStudioStaffInvitation = useCallback((recipient: { id: string; email: string }) => {
    if (studioPreviewAccess === "ready") { openInvitePerson({email: recipient.email, role:"Studio Staff"}); return; }
    if (!canManageStudio) return;
    addInvitationRecord({
      personId: recipient.id,
      email: recipient.email,
      role: "Studio Staff",
      clientIds: [],
      projectIds: [],
      status: "Pending",
      destination: "/active-videos",
    });
    setToast(`Invite sent to ${recipient.email}.`);
  }, [studioPreviewAccess, openInvitePerson, addInvitationRecord, canManageStudio]);

  const value = useMemo<InvitationContextValue>(() => ({
    openInvitePerson,
    getInvitationStatus,
    resendInvitation,
    resendStudioStaffInvitation,
  }), [getInvitationStatus, openInvitePerson, resendInvitation, resendStudioStaffInvitation]);

  return (
    <InvitationContext.Provider value={value}>
      {children}
      {openInvitation ? (
        <InvitePersonModal
          key={openInvitation.id}
          prefill={openInvitation.prefill}
          onClose={() => setOpenInvitation(null)}
          onSubmit={(submission) => sendInvitation(submission, openInvitation)}
        />
      ) : null}
      {receipt && <ClientModal title="Invitation ready" onClose={() => { if (emailState !== "sending") setReceipt(null); }}
        footer={<>
          <Button size="S" variant={invitationEmailEnabled ? "secondary" : "primary"} disabled={emailState === "sending"}
            onClick={() => setReceipt(null)}>Done</Button>
          {invitationEmailEnabled && emailState !== "accepted" &&
            <Button size="S" disabled={emailState === "sending"} onClick={() => void emailInvitation()}>
              {emailState === "sending" ? "Sending…" : emailState === "error" ? "Retry email" : "Email invitation"}
            </Button>}
        </>}>
        <p>They can accept by signing in as {receipt.email}.</p>
        {emailState === "accepted" && <p role="status">Invitation email queued.</p>}
        {emailState === "error" && <p role="alert">Email delivery couldn’t be confirmed. Retry or share the link below.</p>}
        <Input label="Sign-in link" readOnly value={receipt.url} onFocus={event => event.target.select()} />
      </ClientModal>}
      {toast ? <div className="invitation-toast label-s-semibold" role="status"><DsIcon name="check-circle" size={16} /> {toast}</div> : null}
    </InvitationContext.Provider>
  );
}

export function InvitationStatusBadge({ status }: { status: InvitationStatus }) {
  return <span className={`invitation-status is-${status.toLocaleLowerCase("en-AU")} label-xs-semibold`}>{status}</span>;
}

export function useInvitations() {
  const context = useContext(InvitationContext);
  if (!context) throw new Error("useInvitations must be used within InvitationProvider");
  return context;
}

function normalisePrefill(prefill: InvitePersonPrefill): InvitePersonPrefill {
  if (prefill.purpose === "brief-send") {
    return { ...prefill, role: "Customer", clientIds: prefill.clientId ? [prefill.clientId] : [],
      projectIds: prefill.projectId ? [prefill.projectId] : [], clientMembershipRole: "Client Member" };
  }
  return {
    ...prefill,
    clientIds: unique([...(prefill.clientIds ?? []), ...(prefill.clientId ? [prefill.clientId] : [])]),
    projectIds: unique([...(prefill.projectIds ?? []), ...(prefill.projectId ? [prefill.projectId] : [])]),
  };
}

function getInvitationDestination(role: InvitationRole, clientIds: string[], projectIds: string[]) {
  if (projectIds[0]) return `/projects/${projectIds[0]}`;
  if (role === "Customer" && clientIds[0]) return `/clients/${clientIds[0]}?section=Projects`;
  return "/active-videos";
}

function makeNameFromEmail(email: string) {
  const localPart = email.split("@")[0] ?? "New person";
  return localPart
    .split(/[._-]+/u)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toLocaleUpperCase("en-AU")}${part.slice(1)}`)
    .join(" ") || "New person";
}

function normaliseEmail(email: string) {
  return email.trim().toLocaleLowerCase("en-AU");
}

function unique(values: string[]) {
  return [...new Set(values)];
}
