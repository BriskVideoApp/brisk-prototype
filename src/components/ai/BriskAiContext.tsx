"use client";

import type { ChatDraftRequest } from "@/components/chat/chat-reply-draft";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SetStateAction,
  type Dispatch,
} from "react";
import {
  cloneStudioAiPlaybook,
  initialStudioAiPlaybook,
  upgradeDefaultPlaybook,
  type BriskAiStage,
  type FilmmakerModeId,
  type StudioAiPlaybook,
} from "@/data/brisk-ai";

import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";
import { usePrototypeViewer } from "@/components/prototype-state/usePrototypeViewer";
import { usePrototypeScenario } from "@/components/prototype-scenarios/PrototypeScenarioContext";
import { previousOpeningGuidance, previousFilmmakerInstructions, standardFilmmakerInstructions, studioFilmmakerInstructions } from "@/data/studio-ai-playbook";
import { useAskBriskModel } from "./useAskBriskModel";
import type { ScriptVisual, ScriptVisualEdit } from "@/data/script-visuals";
import type { MagnificClipReference } from "@/data/stock-footage";
import type { InputAttachment } from "@/data/brief";
import type { BriefAssistantState } from "@/data/ask-brisk";

export type BriefAssistantHandler = {
  projectId: string;
  isConnectedIntake: boolean;
  submit: (prompt: string, attachments?: InputAttachment[]) => void;
  draft: (submission?: { prompt: string; attachments: InputAttachment[] }) => void;
  reveal: () => void;
};

type AskViewerState = {
  seen: string[];
  dismissed: string[];
  priorities: Record<string, string>;
};
const emptyViewerState: AskViewerState = { seen: [], dismissed: [], priorities: {} };

export type BriskAiView = "closed" | "compact" | "panel" | "minimised";

export type BriskAiOpenRequest = {
  id: number;
  prompt?: string;
  submit?: boolean;
  scriptDraftProjectId?: string;
};

export type BriskAiResponseDraft = {
  visuals?: ScriptVisual[];
  visualEdits?: ScriptVisualEdit[];
  stockReference?: { rowId: string; clip: MagnificClipReference };
  draft: string;
  stage: BriskAiStage;
};

type BriskAiResponseDraftHandler = (response: BriskAiResponseDraft) => boolean;

type OpenAssistantOptions = {
  expanded?: boolean;
  prompt?: string;
  submit?: boolean;
  scriptDraftProjectId?: string;
};

type StageExcerpt = {
  label: string;
  text: string;
  versionQuery?: string;
  hasScriptWords?: boolean;
  scriptRowIds?: string[];
  scriptDescriptions?: Array<{ id: string; visuals: string }>;
  sharedScript?: { version: string; save(): Promise<number> };
  sharedEdit?: { version: string; save(): Promise<number> };
  captureFrames?: () => Promise<string | undefined>;
};
type StageReader = { projectId: string; stage: BriskAiStage; read: () => StageExcerpt | null };
type ScriptPromptContext = {
  projectId: string;
  versionQuery: string;
  hasWords: boolean;
  hasVisuals: boolean;
};

type BriskAiContextValue = {
  registerStageReader: (reader: StageReader) => () => void;
  getStageExcerpt: (projectId: string, stage: BriskAiStage) => StageExcerpt | null;
  scriptPromptContext: ScriptPromptContext | null;
  registerScriptPromptContext: (context: ScriptPromptContext) => () => void;
  sessionKey: string;
  assistantName: string;
  model: ReturnType<typeof useAskBriskModel>;
  insights: ReturnType<typeof useAskBriskModel>["insights"];
  unreadInsightCount: number;
  dismissedInsightKeys: string[];
  markInsightsSeen: (keys: string[]) => void;
  dismissInsight: (key: string) => void;
  setPriority: (projectId: string, text: string) => void;
  assistantState: Record<string, unknown>;
  setAssistantState: (field: string, update: (current: unknown) => unknown) => void;
  briefStates: Record<string, Partial<BriefAssistantState>>;
  setBriefState: (projectId: string, update: (current: Partial<BriefAssistantState>) => Partial<BriefAssistantState>) => void;
  registerBriefHandler: (handler: BriefAssistantHandler) => () => void;
  getBriefHandler: (projectId: string) => BriefAssistantHandler | null;
  briefHandoff: { projectId: string; prompt: string; id: number } | null;
  handoffToBrief: (projectId: string, prompt: string) => void;
  consumeBriefHandoff: () => void;
  chatDraftRequest: ChatDraftRequest | null;
  queueChatDraft: (request: ChatDraftRequest) => void;
  consumeChatDraft: (id: string) => void;
  view: BriskAiView;
  openRequest: BriskAiOpenRequest | null;
  playbook: StudioAiPlaybook;
  standardInstructions: string;
  conversationModeId: FilmmakerModeId;
  applyResponseDraft: (response: BriskAiResponseDraft) => boolean;
  openAssistant: (options?: OpenAssistantOptions) => void;
  registerResponseDraftHandler: (handler: BriskAiResponseDraftHandler) => () => void;
  closeAssistant: () => void;
  minimiseAssistant: () => void;
  setAssistantView: (view: BriskAiView) => void;
  setConversationModeId: (modeId: FilmmakerModeId) => void;
  updatePlaybook: (playbook: StudioAiPlaybook) => void;
};

