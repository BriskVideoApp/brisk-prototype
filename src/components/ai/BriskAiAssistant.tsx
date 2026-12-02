"use client";

import { chatDraftAudience, chatDraftHref } from "@/components/chat/chat-reply-draft";

import { MagnificStockPreview } from "@/components/stock-footage/MagnificStockPreview";

import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { useProjectReferenceSources } from "@/components/studio-references/useStudioReferences";
import { maxPlaybookCharacters } from "@/data/studio-ai-playbook";
import { briefReferenceImageLimit } from "@/backend/ask-brisk-draft";
import { selectProjectBrief } from "@/data/prototype-state";
import { workFor } from "@/data/studio-work";
import { sharedScriptAccess } from "@/backend/shared-script";
import { useMediaLibrary } from "@/components/media/MediaLibraryContext";
import { requestsVideoDraft, videoDraftPrompt } from "@/data/video-draft";
import { useVideoDraftRun } from "./useVideoDraftRun";
import { askStudio, wantsMail, type StudioSource } from "./studio-question";
import { StudioVideoProposal } from "./StudioVideoProposal";
import { prepareGmail, connectGmail, disconnectGmail, type GmailSession } from "./studio-gmail";
import { useProjectTiming } from "@/components/project-timing/ProjectTimingContext";
import { studioDay } from "@/data/today/studio-schedule";
import { Fragment } from "react";
import { AskBriskSendButton } from "./AskBriskSendButton";
import { useConfirmation } from "../../../Brisk DS/src/app/components/ConfirmationDialog";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { IconButton } from "../../../Brisk DS/src/app/components/IconButton";
import { AskBriskInsights } from "./AskBriskInsights";
import { ApprovalReminderReview } from "./ApprovalReminderReview";
import { briefProgressLabels, getAskInsights, getAskProjectResponse, groupBriefQuestions, type AskInsight } from "@/data/ask-brisk";
import { BriskAiProgress } from "./BriskAiProgress";
import { getProjectStageHref } from "@/data/project-fixtures";
import { clientNewVideoScriptProject } from "@/data/prototype-scenarios";
import { StoryboardPicture } from "./StoryboardPicture";
import { BriskPassageEditor, type PassageRewrite } from "./BriskPassageEditor";
import { requestPassageRewrite } from "./requestPassageRewrite";
import { scriptVisualEdits, scriptVisuals, scriptWordsVersion } from "@/data/script-visuals";
import { asksForStockFootage, isStockSearchFollowUp, readScriptStockResults, type MagnificStockClip } from "@/data/stock-footage";
import { scriptBriefContext } from "@/data/script-brief-context";
import { briefClarifyingQuestions } from "@/data/brief";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Popover } from "../../../Brisk DS/src/app/components/Popover";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { useBriskAi, useScopedAiState } from "@/components/ai/BriskAiContext";
import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";
import { useStudioSettings } from "@/components/settings/StudioSettingsContext";
import { DsIcon, type DsIconName } from "@/components/video-review/DsIcon";
import {
  filmmakerModes,
  getAutomaticBriskAiSources,
  getMockBriskAiResponse,
  mockBriskAiChatHistory,
  optionalBriskAiSources,
  type BriskAiResponse,
  type BriskAiSource,
  type BriskAiSourceKind,
  type BriskAiStage,
  type FilmmakerMode,
  type FilmmakerModeId,
  type MockBriskAiChat,
} from "@/data/brisk-ai";
import { canActOnProject } from "@/data/prototype-access";
import { getDemoProject } from "@/data/projects";

type AssistantMessageStatus = "ready" | "using" | "used" | "retrying";
type ResponseAction = "use" | "retry";

const draftScriptWords = { label: "Draft the words", prompt: "Draft the words for this script from the Brief." };

function scriptQuickPrompts(hasWords: boolean, hasDraft: boolean, hasVisuals: boolean) {
  if (!hasWords && !hasDraft) return [
    draftScriptWords,
    { label: "Try an opening", prompt: "Write a short opening for this video from the Brief that makes the audience want to keep watching." },
  ];
  if (!hasDraft && hasVisuals) return [
    { label: "Find stock footage", prompt: "Find stock footage for a visual in this Script." },
    { label: "Describe visuals", prompt: "Write a short description for each relevant row in the Visuals column. Use the latest sketches or notes where available. Replace the descriptions already there." },
    { label: "Simplify visuals", prompt: "Clean up the Visuals column. Remove duplicate descriptions and keep one clear description for each affected row." },
    { label: "Use existing footage", prompt: "Tell me how we could use existing footage for this script. If you can’t see the footage, list the shots we’d need to look for." },
  ];
  const target = hasDraft ? "the latest draft in this chat" : "the Words column of this Script";
  return [
    hasDraft
      ? { label: "Stronger opening", prompt: `Give ${target} a stronger opening. Keep the main message and return the revised script words.` }
      : { label: "Add visuals", prompt: "Suggest a simple storyboard for the current Words column. Match each image to the lines it supports and keep the words as they are." },
    { label: "Make it shorter", prompt: `Shorten ${target}. Keep the main message and return the revised script words.` },
    { label: "Use Client’s voice", prompt: `Rewrite ${target} in the Client’s voice. Use the Brief and any tone guidance I’ve shared. Return the revised script words.` },
  ];
}

type AssistantMessage = { id: string; chatDraftHandoff?: true } & (
  | { role: "user"; body: string }
  | {
      role: "assistant";
      response: BriskAiResponse;
      status: AssistantMessageStatus;
      editableDraft: string;
      addedStockIds?: number[];
    }
);

type ConversationStateId = "default" | "failure" | "insufficient" | "profile-learning";
type SourcePickerView = "sources";
type ChatHistoryPeriod = MockBriskAiChat["period"];

type ChatHistoryItem = Omit<MockBriskAiChat, "messages"> & {
  messages: AssistantMessage[];
};

type CurrentAiContext = {
  projectId: string | null;
  projectName: string | null;
  clientName: string | null;
  stage: BriskAiStage;
};

type LauncherPosition = {
  x: number;
  y: number;
};

type LauncherDrag = {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
  moved: boolean;
};

const launcherPositionStorageKey = "brisk-ai-launcher-position-v1";
const launcherDragThreshold = 5;

