"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { usePrototypeScenario } from "@/components/prototype-scenarios/PrototypeScenarioContext";
import type { TagClass } from "@/data/project-tags";
import type { BriefFields } from "@/data/brief";
import type { RoleSlot } from "@/components/active-videos/types";
import type { Client, ClientContact, NewClientInput } from "@/data/clients";
import {
  cloneStudioBriefConfiguration,
  getStudioBrandColours,
  type StudioBriefConfiguration,
  type StudioReviewDraft,
} from "@/data/studio-onboard";
import {
  addClientToPrototypeState,
  clonePrototypeState,
  createClientVideoState,
  commitStudioSetupState,
  completeOnboardingState,
  createOnboardingEmptyFixture,
  createPopulatedStudioFixture,
  createProjectFromStudioTemplateState,
  inviteClientTeammateState,
  inviteClientToProjectState,
  markClientPreviewedState,
  prototypeStateStorageKey,
  selectWorkspaceClients,
  setFixtureClientSession,
  updateStudioBriefTemplateState,
  updateOnboardingProgressState,
  updateOnboardingOwnerState,
  updateProjectBriefState,
  updateProjectStatusState,
  updateProjectTagsState,
  updateProjectTeamState,
  updateWorkspaceBrandingState,
  updateWorkspaceDetailsState,
  type PrototypeOnboardingProgress,
  type PrototypeState,
  type ScopedClient,
  type ScopedProject,
  type StudioBriefTemplate,
} from "@/data/prototype-state";
import type { StudioBranding, StudioDetails } from "@/data/studio-settings";
import { StudioWork, type WorkRow } from "@/data/studio-work";
import type { TestSdkClient } from "@/backend/test-session";
import { studioConnectionReady, type TestConnectionConfig } from "@/backend/connected-test-workflow";
import { withTestRequestDeadline } from "@/backend/test-request-deadline";
import { createGoogleStudioClient, hasStoredStudioSession, signOutStudioClient, studioBrowserSessionKey } from "@/backend/google-studio-sign-in";
import { requestStudioOnboarding, requestMemberWorkSetup, StudioOnboardingAccessDenied } from "@/backend/first-studio-client";
import { studioPrototypeDraft } from "@/backend/studio-onboarding";
import { studioDashboardPath, studioWorkspaceId, studioWorkspaceParameter } from "@/components/navigation/studio-workspace-shortcut";
import { shadeFolderPreviewEnabled } from "@/data/shade-folder-templates";

type CreateProjectInput = {
  intakeKey?:string;
  clientId: string;
  name: string;
  fields?: BriefFields;
  configuration?: StudioBriefConfiguration;
};

type PrototypeStateContextValue = {
  state: PrototypeState;
  hasHydrated: boolean;
  checkingStudioSession: boolean;
  productionStudioRole: "studio-admin" | "studio-staff" | null;
  studioPreviewAccess: "mock" | "needs-entry" | "ready";
  openOnboardedStudio: (studioId: string, draft: StudioReviewDraft, firstClient: { id: string; name: string } | null, client?: TestSdkClient) => void;
  withReferenceClient: <T>(run: (client: TestSdkClient) => Promise<T>) => Promise<T>;
  referenceCommand: (studio: string | null, action: string, data?: Record<string, unknown>) => Promise<unknown>;
  getOnboardedBearer: () => Promise<string | null>;
  signOutOnboardedStudio: () => Promise<boolean>;
  commitStudioSetup: (draft: StudioReviewDraft) => void;
  createClient: (input: NewClientInput) => ScopedClient;
  createProject: (input: CreateProjectInput) => ScopedProject | null;
  createClientVideo: (input: { clientId: string; userId: string; name: string; fields?: BriefFields }) => ScopedProject | null;
  inviteClientTeammate: (input: { clientId: string; name: string; email: string; role?: "Client Admin" | "Client Member" }) => void;
  inviteClient: (input: { clientId: string; projectId: string; name: string; email: string; role?: "Client Admin" | "Client Member"; sendBrief?: boolean }) => ClientContact | undefined;
  setClientMemberProjects: (input: { clientId: string; memberId: string; projectIds: string[]; role?: "Client Admin" | "Client Member" }) => void;
  markClientPreviewed: () => void;
  completeOnboarding: () => void;
  updateOnboardingProgress: (update: Partial<PrototypeOnboardingProgress>) => void;
  updateOnboardingOwner: (name: string, email: string) => void;
  updateProjectBrief: (projectId: string, fields: BriefFields) => void;
  updateProjectStatus: (projectId: string, status: ScopedProject["status"]) => void;
  updateProjectTags: (projectId: string, tags: string[]) => void;
  updateClientVideoTag: (clientId: string, projectId: string, tag: string, colour?: TagClass, remove?: boolean) => void;
  updateProjectTeam: (projectId: string, team: RoleSlot[]) => void;
  updateStudioTemplate: (update: Pick<StudioBriefTemplate, "configuration" | "videoTypeIds" | "customVideoTypes" | "customVideoType">) => void;
  updateWorkspaceBranding: (branding: StudioBranding) => void;
  updateWorkspaceDetails: (details: StudioDetails) => void;
  replaceWorkspaceClients: (clients: Client[]) => void;
};