const BriskAiContext = createContext<BriskAiContextValue | null>(null);
const playbookStorageKey = "brisk-ai-playbook-v1";

export function BriskAiProvider({ children }: { children: ReactNode }) {
  const { activeScenario } = usePrototypeScenario();
  const [viewerStates, setViewerStates] = useState<Record<string, AskViewerState>>({});
  const { state: prototypeState } = usePrototypeState();
  const viewer = usePrototypeViewer();
  const { selectedAccessLevel, selectedRole, canManageStudio } = usePrototypeRole();
  const sessionKey = `${prototypeState.session.activeWorkspaceId}:${activeScenario?.id ?? "default"}:${selectedAccessLevel}:${viewer?.id ?? "none"}`;
  const viewerState = viewerStates[sessionKey] ?? emptyViewerState;
  const model = useAskBriskModel(viewerState.priorities);
  const assistantName = "Brisk";
  const insights = model.insights.filter((insight) => !viewerState.dismissed.includes(`${insight.id}:${insight.fingerprint}`));
  const unreadInsightCount = insights.filter((insight) => !viewerState.seen.includes(`${insight.id}:${insight.fingerprint}`)).length;
  const updateViewer = useCallback((update: (current: AskViewerState) => AskViewerState) => {
    setViewerStates((current) => ({ ...current, [sessionKey]: update(current[sessionKey] ?? emptyViewerState) }));
  }, [sessionKey]);
  const markInsightsSeen = useCallback((keys: string[]) => updateViewer((current) => ({ ...current, seen: [...new Set([...current.seen, ...keys])] })), [updateViewer]);
  const dismissInsight = useCallback((key: string) => updateViewer((current) => ({ ...current, dismissed: [...current.dismissed, key] })), [updateViewer]);
  const setPriority = useCallback((projectId: string, text: string) => {
    if (model.viewer?.role !== "Studio Staff" || !model.projects.some((project) => project.id === projectId)) return;
    updateViewer((current) => ({ ...current, priorities: { ...current.priorities, [projectId]: text.trim() } }));
  }, [model.projects, model.viewer?.role, updateViewer]);
  const [assistantSessions, setAssistantSessions] = useState<Record<string, Record<string, unknown>>>({});
  const assistantState = assistantSessions[sessionKey] ?? {};
  const setAssistantState = useCallback((field: string, update: (current: unknown) => unknown) => {
    setAssistantSessions((current) => ({ ...current, [sessionKey]: { ...current[sessionKey], [field]: update(current[sessionKey]?.[field]) } }));
  }, [sessionKey]);
  const [allBriefStates, setAllBriefStates] = useState<Record<string, Record<string, Partial<BriefAssistantState>>>>({});
  const briefStates = allBriefStates[sessionKey] ?? {};
  const setBriefState = useCallback((projectId: string, update: (current: Partial<BriefAssistantState>) => Partial<BriefAssistantState>) => {
    setAllBriefStates((current) => ({ ...current, [sessionKey]: { ...current[sessionKey], [projectId]: update(current[sessionKey]?.[projectId] ?? {}) } }));
  }, [sessionKey]);
  const stageReader = useRef<{ key: string; reader: StageReader } | null>(null);
  const registerStageReader = useCallback((reader: StageReader) => {
    const entry = { key: sessionKey, reader };
    stageReader.current = entry;
    return () => { if (stageReader.current === entry) stageReader.current = null; };
  }, [sessionKey]);
  const getStageExcerpt = useCallback((projectId: string, stage: BriskAiStage) => {
    const entry = stageReader.current;
    return entry?.key === sessionKey && entry.reader.projectId === projectId && entry.reader.stage === stage ? entry.reader.read() : null;
  }, [sessionKey]);
  const [scriptContext, setScriptContext] = useState<{ key: string; context: ScriptPromptContext } | null>(null);
  const registerScriptPromptContext = useCallback((context: ScriptPromptContext) => {
    const entry = { key: sessionKey, context };
    setScriptContext(entry);
    return () => setScriptContext(current => current === entry ? null : current);
  }, [sessionKey]);
  const briefHandlerRef = useRef<{ key: string; handler: BriefAssistantHandler } | null>(null);
  const registerBriefHandler = useCallback((handler: BriefAssistantHandler) => {
    const registered = { key: sessionKey, handler };
    briefHandlerRef.current = registered;
    return () => { if (briefHandlerRef.current === registered) briefHandlerRef.current = null; };
  }, [sessionKey]);
  const getBriefHandler = useCallback((projectId: string) => briefHandlerRef.current?.key === sessionKey
    && briefHandlerRef.current.handler.projectId === projectId ? briefHandlerRef.current.handler : null, [sessionKey]);
  const [handoffs, setHandoffs] = useState<Record<string, { projectId: string; prompt: string; id: number }>>({});
  const briefHandoff = handoffs[sessionKey] ?? null;
  const handoffToBrief = useCallback((projectId: string, prompt: string) => {
    setHandoffs((current) => ({ ...current, [sessionKey]: { projectId, prompt, id: Date.now() } }));
    setView("panel");
  }, [sessionKey]);
  const consumeBriefHandoff = useCallback(() => setHandoffs((current) => {
    const next = { ...current }; delete next[sessionKey]; return next;
  }), [sessionKey]);
  const [pendingChatDraft, setPendingChatDraft] = useState<{ session: string; request: ChatDraftRequest } | null>(null);
  const chatDraftRequest = pendingChatDraft?.session === sessionKey ? pendingChatDraft.request : null;
  const queueChatDraft = useCallback((request: ChatDraftRequest) => {
    setPendingChatDraft({ session: sessionKey, request });
  }, [sessionKey]);
  const consumeChatDraft = useCallback((id: string) => {
    setPendingChatDraft(current => current?.session === sessionKey && current.request.id === id ? null : current);
  }, [sessionKey]);
  const [view, setView] = useState<BriskAiView>("closed");
  const [openRequest, setOpenRequest] = useState<BriskAiOpenRequest | null>(null);
  const workspaceId = prototypeState.session.activeWorkspaceId;
  const storageKey = `${playbookStorageKey}:${workspaceId}`;
  const workspace = prototypeState.workspaces.find(item => item.id === workspaceId);
  const template = prototypeState.studioBriefTemplates.find(item => item.workspaceId === workspaceId);
  const standardInstructions = studioFilmmakerInstructions(template?.videoTypeIds ?? [], workspace?.studioType);
  const [saved, setSaved] = useState<{ key: string; value: StudioAiPlaybook } | null>(null);
  const stored = selectedRole === "Studio Staff" && saved?.key === storageKey ? saved.value : initialStudioAiPlaybook;
  const usesDefault = stored.customInstructions === standardFilmmakerInstructions || stored.customInstructions === previousFilmmakerInstructions
    || stored.customInstructions === previousOpeningGuidance;
  const playbook = usesDefault ? { ...stored, customInstructions: standardInstructions } : stored;
  const [conversationModeId, setConversationModeId] = useState<FilmmakerModeId>(initialStudioAiPlaybook.defaultModeId);
  const requestIdRef = useRef(0);
  const responseDraftHandlerRef = useRef<BriskAiResponseDraftHandler | null>(null);

  useEffect(() => {
    function refresh() {
      const value = selectedRole === "Studio Staff" ? readStoredPlaybook(storageKey) : null;
      setSaved(value ? { key: storageKey, value } : null);
      setConversationModeId(value?.defaultModeId ?? initialStudioAiPlaybook.defaultModeId);
    }
    refresh();
    function onStorage(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) refresh();
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey, selectedRole]);

  const openAssistant = useCallback((options: OpenAssistantOptions = {}) => {
    requestIdRef.current += 1;
    setOpenRequest({
      id: requestIdRef.current,
      prompt: options.prompt,
      submit: options.submit,
      scriptDraftProjectId: options.scriptDraftProjectId,
    });
    setView("panel");
  }, []);

  const registerResponseDraftHandler = useCallback((handler: BriskAiResponseDraftHandler) => {
    responseDraftHandlerRef.current = handler;

    return () => {
      if (responseDraftHandlerRef.current === handler) {
        responseDraftHandlerRef.current = null;
      }
    };
  }, []);

  const applyResponseDraft = useCallback((response: BriskAiResponseDraft) => (
    responseDraftHandlerRef.current?.(response) ?? false
  ), []);

  const closeAssistant = useCallback(() => setView("closed"), []);
  const minimiseAssistant = useCallback(() => setView("minimised"), []);

  const updatePlaybook = useCallback((nextPlaybook: StudioAiPlaybook) => {
    if (!canManageStudio) return;
    const clonedPlaybook = {
      ...cloneStudioAiPlaybook(nextPlaybook),
      customInstructions: nextPlaybook.customInstructions === standardInstructions ? standardFilmmakerInstructions : nextPlaybook.customInstructions,
      clientAccessEnabled: true,
    };
    window.localStorage.setItem(storageKey, JSON.stringify(clonedPlaybook));
    setSaved({ key: storageKey, value: clonedPlaybook });
    setConversationModeId((currentModeId) =>
      currentModeId === playbook.defaultModeId ? clonedPlaybook.defaultModeId : currentModeId,
    );
  }, [canManageStudio, storageKey, standardInstructions, playbook.defaultModeId]);

  const value: BriskAiContextValue = {
    registerStageReader, getStageExcerpt, sessionKey, assistantName, model, insights, unreadInsightCount, dismissedInsightKeys: viewerState.dismissed, markInsightsSeen, dismissInsight, setPriority,
    scriptPromptContext: scriptContext?.key === sessionKey ? scriptContext.context : null,
    registerScriptPromptContext,
    assistantState, setAssistantState, briefStates, setBriefState, registerBriefHandler, getBriefHandler, briefHandoff, handoffToBrief, consumeBriefHandoff,
    chatDraftRequest, queueChatDraft, consumeChatDraft,
    view,
    openRequest,
    playbook, standardInstructions,
    conversationModeId,
    applyResponseDraft,
    openAssistant,
    registerResponseDraftHandler,
    closeAssistant,
    minimiseAssistant,
    setAssistantView: setView,
    setConversationModeId,
    updatePlaybook,
  };

  return <BriskAiContext.Provider value={value}>{children}</BriskAiContext.Provider>;
}

