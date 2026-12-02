"use client";

import { useGlobalSearch, useSearchSource } from "@/components/search/SearchContext";

import { Button } from "../../../Brisk DS/src/app/components/Button";
import { IconButton } from "../../../Brisk DS/src/app/components/IconButton";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useBriskAi } from "@/components/ai/BriskAiContext";
import { chatDraftMessages, type ChatDraftAction } from "@/components/chat/chat-reply-draft";
import { ChatComposer } from "@/components/chat/ChatComposer";
import type { ComposerSubmission } from "@/components/chat/ChatComposer";
import { ChatCallLauncher } from "@/components/chat/ChatCallLauncher";
import { ChatCallsView } from "@/components/chat/ChatCallsView";
import { ChatGlobalView } from "@/components/chat/ChatGlobalView";
import {
  CustomerSettings,
  ProjectMemberSettings,
  ShortcutSheet,
} from "@/components/chat/ChatOverlays";
import { ChatProjectList } from "@/components/chat/ChatProjectList";
import { ProjectConnectorSettings } from "@/components/chat/ProjectConnectorSettings";
import { ChatRail } from "@/components/chat/ChatRail";
import type {
  ChatCustomerFilter,
  ChatRailReadTarget,
  ChatRailView,
} from "@/components/chat/ChatRail";
import { ChatMessageList } from "@/components/chat/ChatMessageList";
import { ChatThreadPane } from "@/components/chat/ChatThreadPane";
import { ChatUnreadControl } from "@/components/chat/ChatUnreadControl";
import { getConversationUnreadCount, getGlobalUnreadCounts, getGlobalViewMessages, getProjectUnreadCount } from "@/components/chat/chat-unread";
import { CommentAvatar } from "@/components/comments/CommentPrimitives";
import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { usePrototypeViewer } from "@/components/prototype-state/usePrototypeViewer";
import { canViewProject } from "@/data/prototype-access";
import { createChatProjectForRecord, getChatUsers, getScopedChatClient, getScopedChatProject } from "@/data/chat-access";
import { useStudioSettings } from "@/components/settings/StudioSettingsContext";
import { DsIcon } from "@/components/video-review/DsIcon";
import { getProjectStageHref } from "@/data/project-fixtures";
import type {
  ChatAttachment,
  ChatChannel,
  ChatMessage,
  ChatProject,
  ChatSource,
} from "@/components/chat/types";
import type { ReactionEmoji } from "@/components/video-review/types";
import {
  chatMessages as initialMessages,
  chatClients,
  directMessages as initialDirectMessages,
  chatProjects as initialProjects,
  chatWorkspace,
  directConversations,
  groupConversations as initialGroupConversations,
  groupMessages,
  recentCalls,
} from "@/data/chat";
import { appendMessageOnce, resolveOutboundSource } from "@/components/chat/chat-utils";
import { workFor, workChatEvent } from "@/data/studio-work";
import { privateChatKey, withSharedProjectMessages, syncProjectMessage, isStoredChatState, mergeChatState, storedProjectChatMessageEvent, type StoredChatState } from "@/components/chat/chat-persistence";
import { usePrototypeScenario } from "@/components/prototype-scenarios/PrototypeScenarioContext";
import { useProjectTiming } from "@/components/project-timing/ProjectTimingContext";

type ChatPageProps = {
  initialProjectId?: string | null;
  initialMessageId?: string;
  embedded?: boolean;
  clientName?: string;
  onNavigate?: () => void;
};