export function BriskAiAssistant({ showLauncher = false }: { showLauncher?: boolean }) {
  const { confirm, confirmationDialog } = useConfirmation();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { selectedRole } = usePrototypeRole();
  const { studioPreviewAccess, productionStudioRole, getOnboardedBearer, withReferenceClient } = usePrototypeState();
  const { addVoiceover } = useMediaLibrary();
  const { studio } = useStudioSettings();
  const {messages:timing, getDeliveryAgreement} = useProjectTiming();
  const {
    sessionKey, assistantName, getStageExcerpt, model, insights: workloadInsights, markInsightsSeen, briefStates, setBriefState, getBriefHandler,
    scriptPromptContext,
    handoffToBrief, queueChatDraft, setAssistantView, dismissedInsightKeys,
    applyResponseDraft,
    closeAssistant,
    minimiseAssistant,
    conversationModeId,
    openAssistant,
    openRequest,
    playbook, standardInstructions,
    view,
  } = useBriskAi();
  const routeContext = useMemo(() => {
    const context = getCurrentAiContext(pathname);
    if (pathname === "/chat" && searchParams.get("project")) { context.projectId = searchParams.get("project"); context.stage = "project"; }
    const project = model.projects.find((entry) => entry.id === context.projectId);
    return { ...context, projectName: project?.name ?? null, clientName: project?.clientName ?? null };
  }, [model.projects, pathname, searchParams]);
  const [scope, setScope] = useScopedAiState("scope", "current");
  const [chooseReminder, setChooseReminder] = useState(false);
  const [showBriefing, setShowBriefing] = useState(false);
  const [reminder, setReminder] = useState<AskInsight | null>(null);
  const [conversationContext, setConversationContext] = useScopedAiState<CurrentAiContext>("context", routeContext);
  const [chatHistory, setChatHistory] = useScopedAiState<ChatHistoryItem[]>("history", () => selectedRole === "Studio Staff" ? mockBriskAiChatHistory.map(hydrateMockChat) : []);
  const [activeChatId, setActiveChatId] = useScopedAiState<string | null>("active", null);
  const [isHistoricalConversation, setIsHistoricalConversation] = useScopedAiState("historical", false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [historyQuery, setHistoryQuery] = useState("");
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [manualSources, setManualSources] = useScopedAiState<BriskAiSource[]>("sources", () => optionalBriskAiSources.map((source) => ({ ...source, selected: false })));
  const [messages, setMessages] = useScopedAiState<AssistantMessage[]>("messages", []);
  const [inputValue, setInputValue] = useScopedAiState("input", "");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDraftingScriptWords, setIsDraftingScriptWords] = useState(false);
  const [sourcePickerView, setSourcePickerView] = useState<SourcePickerView | null>(null);
  const [sourceQuery, setSourceQuery] = useState("");
  const [promotedSourceId, setPromotedSourceId] = useState<string | null>(null);
  const [hiddenContextSourceIds, setHiddenContextSourceIds] = useState<string[]>([]);
  const [previewSourceId, setPreviewSourceId] = useState<string | null>(null);
  const [conversationState, setConversationState] = useState<ConversationStateId>("default");
  const [toast, setToast] = useState("");
  const [launcherPosition, setLauncherPosition] = useState<LauncherPosition | null>(null);
  const [isLauncherDragging, setIsLauncherDragging] = useState(false);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const sourceAnchorRef = useRef<HTMLDivElement>(null);
  const historyAnchorRef = useRef<HTMLDivElement>(null);
  const [pendingScriptRequest, setPendingScriptRequest] = useState<{ projectId: string; prompt: string } | null>(null);
  const handledRequestIdRef = useRef<number | null>(null);
  const stageRequest = useRef<AbortController | null>(null);
  const responseTimerRef = useRef<number | null>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const launcherDragRef = useRef<LauncherDrag | null>(null);
  const suppressLauncherClickRef = useRef(false);
  const isMinimised = view === "minimised";
  const showRestoreLauncher = isMinimised || (showLauncher && view === "closed");
  const isStandaloneDocument = pathname.startsWith("/print/") || pathname.startsWith("/share/call-sheet/");
  const automaticSources = useMemo(() => getAutomaticBriskAiSources({
    clientName: scope === "current" ? conversationContext.clientName : null,
    projectName: scope === "current" ? conversationContext.projectName : null,
    stage: scope === "current" ? conversationContext.stage : "workspace",
    studioName: studio.details.name,
  }), [conversationContext.clientName, conversationContext.projectName, conversationContext.stage, scope, studio.details.name]);
  const contextProject = model.projects.find((project) => project.id === conversationContext.projectId);
  const studioAccess = studioPreviewAccess === "ready" && selectedRole === "Studio Staff";
  const workspaceId = model.state.session.activeWorkspaceId;
  const { run: videoDraftRun, start: startVideoDraft, resume: resumeVideoDraft } = useVideoDraftRun(workspaceId, getOnboardedBearer, addVoiceover);
  const visibleVideoDraft = scope === "current" && videoDraftRun?.projectId === contextProject?.id ? videoDraftRun : null;
  const sharedWork = process.env.NEXT_PUBLIC_BRISK_SHARED_SCRIPT === "enabled" && studioAccess && !productionStudioRole
    ? workFor(workspaceId) : undefined;
  const canRunVideoDraft = Boolean(contextProject && scope === "current" && !isHistoricalConversation
    && contextProject.id === routeContext.projectId && contextProject.id !== clientNewVideoScriptProject.id
    && sharedWork?.hasProject(contextProject.id) && canActOnProject(model.viewer, contextProject, model.state, "edit", "script"));
  const studioScope = studioAccess && (scope === "everywhere" || (!conversationContext.projectId && scope !== "workload" && pathname !== "/today"));
  const scopedProjects = studioScope || scope === "everywhere" ? model.projects : scope === "workload" || !conversationContext.projectId ? model.workloadProjects : contextProject ? [contextProject] : [];
  const allScopedInsights = getAskInsights(scopedProjects, selectedRole === "Customer", model.priorities);
  const scopedInsights = allScopedInsights.filter((insight) => !dismissedInsightKeys.includes(`${insight.id}:${insight.fingerprint}`));
  const workloadSource: BriskAiSource = { id: "permitted-projects", label: "Project statuses", kind: "record", context: "automatic", required: true,
    selected: true, available: true, clientVisible: true, preview: `${scopedProjects.length} permitted projects in this scope`, detail: "Uses the current Stage statuses and production flow of the projects available to you. This prototype does not monitor external services." };
  const visibleAutomaticSources = (scope !== "current" || !conversationContext.projectId ? [workloadSource] : automaticSources).filter((source) =>
    (scope !== "current" || !conversationContext.projectId || contextProject)
    && (selectedRole === "Studio Staff" || source.clientVisible)
    && (selectedRole === "Studio Staff" || !["current-script", "current-edit", "current-brief"].includes(source.id) || source.id === `current-${conversationContext.stage}`))
    .map((source) => {
      if (source.id === "current-project") return { ...source, preview: contextProject?.name ?? "Current project", detail: "Project status and production flow. Open the linked Stage in an answer to inspect its source." };
      if (["current-brief", "current-script", "current-edit"].includes(source.id)) return { ...source, detail: "The work available to you in this project. Its status is shown on the project Stage; no version or approval is inferred." };
      return source;
    });
  const manualSourceScope = scope === "current" ? conversationContext.projectId ?? "workspace" : scope;
  const visibleManualSources = manualSources.filter((source) => (source.id.startsWith("added-link:") || source.id.startsWith("added-file:"))
    ? (source.id.startsWith(`added-link:${manualSourceScope}:`) || source.id.startsWith(`added-file:${manualSourceScope}:`)) && (scope !== "current" || !conversationContext.projectId || Boolean(contextProject))
    : scope === "current" && conversationContext.projectId === "loom-launch-film" && contextProject
      && (selectedRole === "Studio Staff" || source.clientVisible));
  const visibleChatHistory = chatHistory.filter((chat) => chat.projectId ? model.projects.some((project) => project.id === chat.projectId) : chat.id.startsWith("brisk-ai-chat-"));
  const sharedBrief = scope === "current" && conversationContext.stage === "brief" && contextProject
    ? briefStates[contextProject.id] : undefined;
  const briefMessages = sharedBrief?.messages ?? [];
  const canEditBrief = Boolean(contextProject && model.viewer && (model.viewer.role !== "Studio Freelancer"
    || canActOnProject(model.viewer, contextProject, model.state, "edit", "brief")));
  const isSharedBrief = scope === "current" && conversationContext.stage === "brief" && Boolean(contextProject);
  const isConnectedBrief = isSharedBrief && contextProject
    ? Boolean(getBriefHandler(contextProject.id)?.isConnectedIntake) : false;
  const briefProgress = sharedBrief?.progress;
  const isBriefReplyPending = Boolean(briefProgress);
  const lastBriefTurn = briefMessages.filter(message => !message.scope).at(-1);
  const scopeLabel = studioScope ? "Your Studio" : scope === "everywhere" ? "All permitted projects" : scope === "workload" || !conversationContext.projectId
    ? selectedRole === "Customer" ? "Your projects" : "Your workload" : contextProject
      ? `${contextProject.clientName} · ${contextProject.name} · ${conversationContext.stage === "edit" && contextProject.videoType === "animation" ? "Animation" : contextProject.assistantStages.find((stage) => stage.key === conversationContext.stage)?.label ?? "Project"}` : "Project unavailable";
  const insightSeenKeys = scopedInsights.slice(0, 6).map((insight) => `${insight.id}:${insight.fingerprint}`).join("\n");
  useEffect(() => {
    if ((view === "compact" || view === "panel") && showBriefing && insightSeenKeys) markInsightsSeen(insightSeenKeys.split("\n"));
  }, [insightSeenKeys, markInsightsSeen, showBriefing, view]);
  const activeChatTitle = activeChatId ? chatHistory.find((chat) => chat.id === activeChatId)?.title ?? "New chat" : "New chat";
  const referenceSources = useProjectReferenceSources(
    (view === "panel" || view === "compact") && scope === "current" && ["brief", "script", "edit"].includes(conversationContext.stage),
    contextProject?.id,
  );
  const allVisibleSources = [...visibleAutomaticSources, ...visibleManualSources, ...referenceSources];
  const selectedSources = allVisibleSources.filter((source) => source.selected && source.available);
  const visibleContextSources = selectedSources.filter((source) => !hiddenContextSourceIds.includes(source.id));
  const selectedApproach = getSelectedApproach(conversationModeId, playbook.customModeName, playbook.customModeBehaviour);
  const previewSource = previewSourceId ? allVisibleSources.find((source) => source.id === previewSourceId) ?? null : null;
  const composerSources = visibleContextSources.filter((source) => source.context === "manual");
  const chipSources = [...composerSources, ...referenceSources];
  const shownContextSources = getCompactContextSources(chipSources, promotedSourceId).slice(0, 3);
  const previewIsAnchoredToChip = previewSource ? shownContextSources.some((source) => source.id === previewSource.id) : false;
  const assistantMessages = isSharedBrief ? messages.filter(message => message.chatDraftHandoff) : messages;
  const hasConversationContent = assistantMessages.length > 0 || (isSharedBrief && briefMessages.length > 0)
    || isProcessing || isBriefReplyPending || Boolean(visibleVideoDraft) || conversationState !== "default";

  const stage = conversationContext.stage;
  const isProductionStage = stage === "script" || stage === "storyboard" || stage === "shoot" || stage === "edit" || stage === "masters";
  const connectedStage = studioPreviewAccess === "ready" && scope === "current" && isProductionStage && Boolean(contextProject);
  const connectedStudio = studioAccess && !connectedStage && !isSharedBrief;
  const lastMessage = messages.at(-1);
  const lastResponse = lastMessage?.role === "assistant" ? lastMessage.response : undefined;
  const stockThread = studioAccess && connectedStage && stage === "script" && (lastResponse?.stockSearch || lastResponse?.stock)
    && (!lastResponse.visualVersionQuery || !scriptPromptContext?.versionQuery || lastResponse.visualVersionQuery === scriptPromptContext.versionQuery)
    ? lastResponse : undefined;
  const [mailSession,setMailSession] = useState<{key:string; session:GmailSession}|null>(null);
  const emailContext=useRef<{key:string; sources:StudioSource[]}|null>(null);
  const gmail = mailSession?.key===sessionKey ? mailSession.session : null;
  const [mailError,setMailError]=useState("");
  const [googleReady,setGoogleReady]=useState(false);
  const [mailPending,setMailPending]=useState(false);
  useEffect(()=>{
    if (!connectedStudio || view==="closed" || !messages.some(m=>m.role==="assistant" && m.response.connectMail)) return;
    let active=true;
    prepareGmail().then(()=>{if(active)setGoogleReady(true);}).catch(()=>{if(active)setMailError("Google sign-in could not load.");});
    return ()=>{active=false;};
  },[connectedStudio,view,messages]);
  useEffect(()=>()=>{ stageRequest.current?.abort(); emailContext.current=null; setMailSession(null); setMailError(""); },[sessionKey]);
  const pendingBriefSources = visibleManualSources.filter(source => source.selected && source.available
    && !briefMessages.some(message => message.attachments?.some(attachment => attachment.id === source.id)));
  const canSendBriefSources = isConnectedBrief && canEditBrief && pendingBriefSources.length > 0;
  const [studioHandoff,setStudioHandoff]=useState<{key:string;prompt:string}|null>(null);
  const submitPrompt = useCallback((requestedPrompt?: string, draft = false, connectedMail?:GmailSession, firstScriptDraft = false) => {
    const prompt = (requestedPrompt ?? inputValue).trim();
    if (conversationContext.projectId && !contextProject) return;
    if ((!prompt && !draft && !canSendBriefSources) || isProcessing || isBriefReplyPending) return;

    function recordPrompt(handoff?: { label: string; href: string }) {
      const now = Date.now();
      const userMessage: AssistantMessage = {
        id: `brisk-ai-user-${now}`,
        role: "user",
        body: prompt,
        ...(handoff ? { chatDraftHandoff: true } : {}),
      };
      const chatId = activeChatId ?? `brisk-ai-chat-${now}`;
      const nextMessages = [...messages, userMessage];
      if (handoff) nextMessages.push({
        id: `brisk-ai-assistant-${now}`,
        role: "assistant",
        chatDraftHandoff: true,
        response: {
          title: "Chat draft",
          body: "You can review this request and its draft in project Chat.",
          citations: [],
          links: [handoff],
        },
        status: "ready",
        editableDraft: "",
      });

      setMessages(nextMessages);
      setActiveChatId(chatId);
      setChatHistory((current) => upsertChatHistoryItem(current, {
        id: chatId,
        title: current.find((chat) => chat.id === chatId)?.title ?? generateMockChatTitle(prompt),
        period: "Today",
        clientName: conversationContext.clientName ?? "Studio workspace",
        projectId: conversationContext.projectId,
        projectName: conversationContext.projectName ?? "General project work",
        stage: conversationContext.stage,
        manualSourceIds: manualSources.filter(source => source.selected).map(source => source.id),
        messages: nextMessages,
      }));
      setInputValue("");
      return chatId;
    }

    const chatAudience = !draft && !firstScriptDraft ? chatDraftAudience(prompt) : null;
    if (chatAudience && contextProject && contextProject.status !== "Archived" && scope === "current" && !isHistoricalConversation
      && contextProject.id === routeContext.projectId && sharedWork?.hasProject(contextProject.id)) {
      const href = chatDraftHref(contextProject.id, chatAudience);
      recordPrompt({ label: chatAudience === "external" ? "Open client Chat" : "Open internal Chat", href });
      queueChatDraft({ id: crypto.randomUUID(), projectId: contextProject.id, channel: chatAudience, prompt });
      closeAssistant();
      router.push(href);
      return;
    }

    if (!draft && !firstScriptDraft && canRunVideoDraft && contextProject && sharedWork && requestsVideoDraft(prompt)) {
      if (videoDraftRun?.progress) return;
      const projectId = contextProject.id;
      const actor = model.state.session.activeUserId;
      const brief = selectProjectBrief(model.state, projectId);
      setInputValue("");
      setAssistantView("panel");
      setShowBriefing(false);
      setConversationState("default");
      startVideoDraft({
        projectId, projectName: contextProject.name, prompt,
        brief: brief ? scriptBriefContext({ fields: brief.fields, excludedFieldIds: brief.configuration.excludedFieldIds,
          logline: briefStates[projectId]?.logline?.text }).slice(0, 10000) : "",
        guidance: [playbook.customInstructions, selectedApproach.description, playbook.creativePrinciples,
          playbook.productionPrinciples, playbook.alwaysConsider, playbook.avoid && `Avoid: ${playbook.avoid}`]
          .filter(Boolean).join("\n").slice(0, maxPlaybookCharacters),
        voicePreference: brief?.configuration.excludedFieldIds.includes("voiceover") ? "" : brief?.fields.voiceover.value ?? "",
        access: sharedScriptAccess(withReferenceClient, workspaceId, projectId, actor, () => sharedWork.sync()),
        flush: async () => {
          const writer = getStageExcerpt(projectId, "script")?.sharedScript;
          if (writer) return writer.save();
          if (localStorage.getItem(`brisk-script-pending:${workspaceId}:${projectId}:${actor}`))
            throw new Error("Open the Script and save your pending edits before starting the video draft.");
          return 0;
        },
        openScript: href => {
          if (getCurrentAiContext(window.location.pathname).projectId === projectId) router.push(href);
        },
      });
      return;
    }

    if (studioAccess && contextProject && scope==="current" && !draft &&
      (wantsMail(prompt) || /\b(across (?:the |my |our )?(?:studio|projects)|whole studio|how many videos|(?:project|studio) chat|what (?:do we have|needs me) today)\b/i.test(prompt))) {
      setScope("everywhere"); setStudioHandoff({key:sessionKey,prompt}); return;
    }
    setAssistantView("panel");
    setShowBriefing(false);
    const briefHandler = isSharedBrief && contextProject ? getBriefHandler(contextProject.id) : null;
    if (draft && !briefHandler?.isConnectedIntake) return;
    if (isSharedBrief && contextProject && (!canEditBrief || (!briefHandler?.isConnectedIntake
      && /where.*(?:project|up to)|what.*(?:next|waiting|approve|attention)|summari[sz]e|deadline|internal|costs|rates/iu.test(prompt)))) {
      const restricted = selectedRole !== "Studio Staff" && /internal|staff.only|costs|rates|other client|owner|management/iu.test(prompt);
      const response = restricted ? { body: "I can only use the information available to you. Internal notes and restricted business information are excluded.", links: [] }
        : getAskProjectResponse(prompt, [contextProject], allScopedInsights, selectedRole === "Customer");
      const answer = !canEditBrief && !/where|what|summari[sz]e|deadline|internal|costs|rates/iu.test(prompt)
        ? "This Brief is read only for your assignment. I have not changed its answers. You can ask about project progress."
        : [response.body, ...("categoryRows" in response ? response.categoryRows?.map((row) => `${row.label}: ${row.body}`) ?? [] : [])].join("\n\n");
      setBriefState(contextProject.id, (current) => ({ ...current, messages: [...(current.messages ?? []),
        { id: `brief-question-${Date.now()}`, role: "client", body: prompt, authorLabel: "You", createdAt: "Now", scope: "project" },
        { id: `brief-answer-${Date.now()}`, role: "ai", body: answer, createdAt: "Now", scope: "project", sources: response.links },
      ] }));
      setInputValue(""); return;
    }
    if (isSharedBrief && contextProject) {
      if (!canEditBrief) return;
      if (briefHandler) {
        const attachments = pendingBriefSources.map((source) => ({
          id: source.id, kind: source.kind === "video" ? "reference_video" as const : "document" as const, label: source.label, source: source.preview,
        }));
        if (draft) briefHandler.draft(prompt || attachments.length ? { prompt, attachments } : undefined);
        else briefHandler.submit(prompt, attachments);
      } else {
        handoffToBrief(contextProject.id, prompt);
        router.push(getProjectStageHref(contextProject.id, "brief"));
      }
      setInputValue("");
      return;
    }
    if (/\b(draft|create|build|write|fill)\s+(?:(?:out|a|an|the|project|video|new)\s+)*brief\b/iu.test(prompt) && contextProject && canEditBrief) {
      handoffToBrief(contextProject.id, prompt);
      router.push(getProjectStageHref(contextProject.id, "brief"));
      setInputValue("");
      return;
    }
    if (/remind|reminder/iu.test(prompt)) {
      const candidates = allScopedInsights.filter((insight) => insight.reviewStage);
      if (selectedRole === "Studio Staff" && candidates.length === 1) {
        setReminder(candidates[0]); setInputValue(""); return;
      }
      if (selectedRole === "Studio Staff" && candidates.length > 1) { setChooseReminder(true); setInputValue(""); return; }
    }
    const chatId = recordPrompt();
    setConversationState("default");
    setIsDraftingScriptWords(firstScriptDraft);
    setIsProcessing(true);

    const finishReply = (response: BriskAiResponse) => {
      const assistantMessage: AssistantMessage = {
        id: `brisk-ai-assistant-${Date.now()}`,
        role: "assistant",
        response,
        status: "ready",
        editableDraft: response.draft ?? "",
      };

      setMessages(current => [...current, assistantMessage]);
      setChatHistory((history) => history.map((chat) => chat.id === chatId ? { ...chat, messages: [...chat.messages, assistantMessage] } : chat));
      setIsProcessing(false);
    };
    if (connectedStudio) {
      stageRequest.current?.abort();
      const controller=new AbortController();
      stageRequest.current=controller;
      const run=async()=>{
        const token=await getOnboardedBearer();
        if(!token) throw new Error("Sign in to Brisk to ask about your Studio.");
        const history=messages.slice(-6).map(m=>({role:m.role,text:(m.role==="user"?m.body:m.response.body).slice(0,1600)}));
        const lastQuestion=history.filter(h=>h.role==="user").at(-1)?.text ?? "";
        const mailKey=sessionKey+":"+chatId+":"+(connectedMail ?? gmail)?.account;
        const previousMail=emailContext.current?.key===mailKey ? emailContext.current.sources : [];
        const priorMail=(wantsMail(lastQuestion) || previousMail.length>0) && /\b(that|this|it|her|his|their|those|one|same|yes|from it)\b/i.test(prompt);
        const personal = (scope==="workload" || pathname==="/today" || /\b(my (?:videos?|tasks?|schedule|workload)|assigned to me)\b/i.test(prompt)) && !/\b(studio|team|we)\b/i.test(prompt);
        const response=await askStudio({state:model.state,projects: !conversationContext.projectId && /\b(we|our studio|our team)\b/i.test(prompt) ? model.projects : scopedProjects,
          chatUserId:model.viewer?.chatUserId, studioWide:studioScope,
          personal,person:model.viewer?.personId ?? undefined,day:studioDay(studio.details.timezone),prompt,history,
          timing,delivery:p=>{
            const value=getDeliveryAgreement(p).agreedDate || p.deadlineAt;
            if(!value || /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
            const instant=new Date(value);
            return Number.isFinite(instant.getTime()) ? studioDay(studio.details.timezone,instant) : "";
          },token,signal:controller.signal,gmail:connectedMail ?? gmail,priorMail,previousMail,rememberMail:sources=>{if (!controller.signal.aborted) emailContext.current={key:mailKey,sources};}});
        if(!controller.signal.aborted) finishReply(response);
      };
      void run().catch(e=>{if(!controller.signal.aborted) finishReply({title:"",body:e instanceof Error?e.message:"Brisk could not check these sources.",citations:[]});});
      return;
    }
    if (connectedStage && isProductionStage && contextProject) {
      stageRequest.current?.abort();
      const controller = new AbortController();
      stageRequest.current = controller;
      const explicitStockSearch = stage === "script" && !firstScriptDraft && asksForStockFootage(prompt);
      const previousStock = stockThread?.stock;
      const refineStock = Boolean(stockThread && !firstScriptDraft
        && (explicitStockSearch || isStockSearchFollowUp(prompt)));
      const changesRow = /\b(?:row|line)\s*#?\s*\d+\b/i.test(prompt);
      const targetStockRow = refineStock && !changesRow ? previousStock?.rowId : undefined;
      const stockFollowUp = refineStock ? changesRow ? {} : {
        query: previousStock?.query,
        clipIds: previousStock?.clips.map(clip => clip.id),
      } : undefined;
      const send = async () => {
        const token = await getOnboardedBearer();
        if (!token) throw new Error("Sign in to Brisk to ask about this stage.");
        const brief = selectProjectBrief(model.state, contextProject.id);
        const stageExcerpt = getStageExcerpt(contextProject.id, stage);
        const records = [{ label: "Project stages", text: JSON.stringify(contextProject.assistantStages.map(({ label, status }) => ({ label, state: status.state, reviewedVersion: status.reviewVersion, approvedAt: status.approvedAt, assignedTo: status.assignedTo }))) }];
        if (brief) records.push({ label: "Working Brief", text: stage === "script" ? scriptBriefContext({
          fields: brief.fields, excludedFieldIds: brief.configuration.excludedFieldIds,
          messages: briefStates[contextProject.id]?.messages, logline: briefStates[contextProject.id]?.logline?.text,
        }) : JSON.stringify(Object.values(brief.fields)
          .filter(field => field.value && field.id !== "referenceVideos" && !brief.configuration.excludedFieldIds.includes(field.id)).map(({ label, value, source }) => ({ label, value, source }))) });
        const sharedScriptRevision = await stageExcerpt?.sharedScript?.save();
        const sharedEditRevision = await stageExcerpt?.sharedEdit?.save();
        if (stageExcerpt && !stageExcerpt.sharedScript && !stageExcerpt.sharedEdit) records.push(stageExcerpt);
        if (composerSources.length || referenceSources.length) {
          records.push({ label: referenceSources.length && !composerSources.length ? "Studio reference notes" : "Attached references", text: JSON.stringify([
            ...referenceSources.map(source => ({ label: source.label, studioNotes: source.detail, availableMaterial: "Studio notes only" })),
            ...composerSources.map(source => ({ label: source.label, kind: source.kind, contentsAvailable: false })),
          ]) });
        }
        const history = messages.slice(-6).map(message => ({ role: message.role, text: (message.role === "user" ? message.body
          : [message.response.body, message.response.storyboardFrames?.map((frame, index) => `${index + 1}. ${frame.caption}`).join("\n"), message.editableDraft].filter(Boolean).join("\n")).slice(0, stage === "script" ? 3000 : 700) }));
        const image = stage === "edit" && /review|watch|frame|visual|opening|pacing|look at|check (?:the|this|my) cut/iu.test(prompt)
          ? await stageExcerpt?.captureFrames?.() : undefined;
        controller.signal.throwIfAborted();
        const reply = await fetch("/api/test/ask-brisk/stage", {
          method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId: model.state.session.activeWorkspaceId, projectId: contextProject.id,
            projectName: contextProject.name, stage, prompt, history, firstScriptDraft: firstScriptDraft || undefined,
            stockRowId: targetStockRow, stockFollowUp,
            sharedScriptVersion: stageExcerpt?.sharedScript?.version, sharedScriptRevision, sharedEditVersion: stageExcerpt?.sharedEdit?.version, sharedEditRevision,
            referenceImage: image && image.length <= briefReferenceImageLimit ? image : undefined,
            studioGuidance: selectedRole === "Studio Staff" ? [
              playbook.customInstructions, selectedApproach.description, playbook.creativePrinciples, playbook.productionPrinciples,
              playbook.alwaysConsider, playbook.avoid && `Avoid: ${playbook.avoid}`, `${playbook.tone}. ${playbook.responseLength} replies.`,
            ].filter(Boolean).join("\n").slice(0, maxPlaybookCharacters) : standardInstructions,
            records: records.map(({ label, text }) => ({ label: label.slice(0, 150), text: text.length > 10000 ? text.slice(0, 9950) + " [excerpt continues in source]" : text })) }),
          signal: controller.signal, redirect: "error", mode: "same-origin", cache: "no-store",
        });
        if (reply.status === 409 && (stageExcerpt?.sharedScript || stageExcerpt?.sharedEdit)) {
          const problem = await reply.clone().json().catch(() => null);
          if (problem?.error?.code === "SCRIPT_CHANGED") throw new Error("A teammate updated the Script. Reload the latest Script and try again.");
          if (problem?.error?.code === "EDIT_CHANGED") throw new Error("A teammate updated the review notes. Refresh the review and try again.");
        }
        if (firstScriptDraft && reply.status === 422) {
          const problem = await reply.clone().json().catch(() => null);
          if (problem?.error?.code === "SCRIPT_DRAFT_EMPTY") throw new Error("What is this video about? Give me the subject and I’ll draft the words.");
        }
        if (!reply.ok) throw new Error(reply.status === 409 ? "The preview AI budget is too low for another reply."
          : reply.status === 403 ? "Brisk could not verify access to this project."
          : reply.status === 422 ? "Shorten your message and try again." : "Brisk couldn’t complete this reply. Please try again.");
        const result = await reply.json();
        if (typeof result?.answer !== "string" || typeof result?.draft !== "string" || !Array.isArray(result.sourceLabels)
          || !result.sourceLabels.every((label: unknown) => typeof label === "string")) throw new Error("Brisk returned an incomplete reply. Please try again.");
        const links: Array<{ label: string; href: string }> = [];
        const sourceLabels = (result.sourceLabels as string[]).filter(label => {
          const href = label === "Working Brief" || label.startsWith("Saved Brief revision ") ? getProjectStageHref(contextProject.id, "brief")
            : (label === stageExcerpt?.label || (label === "Sampled cut frames" && stageExcerpt)) ? getProjectStageHref(contextProject.id, stage) + (stageExcerpt?.versionQuery ?? "") : null;
          if (href) links.push({ label, href });
          return !href;
        });
        if (!controller.signal.aborted) finishReply({ stageReply: true, firstScriptDraft, title: "", body: result.answer, draft: result.draft,
          stock: stage === "script" ? readScriptStockResults(result.stock) : undefined,
          stockSearch: stage === "script" && result.stockSearch === true,
          storyboardFrames: result.storyboardFrames,
          replaceVisuals: stage === "script" && result.replaceVisuals === true,
          scriptDescriptions: stage === "script" && result.replaceVisuals === true ? stageExcerpt?.scriptDescriptions : undefined,
          scriptRowIds: stage === "script" && !result.scriptCopy ? stageExcerpt?.scriptRowIds : undefined,
          visualVersionQuery: stage === "script" && !result.scriptCopy ? stageExcerpt?.versionQuery : undefined,
          visualDirection: typeof result.visualDirection === "string" ? result.visualDirection : undefined,
          sourceLabels, links, citations: [], scriptVersionQuery: result.scriptCopy && stage === "script" ? stageExcerpt?.versionQuery : undefined });
      };
      void send().catch(error => {
        if (!controller.signal.aborted) finishReply({ title: "", body: error instanceof Error ? error.message : "Brisk is unavailable.", citations: [],
          stockSearch: refineStock || explicitStockSearch, stock: refineStock && previousStock ? { ...previousStock, clips: [] } : undefined,
          visualVersionQuery: refineStock ? stockThread?.visualVersionQuery : undefined });
      });
      return;
    }

    if (responseTimerRef.current) window.clearTimeout(responseTimerRef.current);
    responseTimerRef.current = window.setTimeout(() => {
      const normalisedPrompt = prompt.toLocaleLowerCase("en-AU");

      if (normalisedPrompt.includes("fail")) {
        setConversationState("failure");
        setIsProcessing(false);
        return;
      }

      if (normalisedPrompt.includes("insufficient source") || normalisedPrompt.includes("not enough source")) {
        setConversationState("insufficient");
        setIsProcessing(false);
        return;
      }

      if (normalisedPrompt.includes("profile still learning")) {
        setConversationState("profile-learning");
        setIsProcessing(false);
        return;
      }

      const isRestrictedPrompt = selectedRole !== "Studio Staff" && /internal|staff.only|costs|rates|other client|owner|management/iu.test(prompt);
      const isCreativeRequest = /rewrite|pacing|review this edit|alternative opening|draft.*script|suggest.*angle|concise|call to action|brand profile/iu.test(prompt);
      const response = isRestrictedPrompt ? { title: "That information is not available here",
        body: "I can only use the projects and information available to you in this workspace. Internal notes and restricted business information are excluded.", citations: [] }
        : isCreativeRequest && selectedRole === "Studio Staff" && contextProject?.id === "loom-launch-film"
          ? limitResponseToSelectedSources(applyCreativeApproach(getMockBriskAiResponse(prompt, conversationContext.stage, contextProject.id), selectedApproach), selectedSources)
          : getAskProjectResponse(prompt, scopedProjects, allScopedInsights, selectedRole === "Customer");
      finishReply(response);
    }, 720);
  }, [activeChatId, conversationContext, inputValue, isProcessing, isBriefReplyPending, manualSources, messages, selectedApproach, selectedRole, selectedSources, scopedProjects, scopedInsights, contextProject, isSharedBrief, getBriefHandler, handoffToBrief, queueChatDraft, closeAssistant, isHistoricalConversation, routeContext.projectId, router, setAssistantView, canEditBrief, visibleManualSources, setBriefState, briefStates, briefMessages, allScopedInsights, scope, studioPreviewAccess, getOnboardedBearer, getStageExcerpt, model.state, playbook, standardInstructions, composerSources, referenceSources, pendingBriefSources, canSendBriefSources, connectedStage, isProductionStage, stage, connectedStudio, gmail, timing, getDeliveryAgreement, studio.details.timezone, model.viewer, model.workloadProjects, studioAccess, studioScope, model.projects,sessionKey,setScope,pathname,stockThread,canRunVideoDraft,sharedWork,videoDraftRun?.progress,startVideoDraft,withReferenceClient,workspaceId]);
  useEffect(()=>{
    if (!studioHandoff || scope!=="everywhere") return;
    setStudioHandoff(null);
    if(studioHandoff.key===sessionKey) submitPrompt(studioHandoff.prompt);
  },[studioHandoff,scope,sessionKey,submitPrompt]);

  useEffect(() => {
    if (!openRequest || handledRequestIdRef.current === openRequest.id) return;
    handledRequestIdRef.current = openRequest.id;
    const scriptProjectId = openRequest.scriptDraftProjectId;
    if (scriptProjectId && openRequest.prompt) {
      const prompt = openRequest.prompt;
      if (routeContext.projectId !== scriptProjectId || routeContext.stage !== "script") return;
      void startNewChat().then(started => {
        if (started) {
          setScope("current");
          setReminder(null);
          setChooseReminder(false);
          setPendingScriptRequest({ projectId: scriptProjectId, prompt });
        }
      });
      return;
    }
    setShowBriefing(false);
    setConversationState("default");
    if (openRequest.prompt) setInputValue(openRequest.prompt);
    if (openRequest.prompt && openRequest.submit) {
      window.setTimeout(() => submitPrompt(openRequest.prompt), 0);
    }
  }, [openRequest, submitPrompt]);

  useEffect(() => {
    if (!pendingScriptRequest) return;
    setPendingScriptRequest(null);
    if (routeContext.projectId === pendingScriptRequest.projectId && routeContext.stage === "script"
      && conversationContext.projectId === pendingScriptRequest.projectId && stage === "script" && scope === "current") {
      submitPrompt(pendingScriptRequest.prompt, false, undefined, true);
    }
  }, [pendingScriptRequest, routeContext, conversationContext.projectId, stage, scope, submitPrompt]);

  useEffect(() => {
    const target = view === "minimised" ? launcherRef : view === "compact" || view === "panel" ? promptRef : null;
    if (!target) return;
    const frame = window.requestAnimationFrame(() => target.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [view]);

  useEffect(() => {
    const thread = threadRef.current;
    if (thread) thread.scrollTo({ top: thread.scrollHeight, behavior: isSharedBrief ? "instant" : "smooth" });
  }, [isProcessing, briefProgress, isSharedBrief, messages.length, briefMessages.length, visibleVideoDraft, view]);

  useEffect(() => {
    setSourcePickerView(null);
    setSourceQuery("");
    setIsHistoryOpen(false);
    setHistoryQuery("");
    setEditingChatId(null);
    setPromotedSourceId(null);
    setHiddenContextSourceIds([]);
    setPreviewSourceId(null);
    setConversationState("default");
    setReminder(null); setChooseReminder(false); setShowBriefing(false);
    if (!isHistoricalConversation && (routeContext.projectId !== conversationContext.projectId || routeContext.stage !== conversationContext.stage)) {
      stageRequest.current?.abort();
      if (responseTimerRef.current) window.clearTimeout(responseTimerRef.current);
      setIsProcessing(false);
      const originalChat = chatHistory.find(chat => chat.projectId === routeContext.projectId && chat.stage === routeContext.stage
        && chat.messages.some(message => message.role === "user" && message.chatDraftHandoff));
      setActiveChatId(originalChat?.id ?? null);
      setMessages(originalChat ? cloneMessages(originalChat.messages) : []);
      setInputValue("");
      setConversationContext(routeContext);
    }
  }, [pathname, selectedRole, routeContext.projectId]);

  useEffect(() => {
    const handleGlobalKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (previewSourceId) setPreviewSourceId(null);
      else if (isHistoryOpen) {
        setIsHistoryOpen(false);
        setHistoryQuery("");
        setEditingChatId(null);
      }
      else if (sourcePickerView) {
        setSourcePickerView(null);
        setSourceQuery("");
      }
      else if (view === "compact" || view === "panel") closeAssistant();
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [closeAssistant, isHistoryOpen, previewSourceId, sourcePickerView, view]);

  useEffect(() => {
    if (!isHistoryOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || historyAnchorRef.current?.contains(event.target)) return;
      setIsHistoryOpen(false);
      setHistoryQuery("");
      setEditingChatId(null);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isHistoryOpen]);


  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => () => {
    stageRequest.current?.abort();
    if (responseTimerRef.current) window.clearTimeout(responseTimerRef.current);
  }, []);

  useEffect(() => {
    const storedPosition = window.sessionStorage.getItem(launcherPositionStorageKey);
    if (!storedPosition) return;

    try {
      const parsedPosition: unknown = JSON.parse(storedPosition);
      if (!isLauncherPosition(parsedPosition)) return;

      window.requestAnimationFrame(() => {
        const launcher = launcherRef.current;
        setLauncherPosition(clampLauncherPosition(
          parsedPosition,
          launcher?.offsetWidth ?? 0,
          launcher?.offsetHeight ?? 0,
        ));
      });
    } catch {
      window.sessionStorage.removeItem(launcherPositionStorageKey);
    }
  }, []);

  useEffect(() => {
    if (!launcherPosition) return;
    window.sessionStorage.setItem(launcherPositionStorageKey, JSON.stringify(launcherPosition));
  }, [launcherPosition]);

  useEffect(() => {
    if (!showRestoreLauncher) return;
    const keepLauncherInViewport = () => {
      const launcher = launcherRef.current;
      if (!launcher) return;
      setLauncherPosition((current) => {
        if (!current) return current;
        const clamped = clampLauncherPosition(current, launcher.offsetWidth, launcher.offsetHeight);
        return current.x === clamped.x && current.y === clamped.y ? current : clamped;
      });
    };

    keepLauncherInViewport();
    window.addEventListener("resize", keepLauncherInViewport);
    return () => window.removeEventListener("resize", keepLauncherInViewport);
  }, [showRestoreLauncher]);

  if (isStandaloneDocument) return null;

  const saveCurrentConversation = () => {
    if (!activeChatId || messages.length === 0) return;
    const manualSourceIds = manualSources.filter((source) => source.selected).map((source) => source.id);
    setChatHistory((current) => current.map((chat) => chat.id === activeChatId ? {
      ...chat,
      clientName: conversationContext.clientName ?? chat.clientName,
      projectId: conversationContext.projectId,
      projectName: conversationContext.projectName ?? chat.projectName,
      stage: conversationContext.stage,
      manualSourceIds,
      messages: cloneMessages(messages),
    } : chat));
  };

  const resetConversationToCurrentScreen = () => {
    setShowBriefing(false);
    if (responseTimerRef.current) window.clearTimeout(responseTimerRef.current);
    stageRequest.current?.abort();
    setActiveChatId(null);
    setMessages([]);
    setInputValue("");
    setIsProcessing(false);
    setConversationState("default");
    setConversationContext(routeContext);
    setManualSources(optionalBriskAiSources.map((source) => ({ ...source, selected: false })));
    setPromotedSourceId(null);
    setHiddenContextSourceIds([]);
    setPreviewSourceId(null);
    setSourcePickerView(null);
    setSourceQuery("");
    setIsHistoryOpen(false);
    setHistoryQuery("");
    setEditingChatId(null);
    setIsHistoricalConversation(false);
    window.requestAnimationFrame(() => promptRef.current?.focus());
  };

  const startNewChat = async () => {
    if (inputValue.trim() && !(await confirm({ title: "Discard your unsent message?", description: "Start a new chat without sending this message.", tone: "danger", confirmLabel: "Discard and start chat" }))) return false;
    saveCurrentConversation();
    resetConversationToCurrentScreen();
    return true;
  };

  const openHistoryChat = async (chatId: string) => {
    setShowBriefing(false);
    if (chatId === activeChatId) {
      setIsHistoryOpen(false);
      setHistoryQuery("");
      window.requestAnimationFrame(() => promptRef.current?.focus());
      return;
    }
    if (inputValue.trim() && !(await confirm({ title: "Discard your unsent message?", description: "Open the selected chat without sending this message.", tone: "danger", confirmLabel: "Discard and open chat" }))) return;

    const chat = chatHistory.find((candidate) => candidate.id === chatId);
    if (!chat) return;
    saveCurrentConversation();
    if (responseTimerRef.current) window.clearTimeout(responseTimerRef.current);
    stageRequest.current?.abort();
    setActiveChatId(chat.id);
    setMessages(cloneMessages(chat.messages));
    setInputValue("");
    setIsProcessing(false);
    setConversationState("default");
    setConversationContext({
      projectId: chat.projectId,
      projectName: chat.projectName,
      clientName: chat.clientName,
      stage: chat.stage,
    });
    setManualSources(optionalBriskAiSources.map((source) => ({ ...source, selected: chat.manualSourceIds.includes(source.id) })));
    setPromotedSourceId("current-project");
    setHiddenContextSourceIds([]);
    setPreviewSourceId(null);
    setSourcePickerView(null);
    setSourceQuery("");
    setIsHistoryOpen(false);
    setHistoryQuery("");
    setEditingChatId(null);
    setIsHistoricalConversation(true);
    window.requestAnimationFrame(() => promptRef.current?.focus());
  };

  const beginRenamingChat = (chat: ChatHistoryItem) => {
    setEditingChatId(chat.id);
    setRenameValue(chat.title);
  };

  const finishRenamingChat = (chatId: string) => {
    const nextTitle = renameValue.trim();
    if (nextTitle) setChatHistory((current) => current.map((chat) => chat.id === chatId ? { ...chat, title: nextTitle } : chat));
    setEditingChatId(null);
    setRenameValue("");
  };

  const deleteHistoryChat = async (chat: ChatHistoryItem) => {
    if (!(await confirm({ title: `Delete “${chat.title}”?`, description: "This only removes the mocked chat history.", tone: "danger", confirmLabel: "Delete chat" }))) return;
    setChatHistory((current) => current.filter((candidate) => candidate.id !== chat.id));
    if (chat.id === activeChatId) resetConversationToCurrentScreen();
  };

  const toggleManualSource = (sourceId: string) => {
    setPromotedSourceId((current) => current === sourceId ? null : current);
    setManualSources((current) => current.map((source) => {
      if (source.id !== sourceId || !source.available) return source;
      const selected = !source.selected;
      setToast(selected ? `${source.label} added.` : `${source.label} removed.`);
      return { ...source, selected };
    }));
  };

  const removeContextChip = (sourceId: string) => {
    const source = allVisibleSources.find((candidate) => candidate.id === sourceId);
    if (!source) return;

    if (source.context === "manual") {
      toggleManualSource(sourceId);
      return;
    }

    setPromotedSourceId((current) => current === sourceId ? null : current);
    setHiddenContextSourceIds((current) => current.includes(sourceId) ? current : [...current, sourceId]);
    setToast(`${source.label} removed from the context row.`);
  };

  const closeSourcePicker = () => {
    setSourcePickerView(null);
    setSourceQuery("");
    window.requestAnimationFrame(() => sourceAnchorRef.current?.querySelector<HTMLButtonElement>("button")?.focus());
  };

  const selectSource = (sourceId: string) => {
    const source = allVisibleSources.find((candidate) => candidate.id === sourceId);
    if (!source?.available) return;

    if (source.context === "manual") {
      setManualSources((current) => current.map((candidate) => candidate.id === sourceId ? { ...candidate, selected: true } : candidate));
      setToast(`${source.label} added.`);
    } else {
      setToast(`${source.label} is already included automatically.`);
    }

    setPromotedSourceId(sourceId);
    setHiddenContextSourceIds((current) => current.filter((id) => id !== sourceId));
    setInputValue((current) => current.replace(/(^|\s)@[^@\s]*$/u, "$1"));
    closeSourcePicker();
    window.requestAnimationFrame(() => promptRef.current?.focus());
  };

  const addFileSources = (files: FileList) => {
    const sources = Array.from(files).map((file): BriskAiSource => ({
      id: `added-file:${manualSourceScope}:${file.name}:${file.size}:${file.lastModified}`,
      label: file.name, kind: file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : "document",
      context: "manual", required: false, selected: true, available: true, clientVisible: true,
      preview: file.name, detail: "Attached to this private conversation. File contents are not processed in this prototype.",
    }));
    if (!sources.length) return;
    const ids = new Set(sources.map((source) => source.id));
    setManualSources((current) => [...current.filter((source) => !ids.has(source.id)), ...sources]);
    setPromotedSourceId(sources[0].id);
    setHiddenContextSourceIds((current) => current.filter((id) => !ids.has(id)));
    setToast("File attached. Its contents are not processed in this prototype.");
    closeSourcePicker();
    window.requestAnimationFrame(() => promptRef.current?.focus());
  };

  const addLinkSource = (url: URL) => {
    const id = `added-link:${manualSourceScope}:${url.href}`;
    const source: BriskAiSource = {
      id, label: `${url.hostname}${url.pathname === "/" ? "" : url.pathname}`,
      kind: "page", context: "manual", required: false, selected: true,
      available: true, clientVisible: true, preview: url.href, detail: url.href,
    };
    setManualSources((current) => [...current.filter((entry) => entry.id !== id), source]);
    setPromotedSourceId(id);
    setHiddenContextSourceIds((current) => current.filter((entry) => entry !== id));
    setToast("Link added. Its contents are not fetched in this prototype.");
    closeSourcePicker();
    window.requestAnimationFrame(() => promptRef.current?.focus());
  };

  const handlePromptChange = (value: string) => {
    setInputValue(value);
    const mentionMatch = value.match(/(?:^|\s)@([^@\s]*)$/u);
    if (!mentionMatch) return;
    setSourceQuery(mentionMatch[1] ?? "");
    setSourcePickerView("sources");
  };

  const updateVideoRange = (sourceId: string, referenceRange: string) => {
    setManualSources((current) => current.map((source) => source.id === sourceId ? { ...source, referenceRange } : source));
    setToast(`${referenceRange} selected.`);
  };

  const updateMessage = (messageId: string, update: (message: Extract<AssistantMessage, { role: "assistant" }>) => Extract<AssistantMessage, { role: "assistant" }>) => {
    setMessages((current) => current.map((message) => message.id === messageId && message.role === "assistant" ? update(message) : message));
  };

  const runResponseAction = async (messageId: string, action: ResponseAction) => {
    const reply = messages.find(message => message.id === messageId);
    if (reply?.role === "assistant" && reply.response.stageReply) {
      if (action === "retry") {
        if (reply.response.replaceVisuals) {
          const request = messages.slice(0, messages.indexOf(reply)).findLast(message => message.role === "user");
          submitPrompt(request?.body ?? "Clean up the existing descriptions in the Visuals column.");
          return;
        }
        submitPrompt(reply.response.storyboardFrames?.length ? "Suggest another storyboard for these script words." : "Give me another version of this draft using the same project facts.\n" + reply.editableDraft);
        return;
      }
      if (action === "use" && stage === "script") {
        if (reply.response.replaceVisuals) {
          const visualEdits = scriptVisualEdits(reply.response, reply.editableDraft);
          if (!visualEdits.length) {
            setToast("Keep one numbered entry for each description you want to update.");
            return;
          }
          if (canUseVisuals(reply.response) && applyResponseDraft({ stage, draft: "", visualEdits })) {
            updateMessage(messageId, message => ({ ...message, status: "used" }));
          }
          return;
        }
        if (scriptVisuals(reply.response).length) {
          const visuals = scriptVisuals(reply.response, reply.editableDraft);
          if (!visuals.length) {
            setToast("Keep the row numbers beside the visuals you want to insert.");
            return;
          }
          if (!canUseVisuals(reply.response)) return;
          if (applyResponseDraft({ stage, draft: "", visuals })) {
            updateMessage(messageId, message => ({ ...message, status: "used" }));
          }
          return;
        }
      }
      if (action === "use" && !canUseScriptDraft(reply.response)) return;
    }
    if (action === "use") {
      if (conversationContext.stage === "script") {
        if (!contextProject) return;
        const current = getStageExcerpt(contextProject.id, "script");
        if (!current) return;
        if (current.hasScriptWords) {
          const replace = await confirm({ title: "Replace the script words?", description: "This draft will replace the Words column in the current Script version.", confirmLabel: "Replace words" });
          if (!replace || getStageExcerpt(contextProject.id, "script")?.versionQuery !== current.versionQuery) return;
        }
      }
      const responseApplied = reply?.role === "assistant" && reply.editableDraft.trim()
        ? applyResponseDraft({
            draft: reply.editableDraft,
            stage: conversationContext.stage,
          })
        : false;

      if (conversationContext.stage === "script" && !responseApplied) {
        return;
      }

      if (responseApplied && conversationContext.stage === "script" && reply?.role === "assistant" && reply.response.stageReply) {
        if (reply.response.firstScriptDraft) {
          const markUsed = (thread: AssistantMessage[]): AssistantMessage[] => thread.map(message =>
            message.id === messageId && message.role === "assistant" ? { ...message, status: "used" } : message);
          setMessages(markUsed);
          setChatHistory(history => history.map(chat => chat.id === activeChatId ? { ...chat, messages: markUsed(chat.messages) } : chat));
          return;
        }
        const proposal: AssistantMessage = {
          id: `${messageId}-visual-direction`, role: "assistant", status: "ready", editableDraft: "",
          response: { title: "", citations: [], body: reply.response.visualDirection
            || "I can sketch the main images for the storyboard. Do you have a visual style or footage source you’d like me to use?" },
        };
        const addProposal = (thread: AssistantMessage[]): AssistantMessage[] => [
          ...thread.filter(message => message.id !== proposal.id).map(message =>
            message.id === messageId && message.role === "assistant" ? { ...message, status: "used" as const } : message),
          proposal,
        ];
        setMessages(addProposal);
        setChatHistory(history => history.map(chat => chat.id === activeChatId ? { ...chat, messages: addProposal(chat.messages) } : chat));
        return;
      }
      updateMessage(messageId, (message) => ({ ...message, status: "using" }));
      window.setTimeout(() => updateMessage(messageId, (message) => ({ ...message, status: "used" })), 520);
      return;
    }

    updateMessage(messageId, (message) => ({ ...message, status: "retrying" }));
    window.setTimeout(() => {
      updateMessage(messageId, (message) => ({
        ...message,
        status: "ready",
        response: {
          ...message.response,
          title: message.response.title ? `${message.response.title} - alternative` : "",
          body: `${message.response.body} This alternative is tighter and gives the audience cue greater priority.`,
          draft: message.response.draft ? `${message.editableDraft}\n\nAlternative: Open on the audience pressure, then reveal the product response.` : undefined,
        },
        editableDraft: message.response.draft ? `${message.editableDraft}\n\nAlternative: Open on the audience pressure, then reveal the product response.` : "",
      }));
    }, 620);
  };

  const askAboutInsight = (prompt: string) => {
    const insight = scopedInsights.find((entry) => prompt.includes(entry.projectName));
    if (insight) {
      const project = model.projects.find((entry) => entry.id === insight.projectId);
      setConversationContext({ projectId: insight.projectId, projectName: project?.name ?? null, clientName: project?.clientName ?? null, stage: "project" });
      setScope("current"); setMessages([]); setActiveChatId(null); setIsHistoricalConversation(false);
    }
    setInputValue(prompt); setShowBriefing(false); setAssistantView("panel");
  };
  const isCurrentPageContext = conversationContext.projectId === routeContext.projectId
    && conversationContext.stage === routeContext.stage;
  const canApplyStageScript = Boolean(isCurrentPageContext && conversationContext.stage === "script" && contextProject
    && canActOnProject(model.viewer, contextProject, model.state, "edit", "script"));
  const canUseScriptDraft = (response: BriskAiResponse) => {
    const version = scriptWordsVersion(response);
    return Boolean(canApplyStageScript && contextProject && version && version === getStageExcerpt(contextProject.id, "script")?.versionQuery);
  };
  const canUseVisuals = (response: BriskAiResponse) => {
    if (!canApplyStageScript || !contextProject) return false;
    const version = getStageExcerpt(contextProject.id, "script")?.versionQuery;
    const citedVersion = response.links?.find(link => link.href.includes("/script?version="))?.href.split("?")[1];
    const target = response.visualVersionQuery || (citedVersion ? `?${citedVersion}` : undefined);
    return Boolean(version && (target ? version === target : !isHistoricalConversation));
  };
  const scriptContext = connectedStage && canApplyStageScript && scriptPromptContext?.projectId === contextProject?.id
    ? scriptPromptContext : null;
  const recentReply = scriptContext ? messages.findLast(message => message.role === "assistant" && message.response.stageReply) : undefined;
  const hasScriptDraft = recentReply?.role === "assistant" && recentReply.status !== "used"
    && Boolean(recentReply.editableDraft.trim()) && scriptWordsVersion(recentReply.response) === scriptContext?.versionQuery;
  const hasRequestedVisuals = recentReply?.role === "assistant" && scriptVisuals(recentReply.response).length > 0
    && canUseVisuals(recentReply.response);
  const suggestedPrompts = scriptContext && !inputValue.trim() && !isProcessing && !showBriefing && !reminder
    && !chooseReminder && !isHistoryOpen && !sourcePickerView && conversationState === "default"
    ? scriptQuickPrompts(scriptContext.hasWords, hasScriptDraft, scriptContext.hasVisuals || hasRequestedVisuals) : [];
  const scriptPrompts = stockThread && suggestedPrompts.length
    ? [{ label: "Refine search", prompt: "Search Magnific for " }, ...suggestedPrompts.filter(item => item.label !== "Find stock footage")]
    : suggestedPrompts;
  const quickPrompts = canRunVideoDraft && !inputValue.trim() && !isProcessing && !isBriefReplyPending
    && !videoDraftRun?.progress && !showBriefing && !reminder && !chooseReminder && !isHistoryOpen && !sourcePickerView
    ? [{ label: "Create a video draft", prompt: videoDraftPrompt }, ...scriptPrompts] : scriptPrompts;
  const sendComposerPrompt = () => submitPrompt(undefined, false, undefined,
    Boolean(scriptContext && !scriptContext.hasWords && !hasScriptDraft && inputValue.trim() === draftScriptWords.prompt));
  const currentStageLabel = contextProject?.assistantStages.find((stage) => stage.key === conversationContext.stage)?.label ?? "project";
  const compactScopeLabel = scope === "current" && contextProject && isCurrentPageContext
    ? `This ${conversationContext.stage === "edit" && contextProject.videoType === "animation" ? "Animation" : currentStageLabel}`
    : scopeLabel;


  const composer = (
    <div className="brisk-ai-composer">
      {quickPrompts.length > 0 && (
        <div className="brisk-ai-quick-prompts" role="group" aria-label="Suggested prompts">
          {quickPrompts.map(({ label, prompt }) => (
            <Button key={label} size="S" variant="ghost" onClick={() => {
              setInputValue(prompt);
              promptRef.current?.focus();
            }}>{label}</Button>
          ))}
        </div>
      )}
      <div className="ask-brisk-message-box">
        {chipSources.some((source) => source.selected && source.available) ? <ContextChips
          sources={chipSources}
          promotedSourceId={promotedSourceId}
          previewSource={previewIsAnchoredToChip ? previewSource : null}
          onClosePreview={() => setPreviewSourceId(null)}
          onOpenOverflow={() => setSourcePickerView("sources")}
          onOpenSource={(sourceId) => setPreviewSourceId((current) => current === sourceId ? null : sourceId)}
          onRemoveSource={removeContextChip}
          onUpdateVideoRange={(sourceId, range) => updateVideoRange(sourceId, range)}
        /> : null}
        <label className="brisk-ai-prompt-field">
          <span className="sr-only">{assistantName}</span>
          <textarea
            ref={promptRef}
            className="paragraph-s"
            disabled={isProcessing}
            placeholder={isConnectedBrief ? "Write a reply…" : stockThread ? "Refine the footage search…" : "What would you like to know?"}
            rows={2}
            value={inputValue}
            onChange={(event) => handlePromptChange(event.target.value)}
            onKeyDown={(event) => handleComposerKeyDown(event, sendComposerPrompt, isConnectedBrief || connectedStudio)}
          />
        </label>
        <div className="brisk-ai-composer-actions">
          <div className="brisk-ai-add-source-anchor" ref={sourceAnchorRef}>
            <Popover open={Boolean(sourcePickerView)} title="Add source"
              onOpenChange={(open) => { setSourcePickerView(open ? "sources" : null); if (!open) setSourceQuery(""); }}
              trigger={(props) => <Button {...props} size="S" variant="ghost" aria-label="Add a source"
                onClick={(event) => { if (!sourcePickerView) setSourceQuery(""); props.onClick?.(event); }}>
                <DsIcon name="plus" size={16} />Add source
              </Button>}
            >
              <SourcePicker
                sources={allVisibleSources}
                query={sourceQuery}
                onQueryChange={setSourceQuery}
                onSelect={selectSource}
                onUpload={scope !== "current" || !conversationContext.projectId || contextProject ? addFileSources : undefined}
                onAddLink={scope !== "current" || !conversationContext.projectId || contextProject ? addLinkSource : undefined}

              />
            </Popover>
          </div>
          <span className="ask-brisk-scope-label label-xs" title={scopeLabel}>{compactScopeLabel}</span>
          <AskBriskSendButton disabled={(!inputValue.trim() && !canSendBriefSources) || Boolean(conversationContext.projectId && !contextProject)}
            busy={isProcessing || isBriefReplyPending} onClick={sendComposerPrompt} />
        </div>
      </div>
    </div>
  );

  const handleLauncherPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    launcherDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: bounds.left,
      originY: bounds.top,
      width: bounds.width,
      height: bounds.height,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleLauncherPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = launcherDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < launcherDragThreshold) return;

    drag.moved = true;
    setIsLauncherDragging(true);
    setLauncherPosition(clampLauncherPosition(
      { x: drag.originX + deltaX, y: drag.originY + deltaY },
      drag.width,
      drag.height,
    ));
  };

  const finishLauncherDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = launcherDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    suppressLauncherClickRef.current = drag.moved;
    if (drag.moved) {
      window.setTimeout(() => {
        suppressLauncherClickRef.current = false;
      }, 0);
    }
    launcherDragRef.current = null;
    setIsLauncherDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <>
      {confirmationDialog}
      {showRestoreLauncher ? (
        <button
          ref={launcherRef}
          className={`brisk-ai-launcher ${isMinimised ? "is-minimised" : ""} ${isLauncherDragging ? "is-dragging" : ""}`}
          type="button"
          aria-label={isMinimised ? `Resume ${assistantName}` : assistantName}
          data-tooltip={isMinimised ? `Resume ${assistantName}` : assistantName}
          style={{
            position: "fixed",
            top: launcherPosition ? `${launcherPosition.y}px` : "auto",
            right: launcherPosition ? "auto" : "var(--brisk-space-2xl)",
            bottom: launcherPosition ? "auto" : "calc(var(--brisk-space-3xl) * 3)",
            left: launcherPosition ? `${launcherPosition.x}px` : "auto",
            zIndex: isMinimised ? undefined : 1000,
          }}
          onClick={() => {
            if (suppressLauncherClickRef.current) {
              suppressLauncherClickRef.current = false;
              return;
            }
            if (isMinimised) setAssistantView("panel");
            else openAssistant();
          }}
          onPointerCancel={finishLauncherDrag}
          onPointerDown={handleLauncherPointerDown}
          onPointerMove={handleLauncherPointerMove}
          onPointerUp={finishLauncherDrag}
        >
          <DsIcon name={isMinimised ? "star-four" : "sparkle"} size={isMinimised ? 16 : 22} />
          <span className="brisk-ai-launcher-label label-s-semibold">{isMinimised ? assistantName : "Plan with Brisk"}</span>
        </button>
      ) : null}

      {view === "compact" || view === "panel" ? (
        <aside className={`brisk-ai-floating ask-brisk-panel ${hasConversationContent || reminder || chooseReminder || showBriefing ? "is-expanded" : "is-preview"} ${hasConversationContent ? "has-conversation" : "is-empty"}`} aria-label={`${assistantName} conversation`}>
          <AssistantHeader
            assistantName={assistantName}
            isBriefConversation={isSharedBrief}
            activeChatId={activeChatId}
            chatTitle={activeChatTitle}
            chatHistory={visibleChatHistory}
            editingChatId={editingChatId}
            historyAnchorRef={historyAnchorRef}
            historyQuery={historyQuery}
            isHistoryOpen={isHistoryOpen}
            renameValue={renameValue}
            onBeginRename={beginRenamingChat}
            onClose={() => {
              setIsHistoryOpen(false);
              closeAssistant();
            }}
            onMinimise={() => {
              setIsHistoryOpen(false);
              setSourcePickerView(null);
              setPreviewSourceId(null);
              minimiseAssistant();
            }}
            onDeleteChat={deleteHistoryChat}
            onFinishRename={finishRenamingChat}
            onHistoryQueryChange={setHistoryQuery}
            onShowBriefing={() => { setIsHistoryOpen(false); setShowBriefing(true); }}
            onNewChat={startNewChat}
            onOpenChat={openHistoryChat}
            onRenameValueChange={setRenameValue}
            onToggleHistory={() => {
              setSourcePickerView(null);
              setIsHistoryOpen((current) => !current);
              setHistoryQuery("");
              setEditingChatId(null);
            }}
          />
          <div className="brisk-ai-thread" ref={threadRef} aria-live="polite" hidden={!hasConversationContent && !showBriefing && !reminder && !chooseReminder}>
            {chooseReminder ? <section className="ask-brisk-reminder" aria-label="Choose reminder project">
              <h2 className="headings-2xs-bold">Which review should I follow up?</h2>
              <p className="paragraph-s">Choose a project to review the recipients and message. Nothing has been sent.</p>
              {allScopedInsights.filter((insight) => insight.reviewStage).map((insight) => <Button key={insight.id} size="S" variant="secondary" onClick={() => { setChooseReminder(false); setReminder(insight); }}>{insight.projectName} · {insight.sourceLabel}</Button>)}
              <Button size="S" variant="ghost" onClick={() => setChooseReminder(false)}>Cancel</Button>
            </section> : null}
            {reminder ? <ApprovalReminderReview key={reminder.id} insight={reminder} onCancel={() => setReminder(null)} /> : null}
            {!chooseReminder && !reminder && showBriefing ? <>
              <Button size="S" variant="ghost" onClick={() => setShowBriefing(false)}>Back to conversation</Button>
              <AskBriskInsights insights={scopedInsights} compact={false} onAsk={askAboutInsight} onRemind={(insight) => { setShowBriefing(false); setReminder(insight); }} />
            </> : null}
            {!chooseReminder && !reminder && !showBriefing && isSharedBrief ? <section className="ask-brisk-brief-thread" aria-label="Shared Brief conversation">
              {groupBriefQuestions(briefMessages).map((message) => <article key={message.id} className={`brisk-ai-message ${message.role === "client" ? "is-user" : "is-assistant"}`} aria-label={message.role === "client" ? message.authorLabel ?? "You" : assistantName}>
                <div className="brief-message-body">
                  {message.body.split(/\n\s*\n/u).filter(Boolean).map((paragraph, index) => (
                    <p className="paragraph-s" key={index}>{paragraph}</p>
                  ))}
                </div>
                {message.sources?.map((source) => <Link className="label-xs-semibold" key={source.href} href={source.href}>{source.label}</Link>)}
                {message.attachments?.map((attachment) => <span className="label-xs" key={attachment.id}>Source: {attachment.label}</span>)}
                {isConnectedBrief && canEditBrief && !isBriefReplyPending && !sharedBrief?.drafted && message.id === lastBriefTurn?.id && message.tone === "draft-ready" ? (
                  <div><Button size="S" variant="primary" onClick={() => submitPrompt(undefined, true)}>Draft Brief now</Button></div>
                ) : null}
              </article>)}
              {!isConnectedBrief && (sharedBrief?.answerCount ?? 0) >= briefClarifyingQuestions.length && !sharedBrief?.drafted ? <Button size="S" onClick={() => getBriefHandler(contextProject!.id)?.draft()}>Draft my Brief</Button> : null}
              {briefProgress ? <BriskAiProgress label={briefProgressLabels[briefProgress]} /> : null}
              {sharedBrief?.drafted && !isBriefReplyPending ? <Button size="S" variant="secondary" onClick={() => { getBriefHandler(contextProject!.id)?.reveal(); closeAssistant(); }}>Review Brief</Button> : null}
            </section> : null}
            {!chooseReminder && !reminder && !showBriefing && (!isSharedBrief || assistantMessages.length > 0) && (!conversationContext.projectId || contextProject) ? <>

            {conversationState === "failure" ? (
              <ConversationState
                icon="alert-triangle"
                title="Brisk could not finish that response"
                body="Your prompt and selected sources are still here."
                actionLabel="Retry"
                onAction={() => {
                  setConversationState("default");
                  const lastUserPrompt = [...messages].reverse().find((message) => message.role === "user");
                  if (lastUserPrompt?.role === "user") submitPrompt(lastUserPrompt.body.replace(/fail/giu, "retry"));
                }}
              />
            ) : conversationState === "insufficient" ? (
              <ConversationState
                icon="info"
                title="Add a little more context"
                body="Add a Brief, Script, Edit version or supporting file for a useful review."
                actionLabel="Add source"
                onAction={() => setSourcePickerView("sources")}
              />
            ) : conversationState === "profile-learning" ? (
              <ConversationState
                icon="sparkle"
                title="The AI Brand Profile is still learning"
                body="Brisk will improve its understanding as more work is completed for this Client."
                actionLabel="Continue"
                onAction={() => setConversationState("default")}
              />
            ) : assistantMessages.length === 0 && !isProcessing ? (
              null
            ) : (
              assistantMessages.map((message) => message.role === "user" ? (
                <article className="brisk-ai-message is-user" key={message.id} aria-label="You">
                  <p className="paragraph-s">{message.body}</p>
                </article>
              ) : (
                <Fragment key={message.id}><AssistantResponse
                  canApplyStageScript={canUseScriptDraft(message.response)}
                  canApplyVisuals={stage === "script" && Boolean(message.response.replaceVisuals
                    ? scriptVisualEdits(message.response, message.editableDraft).length : scriptVisuals(message.response).length)
                    && canUseVisuals(message.response)}
                  key={message.id}
                  message={message}
                  onOpenLink={message.chatDraftHandoff ? closeAssistant : undefined}
                  stage={conversationContext.stage}
                  assistantName={assistantName}
                  onAddStock={message.response.stock && canUseVisuals(message.response) ? clip => {
                    const stock = message.response.stock;
                    if (stock && canUseVisuals(message.response) && applyResponseDraft({ stage, draft: "", stockReference: { rowId: stock.rowId, clip } })) {
                      updateMessage(message.id, current => ({ ...current,
                        addedStockIds: [...new Set([...(current.addedStockIds ?? []), clip.id])] }));
                    }
                  } : undefined}
                  rewrite={connectedStage && contextProject ? async (target, instruction, signal) => {
                    const result = await requestPassageRewrite("draft-rewrite", getOnboardedBearer, {
                      ...target, instruction, projectName: contextProject.name,
                      studioGuidance: selectedRole === "Studio Staff" ? playbook.customInstructions : standardInstructions,
                    }, signal);
                    return result.replacement;
                  } : undefined}
                  onDraftChange={(draft) => updateMessage(message.id, (current) => ({ ...current, editableDraft: draft }))}
                  onAction={(action) => runResponseAction(message.id, action)}
                />
                  {connectedStudio && message.response.videoProposal && <StudioVideoProposal proposal={message.response.videoProposal}/>}
                  {connectedStudio && message.response.connectMail && !gmail && <Button size="S" variant="secondary" disabled={mailPending || !googleReady}
                    onClick={()=>{setMailPending(true);setMailError("");void connectGmail().then(session=>{
                      setMailSession({key:sessionKey,session});
                      const request=messages.slice(0,messages.indexOf(message)).reverse().find(m=>m.role==="user");
                      if(request?.role==="user") submitPrompt(request.body,false,session);
                    }).catch(e=>setMailError(e.message)).finally(()=>setMailPending(false));}}>Connect Gmail</Button>}
                </Fragment>
              ))
            )}
            {isProcessing ? <BriskAiProgress label={isDraftingScriptWords ? "I’ll draft just the words first…" : `${assistantName} is reviewing the request…`} /> : null}
            </> : null}
            {!showBriefing && !reminder && !chooseReminder && visibleVideoDraft && (
              <section aria-label="Video draft activity">
                <article className="brisk-ai-message is-user" aria-label="You">
                  <p className="paragraph-s">{visibleVideoDraft.prompt}</p>
                </article>
                {visibleVideoDraft.progress && <BriskAiProgress label={visibleVideoDraft.progress} />}
                <article className="brisk-ai-message is-assistant" aria-label={assistantName}>
                  {visibleVideoDraft.draft && <p className="paragraph-s">
                    {visibleVideoDraft.draft.label} is saved with words and visual directions.
                    {visibleVideoDraft.draft.footage > 0 && ` Added ${visibleVideoDraft.draft.footage} stock ${visibleVideoDraft.draft.footage === 1 ? "clip" : "clips"} for review.`}
                    {visibleVideoDraft.draft.searched > visibleVideoDraft.draft.footage && " Some planned shots still need footage."}
                    {visibleVideoDraft.mediaHref && " The voiceover is ready in Media."}
                  </p>}
                  {visibleVideoDraft.error && <p className="paragraph-s" role="alert">{visibleVideoDraft.error}</p>}
                  {visibleVideoDraft.draft && <div className="brisk-ai-response-actions">
                    <Link href={visibleVideoDraft.draft.scriptHref} className="label-s-semibold">Open Script</Link>
                    {visibleVideoDraft.mediaHref && <Link href={visibleVideoDraft.mediaHref} className="label-s-semibold">Open voiceover in Media</Link>}
                    {visibleVideoDraft.error && visibleVideoDraft.draft.voice && !visibleVideoDraft.mediaHref && canRunVideoDraft
                      && <Button variant="ghost" size="S" onClick={resumeVideoDraft}>Finish voiceover</Button>}
                  </div>}
                </article>
              </section>
            )}
          </div>
          {connectedStudio && gmail && <Button size="S" variant="ghost" onClick={()=>{disconnectGmail(gmail);emailContext.current=null;setMailSession(null);}}>Disconnect Gmail · {gmail.account}</Button>}
          {connectedStudio && mailError && <p role="alert">{mailError}</p>}
          {hasConversationContent && !visibleVideoDraft && !connectedStudio && !isConnectedBrief && !connectedStage ? <p className="ask-brisk-demo-note label-xs">Prototype assistant · mock answers</p> : null}
          {composer}
        </aside>
      ) : null}

      {previewSource && !previewIsAnchoredToChip ? (
        <SourcePreview
          source={previewSource}
          onClose={() => setPreviewSourceId(null)}
          onUpdateVideoRange={(range) => updateVideoRange(previewSource.id, range)}
        />
      ) : null}

      {toast ? <div className="brisk-ai-toast label-s-semibold" role="status"><DsIcon name="check-circle" size={16} />{toast}</div> : null}
    </>
  );
}