// Stage screens supply the same working version the viewer can see. Read lazily
// when a message is sent so edits never trigger a model request.
export function useAskBriskStageSource(projectId: string, stage: BriskAiStage, read: StageReader["read"]) {
  const register = useContext(BriskAiContext)?.registerStageReader;
  useEffect(() => register?.({ projectId, stage, read }), [register, projectId, stage, read]);
}

export function useBriskAi() {
  const context = useContext(BriskAiContext);
  if (!context) throw new Error("useBriskAi must be used within BriskAiProvider");
  return context;
}

function readStoredPlaybook(storageKey: string): StudioAiPlaybook | null {
  const storedValue = window.localStorage.getItem(storageKey);
  if (!storedValue) return null;

  try {
    const storedPlaybook = JSON.parse(storedValue) as Partial<StudioAiPlaybook>;
    if (
      !storedPlaybook.defaultModeId
      || !storedPlaybook.tone
      || !storedPlaybook.responseLength
      || !Array.isArray(storedPlaybook.exampleReferences)
      || typeof storedPlaybook.clientAccessEnabled !== "boolean"
    ) {
      throw new Error("Stored AI Playbook is incomplete");
    }

    return upgradeDefaultPlaybook(cloneStudioAiPlaybook({
      ...initialStudioAiPlaybook,
      ...storedPlaybook,
      exampleReferences: storedPlaybook.exampleReferences,
      referenceLinks: storedPlaybook.referenceLinks ?? [],
      clientAccessEnabled: true,
    }));
  } catch {
    window.localStorage.removeItem(storageKey);
    return null;
  }
}