const PrototypeStateContext = createContext<PrototypeStateContextValue | null>(null);

export function PrototypeStateProvider({ children, previewSessionConfig }: {
  children: ReactNode;
  previewSessionConfig?: TestConnectionConfig;
}) {
  const { activeScenario, hasLoadedScenario } = usePrototypeScenario();
  const pathname = usePathname();
  const production = previewSessionConfig?.deploymentMode === "production";
  const [state, setState] = useState<PrototypeState>(() => production || pathname === "/studio-onboard"
    ? createOnboardingEmptyFixture()
    : createPopulatedStudioFixture());
  const [hasHydrated, setHasHydrated] = useState(false);
  const [productionStudioRole, setProductionStudioRole] = useState<"studio-admin" | "studio-staff" | null>(null);
  const [studioPreviewAccess, setStudioPreviewAccess] = useState<PrototypeStateContextValue["studioPreviewAccess"]>("mock");
  const [checkingPreviewSession, setCheckingPreviewSession] = useState(
    Boolean(previewSessionConfig && pathname !== "/studio-onboard"),
  );
  const stateRef = useRef(state);
  const fixtureKeyRef = useRef<string | null>(null);
  const onboardedScenarioRef = useRef<{ id: string | null } | null>(null);
  const onboardedClientRef = useRef<TestSdkClient | null>(null);
  const workRef = useRef<StudioWork | null>(null);
  const sharedState = useRef<PrototypeState | null>(null);
  const [workError, setWorkError] = useState("");
  const [loadingWork, setLoadingWork] = useState(false);
  const releaseOnboardedClient = useCallback(() => {
    workRef.current?.close();
    workRef.current = null;
    sharedState.current = null;
    const client = onboardedClientRef.current;
    onboardedClientRef.current = null;
    if (client) void client.auth.dispose();
  }, []);
  useEffect(() => releaseOnboardedClient, [releaseOnboardedClient]);
  useEffect(() => {
    if (pathname === "/studio-onboard") releaseOnboardedClient();
  }, [pathname, releaseOnboardedClient]);
  useEffect(() => {
    if (!previewSessionConfig || !studioConnectionReady(previewSessionConfig, location.origin)) return;
    function syncAccount(event: StorageEvent) {
      if (event.storageArea !== localStorage || (event.key !== null && event.key !== studioBrowserSessionKey)) return;
      // A token refresh keeps the same account. Re-enter only for an account change or sign-out.
      const previousUser = event.oldValue && JSON.parse(event.oldValue).user?.id;
      const nextUser = event.newValue && JSON.parse(event.newValue).user?.id;
      if (event.key === null || previousUser !== nextUser) window.location.replace("/studio-onboard");
    }
    window.addEventListener("storage", syncAccount);
    return () => window.removeEventListener("storage", syncAccount);
  }, [previewSessionConfig]);
  const lastPersistedStateRef = useRef<PrototypeState | null>(null);
  const persistState = useCallback((nextState: PrototypeState) => {
    if (onboardedScenarioRef.current) {
      if (nextState === stateRef.current && workRef.current?.ready && sharedState.current) {
        workRef.current.updateState(sharedState.current, nextState);
        sharedState.current = nextState;
      }
      return;
    }
    const fixtureKey = fixtureKeyRef.current;
    if (!fixtureKey || !fixtureKey.endsWith(`:${nextState.fixtureKind}`)) return;
    // A committed update is already saved before its persistence effect runs.
    if (lastPersistedStateRef.current === nextState) return;
    window.localStorage.setItem(prototypeStateStorageKey, JSON.stringify(nextState));
    lastPersistedStateRef.current = nextState;
  }, []);
  const commitState = useCallback((update: (current: PrototypeState) => PrototypeState) => {
    const nextState = update(stateRef.current);
    stateRef.current = nextState;
    persistState(nextState);
    setState(nextState);
    return nextState;
  }, [persistState]);

  useEffect(() => {
    if (!hasLoadedScenario || checkingPreviewSession) return;
    if (onboardedScenarioRef.current) {
      if (onboardedScenarioRef.current.id === (activeScenario?.id ?? null)) return;
      onboardedScenarioRef.current = null;
      fixtureKeyRef.current = null;
      releaseOnboardedClient();
    }
    if (production) {
      setHasHydrated(true);
      return;
    }
    const storedState = readStoredState();
    const fixtureKind = activeScenario?.id === "studio-owner-new"
      || (!activeScenario && (pathname === "/studio-onboard" || storedState?.fixtureKind === "onboarding-empty"))
      ? "onboarding-empty"
      : "populated-studio";
    const fixtureKey = `${activeScenario?.id ?? "default"}:${fixtureKind}`;
    if (fixtureKeyRef.current === fixtureKey) return;
    fixtureKeyRef.current = fixtureKey;
    const stored = storedState?.fixtureKind === fixtureKind ? storedState : null;
    let nextState = stored ?? (fixtureKind === "onboarding-empty"
      ? createOnboardingEmptyFixture()
      : createPopulatedStudioFixture());
    if (activeScenario?.clientId) nextState = setFixtureClientSession(nextState, activeScenario.clientId);
    stateRef.current = nextState;
    setState(nextState);
    setHasHydrated(true);
  }, [activeScenario, checkingPreviewSession, hasLoadedScenario, pathname, production, releaseOnboardedClient]);

  useEffect(() => {
    if (!hasLoadedScenario || checkingPreviewSession) return;
    persistState(state);
  }, [activeScenario, checkingPreviewSession, hasLoadedScenario, persistState, state]);

  const commitStudioSetup = useCallback((draft: StudioReviewDraft) => {
    commitState((current) => commitStudioSetupState(current, draft));
  }, [commitState]);

  const openOnboardedStudio = useCallback((studioId: string, draft: StudioReviewDraft, firstClient: { id: string; name: string } | null, client?: TestSdkClient) => {
    if (client && onboardedClientRef.current !== client) {
      releaseOnboardedClient();
      onboardedClientRef.current = client;
    }
    onboardedScenarioRef.current = { id: activeScenario?.id ?? null };
    commitState(current => {
      let next = current;
      if (current.session.activeWorkspaceId !== studioId) {
        const empty = createOnboardingEmptyFixture();
        next = {
          ...empty,
          session: { ...empty.session, activeWorkspaceId: studioId },
          workspaces: empty.workspaces.map(workspace => ({ ...workspace, id: studioId })),
          users: empty.users.map(user => ({ ...user, workspaceId: studioId })),
        };
      }
      if (!next.studioBriefTemplates.some(template => template.workspaceId === studioId)) {
        next = commitStudioSetupState(next, draft);
      }
      if (firstClient && !next.clients.some(client => client.id === firstClient.id)) {
        next = addClientToPrototypeState(next, { name: firstClient.name, previewShadeFolders: shadeFolderPreviewEnabled }, firstClient.id).state;
      }
      return completeOnboardingState(next);
    });
    if (client && workRef.current?.studio !== studioId) {
      const seed = stateRef.current.clients.find(c => c.id === firstClient?.id);
      setLoadingWork(true);
      setWorkError("");
      const identity = client.auth.getSession().then(result => result.data.session?.user);
      const work: StudioWork = new StudioWork(studioId, async changes => {
        const actor = await identity;
        if (!actor || workRef.current !== work) throw new Error("Sign in again to open this Studio.");
        if (production) {
          const role = await readConnectedStudioRole(client, studioId, actor.id);
          if (workRef.current !== work) throw new Error("The Studio session changed.");
          if (!role) {
            window.location.replace("/studio-onboard");
            throw new Error("Sign in again to open this Studio.");
          }
          setProductionStudioRole(role);
        }
        if (!work.ready) {
          const base = stateRef.current;
          const user = {id:actor.id, name:String(actor.user_metadata?.full_name || actor.email?.split("@")[0] || "Studio teammate"),
            email:actor.email ?? "",role:"Studio Staff" as const, workspaceId:studioId,clientId:null};
          stateRef.current = {...base, session:{...base.session,activeUserId:actor.id}, users:[...base.users.filter(u => u.role !== "Studio Staff"),user]};
        }
        const result = await withTestRequestDeadline(signal => client.schema("brisk_test_api")
          .rpc("studio_work_sync", {p_studio:studioId, p_ops:changes}).retry(false).abortSignal(signal));
        if (result.error || !Array.isArray(result.data)) {
          if (result.error?.code === "42501" || result.status === 401) {
            if (workRef.current === work) {
              work.close();
              window.location.replace("/studio-onboard");
            }
            throw new Error("Sign in again to open this Studio.");
          }
          if (result.error?.code === "40001" || result.error?.code === "23505")
            throw new Error("A teammate saved a different version. Reload to see their changes and reapply yours.");
          throw new Error("Brisk could not sync this Studio. Check your connection and Studio access.");
        }
        return result.data as WorkRow[];
      }, changed => {
        if (workRef.current !== work) return;
        if (changed) {
          if (seed && !sharedState.current && !work.rows("client").some(c => c.id === seed.id)) work.set("client", seed.id, seed);
          const next = {...stateRef.current, clients:work.rows("client"), projects:work.rows("project"), projectBriefSnapshots:work.rows("brief")};
          sharedState.current = next;
          stateRef.current = next;
          setState(next);
        }
        setLoadingWork(false);
        setStudioPreviewAccess("ready");
      }, setWorkError);
      workRef.current = work;
      void work.sync().catch(() => {});
    }
    setHasHydrated(true);
  }, [activeScenario?.id, commitState, production, releaseOnboardedClient]);

  useEffect(() => {
    if (!checkingPreviewSession || !hasLoadedScenario) return;
    if (pathname === "/studio-onboard" || !previewSessionConfig || !studioConnectionReady(previewSessionConfig, location.origin)) {
      setCheckingPreviewSession(false);
      return;
    }
    setStudioPreviewAccess("needs-entry");
    if (!hasStoredStudioSession(sessionStorage, localStorage)) {
      setCheckingPreviewSession(false);
      return;
    }
    const client = createGoogleStudioClient(previewSessionConfig, location.origin, sessionStorage, localStorage, true);
    if (!client) {
      setCheckingPreviewSession(false);
      return;
    }
    let cancelled = false;
    const target = pathname === studioDashboardPath
      ? new URLSearchParams(location.search).get(studioWorkspaceParameter) : null;
    const requested = target === null ? null : studioWorkspaceId(target);
    const setupPromise = target === null
      ? requestStudioOnboarding(client).catch(error => {
        if (!(error instanceof StudioOnboardingAccessDenied)) throw error;
        return null;
      }).then(result => result ?? requestMemberWorkSetup(client))
      : requested ? requestMemberWorkSetup(client, requested) : Promise.resolve(null);

    void setupPromise.then(setup => {
      if (cancelled || !setup?.finished || !setup.profile || (requested && requested !== setup.studio.studioId)) return;
      openOnboardedStudio(setup.studio.studioId, studioPrototypeDraft(setup, setup.profile), setup.firstClient, client);
    }).catch(() => {
      // Keep a saved session available for retry after a temporary read failure.
    }).finally(() => {
      if (onboardedClientRef.current !== client) void client.auth.dispose();
      if (!cancelled) setCheckingPreviewSession(false);
    });
    return () => { cancelled = true; };
  }, [checkingPreviewSession, hasLoadedScenario, openOnboardedStudio, pathname, previewSessionConfig]);

  useEffect(() => {
    const sync = () => { if (document.visibilityState !== "hidden") void workRef.current?.sync().catch(() => {}); };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (workRef.current?.hasPendingWrites) event.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    const timer = window.setInterval(sync, 15000);
    window.addEventListener("focus", sync);
    window.addEventListener("online", sync);
    return () => { window.removeEventListener("beforeunload",beforeUnload); clearInterval(timer); window.removeEventListener("focus",sync); window.removeEventListener("online",sync); };
  }, []);
  const withReferenceClient = useCallback(async <T,>(run: (client: TestSdkClient) => Promise<T>) => {
    const retained = onboardedClientRef.current;
    const client = retained ?? (previewSessionConfig && hasStoredStudioSession(sessionStorage, localStorage)
      ? createGoogleStudioClient(previewSessionConfig, location.origin, sessionStorage, localStorage, true) : null);
    if (!client) throw new Error("Sign in with a Studio Admin or Staff account to open shared references.");
    try { return await run(client); }
    finally { if (!retained) await client.auth.dispose(); }
  }, [previewSessionConfig]);

  const referenceCommand = useCallback((studio: string | null, action: string, data: Record<string, unknown> = {}) =>
    withReferenceClient(async client => {
      const result = await withTestRequestDeadline(signal => client.schema("brisk_test_api")
        .rpc("reference_library", { p_studio: studio, p_action: action, p_data: data }).retry(false).abortSignal(signal));
      if (result.error) {
        if (result.error.code === "40001") throw new Error("A teammate changed this reference. Close the editor and refresh before saving.");
        if (result.error.code === "23505") throw new Error("This link is already in the Studio library.");
        if (result.error.code === "42501") throw new Error("Studio Admin or Staff access is required.");
        throw new Error("Shared references are unavailable. Try again after refreshing.");
      }
      return result.data;
    }), [withReferenceClient]);

  const getOnboardedBearer = useCallback(async () => {
    const client = onboardedClientRef.current;
    if (!client) return null;
    const { data, error } = await client.auth.getSession();
    return client === onboardedClientRef.current && !error ? data.session?.access_token ?? null : null;
  }, []);
  const signOutOnboardedStudio = useCallback(async () => {
    const client = onboardedClientRef.current ?? (previewSessionConfig && hasStoredStudioSession(sessionStorage, localStorage)
      ? createGoogleStudioClient(previewSessionConfig, location.origin, sessionStorage, localStorage, true) : null);
    if (!client) return false;
    onboardedClientRef.current = null;
    workRef.current?.close();
    workRef.current = null;
    sharedState.current = null;
    setWorkError("");
    setLoadingWork(false);
    await signOutStudioClient(client, previewSessionConfig ? localStorage : undefined).catch(() => {});
    setStudioPreviewAccess("needs-entry");
    onboardedScenarioRef.current = null;
    fixtureKeyRef.current = null;
    return true;
  }, [previewSessionConfig]);

  const createClient = useCallback((input: NewClientInput) => {
    const result = addClientToPrototypeState(stateRef.current, { ...input, previewShadeFolders: shadeFolderPreviewEnabled });
    stateRef.current = result.state;
    persistState(result.state);
    setState(result.state);
    return result.client;
  }, [persistState]);

  const createProject = useCallback((input: CreateProjectInput) => {
    const result = createProjectFromStudioTemplateState(stateRef.current, { ...input, previewShadeFolders: shadeFolderPreviewEnabled });
    if (!result) return null;
    stateRef.current = result.state;
    persistState(result.state);
    setState(result.state);
    return result.project;
  }, [persistState]);

  const createClientVideo = useCallback((input: { clientId: string; userId: string; name: string; fields?: BriefFields }) => {
    const result = createClientVideoState(stateRef.current, input);
    if (!result) return null;
    stateRef.current = result.state;
    persistState(result.state);
    setState(result.state);
    return result.project;
  }, [persistState]);

  const inviteClient = useCallback((input: { clientId: string; projectId: string; name: string; email: string; role?: "Client Admin" | "Client Member"; sendBrief?: boolean }) => {
    const next = commitState((current) => inviteClientToProjectState(current, input));
    const client = next.clients.find((candidate) => candidate.workspaceId === next.session.activeWorkspaceId && candidate.id === input.clientId);
    return client?.contacts.find((contact) => contact.email.toLowerCase() === input.email.trim().toLowerCase()
      && contact.projectIds.includes(input.projectId));
  }, [commitState]);

  const inviteClientTeammate = useCallback((input: { clientId: string; name: string; email: string; role?: "Client Admin" | "Client Member" }) => {
    commitState((current) => inviteClientTeammateState(current, input));
  }, [commitState]);

  const setClientMemberProjects = useCallback((input: { clientId: string; memberId: string; projectIds: string[]; role?: "Client Admin" | "Client Member" }) => {
    commitState((current) => {
      const workspaceId = current.session.activeWorkspaceId;
      const client = current.clients.find((candidate) => candidate.id === input.clientId && candidate.workspaceId === workspaceId);
      const member = client?.contacts.find((contact) => contact.id === input.memberId);
      if (!client || !member) return current;
      const projectIds = [...new Set(input.projectIds)].filter((projectId) => current.projects.some((project) => (
        project.id === projectId && project.clientId === client.id && project.workspaceId === workspaceId
      )));
      const invitation = current.invitations.find((candidate) => candidate.clientId === client.id
        && candidate.userId === member.id && candidate.workspaceId === workspaceId);
      return {
        ...current,
        clients: current.clients.map((candidate) => candidate.id === client.id && candidate.workspaceId === workspaceId ? {
          ...candidate,
          contacts: candidate.contacts.map((contact) => contact.id === member.id ? {
            ...contact,
            projectIds,
            membershipRole: input.role ?? contact.membershipRole,
          } : contact),
        } : candidate),
        users: current.users.some((user) => user.id === member.id && user.workspaceId === workspaceId)
          ? current.users
          : [...current.users, { id: member.id, name: member.name, email: member.email, role: "Client" as const, workspaceId, clientId: client.id }],
        projects: current.projects.map((project) => project.clientId === client.id && project.workspaceId === workspaceId ? {
          ...project,
          clientMemberIds: projectIds.includes(project.id)
            ? [...new Set([...project.clientMemberIds, member.id])]
            : project.clientMemberIds.filter((id) => id !== member.id),
        } : project),
        invitations: invitation
          ? current.invitations.map((candidate) => candidate.id === invitation.id ? { ...candidate, projectIds } : candidate)
          : [...current.invitations, {
            id: `invitation-${member.id}`,
            workspaceId,
            clientId: client.id,
            projectIds,
            userId: member.id,
            email: member.email,
            status: "Pending" as const,
            sentAt: new Date().toISOString(),
          }],
      };
    });
  }, [commitState]);

  const replaceWorkspaceClients = useCallback((clients: Client[]) => {
    commitState((current) => {
      const workspaceId = current.session.activeWorkspaceId;
      return {
        ...current,
        clients: [
          ...current.clients.filter((client) => client.workspaceId !== workspaceId),
          ...clients.map((client) => ({ ...client, workspaceId })),
        ],
      };
    });
  }, [commitState]);

  const value = useMemo<PrototypeStateContextValue>(() => ({
    state,
    hasHydrated,
    checkingStudioSession: checkingPreviewSession,
    productionStudioRole,
    studioPreviewAccess,
    openOnboardedStudio,
    withReferenceClient,
    referenceCommand,
    getOnboardedBearer,
    signOutOnboardedStudio,
    commitStudioSetup,
    createClient,
    createProject,
    createClientVideo,
    inviteClientTeammate,
    inviteClient,
    setClientMemberProjects,
    markClientPreviewed: () => commitState(markClientPreviewedState),
    completeOnboarding: () => commitState(completeOnboardingState),
    updateOnboardingProgress: (update) => commitState((current) => updateOnboardingProgressState(current, update)),
    updateOnboardingOwner: (name, email) => commitState((current) => updateOnboardingOwnerState(current, name, email)),
    updateProjectBrief: (projectId, fields) => commitState((current) => updateProjectBriefState(current, projectId, fields)),
    updateProjectStatus: (projectId, status) => commitState((current) => updateProjectStatusState(current, projectId, status)),
    updateProjectTags: (projectId, tags) => commitState((current) => updateProjectTagsState(current, projectId, tags)),
    updateClientVideoTag: (clientId, projectId, tag, colour, remove = false) => commitState((current) => {
      const workspaceId = current.session.activeWorkspaceId;
      const name = tag.trim();
      if (!name || !current.projects.some((project) => project.id === projectId
        && project.clientId === clientId && project.workspaceId === workspaceId)) return current;
      const collections = current.clientVideoTags ?? [];
      const existing = collections.find((item) => item.workspaceId === workspaceId && item.clientId === clientId)
        ?? { workspaceId, clientId, colours: {}, projectTags: {} };
      const currentTags = existing.projectTags[projectId] ?? [];
      const tags = remove ? currentTags.filter((value) => value !== name) : [...new Set([...currentTags, name])];
      const updated = { ...existing,
        colours: { ...existing.colours, ...(!remove ? { [name]: colour ?? existing.colours[name] ?? "critical" as TagClass } : {}) },
        projectTags: { ...existing.projectTags, [projectId]: tags },
      };
      return { ...current, clientVideoTags: [...collections.filter((item) => item.workspaceId !== workspaceId
        || item.clientId !== clientId), updated] };
    }),
    updateProjectTeam: (projectId, team) => commitState((current) => updateProjectTeamState(current, projectId, team)),
    updateStudioTemplate: (update) => commitState((current) => updateStudioBriefTemplateState(current, update)),
    updateWorkspaceBranding: (branding) => commitState((current) => updateWorkspaceBrandingState(current, branding)),
    updateWorkspaceDetails: (details) => commitState((current) => updateWorkspaceDetailsState(current, details)),
    replaceWorkspaceClients,
  }), [withReferenceClient, referenceCommand, checkingPreviewSession, commitState, commitStudioSetup, createClient, createClientVideo, createProject, getOnboardedBearer, hasHydrated, inviteClient, inviteClientTeammate, openOnboardedStudio, productionStudioRole, replaceWorkspaceClients, setClientMemberProjects, signOutOnboardedStudio, state, studioPreviewAccess]);

  return <PrototypeStateContext.Provider value={value}>
    {workError && <div role="alert">{workError} {workError.includes("Reload") ? <button type="button" onClick={() => window.location.reload()}>Reload</button> : <button type="button" onClick={() => void workRef.current?.sync().catch(() => {})}>Retry sync</button>}</div>}
    {loadingWork ? <p role="status">Loading shared Studio work…</p> : children}</PrototypeStateContext.Provider>;
}