function AssistantHeader({
  assistantName,
  isBriefConversation,
  activeChatId,
  chatTitle,
  chatHistory,
  editingChatId,
  historyAnchorRef,
  historyQuery,
  isHistoryOpen,
  renameValue,
  onBeginRename,
  onClose,
  onMinimise,
  onDeleteChat,
  onFinishRename,
  onHistoryQueryChange,
  onShowBriefing,
  onNewChat,
  onOpenChat,
  onRenameValueChange,
  onToggleHistory,
}: {
  assistantName: string;
  isBriefConversation: boolean;
  activeChatId: string | null;
  chatTitle: string;
  chatHistory: ChatHistoryItem[];
  editingChatId: string | null;
  historyAnchorRef: { current: HTMLDivElement | null };
  historyQuery: string;
  isHistoryOpen: boolean;
  renameValue: string;
  onBeginRename: (chat: ChatHistoryItem) => void;
  onClose: () => void;
  onMinimise: () => void;
  onDeleteChat: (chat: ChatHistoryItem) => void;
  onFinishRename: (chatId: string) => void;
  onHistoryQueryChange: (query: string) => void;
  onShowBriefing: () => void;
  onNewChat: () => void;
  onOpenChat: (chatId: string) => void;
  onRenameValueChange: (value: string) => void;
  onToggleHistory: () => void;
}) {
  return (
    <header className="brisk-ai-header">
      <div className="brisk-ai-heading">
        <DsIcon name="star-four" size={16} />
        <div className="brisk-ai-history-anchor" ref={historyAnchorRef}>
          <button
            className="brisk-ai-history-trigger"
            type="button"
            aria-expanded={isHistoryOpen}
            aria-haspopup="dialog"
            onClick={onToggleHistory}
          >
            <strong className="label-s-semibold">{assistantName}</strong>
            <DsIcon name="caret-down" size={13} />
          </button>
          {isHistoryOpen ? (
            <ChatHistoryPopover
              newChatLabel={isBriefConversation ? "Continue Brief conversation" : "Start new chat"}
              activeChatId={activeChatId}
              chats={chatHistory}
              editingChatId={editingChatId}
              query={historyQuery}
              renameValue={renameValue}
              onBeginRename={onBeginRename}
              onDeleteChat={onDeleteChat}
              onFinishRename={onFinishRename}
              onShowBriefing={onShowBriefing}
              onNewChat={onNewChat}
              onOpenChat={onOpenChat}
              onQueryChange={onHistoryQueryChange}
              onRenameValueChange={onRenameValueChange}
            />
          ) : null}
        </div>
      </div>
      <div className="brisk-ai-header-actions">
        {!isBriefConversation ? <IconButton aria-label="Start new chat" onClick={onNewChat}>
          <DsIcon name="pencil-simple-ds" size={16} />
        </IconButton> : null}
        <IconButton aria-label={`Minimise ${assistantName}`} onClick={onMinimise}>
          <DsIcon name="minus" size={16} />
        </IconButton>
        <IconButton aria-label={`Close ${assistantName}`} tooltipAlign="end" onClick={onClose}>
          <DsIcon name="x-close-cross" size={16} />
        </IconButton>
      </div>
    </header>
  );
}