// Both Brief surfaces use the same in-memory, user-scoped state. It survives route changes.
export function useBriefAiState<K extends keyof BriefAssistantState>(
  projectId: string, field: K, initial: BriefAssistantState[K] | (() => BriefAssistantState[K]),
): [BriefAssistantState[K], Dispatch<SetStateAction<BriefAssistantState[K]>>] {
  const { briefStates, setBriefState } = useBriskAi();
  const [fallback] = useState(initial);
  const value = briefStates[projectId]?.[field] ?? fallback;
  const setValue = useCallback<Dispatch<SetStateAction<BriefAssistantState[K]>>>((update) => {
    setBriefState(projectId, (current) => ({ ...current, [field]: typeof update === "function"
      ? (update as (previous: BriefAssistantState[K]) => BriefAssistantState[K])(current[field] ?? fallback) : update }));
  }, [fallback, field, projectId, setBriefState]);
  return [value, setValue];
}

// Private assistant drafts and histories remain separate when the prototype role changes.
export function useScopedAiState<T>(field: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const { assistantState, setAssistantState } = useBriskAi();
  const [fallback] = useState(initial);
  const value = (assistantState[field] as T | undefined) ?? fallback;
  const setValue = useCallback<Dispatch<SetStateAction<T>>>((update) => {
    setAssistantState(field, (current) => typeof update === "function"
      ? (update as (previous: T) => T)((current as T | undefined) ?? fallback) : update);
  }, [fallback, field, setAssistantState]);
  return [value, setValue];
}