export function usePrototypeState() {
  const context = useContext(PrototypeStateContext);
  if (!context) throw new Error("usePrototypeState must be used within PrototypeStateProvider");
  return context;
}

export function useProductionStudioRole() {
  return useContext(PrototypeStateContext)?.productionStudioRole ?? null;
}

async function readConnectedStudioRole(client: TestSdkClient, studioId: string, userId: string) {
  const { data, error } = await withTestRequestDeadline(signal => client.schema("brisk_test_api")
    .rpc("read_session_access", {}).retry(false).abortSignal(signal));
  if (error?.code === "42501") return null;
  if (error) throw new Error("Studio access could not be verified. Try syncing again.");
  const memberships: unknown = data?.studio_memberships;
  if (data?.user_id !== userId || !Array.isArray(memberships)) return null;
  const accessLevel = memberships.find(member => member?.studio_id === studioId)?.access_level;
  if (accessLevel === "studio_admin") return "studio-admin";
  if (accessLevel === "studio_staff") return "studio-staff";
  return null;
}

function readStoredState(): PrototypeState | null {
  const stored = window.localStorage.getItem(prototypeStateStorageKey);
  if (!stored) return null;
  try {
    const state = clonePrototypeState(JSON.parse(stored) as PrototypeState);
    const loomShooter = state.projects.find((project) => project.id === "loom-launch-film")?.team.find((slot) => slot.role === "shooter");
    const jordanInvitation = loomShooter?.invitations.find((invitation) => invitation.id === "loom-launch-film-shooter-jl-pending");
    if (jordanInvitation && (jordanInvitation.status === "invited" || jordanInvitation.status === "seen") && jordanInvitation.rateSnapshot === 95) {
      jordanInvitation.rateSnapshot = 122.5;
    }
    state.workspaces = state.workspaces.map((workspace) => ({
      ...workspace,
      website: workspace.website ?? "",
      brandColours: getStudioBrandColours(workspace),
    }));
    const fixtureDefaults = state.fixtureKind === "onboarding-empty"
      ? createOnboardingEmptyFixture()
      : createPopulatedStudioFixture();
    const storedOnboarding = state.onboarding as Partial<PrototypeOnboardingProgress>;
    const workspace = state.workspaces.find((candidate) => candidate.id === state.session.activeWorkspaceId);
    const template = state.studioBriefTemplates.find((candidate) => candidate.workspaceId === state.session.activeWorkspaceId);
    const reconstructedReviewDraft: StudioReviewDraft | null = workspace && template ? {
      view: "studio-setup",
      studioName: workspace.name,
      studioWebsite: workspace.website ?? "",
      logoPreviewUrl: workspace.logoPreviewUrl,
      logoOptions: [],
      brandAccentId: workspace.brandAccentId,
      brandColours: getStudioBrandColours(workspace),
      studioType: workspace.studioType,
      studioDescription: workspace.description,
      videoTypeIds: [...template.videoTypeIds],
      customVideoTypes: template.customVideoTypes?.map((videoType) => ({ ...videoType })) ?? [],
      customVideoType: template.customVideoType ?? null,
      briefConfiguration: cloneStudioBriefConfiguration(template.configuration),
    } : null;
    const shouldResumeFirstProject = storedOnboarding.studioSetupCommitted
      || ["first-client", "first-project", "client-preview", "invite-client"].includes(storedOnboarding.step ?? "");

    return {
      ...state,
      onboarding: {
        ...fixtureDefaults.onboarding,
        ...storedOnboarding,
        view: storedOnboarding.view ?? (shouldResumeFirstProject ? "first-project" : "sign-in"),
        reviewDraft: storedOnboarding.reviewDraft ?? reconstructedReviewDraft,
      },
    };
  } catch {
    window.localStorage.removeItem(prototypeStateStorageKey);
    return null;
  }
}