function ChatHistoryPopover({
  newChatLabel,
  activeChatId,
  chats,
  editingChatId,
  query,
  renameValue,
  onBeginRename,
  onDeleteChat,
  onFinishRename,
  onShowBriefing,
  onNewChat,
  onOpenChat,
  onQueryChange,
  onRenameValueChange,
}: {
  newChatLabel: string;
  activeChatId: string | null;
  chats: ChatHistoryItem[];
  editingChatId: string | null;
  query: string;
  renameValue: string;
  onBeginRename: (chat: ChatHistoryItem) => void;
  onDeleteChat: (chat: ChatHistoryItem) => void;
  onFinishRename: (chatId: string) => void;
  onShowBriefing: () => void;
  onNewChat: () => void;
  onOpenChat: (chatId: string) => void;
  onQueryChange: (query: string) => void;
  onRenameValueChange: (value: string) => void;
}) {
  const normalisedQuery = query.trim().toLocaleLowerCase("en-AU");
  const filteredChats = chats.filter((chat) => `${chat.title} ${chat.clientName} ${chat.projectName}`.toLocaleLowerCase("en-AU").includes(normalisedQuery));
  const periods: ChatHistoryPeriod[] = ["Today", "Past week", "Older"];

  return (
    <section className="brisk-ai-history-popover" role="dialog" aria-label="Brisk chat history">
      <div className="brisk-ai-history-search">
        <DsIcon name="search" size={15} />
        <input
          autoFocus
          className="label-s"
          type="search"
          aria-label="Search chats"
          placeholder="Search chats"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </div>
      <div className="ask-brisk-actions">
      <Button size="S" variant="ghost" onClick={onShowBriefing}>Your briefing</Button>
      <button className="brisk-ai-history-new label-s-semibold" type="button" onClick={onNewChat}>
        <DsIcon name="pencil-simple-ds" size={16} />
        {newChatLabel}
      </button>
      </div>
      <div className="brisk-ai-history-list">
        {filteredChats.length === 0 ? (
          <div className="brisk-ai-history-empty">
            <strong className="label-s-semibold">No chats found</strong>
            <span className="label-xs">Try another title, Client or project.</span>
          </div>
        ) : periods.map((period) => {
          const periodChats = filteredChats.filter((chat) => chat.period === period);
          if (periodChats.length === 0) return null;

          return (
            <section className="brisk-ai-history-group" key={period}>
              <h3 className="label-xs-semibold">{period}</h3>
              <div>
                {periodChats.map((chat) => (
                  <article className={`brisk-ai-history-item ${chat.id === activeChatId ? "is-active" : ""}`} key={chat.id}>
                    {editingChatId === chat.id ? (
                      <input
                        autoFocus
                        className="brisk-ai-history-rename label-s-semibold"
                        aria-label={`Rename ${chat.title}`}
                        value={renameValue}
                        onBlur={() => onFinishRename(chat.id)}
                        onChange={(event) => onRenameValueChange(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === "Escape") {
                            event.preventDefault();
                            onFinishRename(chat.id);
                          }
                        }}
                      />
                    ) : (
                      <button className="brisk-ai-history-item-main" type="button" onClick={() => onOpenChat(chat.id)}>
                        <span>
                          <strong className="label-s-semibold">{chat.title}</strong>
                          <small className="label-xs">{chat.clientName} · {chat.projectName}</small>
                        </span>
                        {chat.id === activeChatId ? <DsIcon name="check" size={15} /> : null}
                      </button>
                    )}
                    {editingChatId !== chat.id ? (
                      <div className="brisk-ai-history-item-actions">
                        <button type="button" aria-label={`Rename ${chat.title}`} title="Rename" onClick={() => onBeginRename(chat)}><DsIcon name="pencil-simple" size={14} /></button>
                        <button type="button" aria-label={`Delete ${chat.title}`} title="Delete" onClick={() => onDeleteChat(chat)}><DsIcon name="trash-simple" size={14} /></button>
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}

function ContextChips({
  sources,
  promotedSourceId,
  previewSource,
  onClosePreview,
  onOpenOverflow,
  onOpenSource,
  onRemoveSource,
  onUpdateVideoRange,
}: {
  sources: BriskAiSource[];
  promotedSourceId: string | null;
  previewSource: BriskAiSource | null;
  onClosePreview: () => void;
  onOpenOverflow: () => void;
  onOpenSource: (sourceId: string) => void;
  onRemoveSource: (sourceId: string) => void;
  onUpdateVideoRange: (sourceId: string, range: string) => void;
}) {
  const compactSources = getCompactContextSources(sources, promotedSourceId).filter((source) => source.kind !== "stage");
  const shownSources = compactSources.slice(0, 3);
  const overflowCount = Math.max(0, compactSources.length - shownSources.length);

  return (
    <div className="brisk-ai-context-chips" aria-label="Current context">
      {shownSources.map((source) => (
        <div className={`brisk-ai-context-chip-wrap ${previewSource?.id === source.id ? "is-previewing" : ""}`} data-tooltip={source.label} key={source.id}>
          <div className={`brisk-ai-context-chip ${source.context === "manual" ? "is-manual" : ""}`}>
            <button className="brisk-ai-context-chip-main label-xs-semibold" type="button" aria-expanded={previewSource?.id === source.id} aria-label={`Preview ${source.label}`} onClick={() => onOpenSource(source.id)}>
              {source.thumbnailUrl && (source.kind === "image" || source.kind === "video") ? <img src={source.thumbnailUrl} alt="" /> : <DsIcon name={getSourceIcon(source.kind)} size={13} />}
              <span>{source.label}</span>
            </button>
            {!source.id.startsWith("studio-reference-") && <button className="brisk-ai-context-chip-remove" type="button" aria-label={`Remove ${source.label} chip`} onClick={() => onRemoveSource(source.id)}>
              <DsIcon name="x-close-cross" size={10} />
            </button>}
          </div>
          {previewSource?.id === source.id ? (
            <SourcePreview
              anchored
              source={previewSource}
              onClose={onClosePreview}
              onUpdateVideoRange={(range) => onUpdateVideoRange(previewSource.id, range)}
            />
          ) : null}
        </div>
      ))}
      {overflowCount ? (
        <button className="brisk-ai-context-chip is-overflow label-xs-semibold" type="button" aria-label={`Show ${overflowCount} more sources`} onClick={onOpenOverflow}>
          +{overflowCount}
        </button>
      ) : null}
    </div>
  );
}

function AssistantResponse({
  canApplyVisuals,
  canApplyStageScript,
  assistantName,
  message,
  onAction,
  onDraftChange,
  onAddStock,
  onOpenLink,
  rewrite,
  stage,
}: {
  assistantName: string;
  canApplyStageScript: boolean;
  canApplyVisuals: boolean;
  message: Extract<AssistantMessage, { role: "assistant" }>;
  onAction: (action: ResponseAction) => void;
  onDraftChange: (draft: string) => void;
  onAddStock?: (clip: MagnificStockClip) => void;
  onOpenLink?: () => void;
  rewrite?: PassageRewrite;
  stage: BriskAiStage;
}) {
  const draftOutput = useRef<HTMLDivElement>(null);
  const [copyNotice, setCopyNotice] = useState("");
  useEffect(() => { setCopyNotice(""); }, [message.editableDraft]);
  useEffect(() => {
    if (!copyNotice) return;
    const timer = window.setTimeout(() => setCopyNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [copyNotice]);

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(message.editableDraft);
      setCopyNotice("Copied");
      return;
    } catch {
      // Embedded browsers can restrict Clipboard API access. Copy the visible selection instead.
    }
    const field = draftOutput.current?.querySelector("textarea");
    if (field) {
      field.focus();
      field.select();
    } else {
      const text = draftOutput.current?.querySelector("p");
      const selection = window.getSelection();
      if (!text || !selection) return;
      text.focus();
      selection.selectAllChildren(text);
    }
    try {
      if (document.execCommand("copy")) {
        setCopyNotice("Copied");
        return;
      }
    } catch {
      // Keep the draft selected for the browser’s own Copy command.
    }
    setCopyNotice("Draft selected. Use your browser’s Copy command.");
  }

  const updatesVisuals = stage === "script" && message.response.replaceVisuals === true;
  const isVisualPass = updatesVisuals || (stage === "script" && scriptVisuals(message.response).length > 0);
  const copyOnly = message.response.stageReply && !isVisualPass && !canApplyStageScript;
  const firstDraftAction = message.response.firstScriptDraft && canApplyStageScript;
  const showCopy = message.response.draft && !isVisualPass && !firstDraftAction && (copyOnly || stage === "script");
  const hasReviewableOutput = Boolean(message.response.draft) || (isVisualPass && !updatesVisuals);
  const useLabel = updatesVisuals ? "Update visuals" : isVisualPass ? "Insert visuals" : getPrimaryResponseAction(stage);
  const successLabel = updatesVisuals ? "Visual descriptions updated" : isVisualPass ? "Visuals added to the script" : getResponseSuccessLabel(stage);
  const links = message.response.links?.filter(({ label }) => stage !== "script"
    || (label !== "Working Brief" && !label.startsWith("Saved Brief revision ")));
  const stock = stage === "script" ? message.response.stock : undefined;

  const actions = (reviewing = false) => hasReviewableOutput ? (
    <div className="brisk-ai-response-actions">
      {message.status === "used" ? (
        <span className="brisk-ai-response-status is-success label-xs-semibold"><DsIcon name="check-circle" size={14} />{successLabel}</span>
      ) : !copyOnly && (
        <Button className="brisk-ai-primary-response-action" size="S"
          disabled={reviewing || (isVisualPass && !canApplyVisuals) || Boolean(message.response.draft && !message.editableDraft.trim())}
          onClick={() => onAction("use")}>{message.status === "using" ? "Adding..." : useLabel}</Button>
      )}
      {showCopy && <Button size="S" variant={copyOnly && message.status !== "used" ? "primary" : "ghost"}
        disabled={reviewing || !message.editableDraft.trim()} onClick={copyDraft}>Copy draft</Button>}
      {message.status !== "used" && !firstDraftAction && <Button size="S" variant="ghost" className="brisk-ai-try-again-button" disabled={reviewing} onClick={() => onAction("retry")}>
        {message.status === "retrying" ? "Trying again..." : "Try again"}
      </Button>}
      {copyNotice && <span role="status" className="label-xs-semibold">{copyNotice}</span>}
    </div>
  ) : null;
  return (
    <article className={`brisk-ai-message is-assistant is-${message.status}`} aria-label={assistantName}>
      {message.response.title ? <h3 className="label-s-semibold">{message.response.title}</h3> : null}
      {message.response.storyboardFrames?.length ? <>
        <h3 className="label-s-semibold">Storyboard sketches</h3>
        <ol className="brisk-ai-storyboard">{message.response.storyboardFrames.map((frame, index) =>
          <li key={index}><StoryboardPicture frame={frame} /></li>)}</ol>
      </> : message.response.body ? <p className="paragraph-s">{message.response.body}</p> : null}
      {stock?.clips.length ? <section className="brisk-ai-stock" aria-label={`Stock footage for row ${stock.rowNumber}`}>
        <h3 className="label-s-semibold">Stock footage for row {stock.rowNumber}</h3>
        <ul>
          {stock.clips.map(clip => {
            const added = message.addedStockIds?.includes(clip.id);
            return <li key={clip.id}>
              <MagnificStockPreview clip={clip} />
              <strong className="label-s-semibold">{clip.title}</strong>
              {clip.duration ? <span className="label-xs">{clip.duration}</span> : null}
              <div className="brisk-ai-response-actions">
                <a className="label-xs-semibold" href={clip.url} target="_blank" rel="noreferrer">Open in Magnific</a>
                {added ? <span className="brisk-ai-response-status is-success label-xs-semibold">Added to Visuals</span>
                  : onAddStock ? <Button size="S" variant="secondary" onClick={() => onAddStock(clip)}>Add to Visuals</Button> : null}
              </div>
            </li>;
          })}
        </ul>
      </section> : null}
      {message.response.categoryRows ? (
        <div className="brisk-ai-review-categories">
          {message.response.categoryRows.map((row) => (
            <section key={row.label}>
              <strong className="label-xs-semibold">{row.label}</strong>
              <p className="paragraph-s">{row.body}</p>
            </section>
          ))}
        </div>
      ) : null}
      {message.response.sourceLabels?.length ? <small className="label-xs">Sources · {message.response.sourceLabels.join(" · ")}</small> : null}
      {links?.length ? <div className="ask-brisk-answer-sources">{links.map((link) => <Link className="label-xs-semibold" href={link.href} onNavigate={onOpenLink} key={link.label + link.href}>{link.label}</Link>)}</div> : null}
      {message.response.draft && message.status !== "used" ? (
        <BriskPassageEditor inline value={message.editableDraft} onChange={onDraftChange} rewrite={rewrite}
          renderField={(menu, editor, reviewing) => <>
            <div className="brisk-ai-draft-output" ref={draftOutput}>
              <div className="brisk-ai-draft-toolbar"><span className="label-xs-semibold">{updatesVisuals ? "Visual descriptions" : "Draft"}</span>{menu}</div>
              {editor}
            </div>
            {actions(reviewing)}
          </>} />
      ) : <>
        {message.response.draft && <div className="brisk-ai-draft-output" ref={draftOutput}><p className="paragraph-s" tabIndex={-1}>{message.editableDraft}</p></div>}
        {actions()}
      </>}

    </article>
  );
}

function ConversationState({ actionLabel, body, icon, onAction, title }: { actionLabel: string; body: string; icon: DsIconName; onAction: () => void; title: string }) {
  return (
    <div className="brisk-ai-conversation-state">
      <span><DsIcon name={icon} size={20} /></span>
      <div><h2 className="headings-2xs-bold">{title}</h2><p className="paragraph-s">{body}</p></div>
      <Button size="S" variant="secondary" onClick={onAction}>{actionLabel}</Button>
    </div>
  );
}

function SourcePicker({
  sources, query, onQueryChange, onSelect, onUpload, onAddLink,
}: {
  sources: BriskAiSource[];
  query: string;
  onQueryChange: (query: string) => void;
  onSelect: (sourceId: string) => void;
  onUpload?: (files: FileList) => void;
  onAddLink?: (url: URL) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [addingLink, setAddingLink] = useState(false);
  const [linkValue, setLinkValue] = useState("");
  const normalisedQuery = query.trim().toLocaleLowerCase("en-AU");
  const matches = sources.filter((source) => `${source.label} ${source.preview} ${source.detail ?? ""} ${getSourceSearchTerms(source.kind)}`.toLocaleLowerCase("en-AU").includes(normalisedQuery));
  const visibleSources = normalisedQuery ? matches : getSuggestedSources(sources);
  let linkUrl: URL | null = null;
  try {
    const url = new URL(linkValue);
    if (url.protocol === "http:" || url.protocol === "https:") linkUrl = url;
  } catch { /* Keep Add link disabled until a full web address is entered. */ }

  if (addingLink) return <form className="ask-brisk-link-form" onSubmit={(event) => {
    event.preventDefault();
    if (linkUrl) onAddLink?.(linkUrl);
  }}>
    <Input autoFocus label="Link" type="url" placeholder="https://…" value={linkValue} onChange={(event) => setLinkValue(event.target.value)} />
    <div className="ask-brisk-source-actions">
      <Button size="S" variant="secondary" onClick={() => setAddingLink(false)}>Cancel</Button>
      <Button size="S" type="submit" disabled={!linkUrl}>Add link</Button>
    </div>
  </form>;

  return <div className="ask-brisk-source-content">
    <div className="brisk-ai-source-picker-toolbar">
      <label>
        <span className="sr-only">Search sources</span>
        <DsIcon name="search" size={16} />
        <input autoFocus className="label-s" type="search" placeholder="Search sources" value={query}
          onChange={(event) => onQueryChange(event.target.value)} />
      </label>
    </div>
    <div className="ask-brisk-source-actions">
      {onUpload ? <>
        <input ref={fileInputRef} type="file" multiple hidden aria-label="Choose source files" onChange={(event) => {
          if (event.target.files) onUpload(event.target.files);
        }} />
        <Button size="S" variant="ghost" onClick={() => fileInputRef.current?.click()}>Upload file</Button>
      </> : null}
      {onAddLink ? <Button size="S" variant="ghost" onClick={() => setAddingLink(true)}>Add link</Button> : null}
    </div>
    {visibleSources.length ? <SourcePickerSection title={normalisedQuery ? "Search results" : "Suggested sources"} sources={visibleSources} onSelect={onSelect} />
      : <div className="brisk-ai-source-empty"><strong className="label-s-semibold">No sources found</strong>
        {query ? <Button size="S" variant="ghost" onClick={() => onQueryChange("")}>Clear search</Button> : null}
      </div>}

  </div>;
}

function SourcePickerSection({ onSelect, sources, title }: { onSelect: (sourceId: string) => void; sources: BriskAiSource[]; title: string }) {
  return (
    <section className="brisk-ai-source-section">
      <h3 className="label-xs-semibold">{title}</h3>
      <div>
        {sources.map((source) => (
          <button
            className={`brisk-ai-source-row ${source.selected ? "is-selected" : ""} ${!source.available ? "is-unavailable" : ""}`}
            type="button"
            aria-pressed={source.selected}
            disabled={!source.available}
            key={source.id}
            onClick={() => onSelect(source.id)}
          >
            <span className="brisk-ai-source-row-icon"><DsIcon name={getSourceIcon(source.kind)} size={17} /></span>
            <span className="brisk-ai-source-row-copy"><strong className="label-s-semibold">{source.label}</strong>{getSourcePickerSecondary(source) ? <small className="label-xs">{getSourcePickerSecondary(source)}</small> : null}</span>
            <span className="brisk-ai-source-row-state label-xs">{!source.available ? "Unavailable" : source.selected ? <DsIcon name="check" size={16} /> : null}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function SourcePreview({
  anchored = false,
  source,
  onClose,
  onUpdateVideoRange,
}: {
  anchored?: boolean;
  source: BriskAiSource;
  onClose: () => void;
  onUpdateVideoRange: (range: string) => void;
}) {
  return (
    <section className={`brisk-ai-source-preview ${anchored ? "is-chip-popover" : "is-floating-popover"}`} role="dialog" aria-modal="false" aria-label={`${source.label} preview`}>
      <header><span className="brisk-ai-source-row-icon"><DsIcon name={getSourceIcon(source.kind)} size={18} /></span><div><span className="label-xs">Source preview</span><h2 className="headings-2xs-bold">{source.label}</h2></div><button type="button" aria-label="Close source preview" onClick={onClose}><DsIcon name="x-close-cross" size={16} /></button></header>
      {source.thumbnailUrl ? (
        <div className={`brisk-ai-source-preview-media is-${source.kind}`}><img src={source.thumbnailUrl} alt={`Preview of ${source.label}`} />{source.kind === "video" ? <span><DsIcon name="play" size={22} /></span> : null}{source.duration ? <small className="label-xs-semibold">{source.duration}</small> : null}</div>
      ) : null}
      <div className="brisk-ai-source-preview-copy"><p className="paragraph-s">{source.detail ?? source.preview}</p><span className="label-xs">{source.id.startsWith("studio-reference-") ? "Project selection · Studio notes only" : source.context === "automatic" ? "Included automatically" : "Added by you"}</span></div>
      {source.kind === "video" ? (
        <fieldset className="brisk-ai-video-range"><legend className="label-s-semibold">Reference</legend><button className={source.referenceRange === "Whole video" ? "is-selected label-xs-semibold" : "label-xs-semibold"} type="button" onClick={() => onUpdateVideoRange("Whole video")}>Whole video</button><button className={source.referenceRange === "00:04-00:18" ? "is-selected label-xs-semibold" : "label-xs-semibold"} type="button" onClick={() => onUpdateVideoRange("00:04-00:18")}>00:04-00:18</button></fieldset>
      ) : null}
    </section>
  );
}

function hydrateMockChat(chat: MockBriskAiChat): ChatHistoryItem {
  return {
    ...chat,
    manualSourceIds: [...chat.manualSourceIds],
    messages: chat.messages.map((message): AssistantMessage => message.role === "user"
      ? { ...message }
      : {
          ...message,
          response: cloneResponse(message.response),
          status: "ready",
          editableDraft: message.response.draft ?? "",
        }),
  };
}

function cloneMessages(messages: AssistantMessage[]) {
  return messages.map((message): AssistantMessage => message.role === "user"
    ? { ...message }
    : {
        ...message,
        response: cloneResponse(message.response),
      });
}

function cloneResponse(response: BriskAiResponse): BriskAiResponse {
  return {
    ...response,
    citations: response.citations.map((citation) => ({ ...citation })),
    categoryRows: response.categoryRows?.map((row) => ({ ...row, citationIds: [...row.citationIds] })),
  };
}

function upsertChatHistoryItem(history: ChatHistoryItem[], item: ChatHistoryItem) {
  const existingIndex = history.findIndex((chat) => chat.id === item.id);
  if (existingIndex === -1) return [item, ...history];
  return history.map((chat) => chat.id === item.id ? item : chat);
}

function generateMockChatTitle(prompt: string) {
  const normalisedPrompt = prompt.trim().toLocaleLowerCase("en-AU");
  if (normalisedPrompt.includes("approval") || normalisedPrompt.includes("approve")) return "Latest client approval";
  if (normalisedPrompt.includes("edit") && (normalisedPrompt.includes("feedback") || normalisedPrompt.includes("comment"))) return "Summarise edit feedback";
  if (normalisedPrompt.includes("opening") && normalisedPrompt.includes("script")) return "Review the opening script";

  const words = prompt.trim().replace(/[?!.]+$/u, "").split(/\s+/u).slice(0, 6);
  const title = words.join(" ");
  return title ? `${title.charAt(0).toLocaleUpperCase("en-AU")}${title.slice(1)}` : "New Brisk chat";
}

function getStageLabel(stage: BriskAiStage) {
  const labels: Record<BriskAiStage, string> = {
    brief: "Brief",
    script: "Script",
    storyboard: "Storyboard",
    shoot: "Shoot",
    media: "Media",
    edit: "Edit",
    masters: "Masters",
    project: "Project",
    workspace: "Workspace",
  };
  return labels[stage];
}

function isLauncherPosition(value: unknown): value is LauncherPosition {
  if (!value || typeof value !== "object") return false;

  const candidate = value as Partial<LauncherPosition>;
  return Number.isFinite(candidate.x) && Number.isFinite(candidate.y);
}

function clampLauncherPosition(position: LauncherPosition, width: number, height: number): LauncherPosition {
  return {
    x: Math.min(Math.max(position.x, 0), Math.max(window.innerWidth - width, 0)),
    y: Math.min(Math.max(position.y, 0), Math.max(window.innerHeight - height, 0)),
  };
}

function getCurrentAiContext(pathname: string): CurrentAiContext {
  const projectMatch = pathname.match(/^\/projects\/([^/]+)/);
  const projectId = projectMatch?.[1] ?? (pathname === getProjectStageHref(clientNewVideoScriptProject.id, "script") ? clientNewVideoScriptProject.id : null);
  const project = projectId ? getDemoProject(projectId) : null;
  let stage: BriskAiStage = projectId ? "project" : "workspace";

  if (pathname.includes("/stages/brief")) stage = "brief";
  else if (pathname.includes("/stages/storyboard")) stage = "storyboard";
  else if (pathname.includes("/script")) stage = "script";
  else if (pathname.includes("/stages/shoot")) stage = "shoot";
  else if (pathname.includes("/stages/media")) stage = "media";
  else if (pathname.includes("/stages/edit")) stage = "edit";
  else if (pathname.includes("/stages/masters")) stage = "masters";

  return { projectId, projectName: project?.name ?? null, clientName: project?.customerName ?? null, stage };
}

function getStageHelperCopy(stage: BriskAiStage) {
  if (stage === "script") {
    return {
      placeholder: "Do anything with AI",
    };
  }

  if (stage === "brief") {
    return {
      placeholder: "Draft or improve this brief…",
    };
  }

  if (stage === "edit") {
    return {
      placeholder: "Review this edit…",
    };
  }

  return {
    placeholder: "Ask about this project…",
  };
}

function getPrimaryResponseAction(stage: BriskAiStage) {
  if (stage === "brief") return "Use in brief";
  if (stage === "script") return "Use these words";
  if (stage === "edit") return "Add as feedback";
  return "Use suggestion";
}

function getResponseSuccessLabel(stage: BriskAiStage) {
  if (stage === "brief") return "Added to the brief as editable copy";
  if (stage === "script") return "Script added to the Words column";
  if (stage === "edit") return "Added as editable feedback";
  return "Suggestion added as editable copy";
}

function getSourcePickerSecondary(source: BriskAiSource) {
  if (!source.available) return source.preview;
  if (source.kind === "video") return `${source.preview}${source.duration ? ` - ${source.duration}` : ""}`;
  if (source.kind === "person") return source.preview;
  return null;
}

function getSourceSearchTerms(kind: BriskAiSourceKind) {
  const terms: Record<BriskAiSourceKind, string> = {
    studio: "studio workspace",
    client: "client",
    brand_brain: "AI Brand Profile brand",
    project: "project record",
    stage: "Stage project",
    brief: "Brief Brisk page record",
    script: "Script Brisk page record",
    edit: "Edit video media",
    comments: "comments feedback",
    document: "document file files",
    image: "image screenshot media file files",
    video: "video media file files",
    page: "page pages Brisk",
    record: "record records project",
    person: "person people team",
  };
  return terms[kind];
}


function getSuggestedSources(sources: BriskAiSource[]) {
  const priorityIds = ["current-script", "current-brief", "current-edit", "current-project", "current-client", "maddie-lee"];
  const availableSources = sources.filter((source) => source.available);
  const prioritised = priorityIds.map((id) => availableSources.find((source) => source.id === id))
    .filter((source): source is BriskAiSource => Boolean(source));
  return deduplicateSources([...prioritised, ...availableSources]).slice(0, 4);
}

function getCompactContextSources(sources: BriskAiSource[], promotedSourceId?: string | null) {
  const selected = sources.filter((source) => source.selected && source.available);
  const promoted = promotedSourceId ? selected.find((source) => source.id === promotedSourceId) : undefined;
  const currentWork = ["current-edit", "current-script", "current-brief"]
    .map((id) => selected.find((source) => source.id === id))
    .find((source): source is BriskAiSource => Boolean(source));
  const primary = [
    selected.find((source) => source.id === "current-client"),
    currentWork,
    selected.find((source) => source.id === "brand-brain"),
  ].filter((source): source is BriskAiSource => Boolean(source));
  const manual = selected.filter((source) => source.context === "manual");
  const supporting = ["current-project", "current-stage"]
    .map((id) => selected.find((source) => source.id === id))
    .filter((source): source is BriskAiSource => Boolean(source));
  const fallback = primary.length || supporting.length ? [] : selected.filter((source) => source.context === "automatic");
  return deduplicateSources([...(promoted ? [promoted] : []), ...primary, ...manual, ...supporting, ...fallback]);
}

function deduplicateSources(sources: BriskAiSource[]) {
  const seen = new Set<string>();
  return sources.filter((source) => {
    if (seen.has(source.id)) return false;
    seen.add(source.id);
    return true;
  });
}

function getSelectedApproach(modeId: FilmmakerModeId, customName: string, customDescription: string): FilmmakerMode {
  const selected = filmmakerModes.find((mode) => mode.id === modeId) ?? filmmakerModes[0];
  return selected.id === "custom" ? { ...selected, label: customName || selected.label, description: customDescription || selected.description } : selected;
}

function applyCreativeApproach(response: BriskAiResponse, approach: FilmmakerMode): BriskAiResponse {
  if (!response.draft && !response.categoryRows) return response;
  const directionByApproach: Record<FilmmakerModeId, string> = {
    "standard-filmmaker": "It keeps the audience, project facts and practical next steps clear.",
    "cinematic-storyteller": "It stays visual and human-led.",
    "documentary-filmmaker": "It stays authentic and evidence-led.",
    "corporate-communicator": "It stays clear and stakeholder-safe.",
    "social-first-creator": "It prioritises a faster hook.",
    "campaign-strategist": "It keeps the audience and outcome clear.",
    custom: "It follows the Studio's custom direction.",
  };
  return { ...response, body: `${response.body} ${directionByApproach[approach.id]}` };
}

function getSourceIcon(kind: BriskAiSourceKind): DsIconName {
  const icons: Record<BriskAiSourceKind, DsIconName> = {
    studio: "square-logo",
    client: "users-three",
    brand_brain: "frame-corners",
    project: "grid-four",
    stage: "queue",
    brief: "clipboard-text",
    script: "pen-nib",
    edit: "stage-edit",
    comments: "chat-circle",
    document: "file-text",
    image: "image-square",
    video: "file-video",
    page: "book-open",
    record: "folder-open",
    person: "users-three",
  };
  return icons[kind];
}

function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>, onSubmit: () => void, sendOnEnter = false) {
  if (event.key === "Enter" && !event.nativeEvent.isComposing && !event.shiftKey
    && (sendOnEnter || event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    onSubmit();
  }
}

function cloneSource(source: BriskAiSource): BriskAiSource {
  return { ...source };
}

function limitResponseToSelectedSources(response: BriskAiResponse, selectedSources: BriskAiSource[]): BriskAiResponse {
  const selectedSourceIds = new Set(selectedSources.map((source) => source.id));
  const citations = response.citations.filter((citation) => selectedSourceIds.has(citation.sourceId));
  const citationIds = new Set(citations.map((citation) => citation.id));

  return {
    ...response,
    citations,
    categoryRows: response.categoryRows?.map((row) => ({ ...row, citationIds: row.citationIds.filter((citationId) => citationIds.has(citationId)) })),
  };
}