export function ChatPage({ initialProjectId, initialMessageId, embedded = false, clientName, onNavigate }: ChatPageProps) {
  const { selectedRole } = usePrototypeRole();
  const viewer = usePrototypeViewer();
  const { state: prototypeState, hasHydrated: hasHydratedPrototypeState, studioPreviewAccess, productionStudioRole, getOnboardedBearer } = usePrototypeState();
  const { chatDraftRequest, consumeChatDraft } = useBriskAi();
  const chatUsers = useMemo(() => getChatUsers(prototypeState), [prototypeState]);
  const work = workFor(prototypeState.session.activeWorkspaceId);
  const chatStorageKey = privateChatKey(prototypeState.session.activeWorkspaceId, work ? prototypeState.session.activeUserId : undefined);
  const { studio } = useStudioSettings();
  const { activeScenario } = usePrototypeScenario();
  const searchParams = useSearchParams();
  const { messages: timingMessages, markChannelRead: markTimingChannelRead, hasHydrated: hasHydratedTiming } = useProjectTiming();
  const isEmptyPreview = searchParams.get("preview") === "empty" || (activeScenario?.state === "new" && prototypeState.projects.length === 0);
  const [clients, setClients] = useState(chatClients);
  const [projects, setProjects] = useState(initialProjects);
  const [storedMessages, setMessages] = useState([...initialMessages, ...initialDirectMessages, ...groupMessages]);
  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ workspaceId: string; message: ChatMessage }>).detail;
      if (detail?.workspaceId !== prototypeState.session.activeWorkspaceId) return;
      setMessages((current) => appendMessageOnce(current, detail.message));
    };
    window.addEventListener(storedProjectChatMessageEvent, receive);
    return () => window.removeEventListener(storedProjectChatMessageEvent, receive);
  }, [prototypeState.session.activeWorkspaceId]);
  const messages = useMemo(() => {
    const storedIds = new Set(storedMessages.map((message) => message.id));
    return [...storedMessages, ...timingMessages.filter((message) => !storedIds.has(message.id))];
  }, [storedMessages, timingMessages]);
  const [dmConversations, setDmConversations] = useState(directConversations);
  const [groupConversationList, setGroupConversationList] = useState(initialGroupConversations);
  const [loadedChatKey, setLoadedChatKey] = useState<string | null>(null);
  const savedChatRef = useRef<StoredChatState | null>(null);
  const [activeView, setActiveView] = useState<ChatRailView>("projects");
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(() => {
    if (isEmptyPreview) {
      return null;
    }

    if (initialProjectId === null) {
      return null;
    }

    if (initialProjectId) {
      return initialProjectId;
    }

    return initialProjectId === undefined ? "loom-launch-film" : null;
  });
  const [selectedClientName, setSelectedClientName] = useState<string | null>(null);
  const [selectedCompanyChatClientName, setSelectedCompanyChatClientName] = useState<string | null>(null);
  const [selectedDmId, setSelectedDmId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [activeChannel, setActiveChannel] = useState<ChatChannel>("external");
  const [threadParentId, setThreadParentId] = useState<string | null>(null);
  const { isOpen: isSearchOpen } = useGlobalSearch();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isConnectorSettingsOpen, setIsConnectorSettingsOpen] = useState(false);
  const [isCustomerSettingsOpen, setIsCustomerSettingsOpen] = useState(false);
  const studioConnectors = studio.integrations;
  const [isShortcutSheetOpen, setIsShortcutSheetOpen] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingDroppedFiles, setPendingDroppedFiles] = useState<File[]>([]);
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const [customerFilter, setCustomerFilter] = useState<ChatCustomerFilter>("Active");
  const [isNewMessagePickerOpen, setIsNewMessagePickerOpen] = useState(false);
  const openedInitialMessageRef = useRef<string | null>(null);

  useEffect(() => {
    let restored: StoredChatState | null = null;
    try {
      const stored = window.localStorage.getItem(chatStorageKey);
      const parsed: unknown = stored ? JSON.parse(stored) : null;
      if (isStoredChatState(parsed)) {
        restored = parsed;
        setProjects(parsed.projects);
        setMessages(parsed.messages);
        setDmConversations(parsed.dmConversations);
        setGroupConversationList(parsed.groupConversations);
      }
    } catch {
      // Keep the chat fixture if a browser draft cannot be read.
    }
    savedChatRef.current = restored ?? {
      projects: initialProjects,
      messages: [...initialMessages, ...initialDirectMessages, ...groupMessages],
      dmConversations: directConversations,
      groupConversations: initialGroupConversations,
    };
    const refresh = () => {
      const saved = savedChatRef.current;
      if (!work?.ready || !saved) return;
      const messages = withSharedProjectMessages(work, saved.messages);
      savedChatRef.current = { ...saved, messages };
      setMessages(messages);
    };
    refresh();
    window.addEventListener(workChatEvent,refresh);
    setLoadedChatKey(chatStorageKey);
    return () => window.removeEventListener(workChatEvent,refresh);
  }, [chatStorageKey,work]);

  useEffect(() => {
    if (!hasHydratedPrototypeState || loadedChatKey !== chatStorageKey) return;
    const workspaceClients = prototypeState.clients.filter((client) => client.workspaceId === prototypeState.session.activeWorkspaceId);
    setClients((current) => {
      const missing = workspaceClients.filter((client) => !current.some((entry) => entry.name === client.name));
      return missing.length ? [...current, ...missing.map((client) => ({ name: client.name, status: client.status, userIds: [] }))] : current;
    });
    setProjects((current) => {
      const missing = prototypeState.projects.filter((project) => project.workspaceId === prototypeState.session.activeWorkspaceId
        && !current.some((entry) => entry.id === project.id));
      return missing.length ? [...current, ...missing.map((project) => createChatProjectForRecord(project, prototypeState))] : current;
    });
  }, [chatStorageKey, hasHydratedPrototypeState, loadedChatKey, prototypeState]);

  useEffect(() => {
    if (loadedChatKey !== chatStorageKey || isEmptyPreview) return;
    const current: StoredChatState = { projects, messages: storedMessages, dmConversations, groupConversations: groupConversationList };
    const base = savedChatRef.current;
    if (!base || JSON.stringify(current) === JSON.stringify(base)) return;
    try {
      const stored = window.localStorage.getItem(chatStorageKey);
      const parsed: unknown = stored ? JSON.parse(stored) : null;
      const latest = isStoredChatState(parsed) ? parsed : base;
      const local = mergeChatState(base, current, latest);
      if (work) {
        const previous = new Map(base.messages.map(m => [m.id,m]));
        const privateThreads = new Set([...current.dmConversations,...current.groupConversations].map(c => c.id));
        for (const message of current.messages) {
          if (!privateThreads.has(message.projectId) && work.hasProject(message.projectId) && previous.get(message.id) !== message)
            syncProjectMessage(work,message);
        }
      }
      const merged = work ? {...local, messages:withSharedProjectMessages(work,current.messages)} : local;
      const browserCopy = work ? {...merged,messages:merged.messages.filter(m => !work.hasProject(m.projectId))} : merged;
      window.localStorage.setItem(chatStorageKey, JSON.stringify(browserCopy));
      savedChatRef.current = merged;
      if (JSON.stringify(current) !== JSON.stringify(merged)) {
        setProjects(merged.projects);
        setMessages(merged.messages);
        setDmConversations(merged.dmConversations);
        setGroupConversationList(merged.groupConversations);
      }
    } catch {
      setToast("This browser could not save Chat changes.");
    }
  }, [chatStorageKey, dmConversations, groupConversationList, isEmptyPreview, loadedChatKey, storedMessages, projects, work]);

  const effectiveCurrentUserId = viewer?.chatUserId ?? chatWorkspace.currentUserId;
  const isCustomer = selectedRole === "Customer";
  const isStudioStaff = selectedRole === "Studio Staff";
  const accessibleProjects = useMemo(() => {
    if (isEmptyPreview) return [];

    const roleProjects = projects.flatMap((project) => {
      const scoped = prototypeState.projects.find((candidate) => candidate.id === project.id);
      if (!scoped || !canViewProject(viewer, scoped, prototypeState)) return [];
      const chatProject = getScopedChatProject(project, prototypeState);
      return chatProject ? [{ ...chatProject,
        externalUnread: getProjectUnreadCount(messages, project.id, effectiveCurrentUserId, "external"),
        internalUnread: getProjectUnreadCount(messages, project.id, effectiveCurrentUserId, "internal"),
      }] : [];
    });

    return clientName
      ? roleProjects.filter((project) => project.clientName === clientName)
      : roleProjects;
  }, [clientName, effectiveCurrentUserId, isEmptyPreview, messages, projects, prototypeState, viewer]);

  useEffect(() => {
    const targetKey = `${effectiveCurrentUserId}:${initialMessageId}`;
    if (!initialMessageId || openedInitialMessageRef.current === targetKey
      || !hasHydratedTiming || !hasHydratedPrototypeState || loadedChatKey !== chatStorageKey) return;

    const targetMessage = messages.find((message) => message.id === initialMessageId);
    const targetDm = targetMessage ? dmConversations.find((conversation) => conversation.id === targetMessage.projectId && conversation.memberIds.includes(effectiveCurrentUserId)) : null;
    const targetGroup = targetMessage ? groupConversationList.find((conversation) => conversation.id === targetMessage.projectId && conversation.memberIds.includes(effectiveCurrentUserId)) : null;
    const canOpenProject = targetMessage
      ? accessibleProjects.some((project) => project.id === targetMessage.projectId) || Boolean(targetDm || targetGroup)
      : false;
    const canOpenChannel = targetMessage
      ? Boolean(targetDm || targetGroup) || selectedRole !== "Customer" || targetMessage.channel === "external"
      : false;

    openedInitialMessageRef.current = targetKey;
    if (!targetMessage || !canOpenProject || !canOpenChannel) return;

    setActiveView(targetDm ? "dms" : targetGroup ? "groups" : "projects");
    if (targetDm) setSelectedDmId(targetDm.id);
    if (targetGroup) setSelectedGroupId(targetGroup.id);
    setSelectedProjectId(targetDm || targetGroup ? null : targetMessage.projectId);
    setSelectedClientName(null);
    setSelectedCompanyChatClientName(null);
    setActiveChannel(targetMessage.channel);
    setThreadParentId(targetMessage.threadId);
    setHighlightedMessageId(targetMessage.id);

    const highlightTimeout = window.setTimeout(() => setHighlightedMessageId(null), 2000);
    return () => window.clearTimeout(highlightTimeout);
  }, [accessibleProjects, chatStorageKey, effectiveCurrentUserId, hasHydratedPrototypeState,
    hasHydratedTiming, initialMessageId, loadedChatKey, messages, selectedRole, dmConversations, groupConversationList]);
  const accessibleClients = clients.map((client) => getScopedChatClient(client, prototypeState)).filter((client) =>
    (!clientName || client.name === clientName)
    && (isStudioStaff || accessibleProjects.some((project) => project.clientName === client.name)));
  const customerStatusByName = useMemo(
    () => new Map(accessibleClients.map((client) => [client.name, client.status])),
    [accessibleClients],
  );
  const customerFilteredProjects = isStudioStaff && customerFilter !== "All"
    ? accessibleProjects.filter(
        (project) => customerStatusByName.get(project.clientName) === customerFilter,
      )
    : accessibleProjects;
  const unreadFilteredProjects = showUnreadOnly
    ? customerFilteredProjects.filter(
        (project) => project.externalUnread + project.internalUnread > 0,
      )
    : customerFilteredProjects;
  const projectListProjects = selectedClientName && isStudioStaff
    ? unreadFilteredProjects.filter((project) => project.clientName === selectedClientName)
    : unreadFilteredProjects;
  const companyUnreadCounts = useMemo<Record<string, number>>(
    () =>
      Object.fromEntries(
        [...new Set(accessibleProjects.map((project) => project.clientName))].map((clientName) => [
          clientName,
          messages.filter(
            (message) =>
              message.projectId === getCompanyChatId(clientName) &&
              !message.deletedAt && message.senderId !== effectiveCurrentUserId
              && !message.readBy.includes(effectiveCurrentUserId),
          ).length,
        ]),
      ),
    [accessibleProjects, effectiveCurrentUserId, messages],
  );
  const selectedProject = selectedProjectId
    ? accessibleProjects.find((project) => project.id === selectedProjectId) ?? null
    : null;
  const selectedClient = selectedClientName
    ? accessibleClients.find((client) => client.name === selectedClientName) ?? null
    : null;
  const selectedClientProjects = selectedClientName
    ? accessibleProjects.filter((project) => project.clientName === selectedClientName)
    : [];
  const selectedClientUsers = selectedClient
    ? chatUsers.filter((user) => selectedClient.userIds.includes(user.id))
    : [];
  const selectedProjectCompanyUsers = selectedProject
    ? chatUsers.filter((user) =>
        accessibleClients.find((client) => client.name === selectedProject.clientName)?.userIds.includes(user.id),
      )
    : [];
  const selectedCompanyChatProject = useMemo<ChatProject | null>(() => {
    if (!selectedCompanyChatClientName) {
      return null;
    }

    const clientProjects = accessibleProjects.filter(
      (project) => project.clientName === selectedCompanyChatClientName,
    );
    const referenceProject = clientProjects[0];

    if (!referenceProject) {
      return null;
    }

    const companyChatId = getCompanyChatId(selectedCompanyChatClientName);
    const companyMessages = messages.filter((message) => message.projectId === companyChatId);

    return {
      id: companyChatId,
      code: selectedCompanyChatClientName,
      title: "Client chat",
      clientName: selectedCompanyChatClientName,
      status: "In Production",
      memberIds: [...new Set(clientProjects.flatMap((project) => project.memberIds))],
      clientMemberIds: [...new Set(clientProjects.flatMap((project) => project.clientMemberIds))],
      externalUnread: getProjectUnreadCount(companyMessages, companyChatId, effectiveCurrentUserId, "external"),
      internalUnread: getProjectUnreadCount(companyMessages, companyChatId, effectiveCurrentUserId, "internal"),
      preferredSource: referenceProject.preferredSource,
      connectors: referenceProject.connectors,
    };
  }, [accessibleProjects, effectiveCurrentUserId, messages, selectedCompanyChatClientName]);
  const activeProjectChat = selectedProject ?? selectedCompanyChatProject;
  const activeProjectChatId = activeProjectChat?.id ?? null;
  const canDraftChat = studioPreviewAccess === "ready" && isStudioStaff && !productionStudioRole
    && process.env.NEXT_PUBLIC_BRISK_SHARED_SCRIPT === "enabled";
  const draftHandoffProject = !embedded && canDraftChat && chatDraftRequest
    && searchParams.get("project") === chatDraftRequest.projectId && work?.hasProject(chatDraftRequest.projectId)
    && accessibleProjects.some(project => project.id === chatDraftRequest.projectId && project.status !== "Archived")
    ? chatDraftRequest : null;
  useEffect(() => {
    if (!draftHandoffProject) return;
    setActiveView("projects");
    setSelectedProjectId(draftHandoffProject.projectId);
    setSelectedCompanyChatClientName(null);
    setSelectedClientName(null);
    setActiveChannel(draftHandoffProject.channel);
    setThreadParentId(null);
  }, [draftHandoffProject]);
  useEffect(() => {
    if (activeView === "projects" && activeProjectChatId) markTimingChannelRead(activeProjectChatId, activeChannel);
  }, [activeChannel, activeProjectChatId, activeView, markTimingChannelRead]);
  const visibleMessages = activeProjectChat
    ? messages
        .filter(
          (message) =>
            message.projectId === activeProjectChat.id &&
            message.channel === activeChannel &&
            message.threadId === null,
        )
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    : [];
  const threadParent = threadParentId
    ? messages.find((message) => message.id === threadParentId) ?? null
    : null;
  const threadReplies = threadParent
    ? messages
        .filter((message) => message.threadId === threadParent.id)
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    : [];
  const projectChat = selectedProject && selectedProject.status !== "Archived" && canDraftChat && work?.hasProject(selectedProject.id)
    && loadedChatKey === chatStorageKey && hasHydratedPrototypeState && hasHydratedTiming
    ? selectedProject : null;
  const chatDraftScope = `${chatStorageKey}:${selectedRole}:${activeProjectChatId}:${activeChannel}`;
  const replyThread = threadParent?.projectId === projectChat?.id && threadParent?.channel === activeChannel ? threadParent : null;
  function draftAction(threadId?: string): ChatDraftAction | undefined {
    if (!projectChat) return;
    const request = !threadId && draftHandoffProject?.projectId === projectChat.id && draftHandoffProject.channel === activeChannel
      ? draftHandoffProject : undefined;
    return {
      label: threadId ? "Draft reply" : "Draft update",
      request,
      consumeRequest: consumeChatDraft,
      async generate(prompt, signal) {
        const bearer = await getOnboardedBearer();
        signal.throwIfAborted();
        if (!bearer) throw new Error("Studio access required");
        const factProject = activeChannel === "internal"
          ? prototypeState.projects.find(project => project.id === projectChat.id && project.workspaceId === prototypeState.session.activeWorkspaceId)
          : undefined;
        const stages = factProject ? Object.entries(factProject.stages)
          .map(([stage, status]) => `${stage}: ${status.state}`).join(", ") : "";
        const response = await fetch("/api/test/ask-brisk/chat-draft", {
          method: "POST", mode: "same-origin", credentials: "omit", cache: "no-store", redirect: "error", signal,
          headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId: prototypeState.session.activeWorkspaceId, projectId: projectChat.id,
            projectName: projectChat.title.slice(0, 240), channel: activeChannel, thread: Boolean(threadId), instruction: prompt.slice(0, 1200),
            stages: activeChannel === "internal" ? stages : undefined,
            messages: chatDraftMessages(messages, projectChat.id, activeChannel, threadId),
          }),
        });
        const result = response.ok ? await response.json() as { draft?: string } : null;
        if (!result?.draft?.trim()) throw new Error("Draft unavailable");
        return result.draft;
      },
    };
  }

  const visibleDmConversations = (isEmptyPreview ? [] : dmConversations)
    .filter((conversation) => conversation.memberIds.includes(effectiveCurrentUserId))
    .map((conversation) => ({ ...conversation, unread: getConversationUnreadCount(messages, conversation.id, effectiveCurrentUserId) }));
  const visibleGroupConversations = (isEmptyPreview ? [] : groupConversationList)
    .filter((conversation) => conversation.memberIds.includes(effectiveCurrentUserId))
    .map((conversation) => ({ ...conversation, unread: getConversationUnreadCount(messages, conversation.id, effectiveCurrentUserId) }));
  const globalUnreadCounts = getGlobalUnreadCounts(messages, accessibleProjects, visibleDmConversations,
    visibleGroupConversations, effectiveCurrentUserId, isCustomer);
  const selectedDm = selectedDmId
    ? visibleDmConversations.find((conversation) => conversation.id === selectedDmId) ?? null
    : null;
  const selectedDmUser = selectedDm
    ? chatUsers.find(
        (user) => user.id === selectedDm.memberIds.find((memberId) => memberId !== effectiveCurrentUserId),
      ) ?? chatUsers.find((user) => user.name === selectedDm.title) ?? null
    : null;
  const selectedDmProject: ChatProject | null = selectedDm
    ? {
        id: selectedDm.id,
        code: "DM",
        title: selectedDm.title,
        clientName: chatWorkspace.name,
        status: "In Production",
        memberIds: [...new Set([...selectedDm.memberIds, effectiveCurrentUserId])],
        clientMemberIds: [],
        externalUnread: 0,
        internalUnread: selectedDm.unread,
        preferredSource: "brisk",
        connectors: {
          whatsapp: {
            enabled: false,
            detail: "Not available in direct messages",
            numberOwner: "studio",
            conversationName: "Not available in direct messages",
          },
          slack: {
            enabled: false,
            detail: "Not available in direct messages",
            setup: "brisk-app",
            channelName: "Not available in direct messages",
          },
        },
      }
    : null;
  const directMessageStream = selectedDm
    ? messages
        .filter((message) => message.projectId === selectedDm.id && message.threadId === null)
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    : [];
  const selectedGroup = selectedGroupId
    ? visibleGroupConversations.find((conversation) => conversation.id === selectedGroupId) ?? null
    : null;
  const selectedGroupProject: ChatProject | null = selectedGroup
    ? {
        id: selectedGroup.id,
        code: "Group",
        title: selectedGroup.title,
        clientName: chatWorkspace.name,
        status: "In Production",
        memberIds: selectedGroup.memberIds,
        clientMemberIds: [],
        externalUnread: 0,
        internalUnread: selectedGroup.unread,
        preferredSource: "brisk",
        connectors: {
          whatsapp: {
            enabled: false,
            detail: "Not available in groups",
            numberOwner: "studio",
            conversationName: "Not available in groups",
          },
          slack: {
            enabled: false,
            detail: "Not available in groups",
            setup: "brisk-app",
            channelName: "Not available in groups",
          },
        },
      }
    : null;
  const groupMessageStream = selectedGroup
    ? messages
        .filter((message) => message.projectId === selectedGroup.id && message.threadId === null)
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    : [];
  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 2400);
  }, []);

  const markRailTargetRead = useCallback(
    (target: ChatRailReadTarget) => {
      const accessibleProjectIds = new Set(accessibleProjects.map((project) => project.id));
      const matchesProject = (project: ChatProject) =>
        accessibleProjectIds.has(project.id) && (target.type === "all" ||
        (target.type === "client" && project.clientName === target.clientName) ||
        (target.type === "project" && project.id === target.projectId));

      setProjects((current) =>
        current.map((project) =>
          matchesProject(project)
            ? { ...project, externalUnread: 0, internalUnread: 0 }
            : project,
        ),
      );

      const matchingProjects = accessibleProjects.filter(matchesProject);
      matchingProjects.forEach((project) => {
        markTimingChannelRead(project.id, "external");
        if (!isCustomer) markTimingChannelRead(project.id, "internal");
      });
      const matchingIds = new Set(matchingProjects.map((project) => project.id));
      if (target.type !== "project") matchingProjects.forEach((project) => matchingIds.add(getCompanyChatId(project.clientName)));
      setMessages((current) => current.map((message) => matchingIds.has(message.projectId)
        && !message.readBy.includes(effectiveCurrentUserId)
        ? { ...message, readBy: [...message.readBy, effectiveCurrentUserId] } : message));

      notify(target.type === "all" ? "All messages marked as read" : "Messages marked as read");
    },
    [accessibleProjects, effectiveCurrentUserId, isCustomer, markTimingChannelRead, notify],
  );

  const markProjectChannelRead = useCallback(
    (project: ChatProject, channel: ChatChannel) => {
      markTimingChannelRead(project.id, channel);
      setProjects((current) => current.map((candidate) => candidate.id === project.id
        ? { ...candidate,
          externalUnread: channel === "external" ? 0 : candidate.externalUnread,
          internalUnread: channel === "internal" ? 0 : candidate.internalUnread,
        } : candidate));
      setMessages((current) => current.map((message) => message.projectId === project.id
        && message.channel === channel && !message.readBy.includes(effectiveCurrentUserId)
        ? { ...message, readBy: [...message.readBy, effectiveCurrentUserId] } : message));

      notify(`${channel === "external" ? "External" : "Internal"} messages marked as read`);
    },
    [effectiveCurrentUserId, markTimingChannelRead, notify],
  );

  useEffect(() => {
    if (activeView !== "projects" || !activeProjectChatId) {
      return;
    }

    setProjects((current) =>
      current.map((project) =>
        project.id === activeProjectChatId
          ? {
              ...project,
              externalUnread: activeChannel === "external" ? 0 : project.externalUnread,
              internalUnread: activeChannel === "internal" ? 0 : project.internalUnread,
            }
          : project,
      ),
    );
    setMessages((current) =>
      current.map((message) =>
        message.projectId === activeProjectChatId &&
        message.channel === activeChannel &&
        !message.readBy.includes(effectiveCurrentUserId)
          ? { ...message, readBy: [...message.readBy, effectiveCurrentUserId] }
          : message,
      ),
    );
  }, [
    activeChannel,
    activeProjectChatId,
    activeView,
    effectiveCurrentUserId,
  ]);

  const markMessageUnread = useCallback(
    (messageId: string) => {
      const message = messages.find((candidate) => candidate.id === messageId);

      if (!message || !message.readBy.includes(effectiveCurrentUserId)) {
        notify("Message is already unread");
        return;
      }

      setMessages((current) =>
        current.map((candidate) =>
          candidate.id === messageId
            ? {
                ...candidate,
                readBy: candidate.readBy.filter((userId) => userId !== effectiveCurrentUserId),
              }
            : candidate,
        ),
      );

      if (projects.some((project) => project.id === message.projectId)) {
        setProjects((current) =>
          current.map((project) =>
            project.id === message.projectId
              ? {
                  ...project,
                  externalUnread:
                    message.channel === "external"
                      ? project.externalUnread + 1
                      : project.externalUnread,
                  internalUnread:
                    message.channel === "internal"
                      ? project.internalUnread + 1
                      : project.internalUnread,
                }
              : project,
          ),
        );
      } else if (dmConversations.some((conversation) => conversation.id === message.projectId)) {
        setDmConversations((current) =>
          current.map((conversation) =>
            conversation.id === message.projectId
              ? { ...conversation, unread: conversation.unread + 1 }
              : conversation,
          ),
        );
      } else if (groupConversationList.some((conversation) => conversation.id === message.projectId)) {
        setGroupConversationList((current) =>
          current.map((conversation) =>
            conversation.id === message.projectId
              ? { ...conversation, unread: conversation.unread + 1 }
              : conversation,
          ),
        );
      }

      notify("Message marked as unread");
    },
    [
      dmConversations,
      effectiveCurrentUserId,
      groupConversationList,
      messages,
      notify,
      projects,
    ],
  );

  const markConversationRead = useCallback(
    (view: "dms" | "groups", conversationId: string) => {
      const visibleConversations = view === "dms" ? visibleDmConversations : visibleGroupConversations;
      if (!visibleConversations.some((conversation) => conversation.id === conversationId)) return;
      if (view === "dms") {
        setDmConversations((current) =>
          current.map((conversation) =>
            conversation.id === conversationId ? { ...conversation, unread: 0 } : conversation,
          ),
        );
      } else {
        setGroupConversationList((current) =>
          current.map((conversation) =>
            conversation.id === conversationId ? { ...conversation, unread: 0 } : conversation,
          ),
        );
      }

      setMessages((current) => current.map((message) => message.projectId === conversationId
        && !message.readBy.includes(effectiveCurrentUserId)
        ? { ...message, readBy: [...message.readBy, effectiveCurrentUserId] } : message));

      notify("Messages marked as read");
    },
    [effectiveCurrentUserId, notify, visibleDmConversations, visibleGroupConversations],
  );

  const markGlobalViewRead = useCallback(
    (view: Exclude<ChatRailView, "projects">) => {
      const conversationIds = new Set((view === "dms" ? visibleDmConversations
        : view === "groups" ? visibleGroupConversations : []).map((conversation) => conversation.id));
      if (view === "dms") {
        setDmConversations((current) =>
          current.map((conversation) => conversationIds.has(conversation.id) ? { ...conversation, unread: 0 } : conversation),
        );
      } else if (view === "groups") {
        setGroupConversationList((current) =>
          current.map((conversation) => conversationIds.has(conversation.id) ? { ...conversation, unread: 0 } : conversation),
        );
      }

      const messageIds = view === "mentions"
        ? new Set(getGlobalViewMessages("mentions", messages, accessibleProjects, effectiveCurrentUserId, isCustomer)
          .map((message) => message.id))
        : view === "threads"
          ? new Set(getGlobalViewMessages("threads", messages, accessibleProjects, effectiveCurrentUserId, isCustomer)
            .map((message) => message.id))
          : null;
      if (view !== "calls") setMessages((current) => current.map((message) => {
        const matches = conversationIds.has(message.projectId)
          || (view === "mentions" && messageIds?.has(message.id))
          || (view === "threads" && message.threadId !== null && messageIds?.has(message.threadId)
            && !message.deletedAt && (!isCustomer || message.channel === "external"));
        return matches && !message.readBy.includes(effectiveCurrentUserId)
          ? { ...message, readBy: [...message.readBy, effectiveCurrentUserId] } : message;
      }));

      notify("Messages marked as read");
    },
    [accessibleProjects, effectiveCurrentUserId, isCustomer, messages, notify, visibleDmConversations, visibleGroupConversations],
  );

  useEffect(() => {
    if (isCustomer) {
      setActiveView("projects");
      setActiveChannel("external");
      setThreadParentId(null);
      setIsConnectorSettingsOpen(false);
      setIsSettingsOpen(false);

      if (!accessibleProjects.some((project) => project.id === selectedProjectId)) {
        setSelectedProjectId(accessibleProjects[0]?.id ?? null);
      }
    }
  }, [accessibleProjects, isCustomer, selectedProjectId]);

  useEffect(() => {
    if (!isStudioStaff) {
      setSelectedClientName(null);
    }
  }, [isStudioStaff]);

  useEffect(() => {
    if (
      !isCustomer &&
      activeView === "dms" &&
      selectedDmId &&
      !visibleDmConversations.some((conversation) => conversation.id === selectedDmId)
    ) {
      setSelectedDmId(null);
      setThreadParentId(null);
    }
  }, [activeView, isCustomer, selectedDmId, visibleDmConversations]);

  useEffect(() => {
    const handleShortcut = (event: globalThis.KeyboardEvent) => {
      const commandKey = event.metaKey || event.ctrlKey;

      if (commandKey && event.shiftKey && event.key.toLowerCase() === "a") {
        event.preventDefault();
        setActiveView("projects");
        setSelectedProjectId(null);
        setSelectedClientName(null);
        setShowUnreadOnly(true);
        notify("Showing all unread project conversations");
        return;
      }

      if (commandKey && event.key === "/") {
        event.preventDefault();
        setIsShortcutSheetOpen(true);
        return;
      }

      if (event.key === "Escape") {
        if (isSearchOpen) return;
        if (isNewMessagePickerOpen) {
          setIsNewMessagePickerOpen(false);
        } else if (isCustomerSettingsOpen) {
          setIsCustomerSettingsOpen(false);
        } else if (isConnectorSettingsOpen) {
          setIsConnectorSettingsOpen(false);
        } else if (isSettingsOpen) {
          setIsSettingsOpen(false);
        } else if (isShortcutSheetOpen) {
          setIsShortcutSheetOpen(false);
        } else if (threadParentId) {
          setThreadParentId(null);
        }
      }
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [
    isSearchOpen,
    isNewMessagePickerOpen,
    isCustomerSettingsOpen,
    isConnectorSettingsOpen,
    isSettingsOpen,
    isShortcutSheetOpen,
    notify,
    threadParentId,
  ]);

  const selectProject = (projectId: string | null) => {
    setActiveView("projects");
    setSelectedProjectId(projectId);
    setSelectedCompanyChatClientName(null);
    if (projectId === null) {
      setSelectedClientName(null);
    }
    setSelectedDmId(null);
    setSelectedGroupId(null);
    setThreadParentId(null);
    setHighlightedMessageId(null);
    setShowUnreadOnly(false);
    setIsNewMessagePickerOpen(false);
  };

  const selectClient = (clientName: string) => {
    setActiveView("projects");
    setSelectedProjectId(null);
    setSelectedClientName(clientName);
    setSelectedCompanyChatClientName(null);
    setSelectedDmId(null);
    setSelectedGroupId(null);
    setThreadParentId(null);
    setHighlightedMessageId(null);
    setShowUnreadOnly(false);
    setIsNewMessagePickerOpen(false);
  };

  const selectCompanyChat = (clientName: string) => {
    setActiveView("projects");
    setSelectedProjectId(null);
    setSelectedClientName(clientName);
    setSelectedCompanyChatClientName(clientName);
    setSelectedDmId(null);
    setSelectedGroupId(null);
    setThreadParentId(null);
    setHighlightedMessageId(null);
    setShowUnreadOnly(false);
    setIsNewMessagePickerOpen(false);
  };

  const selectGlobalView = (view: ChatRailView) => {
    setActiveView(view);
    setSelectedCompanyChatClientName(null);
    setSelectedDmId(null);
    setSelectedGroupId(null);
    setThreadParentId(null);
    setHighlightedMessageId(null);
    setIsNewMessagePickerOpen(false);
  };

  const selectDirectConversation = (conversationId: string) => {
    setActiveView("dms");
    setSelectedProjectId(null);
    setSelectedCompanyChatClientName(null);
    setSelectedDmId(conversationId);
    setSelectedGroupId(null);
    setThreadParentId(null);
    setHighlightedMessageId(null);
    setIsNewMessagePickerOpen(false);
  };

  const selectGroupConversation = (conversationId: string) => {
    setActiveView("groups");
    setSelectedProjectId(null);
    setSelectedCompanyChatClientName(null);
    setSelectedDmId(null);
    setSelectedGroupId(conversationId);
    setThreadParentId(null);
    setHighlightedMessageId(null);
    setIsNewMessagePickerOpen(false);
  };

  const startDirectConversation = (userId: string) => {
    const participant = chatUsers.find((user) => user.id === userId);

    if (!participant) {
      return;
    }

    const existingConversation = dmConversations.find(
      (conversation) =>
        conversation.memberIds.includes(effectiveCurrentUserId) &&
        conversation.memberIds.includes(userId),
    );

    if (existingConversation) {
      selectDirectConversation(existingConversation.id);
      return;
    }

    const conversationId = `dm-${[effectiveCurrentUserId, userId].sort().join("-")}`;
    setDmConversations((current) => [
      {
        id: conversationId,
        title: participant.name,
        memberIds: [effectiveCurrentUserId, userId],
        lastSenderId: effectiveCurrentUserId,
        preview: "Start the conversation.",
        createdAt: new Date().toISOString(),
        unread: 0,
      },
      ...current,
    ]);
    selectDirectConversation(conversationId);
  };

  const updateProject = (updatedProject: ChatProject) => {
    setProjects((current) =>
      current.map((project) => (project.id === updatedProject.id ? updatedProject : project)),
    );
  };

  const submitMessage = (
    submission: ComposerSubmission,
    threadId: string | null = null,
  ) => {
    if (!activeProjectChat) {
      return;
    }

    if (submission.editingMessageId) {
      setMessages((current) =>
        current.map((message) =>
          message.id === submission.editingMessageId
            ? { ...message, body: submission.body, editedAt: new Date().toISOString() }
            : message,
        ),
      );
      notify("Message updated");
      return;
    }

    const automaticLoomAttachments =
      submission.attachments.length === 0 && /https?:\/\/(?:www\.)?loom\.com\//u.test(submission.body)
        ? [
            {
              id: `attachment-loom-${Date.now()}`,
              type: "loom" as const,
              name: "Loom video",
              url: submission.body.match(/https?:\/\/[^\s]+/u)?.[0],
            },
          ]
        : [];
    const source: ChatSource = resolveOutboundSource({
      channel: activeChannel,
      project: activeProjectChat,
      requestedSource: submission.source,
      studioConnectors,
    });
    const createdAt = new Date().toISOString();
    const newMessage: ChatMessage = {
      id: work ? crypto.randomUUID() : `message-${Date.now()}`,
      projectId: activeProjectChat.id,
      channel: activeChannel,
      threadId,
      senderId: effectiveCurrentUserId,
      senderSystem: work ? viewer?.name ?? null : null,
      senderRole: isCustomer ? "client" : "team",
      body: submission.body,
      attachments: [...submission.attachments, ...automaticLoomAttachments],
      reactions: [],
      sourceChannel: source,
      createdAt,
      editedAt: null,
      deletedAt: null,
      readBy: [effectiveCurrentUserId],
      mentions: submission.mentions,
      connectorMessageKey: source === "brisk"
        ? undefined
        : `${source}:${activeProjectChat.id}:${threadId ?? "root"}:${createdAt}`,
    };

    setMessages((current) => appendMessageOnce(current, newMessage));
    notify(
      activeChannel === "internal"
        ? `Posted internally to ${chatWorkspace.name}`
        : `Sent through ${source === "brisk" ? "Brisk" : source === "whatsapp" ? "WhatsApp" : "Slack"}`,
    );
  };

  const submitDirectMessage = (
    submission: ComposerSubmission,
    threadId: string | null = null,
  ) => {
    if (!selectedDm) {
      return;
    }

    if (submission.editingMessageId) {
      setMessages((current) =>
        current.map((message) =>
          message.id === submission.editingMessageId
            ? { ...message, body: submission.body, editedAt: new Date().toISOString() }
            : message,
        ),
      );
      notify("Message updated");
      return;
    }

    const createdAt = new Date().toISOString();
    const newMessage: ChatMessage = {
      id: `direct-message-${Date.now()}`,
      projectId: selectedDm.id,
      channel: "internal",
      threadId,
      senderId: effectiveCurrentUserId,
      senderSystem: null,
      senderRole: "team",
      body: submission.body,
      attachments: submission.attachments,
      reactions: [],
      sourceChannel: "brisk",
      createdAt,
      editedAt: null,
      deletedAt: null,
      readBy: [effectiveCurrentUserId],
      mentions: submission.mentions,
    };

    setMessages((current) => [...current, newMessage]);
    setDmConversations((current) =>
      current.map((conversation) =>
        conversation.id === selectedDm.id
          ? {
              ...conversation,
              lastSenderId: effectiveCurrentUserId,
              preview: submission.body || "Sent an attachment.",
              createdAt,
            }
          : conversation,
      ),
    );
    notify(`Sent privately to ${selectedDm.title}`);
  };

  const submitGroupMessage = (
    submission: ComposerSubmission,
    threadId: string | null = null,
  ) => {
    if (!selectedGroup) {
      return;
    }

    if (submission.editingMessageId) {
      setMessages((current) =>
        current.map((message) =>
          message.id === submission.editingMessageId
            ? { ...message, body: submission.body, editedAt: new Date().toISOString() }
            : message,
        ),
      );
      notify("Message updated");
      return;
    }

    const newMessage: ChatMessage = {
      id: `group-message-${Date.now()}`,
      projectId: selectedGroup.id,
      channel: "internal",
      threadId,
      senderId: effectiveCurrentUserId,
      senderSystem: null,
      senderRole: "team",
      body: submission.body,
      attachments: submission.attachments,
      reactions: [],
      sourceChannel: "brisk",
      createdAt: new Date().toISOString(),
      editedAt: null,
      deletedAt: null,
      readBy: [effectiveCurrentUserId],
      mentions: submission.mentions,
    };

    setMessages((current) => [...current, newMessage]);
    notify(`Sent to ${selectedGroup.title}`);
  };

  const toggleReaction = (messageId: string, emoji: ReactionEmoji, label: string) => {
    setMessages((current) =>
      current.map((message) => {
        if (message.id !== messageId) {
          return message;
        }

        if (message.sourceChannel === "slack") {
          return message;
        }

        const existingReaction = message.reactions.find((reaction) => reaction.emoji === emoji);

        if (!existingReaction) {
          return {
            ...message,
            reactions: [
              ...message.reactions,
              { emoji, label, selectedBy: [effectiveCurrentUserId] },
            ],
          };
        }

        const isSelected = existingReaction.selectedBy.includes(effectiveCurrentUserId);
        const selectedBy = isSelected
          ? existingReaction.selectedBy.filter((userId) => userId !== effectiveCurrentUserId)
          : [...existingReaction.selectedBy, effectiveCurrentUserId];

        return {
          ...message,
          reactions: message.reactions
            .map((reaction) =>
              reaction.emoji === emoji ? { ...reaction, selectedBy } : reaction,
            )
            .filter((reaction) => reaction.selectedBy.length > 0),
        };
      }),
    );
  };

  const deleteMessage = (messageId: string) => {
    setMessages((current) =>
      current.map((message) =>
        message.id === messageId
          ? { ...message, deletedAt: new Date().toISOString() }
          : message,
      ),
    );
    notify("Message deleted");
  };

  const editMessage = (messageId: string, body: string) => {
    setMessages((current) =>
      current.map((message) =>
        message.id === messageId
          ? { ...message, body, editedAt: new Date().toISOString() }
          : message,
      ),
    );
    notify("Message updated");
  };

  const selectSearchResult = (message: ChatMessage, openThread = false) => {
    const dm = visibleDmConversations.find((conversation) => conversation.id === message.projectId);
    const group = visibleGroupConversations.find((conversation) => conversation.id === message.projectId);
    setActiveView(dm ? "dms" : group ? "groups" : "projects");
    if (dm) setSelectedDmId(dm.id);
    if (group) setSelectedGroupId(group.id);
    setSelectedProjectId(dm || group ? null : message.projectId);
    setSelectedClientName(null);
    setSelectedCompanyChatClientName(null);
    setActiveChannel(message.channel);
    setHighlightedMessageId(message.id);
    setThreadParentId(message.threadId ?? (openThread ? message.id : null));
    window.setTimeout(() => setHighlightedMessageId(null), 2000);
  };

  const searchConversationId = activeView === "dms" ? selectedDmId : activeView === "groups" ? selectedGroupId : activeProjectChatId;
  const searchableMessages = messages.filter((message) => !message.deletedAt && (
    accessibleProjects.some((project) => project.id === message.projectId) && (!isCustomer || message.channel === "external")
    || visibleDmConversations.some((conversation) => conversation.id === message.projectId)
    || visibleGroupConversations.some((conversation) => conversation.id === message.projectId)
    || Boolean(activeProjectChatId && message.projectId === activeProjectChatId && (!isCustomer || message.channel === "external"))
  ));
  const liveSearchEntries = searchableMessages.map((message) => ({
    id: `chat:${message.id}`, source: `chat:${message.projectId}`, kind: "Chat" as const,
    title: accessibleProjects.find((project) => project.id === message.projectId)?.title ?? "Conversation",
    text: message.body, meta: `${message.channel === "internal" ? "Internal" : "External"} Chat`,
    projectId: message.projectId, conversationId: message.projectId,
    href: `/chat?message=${encodeURIComponent(message.id)}`,
    onSelect: () => selectSearchResult(message),
  }));
  useSearchSource({ label: searchConversationId ? "This conversation" : "Chat", replaceSource: searchConversationId ? `chat:${searchConversationId}` : undefined,
    allEntries: liveSearchEntries,
    entries: liveSearchEntries.filter((entry) => !searchConversationId || entry.conversationId === searchConversationId
      && (activeView !== "projects" || messages.find((message) => entry.id === `chat:${message.id}`)?.channel === activeChannel)) });
  const getLastEditableMessage = () => {
    if (!activeProjectChat) {
      return null;
    }

    const message = [...messages]
      .reverse()
      .find(
        (candidate) =>
          candidate.projectId === activeProjectChat.id &&
          candidate.channel === activeChannel &&
          candidate.threadId === null &&
          candidate.senderId === effectiveCurrentUserId &&
          !candidate.deletedAt,
      );

    return message ? { id: message.id, body: message.body } : null;
  };

  const getLastEditableDirectMessage = () => {
    if (!selectedDm) {
      return null;
    }

    const message = [...messages]
      .reverse()
      .find(
        (candidate) =>
          candidate.projectId === selectedDm.id &&
          candidate.threadId === null &&
          candidate.senderId === effectiveCurrentUserId &&
          !candidate.deletedAt,
      );

    return message ? { id: message.id, body: message.body } : null;
  };

  const getLastEditableGroupMessage = () => {
    if (!selectedGroup) {
      return null;
    }

    const message = [...messages]
      .reverse()
      .find(
        (candidate) =>
          candidate.projectId === selectedGroup.id &&
          candidate.threadId === null &&
          candidate.senderId === effectiveCurrentUserId &&
          !candidate.deletedAt,
      );

    return message ? { id: message.id, body: message.body } : null;
  };

  const studioMemberIds = chatUsers
    .filter((user) => user.team === "studio")
    .map((user) => user.id);
  const projectCallMemberIds = activeProjectChat
    ? [...new Set([
        ...activeProjectChat.memberIds,
        ...(activeChannel === "external" ? activeProjectChat.clientMemberIds : []),
        effectiveCurrentUserId,
      ])]
    : [];
  const activeCallContext =
    activeView === "projects" && activeProjectChat
      ? {
          name: selectedCompanyChatProject
            ? `${selectedCompanyChatProject.clientName} Client chat`
            : `${activeProjectChat.code} ${activeProjectChat.title}`,
          defaultMemberIds: [effectiveCurrentUserId],
          availableMemberIds:
            activeChannel === "external"
              ? projectCallMemberIds
              : [...new Set([...studioMemberIds, effectiveCurrentUserId])],
        }
      : activeView === "dms" && selectedDm
        ? {
            name: selectedDm.title,
            defaultMemberIds: [...new Set([...selectedDm.memberIds, effectiveCurrentUserId])],
            availableMemberIds: [...new Set([...studioMemberIds, effectiveCurrentUserId])],
          }
        : activeView === "groups" && selectedGroup
          ? {
              name: selectedGroup.title,
              defaultMemberIds: [...new Set([...selectedGroup.memberIds, effectiveCurrentUserId])],
              availableMemberIds: [...new Set([...studioMemberIds, effectiveCurrentUserId])],
            }
          : activeView === "calls"
            ? {
                name: chatWorkspace.name,
                defaultMemberIds: [effectiveCurrentUserId],
                availableMemberIds: [...new Set([...studioMemberIds, effectiveCurrentUserId])],
              }
            : null;
  const activeRailClientName = isStudioStaff
    ? selectedClientName ?? activeProjectChat?.clientName ?? null
    : null;
  // The list owns its single header, including members and the existing Client actions.
  const isProjectListView = activeView === "projects" && !activeProjectChat;

  return (
    <div className={`chat-workspace-shell ${isCustomer ? "customer-view" : ""} ${embedded ? "embedded" : ""}`}>
      <main className={`chat-shell ${isCustomer ? "customer-view" : ""} ${embedded ? "embedded" : ""}`}>
        <ChatRail
          workspaceName={chatWorkspace.name}
          role={selectedRole}
          activeProjectId={selectedProjectId}
          activeClientName={activeRailClientName}
          activeView={activeView}
          projects={accessibleProjects}
          clients={accessibleClients}
          customerFilter={customerFilter}
          showUnreadOnly={showUnreadOnly}
          companyUnreadCounts={companyUnreadCounts}
          globalUnreadCounts={globalUnreadCounts}
          onProjectSelect={selectProject}
          onClientSelect={selectClient}
          onViewSelect={selectGlobalView}
          onCustomerFilterChange={(filter) => {
            setCustomerFilter(filter);
            setActiveView("projects");
            setSelectedProjectId(null);
            setSelectedClientName(null);
            setSelectedCompanyChatClientName(null);
            setThreadParentId(null);
          }}
          onUnreadOnlyChange={(nextShowUnreadOnly) => {
            setShowUnreadOnly(nextShowUnreadOnly);
            setActiveView("projects");
            setSelectedProjectId(null);
            setSelectedClientName(null);
            setSelectedCompanyChatClientName(null);
            setThreadParentId(null);
          }}
          onMarkRead={markRailTargetRead}
          onGlobalMarkRead={markGlobalViewRead}
        />

      <section className="chat-main-pane">
        {!isProjectListView && <header className="chat-main-header">
          <div className="chat-main-header-title">
            {!isCustomer &&
            ((activeView === "projects" && activeProjectChat) ||
              (activeView === "dms" && selectedDm) ||
              (activeView === "groups" && selectedGroup)) ? (
              <IconButton
                size="M"
                tooltipAlign="start"
                type="button"
                aria-label={
                  selectedDm
                    ? "Back to direct messages"
                    : selectedGroup
                      ? "Back to groups"
                      : selectedClientName
                        ? `Back to ${selectedClientName} projects`
                        : "Back to all project conversations"
                }
                onClick={() => {
                  if (selectedDm) {
                    setSelectedDmId(null);
                    setThreadParentId(null);
                  } else if (selectedGroup) {
                    setSelectedGroupId(null);
                    setThreadParentId(null);
                  } else if (selectedCompanyChatProject) {
                    setSelectedCompanyChatClientName(null);
                    setThreadParentId(null);
                  } else if (selectedClientName) {
                    setSelectedProjectId(null);
                    setThreadParentId(null);
                  } else {
                    selectProject(null);
                  }
                }}
              >
                <DsIcon name="arrow-left" size={18} />
              </IconButton>
            ) : null}
            {selectedDmUser && activeView === "dms" ? (
              <CommentAvatar user={selectedDmUser} compact />
            ) : null}
            <div>
              <h1>
                {activeView === "dms" && selectedDm
                  ? selectedDm.title
                  : activeView === "groups" && selectedGroup
                    ? selectedGroup.title
                  : activeView !== "projects"
                  ? formatViewTitle(activeView)
                  : selectedCompanyChatProject
                    ? `${selectedCompanyChatProject.clientName} Client chat`
                  : selectedProject
                    ? `${selectedProject.code} ${selectedProject.title}`
                    : selectedClientName
                      ? `${selectedClientName} projects`
                      : "All project conversations"}
              </h1>
              {selectedDmUser && activeView === "dms" ? (
                <span className="label-xs">{selectedDmUser.roleLabel}</span>
              ) : selectedGroup && activeView === "groups" ? (
                <span className="label-xs">{selectedGroup.memberIds.length} members</span>
              ) : selectedCompanyChatProject && activeView === "projects" ? (
                <span className="label-xs">General conversation about {selectedCompanyChatProject.clientName}</span>
              ) : selectedProject && activeView === "projects" ? (
                <span className="label-xs">{selectedProject.clientName}</span>
              ) : null}
            </div>
          </div>
          <div className="chat-main-header-actions">
            {activeView === "dms" && !selectedDm ? (
              <>
                <Button size="S" variant="primary"
                  className="chat-primary-button"
                  type="button"
                  aria-expanded={isNewMessagePickerOpen}
                  onClick={() => setIsNewMessagePickerOpen((current) => !current)}
                >
                  <DsIcon name="plus" size={16} />
                  New message
                </Button>
                {isNewMessagePickerOpen ? (
                  <div className="chat-member-picker" role="dialog" aria-label="Start a direct message">
                    <p className="label-xs-semibold">Message a studio member</p>
                    {chatUsers
                      .filter((user) => user.team === "studio" && user.id !== effectiveCurrentUserId)
                      .map((user) => {
                        const conversation = visibleDmConversations.find(
                          (candidate) =>
                            candidate.memberIds.includes(effectiveCurrentUserId) &&
                            candidate.memberIds.includes(user.id),
                        );

                        return (
                          <button
                            type="button"
                            key={user.id}
                            onClick={() => {
                              if (conversation) {
                                selectDirectConversation(conversation.id);
                              } else {
                                startDirectConversation(user.id);
                              }
                              setIsNewMessagePickerOpen(false);
                            }}
                          >
                            <CommentAvatar user={user} compact />
                            <span>
                              <strong className="label-s-semibold">{user.name}</strong>
                              <small className="label-xs">{user.roleLabel}</small>
                            </span>
                          </button>
                        );
                      })}
                  </div>
                ) : null}
              </>
            ) : activeView === "groups" && !selectedGroup ? (
              <Button size="S" variant="primary"
                className="chat-primary-button"
                type="button"
                onClick={() => notify("New group ready")}
              >
                <DsIcon name="plus" size={16} />
                Create group
              </Button>
            ) : null}
            {activeCallContext ? (
              <ChatCallLauncher
                contextName={activeCallContext.name}
                currentUserId={effectiveCurrentUserId}
                defaultMemberIds={activeCallContext.defaultMemberIds}
                availableMemberIds={activeCallContext.availableMemberIds}
                users={chatUsers}
                prominent={activeView === "calls"}
                onNotify={notify}
              />
            ) : null}
            {selectedProject && activeView === "projects" && !isCustomer ? (
              <>
                <Link className="chat-secondary-button label-s-semibold" href={getProjectStageHref(selectedProject.id, "brief")} onClick={onNavigate}>
                  Go to project
                </Link>
                <IconButton
                  size="M"
                  tooltipAlign="end"
                  type="button"
                  aria-label="Manage project members"
                  onClick={() => setIsSettingsOpen(true)}
                >
                  <DsIcon name="users-three" size={19} />
                </IconButton>
                {activeChannel === "external" ? (
                  <IconButton
                    size="M"
                    tooltipAlign="end"
                    type="button"
                    aria-label="Open External Chat settings"
                    onClick={() => setIsConnectorSettingsOpen(true)}
                  >
                    <DsIcon name="settings" size={19} />
                  </IconButton>
                ) : null}
              </>
            ) : null}
          </div>
        </header>}

        {activeView === "calls" ? (
          <ChatCallsView
            calls={isEmptyPreview ? [] : recentCalls.filter((call) =>
              call.memberIds.includes(effectiveCurrentUserId)
              && (!call.projectId || accessibleProjects.some((project) => project.id === call.projectId)))}
            projects={accessibleProjects}
            users={chatUsers}
            workspaceName={chatWorkspace.name}
            onNotify={notify}
          />
        ) : activeView === "dms" && selectedDm && selectedDmProject ? (
          <div className={`chat-conversation-layout ${threadParent ? "thread-open" : ""}`}>
            <section className="chat-conversation-pane direct">
              <ChatMessageList
                messages={directMessageStream}
                allMessages={messages}
                users={chatUsers}
                project={selectedDmProject}
                channel="internal"
                surface="direct"
                currentUserId={effectiveCurrentUserId}
                highlightedMessageId={highlightedMessageId}
                onOpenThread={setThreadParentId}
                onToggleReaction={toggleReaction}
                onDeleteMessage={deleteMessage}
                onEditMessage={editMessage}
                onMarkUnread={markMessageUnread}
                onFilesDropped={setPendingDroppedFiles}
                onNotify={notify}
              />
              <ChatComposer
                project={selectedDmProject}
                channel="internal"
                users={chatUsers}
                projects={accessibleProjects}
                studioConnectors={studioConnectors}
                placeholder={`Message ${selectedDm.title}`}
                incomingFiles={pendingDroppedFiles}
                onIncomingFilesConsumed={() => setPendingDroppedFiles([])}
                onSend={(submission) => submitDirectMessage(submission)}
                onEditLast={getLastEditableDirectMessage}
              />
            </section>

            {threadParent ? (
              <ChatThreadPane
                parentMessage={threadParent}
                replies={threadReplies}
                project={selectedDmProject}
                users={chatUsers}
                projects={accessibleProjects}
                studioConnectors={studioConnectors}
                currentUserId={effectiveCurrentUserId}
                directContext
                onClose={() => setThreadParentId(null)}
                onSend={(submission) => submitDirectMessage(submission, threadParent.id)}
                onToggleReaction={toggleReaction}
                onDeleteMessage={deleteMessage}
                onEditMessage={editMessage}
                onMarkUnread={markMessageUnread}
                onNotify={notify}
              />
            ) : null}
          </div>
        ) : activeView === "groups" && selectedGroup && selectedGroupProject ? (
          <div className={`chat-conversation-layout ${threadParent ? "thread-open" : ""}`}>
            <section className="chat-conversation-pane direct">
              <ChatMessageList
                messages={groupMessageStream}
                allMessages={messages}
                users={chatUsers}
                project={selectedGroupProject}
                channel="internal"
                surface="direct"
                currentUserId={effectiveCurrentUserId}
                highlightedMessageId={highlightedMessageId}
                onOpenThread={setThreadParentId}
                onToggleReaction={toggleReaction}
                onDeleteMessage={deleteMessage}
                onEditMessage={editMessage}
                onMarkUnread={markMessageUnread}
                onFilesDropped={setPendingDroppedFiles}
                onNotify={notify}
              />
              <ChatComposer
                project={selectedGroupProject}
                channel="internal"
                users={chatUsers}
                projects={accessibleProjects}
                studioConnectors={studioConnectors}
                placeholder={`Message ${selectedGroup.title}`}
                incomingFiles={pendingDroppedFiles}
                onIncomingFilesConsumed={() => setPendingDroppedFiles([])}
                onSend={(submission) => submitGroupMessage(submission)}
                onEditLast={getLastEditableGroupMessage}
              />
            </section>

            {threadParent ? (
              <ChatThreadPane
                parentMessage={threadParent}
                replies={threadReplies}
                project={selectedGroupProject}
                users={chatUsers}
                projects={accessibleProjects}
                studioConnectors={studioConnectors}
                currentUserId={effectiveCurrentUserId}
                directContext
                onClose={() => setThreadParentId(null)}
                onSend={(submission) => submitGroupMessage(submission, threadParent.id)}
                onToggleReaction={toggleReaction}
                onDeleteMessage={deleteMessage}
                onEditMessage={editMessage}
                onMarkUnread={markMessageUnread}
                onNotify={notify}
              />
            ) : null}
          </div>
        ) : activeView === "projects" && activeProjectChat ? (
          <>
            {!isCustomer ? (
              <div className={`chat-channel-tabs ${activeChannel}`} role="tablist" aria-label="Chat channel">
                <div className="chat-channel-tab-slot">
                  <button
                    className={`chat-channel-tab external ${activeChannel === "external" ? "active" : ""}`}
                    type="button"
                    role="tab"
                    aria-selected={activeChannel === "external"}
                    onClick={() => {
                      setActiveChannel("external");
                      setThreadParentId(null);
                    }}
                  >
                    <span className="chat-channel-tab-copy">
                      <strong className="label-s-semibold">External</strong>
                      <small className="label-xs">Chat with the client</small>
                    </span>
                  </button>
                  <ChatUnreadControl
                    className="tab"
                    count={activeProjectChat.externalUnread}
                    ariaLabel={`Mark ${activeProjectChat.externalUnread} unread External messages as read`}
                    onMarkRead={() => markProjectChannelRead(activeProjectChat, "external")}
                  />
                </div>
                <div className="chat-channel-tab-slot">
                  <button
                    className={`chat-channel-tab internal ${activeChannel === "internal" ? "active" : ""}`}
                    type="button"
                    role="tab"
                    aria-selected={activeChannel === "internal"}
                    onClick={() => {
                      setActiveChannel("internal");
                      setThreadParentId(null);
                    }}
                  >
                    <span className="chat-channel-tab-copy">
                      <strong className="label-s-semibold">Internal</strong>
                      <small className="label-xs">{chatWorkspace.name} only</small>
                    </span>
                  </button>
                  <ChatUnreadControl
                    className="tab"
                    count={activeProjectChat.internalUnread}
                    ariaLabel={`Mark ${activeProjectChat.internalUnread} unread Internal messages as read`}
                    onMarkRead={() => markProjectChannelRead(activeProjectChat, "internal")}
                  />
                </div>
              </div>
            ) : null}

            <div className={`chat-conversation-layout ${threadParent ? "thread-open" : ""}`}>
              <section className={`chat-conversation-pane ${activeChannel}`}>
                <ChatMessageList
                  messages={visibleMessages}
                  allMessages={messages}
                  users={chatUsers}
                  project={activeProjectChat}
                  channel={activeChannel}
                  currentUserId={effectiveCurrentUserId}
                  onNavigate={onNavigate}
                  highlightedMessageId={highlightedMessageId}
                  onOpenThread={setThreadParentId}
                  onToggleReaction={toggleReaction}
                  onDeleteMessage={deleteMessage}
                  onEditMessage={editMessage}
                  onMarkUnread={markMessageUnread}
                  onFilesDropped={setPendingDroppedFiles}
                  onNotify={notify}
                />
                <ChatComposer
                  key={canDraftChat ? chatDraftScope : undefined}
                  draftAction={draftAction()}
                  project={activeProjectChat}
                  channel={activeChannel}
                  canUseConnectors={!isCustomer}
                  users={chatUsers}
                  projects={accessibleProjects}
                  studioConnectors={studioConnectors}
                  placeholder={isCustomer ? "Message your production team" : undefined}
                  incomingFiles={pendingDroppedFiles}
                  onIncomingFilesConsumed={() => setPendingDroppedFiles([])}
                  onSend={(submission) => submitMessage(submission)}
                  onEditLast={getLastEditableMessage}
                />
              </section>

              {threadParent ? (
                <ChatThreadPane
                  key={canDraftChat ? `${chatDraftScope}:${threadParent.id}` : undefined}
                  draftAction={replyThread ? draftAction(replyThread.id) : undefined}
                  parentMessage={threadParent}
                  replies={threadReplies}
                  project={activeProjectChat}
                  users={chatUsers}
                  projects={accessibleProjects}
                  studioConnectors={studioConnectors}
                  currentUserId={effectiveCurrentUserId}
                  customerContext={isCustomer}
                  onClose={() => setThreadParentId(null)}
                  onSend={(submission) => submitMessage(submission, threadParent.id)}
                  onToggleReaction={toggleReaction}
                  onDeleteMessage={deleteMessage}
                  onEditMessage={editMessage}
                  onMarkUnread={markMessageUnread}
                  onNotify={notify}
                />
              ) : null}
            </div>
          </>
        ) : activeView === "projects" ? (
          <ChatProjectList
            projects={isEmptyPreview ? [] : projectListProjects}
            messages={isEmptyPreview ? [] : messages}
            users={chatUsers}
            clientName={selectedClientName}
            showCompanyChat={!isCustomer && Boolean(selectedClientName)}
            onProjectSelect={selectProject}
            onCompanyChat={() => {
              if (selectedClientName) {
                selectCompanyChat(selectedClientName);
              }
            }}
            onCustomerSettings={() => setIsCustomerSettingsOpen(true)}
            onProjectMarkRead={(projectId) =>
              markRailTargetRead({ type: "project", projectId })
            }
            role={selectedRole}
          />
        ) : (
          <ChatGlobalView
            view={activeView}
            currentUserId={effectiveCurrentUserId}
            projects={accessibleProjects}
            messages={messages}
            users={chatUsers}
            directConversations={visibleDmConversations}
            groupConversations={visibleGroupConversations}
            customerContext={isCustomer}
            onConversationSelect={selectDirectConversation}
            onGroupConversationSelect={selectGroupConversation}
            onConversationMarkRead={markConversationRead}
            onMessageSelect={selectSearchResult}
          />
        )}
      </section>



      {isSettingsOpen && selectedProject ? (
        <ProjectMemberSettings
          project={selectedProject}
          users={chatUsers}
          companyUsers={selectedProjectCompanyUsers}
          canManage={false}
          onClose={() => setIsSettingsOpen(false)}
          onProjectChange={updateProject}
        />
      ) : null}

      {isConnectorSettingsOpen && selectedProject && !isCustomer ? (
        <ProjectConnectorSettings
          project={selectedProject}
          studioName={studio.details.name}
          studioConnectors={studioConnectors}
          onClose={() => setIsConnectorSettingsOpen(false)}
          onNotify={notify}
          onProjectChange={updateProject}
        />
      ) : null}

      {isCustomerSettingsOpen && selectedClient ? (
        <CustomerSettings
          clientName={selectedClient.name}
          status={selectedClient.status}
          projects={selectedClientProjects}
          companyUsers={selectedClientUsers}
          onClose={() => setIsCustomerSettingsOpen(false)}
          onStatusChange={(status) => {
            setClients((current) => current.map((client) =>
              client.name === selectedClient.name ? { ...client, status } : client,
            ));
          }}
          onNotify={notify}
        />
      ) : null}

      {isShortcutSheetOpen ? (
        <ShortcutSheet onClose={() => setIsShortcutSheetOpen(false)} />
      ) : null}

      {toast ? <div className="chat-toast label-s-semibold" role="status">{toast}</div> : null}
      </main>
    </div>
  );
}

function formatViewTitle(view: ChatRailView) {
  if (view === "dms") {
    return "Direct messages";
  }

  return view[0].toUpperCase() + view.slice(1);
}

function getCompanyChatId(clientName: string) {
  const clientSlug = clientName
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-|-$/gu, "");

  return `company-chat-${clientSlug}`;
}
