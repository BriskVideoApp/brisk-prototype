"use client";

import { SharedScriptError, sharedScriptAccess } from "@/backend/shared-script";
import { useSharedScript } from "@/components/script/useSharedScript";
import { workFor } from "@/data/studio-work";
import { useAskBriskStageSource } from "@/components/ai/BriskAiContext";
import { requestPassageRewrite } from "@/components/ai/requestPassageRewrite";
import { briefDraftContext } from "@/backend/ask-brisk-draft";
import { selectProjectBrief } from "@/data/prototype-state";
import { ConfirmationDialog } from "../../../Brisk DS/src/app/components/ConfirmationDialog";


import { currentPageText, useSearchSource } from "@/components/search/SearchContext";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import type { Project } from "@/components/active-videos/types";

import { CommentRail } from "@/components/comment-rail/CommentRail";
import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";
import { useStudioCompanyName } from "@/components/prototype-state/useStudioCompanyName";
import { usePrototypeViewer } from "@/components/prototype-state/usePrototypeViewer";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { canActOnProject } from "@/data/prototype-access";
import { ProjectStageHeader } from "@/components/project/ProjectStageHeader";
import { useProjectFlow } from "@/components/project/ProjectFlowContext";
import { useProjectStageStatus } from "@/components/project/ProjectStageStatusContext";
import { ShareActionRow, StageShareControl, type ShareActionRowProps } from "@/components/share/ShareActionRow";
import type {
  ScriptAiInsertRequest,
  ScriptAiPanelPreset,
  ScriptAiRowDraft,
} from "@/components/script-ai/ScriptAiPanel";
import { attachMagnificClip, attachScriptLink, changeScriptSketch, insertScriptVisuals, readStoryboardSketch, replaceScriptVisualDescriptions } from "@/data/script-visuals";
import type { StoryboardSketch } from "@/data/brisk-ai";
import { linkScriptText, scriptTextMarksKey, toggleBoldTextMark, updateScriptRowText } from "@/data/script-text-marks";
import { useBriskAi, type BriskAiResponseDraft } from "@/components/ai/BriskAiContext";
import {
  FloatingCommentShell,
  getFloatingCommentPosition,
  type FloatingCommentPosition,
} from "@/components/script/FloatingCommentShell";

import { ScriptDocumentControls } from "@/components/script/ScriptDocumentControls";

import { ScriptVersionControl } from "@/components/script/ScriptVersionControl";
import { useStoryboard } from "@/components/storyboard/StoryboardContext";
import {
  FloatingSelectionToolbar,
  type FloatingSelectionToolbarState,
} from "@/components/script/FloatingSelectionToolbar";
import { ScriptSelectionRewrite } from "@/components/script/ScriptSelectionRewrite";
import { ScriptVoiceoverDialog } from "@/components/script/ScriptVoiceoverDialog";
import { ScriptLinkDialog } from "@/components/script/ScriptLinkDialog";
import { scriptVisualFileKey, scriptVisualFiles } from "@/components/script/script-local-visuals";
import { muxUploadAddress, readScriptMuxUpload, readScriptVideoStream, type ScriptVideoLookup, type ScriptVideoRequest } from "@/data/script-video";
import { useMediaLibrary } from "@/components/media/MediaLibraryContext";
import { parseVoiceoverValue } from "@/data/brief";
import type { RequestReviewRecipient } from "@/components/share/RequestReviewModal";
import { TranscriptsPanel } from "@/components/script-transcripts/TranscriptsPanel";
import { DsIcon, type DsIconName } from "@/components/video-review/DsIcon";
import type { User } from "@/components/video-review/types";
import { mediaAssets } from "@/data/media";
import { type SharedScriptDocument,
  type ScriptVersionMeta, type VersionLatestAction, type VersionRoleLabel } from "@/data/shared-script";
import { recoverLegacyScriptDraft } from "@/data/project-legacy-recovery";
import {
  initialScriptComments,
  scriptBrief,
  scriptUsers,
  scriptVersions,
  type ScriptComment,
  type ScriptCommentAnchor,
  type ScriptDensity,
  type ScriptMediaItem,
  type ScriptMediaType,
  type ScriptRole,
  type ScriptRow,
  type ScriptStatus,
  type ScriptSubtabId,
  type ScriptTextField,
  type ScriptTextMark,
  type ScriptTextRange,
  type ScriptVersion,
} from "@/data/script";
import { transcriptClips, type TranscriptClip, type TranscriptWordsRowPayload } from "@/data/transcripts";
import {
  openDocumentExportPreview,
  type ScriptExportPayload,
} from "@/lib/document-export";
import {
  emptyScriptPlaceholderRow,
  emptyScriptRowId,
  getRowLabel,
  resizeTextAreaToContent,
  scriptSurfaceId,
} from "@/components/script/script-editor-utils";
import type { ScriptRowUniversalAnchor } from "@/components/script/script-editor-utils";
import { AvScriptEditor } from "@/components/script/ScriptAvEditor";
import { magnificUrl, readMagnificClipReference, type MagnificClipReference, type MagnificPreviewTarget } from "@/data/stock-footage";

type SelectionState = {
  lastRowId: string | null;
  selectedRowIds: Set<string>;
};

type ScriptTextSelection = {
  rowId: string;
  versionId: string;
  field: ScriptTextField;
  range: ScriptTextRange;
  text: string;
};

type ScriptFloatingToolbarState = FloatingSelectionToolbarState & {
  selection?: ScriptTextSelection;
};

type DocHistoryEntry = {
  id: string;
  title: string;
  detail: string;
  actor: string;
  time: string;
};

type StoredScriptDraft = {
  started?: boolean;
  versions: ScriptVersion[];
  versionMetaById: Record<string, ScriptVersionMeta>;
  selectedVersionId: string;
  comments: ScriptComment[];
  lastSavedAt: string;
};

function isStoredScriptDraft(value: unknown): value is StoredScriptDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<StoredScriptDraft>;
  return Array.isArray(draft.versions) && draft.versions.length > 0
    && draft.versions.every((version) => typeof version.id === "string" && Array.isArray(version.rows))
    && Array.isArray(draft.comments)
    && typeof draft.selectedVersionId === "string"
    && typeof draft.lastSavedAt === "string"
    && !!draft.versionMetaById && typeof draft.versionMetaById === "object";
}

type VersionStateLine = {
  icon: DsIconName;
  text: string;
  tone: "muted" | "approved" | "attention" | "quiet";
};

type VersionAuditEntry = {
  date: string;
  time: string;
  action: string;
};

type ScriptPageProps = {
  project: Project;
  initialSubtab: ScriptSubtabId;
  initialTranscriptClipId: string | null;
  returnToScript?: boolean;
  initialVersionId?: string | null;
  initialToastMessage?: string;
  initiallyEmpty?: boolean;
  isolateLegacyDraft?: boolean;
  initialVersions?: ScriptVersion[];
};

type ScriptUploadTarget = { rowId: string; versionId: string; scope: string };

const overallCommentAnchor: ScriptCommentAnchor = {
  kind: "overall",
  label: "Overall",
};

const defaultVersionMeta: ScriptVersionMeta = {
  isMaster: false,
};
const initialSavedAt = new Date("2026-07-06T12:31:00+10:00");

export function ScriptPage({
  project,
  initialSubtab,
  initialTranscriptClipId,
  returnToScript = false,
  initialVersionId = null,
  initialToastMessage = "",
  initiallyEmpty = false,
  isolateLegacyDraft = false,
  initialVersions = scriptVersions,
}: ScriptPageProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [transcriptReturnToScript, setTranscriptReturnToScript] = useState(returnToScript);
  const { openAssistant, playbook, registerResponseDraftHandler, registerScriptPromptContext } = useBriskAi();
  const { selectedRole } = usePrototypeRole();
  const viewer = usePrototypeViewer();
  const { state: prototypeState, studioPreviewAccess, withReferenceClient, getOnboardedBearer } = usePrototypeState();
  const studioId = prototypeState.session.activeWorkspaceId;
  const actorId = prototypeState.session.activeUserId;
  const uploadScope = JSON.stringify([studioId, project.id, actorId]);
  const studioWork = workFor(studioId);
  const connected = process.env.NEXT_PUBLIC_BRISK_SHARED_SCRIPT === "enabled" && studioPreviewAccess === "ready"
    && Boolean(studioWork?.hasProject(project.id));
  const sharedAccess = useMemo(() => connected && studioWork
    ? sharedScriptAccess(withReferenceClient, studioId, project.id, actorId, () => studioWork.sync()) : null,
    [connected, studioWork, withReferenceClient, studioId, project.id, actorId]);
  const currentUserId = viewer?.chatUserId ?? "user-tom";
  const legacyDraftStorageKey = `brisk-script-draft-v1:${prototypeState.session.activeWorkspaceId}:${project.id}`;
  const draftStorageKey = isolateLegacyDraft
    ? `brisk-script-draft-v2:${prototypeState.session.activeWorkspaceId}:${project.id}`
    : legacyDraftStorageKey;
  const studioCompanyName = useStudioCompanyName();
  const { getProjectFlow } = useProjectFlow();
  const { getProjectStages, setProjectStageStatus } = useProjectStageStatus();
  const { createStoryboard } = useStoryboard();
  const { addVoiceover } = useMediaLibrary();
  const [voiceoverOpen, setVoiceoverOpen] = useState(false);
  const scriptStageStatus = getProjectStages(project).script;
  const hasStoryboardStage = getProjectFlow(project).stages.includes("storyboard");
  const startingVersions = initiallyEmpty
    ? [{
        id: `${project.id}-script-v1`,
        label: "V1",
        snapshotName: "First draft",
        approvedSnapshot: false,
        createdBy: "Studio" as const,
        createdAt: project.latestUpdate.timestamp,
        rows: [],
      }]
    : initialVersions.length > 0 ? initialVersions : scriptVersions;
  const latestVersion = startingVersions[startingVersions.length - 1];
  const initialSelectedVersion = startingVersions.find((version) => version.id === initialVersionId) ?? latestVersion;
  const role: ScriptRole = selectedRole === "Customer" ? "customer" : "studio";
  const isCustomer = role === "customer";
  const [density] = useState<ScriptDensity>("compact");
  const [showChanges] = useState(false);
  const [, setStatus] = useState<ScriptStatus>("In script");
  const [isScriptApproved, setIsScriptApproved] = useState(() => scriptStageStatus.state === "done");
  const [versions, setVersions] = useState<ScriptVersion[]>(() => cloneVersions(startingVersions));
  const [versionMetaById, setVersionMetaById] = useState<Record<string, ScriptVersionMeta>>(() =>
    createInitialVersionMeta(startingVersions, initiallyEmpty ? null : latestVersion.id),
  );
  const [selectedVersionId, setSelectedVersionId] = useState(initialSelectedVersion.id);
  const [rows, setRows] = useState<ScriptRow[]>(() => initiallyEmpty ? [] : cloneRows(initialSelectedVersion.rows));
  const [rowHistory, setRowHistory] = useState<ScriptRow[][]>(() => [initiallyEmpty ? [] : cloneRows(initialSelectedVersion.rows)]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [selectionState, setSelectionState] = useState<SelectionState>({
    lastRowId: null,
    selectedRowIds: new Set<string>(),
  });
  const [activeCommentAnchor, setActiveCommentAnchor] = useState<ScriptCommentAnchor>(overallCommentAnchor);
  const [activeSubtabId, setActiveSubtabId] = useState<ScriptSubtabId>(initialSubtab);
  const [comments, setComments] = useState<ScriptComment[]>(() => initiallyEmpty ? [] : cloneComments(initialScriptComments));
  const [openCommentRowId, setOpenCommentRowId] = useState<string | null>(null);
  const [isCommentComposerOpen, setIsCommentComposerOpen] = useState(false);
  const [floatingCommentPosition, setFloatingCommentPosition] = useState<FloatingCommentPosition | null>(null);
  const [isCommentsOverviewOpen, setIsCommentsOverviewOpen] = useState(false);
  const [isVersionsPanelOpen, setIsVersionsPanelOpen] = useState(false);
  const [isCurrentVersionMenuOpen, setIsCurrentVersionMenuOpen] = useState(false);
  const [defaultVersionName] = useState(() => getInitialScriptTitle(project.name));
  const [isRenamingScriptTitle, setIsRenamingScriptTitle] = useState(false);
  const [scriptTitleDraft, setScriptTitleDraft] = useState("");
  const [previewVersionId, setPreviewVersionId] = useState<string | null>(null);
  const [restoreCandidateId, setRestoreCandidateId] = useState<string | null>(null);
  const [deleteCandidateVersionId, setDeleteCandidateVersionId] = useState<string | null>(null);
  const [, setDocHistoryEntries] = useState<DocHistoryEntry[]>([]);
  const [visualsOverride, setVisualsOverride] = useState<boolean | null>(null);
  const [, setHasEditedThisSession] = useState(false);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [confirmingDeleteRowId, setConfirmingDeleteRowId] = useState<string | null>(null);
  const [highlightedRowId, setHighlightedRowId] = useState<string | null>(null);
  const [draggingRowId, setDraggingRowId] = useState<string | null>(null);
  const [dropRowId, setDropRowId] = useState<string | null>(null);
  const [openMediaMenuRowId, setOpenMediaMenuRowId] = useState<string | null>(null);
  const [textLinkTarget, setTextLinkTarget] = useState<ScriptTextSelection | null>(null);
  const [linkTarget, setLinkTarget] = useState<{ rowId: string; versionId: string } | null>(null);
  const [isApprovedEditModalOpen, setIsApprovedEditModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState(initialToastMessage);
  const [saveState, setSaveState] = useState<"Saved" | "Saving...">("Saved");
  const [lastSavedAt, setLastSavedAt] = useState(initialSavedAt);
  const [started, setStarted] = useState(false);
  const [loadedDraftKey, setLoadedDraftKey] = useState<string | null>(null);
  const [legacyDraft, setLegacyDraft] = useState<StoredScriptDraft | null>(null);
  const [isAiPanelOpen, setIsAiPanelOpen] = useState(false);
  const [isAiPanelMinimised, setIsAiPanelMinimised] = useState(false);
  const [aiPanelPreset, setAiPanelPreset] = useState<ScriptAiPanelPreset | undefined>(undefined);
  const [showAiToCustomer] = useState(scriptBrief.showAiToCustomer);
  const [hasTypedThisSession, setHasTypedThisSession] = useState(() =>
    !initiallyEmpty && latestVersion.rows.some((row) => row.words.trim() || row.visuals.trim()),
  );
  const [floatingToolbar, setFloatingToolbar] = useState<ScriptFloatingToolbarState>({
    visible: false,
    x: 0,
    y: 0,
  });
  const [commentsPanelTop, setCommentsPanelTop] = useState(0);
  const uploadInput = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<ScriptUploadTarget | null>(null);
  const uploadInProgress = useRef<AbortController | null>(null);
  useEffect(() => () => uploadInProgress.current?.abort(), [uploadScope]);
  const commitUpload = useRef<((target: ScriptUploadTarget, item: ScriptMediaItem, replace?: boolean) => boolean) | null>(null);
  const saveTimeoutRef = useRef<number | null>(null);
  const toastTimeoutRef = useRef<number | null>(null);
  const scriptBodyRef = useRef<HTMLElement | null>(null);
  const scriptDocumentHeaderRef = useRef<HTMLElement | null>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const wordInputRefs = useRef(new Map<string, HTMLTextAreaElement>());
  const visualInputRefs = useRef(new Map<string, HTMLTextAreaElement>());
  const scriptTitleInputRef = useRef<HTMLInputElement | null>(null);
  const isCancellingScriptTitleRenameRef = useRef(false);
  const applyAiDraftRef = useRef<(response: BriskAiResponseDraft) => boolean>(() => false);
  const sharedDocument = useMemo<SharedScriptDocument>(() => ({ started, versions, versionMetaById, comments }),
    [started, versions, versionMetaById, comments]);

  const emptySharedDocument = useRef(sharedDocument);

  function showSharedDocument(document: SharedScriptDocument, versionId?: string) {
    const restored = cloneVersions(document.versions);
    const version = restored.find(candidate => candidate.id === versionId) ?? restored[restored.length - 1];
    setStarted(document.started);
    setVersions(restored);
    setVersionMetaById(document.versionMetaById);
    setComments(cloneComments(document.comments));
    setSelectedVersionId(version.id);
    setRows(cloneRows(version.rows));
    setRowHistory([cloneRows(version.rows)]);
    setHistoryIndex(0);
    setIsScriptApproved(version.approvedSnapshot);
    setPreviewVersionId(null);
    setSelectionState({ lastRowId: null, selectedRowIds: new Set() });
  }
  const shared = useSharedScript(sharedAccess, `brisk-script-pending:${studioId}:${project.id}:${actorId}`, sharedDocument,
    (snapshot, document, first) => {
      if (document) {
        showSharedDocument(document, first ? initialVersionId ?? undefined : selectedVersionId);
        setLegacyDraft(null);
      } else if (!snapshot.document && first) {
        showSharedDocument(emptySharedDocument.current, initialVersionId ?? undefined);
        try {
          const raw = localStorage.getItem(draftStorageKey) ?? localStorage.getItem(legacyDraftStorageKey);
          const parsed: unknown = raw ? JSON.parse(raw) : null;
          setLegacyDraft(isStoredScriptDraft(parsed) ? recoverLegacyScriptDraft(parsed) : null);
        } catch { setLegacyDraft(null); }
      }
      setLoadedDraftKey(draftStorageKey);
    });
  const scriptReady = loadedDraftKey === draftStorageKey && (!connected || (shared.status !== "loading" && shared.status !== "denied"));
  const selectedRows = rows.filter((row) => selectionState.selectedRowIds.has(row.id));
  const visibleRows = rows.filter((row) => !row.deletedMeta);
  const hasVisuals = visibleRows.some((row) => row.visuals.trim() || row.media.length > 0 || row.sketches?.length);
  const areVisualsVisible = visualsOverride ?? hasVisuals;
  const hasScriptContent = hasVisuals || visibleRows.some((row) => row.words.trim());
  const aiSelectionContext = {
    activeRowLabel:
      activeCommentAnchor.rowId
        ? getRowLabel(activeCommentAnchor.rowId, rows)
        : selectionState.lastRowId
          ? getRowLabel(selectionState.lastRowId, rows)
          : null,
    hasScriptContent,
    selectedText: activeCommentAnchor.kind === "selection" ? activeCommentAnchor.snippet ?? null : null,
  };
  const totalWords = visibleRows.reduce((total, row) => total + countWords(row.words), 0);
  const actualDurationSeconds = Math.ceil((totalWords / 150) * 60);
  const targetDurationSeconds = scriptBrief.targetDurationSeconds;
  const targetWords = scriptBrief.targetDurationSeconds * 2.5;
  const wordDelta = Math.abs(totalWords - targetWords);
  const wordState = wordDelta <= 10 ? "good" : wordDelta <= 25 ? "warning" : "danger";
  const durationDeltaText = wordState === "good" ? "" : formatFooterDelta(actualDurationSeconds - targetDurationSeconds, totalWords - targetWords);
  const visibleComments = useMemo(
    () => comments.filter((comment) =>
      (!isCustomer || comment.visibility === "external")
      && (!comment.anchor.rowId || rows.some((row) => row.id === comment.anchor.rowId))),
    [comments, isCustomer, rows],
  );
  const commentUsers = useMemo(() => {
    const participantIds = new Set([currentUserId]);
    for (const comment of visibleComments) {
      for (const entry of [comment, ...comment.replies]) {
        participantIds.add(entry.authorId);
        entry.reactions?.forEach(reaction => reaction.selectedBy.forEach(id => participantIds.add(id)));
      }
    }
    const workspaceUsers = new Map(prototypeState.users
      .filter(user => user.workspaceId === studioId)
      .map(user => [user.id, user]));
    const users = new Map(scriptUsers.map(user => [user.id, user]));
    for (const id of participantIds) {
      if (users.has(id)) continue;
      const account = workspaceUsers.get(id);
      const currentViewer = viewer?.chatUserId === id ? viewer : null;
      const name = currentViewer?.name || account?.name || "Unknown user";
      const team: User["team"] = currentViewer?.role === "Customer" || account?.role === "Client" ? "customer" : "studio";
      const initials = name.trim().split(/\s+/u).slice(0, 2).map(word => word.charAt(0).toUpperCase()).join("");
      users.set(id, { id, name, initials, team, avatarTone: "sand" });
    }
    return [...users.values()];
  }, [currentUserId, prototypeState.users, studioId, viewer, visibleComments]);
  const commentsByRow = useMemo(() => groupCommentsByRow(visibleComments), [visibleComments]);
  const projectTranscriptClips = useMemo(
    () => transcriptClips.filter((clip) => clip.projectId === project.id),
    [project.id],
  );
  const sentTranscriptSourceKeys = useMemo(
    () => new Set(rows.flatMap((row) => row.source?.kind === "transcript" ? [row.source.sourceKey] : [])),
    [rows],
  );
  const visibleOpenComments = openCommentRowId ? commentsByRow.get(openCommentRowId) ?? [] : [];
  const shouldShowAi = activeSubtabId === "transcripts" || !isCustomer || showAiToCustomer;
  const selectedVersion = versions.find((version) => version.id === selectedVersionId) ?? versions[versions.length - 1] ?? latestVersion;
  const versionQuery = `?version=${encodeURIComponent(selectedVersion.id)}`;
  const hasScriptWords = totalWords > 0;
  const canGenerateVoiceover = studioPreviewAccess === "ready" && selectedRole === "Studio Staff"
    && scriptReady && !!studioWork?.hasProject(project.id)
    && canActOnProject(viewer, project, prototypeState, "edit", "script");
  useEffect(() => {
    if (scriptReady && !previewVersionId && activeSubtabId === "script") {
      return registerScriptPromptContext({ projectId: project.id, versionQuery, hasWords: hasScriptWords, hasVisuals });
    }
  }, [registerScriptPromptContext, project.id, versionQuery, hasScriptWords, hasVisuals, scriptReady, previewVersionId, activeSubtabId]);
  useAskBriskStageSource(project.id, "script", () => scriptReady && !previewVersionId ? {
    scriptRowIds: visibleRows.map(row => row.id),
    scriptDescriptions: visibleRows.map(({ id, visuals }) => ({ id, visuals })),
    hasScriptWords,
    sharedScript: connected ? { version: selectedVersion.id, save: () => shared.flush(sharedDocument) } : undefined,
    label: `Script ${selectedVersion.label}`, versionQuery, text: JSON.stringify({
      transcripts: activeSubtabId === "transcripts" && !isCustomer ? projectTranscriptClips.map(clip => ({
        clip: clip.mediaAssetId, excerpts: clip.paragraphs.map(({ text, speakerName, startTimeSeconds }) => ({ text, speakerName, startTimeSeconds })),
      })) : undefined,
      selection: aiSelectionContext.selectedText,
      rows: visibleRows.map(({ id, words, visuals, durationSeconds }) => ({ id, words, visuals, durationSeconds })),
    }),
  } : null);
  const previewVersion = previewVersionId ? versions.find((version) => version.id === previewVersionId) ?? null : null;
  const revealSearchRow = (rowId: string) => {
    setActiveSubtabId("script");
    setHighlightedRowId(rowId);

    window.setTimeout(() => setHighlightedRowId(null), 3000);
  };
  useEffect(() => {
    if (highlightedRowId && activeSubtabId === "script") rowRefs.current.get(highlightedRowId)?.scrollIntoView({ block: "center" });
  }, [highlightedRowId, activeSubtabId]);
  const searchedRow = searchParams.get("searchRow");
  const searchedVersion = searchParams.get("version");
  const returningToStockPicker = searchParams.get("picker") === "stock";
  useEffect(() => {
    if (!searchedRow || loadedDraftKey !== draftStorageKey) return;
    if (searchedVersion && searchedVersion !== selectedVersion.id && versions.some((version) => version.id === searchedVersion)) previewVersionForReadOnly(searchedVersion);
    revealSearchRow(searchedRow);
    if (returningToStockPicker && !isScriptApproved && !isPreviewingVersion) {
      setVisualsOverride(true);
      setOpenMediaMenuRowId(searchedRow);
    }
    // A search link opens an existing version as a read-only preview, without restoring it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchedRow, searchedVersion, returningToStockPicker, loadedDraftKey, draftStorageKey]);
  const scriptSearchEntries = visibleRows.map((row, index) => ({
    id: `script:${project.id}:${row.id}`, source: `script:${project.id}`, kind: "Scripts" as const,
    title: `Row ${index + 1}`, text: `${row.words} ${row.visuals}`, meta: `${project.clientName} · ${project.name} · ${(previewVersion ?? selectedVersion).label}`,
    projectId: project.id, href: `/projects/${project.id}/script?searchRow=${encodeURIComponent(row.id)}&version=${encodeURIComponent((previewVersion ?? selectedVersion).id)}`,
    onSelect: () => revealSearchRow(row.id),
  })).filter((entry) => entry.text.trim());
  useSearchSource({ label: activeSubtabId === "script" ? "This Script" : "This transcript", replaceSource: `script:${project.id}`,
    allEntries: scriptSearchEntries, get entries() { return activeSubtabId === "script" ? scriptSearchEntries : currentPageText(window.location.pathname); } });
  const restoreCandidate = restoreCandidateId ? versions.find((version) => version.id === restoreCandidateId) ?? null : null;
  const deleteCandidate = deleteCandidateVersionId
    ? versions.find((version) => version.id === deleteCandidateVersionId) ?? null
    : null;
  const isPreviewingVersion = previewVersion !== null;
  const dropdownVersion = previewVersion ?? selectedVersion;
  useEffect(() => {
    setVisualsOverride(null);
  }, [dropdownVersion.id]);

  const activeVersionName = getVersionDisplayName(dropdownVersion, defaultVersionName);
  const canConvertScriptToStoryboard = isScriptApproved
    && selectedVersion.approvedSnapshot
    && !isPreviewingVersion;

  const convertApprovedScriptToStoryboard = () => {
    if (!canConvertScriptToStoryboard) return;
    createStoryboard(
      project.id,
      role === "customer" ? "Customer" : "Studio",
      {
        ...selectedVersion,
        rows: selectedVersion.rows.filter((row) => !row.deletedMeta),
      },
    );
    setIsCurrentVersionMenuOpen(false);
    router.push(`/projects/${project.id}/stages/storyboard`);
  };

  useEffect(() => {
    setIsScriptApproved(scriptStageStatus.state === "done");
  }, [scriptStageStatus.state]);

  useEffect(() => {
    if (connected) return;
    try {
      const currentRaw = window.localStorage.getItem(draftStorageKey);
      const currentParsed: unknown = currentRaw ? JSON.parse(currentRaw) : null;
      let restored = isStoredScriptDraft(currentParsed) ? currentParsed : null;
      if (isolateLegacyDraft) {
        const legacyRaw = window.localStorage.getItem(legacyDraftStorageKey);
        const legacyParsed: unknown = legacyRaw ? JSON.parse(legacyRaw) : null;
        const legacy = isStoredScriptDraft(legacyParsed) ? recoverLegacyScriptDraft(legacyParsed) : null;
        if (legacy && (!restored || !recoverLegacyScriptDraft(restored))) restored = legacy;
        else if (legacy && restored) {
          const current = restored;
          const versions: ScriptVersion[] = cloneVersions(current.versions);
          for (const oldVersion of legacy.versions) {
            const existing = versions.find((version) => version.id === oldVersion.id);
            if (!existing) versions.push(oldVersion);
            else existing.rows = [...existing.rows, ...oldVersion.rows.filter((row) =>
              !existing.rows.some((candidate) => candidate.id === row.id))];
          }
          restored = {
            ...current,
            versions,
            comments: [...current.comments, ...legacy.comments.filter((comment) =>
              !current.comments.some((candidate) => candidate.id === comment.id))],
            versionMetaById: { ...legacy.versionMetaById, ...current.versionMetaById },
          };
        }
      }
      setStarted(restored?.started === true);
      if (restored) {
        const restoredVersions = cloneVersions(restored.versions);
        const restoredVersion = restoredVersions.find((version) => version.id === restored.selectedVersionId)
          ?? restoredVersions[restoredVersions.length - 1];
        setVersions(restoredVersions);
        setVersionMetaById(restored.versionMetaById);
        setSelectedVersionId(restoredVersion.id);
        setRows(cloneRows(restoredVersion.rows));
        setRowHistory([cloneRows(restoredVersion.rows)]);
        setHistoryIndex(0);
        setComments(cloneComments(restored.comments));
        setLastSavedAt(new Date(restored.lastSavedAt));
      }
    } catch {
      // A damaged browser draft leaves the fixture available for this prototype.
    }
    setLoadedDraftKey(draftStorageKey);
  }, [connected, draftStorageKey, isolateLegacyDraft, legacyDraftStorageKey]);

  useEffect(() => {
    if (connected || loadedDraftKey !== draftStorageKey) return;
    try {
      window.localStorage.setItem(draftStorageKey, JSON.stringify({ started, versions, versionMetaById, selectedVersionId, comments, lastSavedAt }));
    } catch {
      setSaveState("Saving...");
    }
  }, [connected, comments, draftStorageKey, lastSavedAt, loadedDraftKey, selectedVersionId, started, versionMetaById, versions]);
  useEffect(() => {
    if (loadedDraftKey !== draftStorageKey || scriptStageStatus.state !== "done") return;
    const hasVersionContent = versions.some((version) => version.rows.some((row) =>
      !row.deletedMeta && (row.words.trim() || row.visuals.trim() || row.media.length > 0)));
    if (!hasVersionContent) setProjectStageStatus(project.id, "script", { state: "in_progress", daysAgo: 0 });
  }, [draftStorageKey, loadedDraftKey, project.id, scriptStageStatus.state, setProjectStageStatus, versions]);
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        window.clearTimeout(saveTimeoutRef.current);
      }

      if (toastTimeoutRef.current) {
        window.clearTimeout(toastTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!toastMessage) {
      return;
    }

    if (toastTimeoutRef.current) {
      window.clearTimeout(toastTimeoutRef.current);
    }

    toastTimeoutRef.current = window.setTimeout(() => {
      setToastMessage("");
    }, 4000);
  }, [toastMessage]);

  useEffect(() => {
    const syncSubtabFromUrl = () => {
      const nextSubtab = getScriptSubtabFromLocation();
      setActiveSubtabId(nextSubtab);
      setTranscriptReturnToScript(new URL(window.location.href).searchParams.get("from") === "script");
    };

    window.addEventListener("popstate", syncSubtabFromUrl);
    return () => window.removeEventListener("popstate", syncSubtabFromUrl);
  }, []);

  useEffect(() => {
    if (!isCommentsOverviewOpen) {
      return;
    }

    const updateCommentsPanelTop = () => {
      const bodyTop = scriptBodyRef.current?.getBoundingClientRect().top ?? 0;
      const documentHeaderBottom = scriptDocumentHeaderRef.current?.getBoundingClientRect().bottom ?? 0;
      setCommentsPanelTop(Math.max(0, Math.round(bodyTop), Math.round(documentHeaderBottom)));
    };

    updateCommentsPanelTop();
    window.addEventListener("resize", updateCommentsPanelTop);
    window.addEventListener("scroll", updateCommentsPanelTop, { passive: true });

    return () => {
      window.removeEventListener("resize", updateCommentsPanelTop);
      window.removeEventListener("scroll", updateCommentsPanelTop);
    };
  }, [isCommentsOverviewOpen]);

  useEffect(() => {
    wordInputRefs.current.forEach(resizeTextAreaToContent);
    visualInputRefs.current.forEach(resizeTextAreaToContent);
  }, [rows, density, areVisualsVisible]);

  useEffect(() => {
    if (isRenamingScriptTitle) {
      scriptTitleInputRef.current?.focus();
      scriptTitleInputRef.current?.select();
    }
  }, [isRenamingScriptTitle]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest(".ask-brisk-panel, [data-brisk-popover]")) return;
      const isUndo = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && !event.shiftKey;
      const isRedo =
        ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && event.shiftKey) ||
        ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "y");
      const target = event.target;
      const isEditingField = target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;
      const isDeleteSelectedRows =
        event.key === "Backspace" && !isEditingField && selectionState.selectedRowIds.size > 0;

      if (isUndo) {
        event.preventDefault();
        undoRows();
      }

      if (isRedo) {
        event.preventDefault();
        redoRows();
      }

      if (isDeleteSelectedRows) {
        event.preventDefault();
        deleteSelectedRows();
      }

      if (event.key === "Escape" && floatingToolbar.visible) {
        event.preventDefault();
        setFloatingToolbar((currentToolbar) => ({ ...currentToolbar, visible: false }));

        if (target instanceof HTMLTextAreaElement) {
          target.setSelectionRange(target.selectionEnd, target.selectionEnd);
        }
      }

      if (event.key === "Escape" && isCommentsOverviewOpen) {
        event.preventDefault();
        setIsCommentsOverviewOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  useEffect(() => {
    if (!floatingToolbar.visible) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Element)) {
        return;
      }

      if (target.closest(".script-floating-toolbar, .script-cell-input")
        || target.closest("[data-brisk-popover]")?.querySelector("[data-script-selection-rewrite]")) {
        return;
      }

      setFloatingToolbar((currentToolbar) => ({ ...currentToolbar, visible: false }));
    };

    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [floatingToolbar.visible]);

  const guardEditable = () => {
    if (connected && !scriptReady) return false;
    if (isPreviewingVersion) {
      return false;
    }

    if (!isScriptApproved) {
      return true;
    }

    setIsApprovedEditModalOpen(true);
    return false;
  };

  const markSaving = () => {
    const savingVersionId = selectedVersionId;
    setSaveState("Saving...");

    if (saveTimeoutRef.current) {
      window.clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = window.setTimeout(() => {
      const savedAt = new Date();
      setSaveState("Saved");
      setLastSavedAt(savedAt);
      setVersionMetaById((currentMeta) => ({
        ...currentMeta,
        [savingVersionId]: {
          ...(currentMeta[savingVersionId] ?? defaultVersionMeta),
          latestAction: {
            kind: "edited",
            time: formatSavedTime(savedAt),
          },
        },
      }));
    }, 650);
  };

  const pushRows = (nextRows: ScriptRow[]) => {
    setRows(nextRows);
    setVersions((currentVersions) =>
      currentVersions.map((version) =>
        version.id === selectedVersionId
          ? {
              ...version,
              rows: cloneRows(nextRows),
            }
          : version,
      ),
    );
    setRowHistory((currentHistory) => {
      const trimmedHistory = currentHistory.slice(0, historyIndex + 1);
      const nextHistory = [...trimmedHistory, cloneRows(nextRows)];
      setHistoryIndex(nextHistory.length - 1);
      return nextHistory.slice(-80);
    });
    markSaving();
  };

  const updateRows = (updater: (currentRows: ScriptRow[]) => ScriptRow[]) => {
    if (!guardEditable()) {
      return;
    }

    pushRows(updater(cloneRows(rows)));
  };

  const appendTranscriptRows = (payloads: TranscriptWordsRowPayload[]) => {
    // A historical preview is not an editable destination. Approved work keeps
    // the existing explicit unapproval flow and must never report a sent range.
    if (isPreviewingVersion) return false;
    if (selectedVersion.approvedSnapshot || isScriptApproved) {
      setIsApprovedEditModalOpen(true);
      return false;
    }
    const existingSourceKeys = new Set(
      rows.flatMap((row) => row.source?.kind === "transcript" ? [row.source.sourceKey] : []),
    );
    const uniquePayloads = payloads.filter((payload) => !existingSourceKeys.has(payload.sourceKey));

    if (uniquePayloads.length === 0) {
      setToastMessage("Those transcript ranges are already in the Words column.");
      return false;
    }

    updateRows((currentRows) => [
      ...currentRows,
      ...uniquePayloads.map((payload, index): ScriptRow => ({
        id: `transcript-row-${Date.now()}-${index}`,
        words: payload.words,
        visuals: "",
        durationSeconds: Math.max(1, payload.endTimeSeconds - payload.startTimeSeconds),
        elementType: "dialogue",
        media: [],
        source: {
          kind: "transcript",
          sourceKey: payload.sourceKey,
          clipId: payload.clipId,
          paragraphId: payload.paragraphId,
          sourceFilename: payload.sourceFilename,
          speakerName: payload.speakerName,
          startTimeSeconds: payload.startTimeSeconds,
          endTimeSeconds: payload.endTimeSeconds,
          range: { ...payload.range },
        },
      })),
    ]);
    return true;
  };

  const undoRows = () => {
    if (!guardEditable() || historyIndex <= 0) {
      return;
    }

    const nextIndex = historyIndex - 1;
    setHistoryIndex(nextIndex);
    const nextRows = cloneRows(rowHistory[nextIndex]);
    setRows(nextRows);
    setVersions((current) => current.map((version) => version.id === selectedVersionId ? { ...version, rows: cloneRows(nextRows) } : version));
    markSaving();
  };

  const redoRows = () => {
    if (!guardEditable() || historyIndex >= rowHistory.length - 1) {
      return;
    }

    const nextIndex = historyIndex + 1;
    setHistoryIndex(nextIndex);
    const nextRows = cloneRows(rowHistory[nextIndex]);
    setRows(nextRows);
    setVersions((current) => current.map((version) => version.id === selectedVersionId ? { ...version, rows: cloneRows(nextRows) } : version));
    markSaving();
  };

  const setRowField = (rowId: string, field: "words" | "visuals", value: string) => {
    if (value.trim()) {
      setHasTypedThisSession(true);
    }
    setHasEditedThisSession(true);

    updateRows((currentRows) => {
      if (currentRows.length === 0 && rowId === emptyScriptRowId) {
        return [
          {
            ...emptyScriptPlaceholderRow,
            [field]: value,
            change: {
              added: field === "words" ? "Edited just now" : undefined,
              author: "Tom",
            },
          },
        ];
      }

      return currentRows.map((row) =>
        row.id === rowId
          ? {
              ...updateScriptRowText(row, field, value),
              change: {
                deleted: row.change?.deleted,
                added: field === "words" ? "Edited just now" : row.change?.added,
                author: "Tom",
              },
            }
          : row,
      );
    });
  };

  const focusRowWords = (rowId: string) => {
    window.setTimeout(() => wordInputRefs.current.get(rowId)?.focus(), 0);
  };

  const addRowAfter = (rowId: string | null) => {
    const newRow = createEmptyRow(rows.length + 1);

    updateRows((currentRows) => {
      if (!rowId) {
        return [...currentRows, newRow];
      }

      const rowIndex = currentRows.findIndex((row) => row.id === rowId);

      if (rowIndex === -1) {
        return [...currentRows, newRow];
      }

      return [...currentRows.slice(0, rowIndex + 1), newRow, ...currentRows.slice(rowIndex + 1)];
    });
    focusRowWords(newRow.id);
  };

  const addRowBefore = (rowId: string) => {
    const newRow = createEmptyRow(rows.length + 1);

    updateRows((currentRows) => {
      const rowIndex = currentRows.findIndex((row) => row.id === rowId);

      if (rowIndex === -1) {
        return [newRow, ...currentRows];
      }

      return [...currentRows.slice(0, rowIndex), newRow, ...currentRows.slice(rowIndex)];
    });
    focusRowWords(newRow.id);
  };

  const deleteEmptyRow = (row: ScriptRow) => {
    const currentIndex = rows.findIndex((currentRow) => currentRow.id === row.id);
    const previousRow = rows.slice(0, currentIndex).reverse().find((currentRow) => !currentRow.deletedMeta);

    updateRows((currentRows) => currentRows.filter((currentRow) => currentRow.id !== row.id));

    if (previousRow) {
      window.setTimeout(() => wordInputRefs.current.get(previousRow.id)?.focus(), 0);
    }
  };

  const addDocHistoryEntry = (entry: Omit<DocHistoryEntry, "id">) => {
    setDocHistoryEntries((currentEntries) => [
      createDocHistoryEntry(entry, currentEntries.length),
      ...currentEntries,
    ]);
  };

  const setSelectedVersionLatestAction = (latestAction: VersionLatestAction, versionId = selectedVersionId) => {
    setVersionMetaById((currentMeta) => ({
      ...currentMeta,
      [versionId]: {
        ...(currentMeta[versionId] ?? defaultVersionMeta),
        latestAction,
      },
    }));
  };

  const deleteSelectedRows = () => {
    if (selectedRows.length === 0) {
      return;
    }

    if (!guardEditable()) {
      return;
    }

    const deletedRowLabels = selectedRows.map((row) => getRowLabel(row.id, rows));

    pushRows(cloneRows(rows).filter((row) => !selectionState.selectedRowIds.has(row.id)));
    addDocHistoryEntry({
      title: selectedRows.length === 1 ? `${deletedRowLabels[0]} deleted` : `${selectedRows.length} rows deleted`,
      detail:
        selectedRows.length === 1
          ? `${deletedRowLabels[0]} was removed from the document.`
          : `${deletedRowLabels.join(", ")} were removed from the document.`,
      actor: "Tom",
      time: "just now",
    });
    setSelectionState({ lastRowId: null, selectedRowIds: new Set<string>() });
  };

  const deleteRowById = (rowId: string, shouldSkipConfirm = false) => {
    const row = rows.find((currentRow) => currentRow.id === rowId);

    if (!row) {
      return;
    }

    const hasContent = Boolean(row.words.trim() || row.visuals.trim() || row.media.length > 0);

    if (!guardEditable()) {
      return;
    }

    if (hasContent && !shouldSkipConfirm) {
      setOpenRowMenuId(rowId);
      setConfirmingDeleteRowId(rowId);
      return;
    }

    const rowLabel = getRowLabel(rowId, rows);
    const rowPreview = row.words.trim() ? `Deleted line: "${truncateText(row.words.trim(), 72)}"` : "Empty row removed.";

    pushRows(cloneRows(rows).filter((currentRow) => currentRow.id !== rowId));
    addDocHistoryEntry({
      title: `${rowLabel} deleted`,
      detail: rowPreview,
      actor: "Tom",
      time: "just now",
    });
    setOpenRowMenuId(null);
    setConfirmingDeleteRowId(null);
    setSelectionState({ lastRowId: null, selectedRowIds: new Set<string>() });
  };

  const duplicateRowById = (rowId: string) => {
    updateRows((currentRows) => {
      const rowIndex = currentRows.findIndex((currentRow) => currentRow.id === rowId);

      if (rowIndex === -1) {
        return currentRows;
      }

      const copy = {
        ...cloneRow(currentRows[rowIndex]),
        id: `row-copy-${Date.now()}`,
        deletedMeta: undefined,
      };

      return [...currentRows.slice(0, rowIndex + 1), copy, ...currentRows.slice(rowIndex + 1)];
    });
    setOpenRowMenuId(null);
  };

  const duplicateSelectedRows = () => {
    if (selectedRows.length === 0) {
      return;
    }

    updateRows((currentRows) => {
      const lastSelectedIndex = Math.max(...selectedRows.map((row) => currentRows.findIndex((currentRow) => currentRow.id === row.id)));
      const copies = selectedRows.map((row, index) => ({
        ...cloneRow(row),
        id: `row-copy-${Date.now()}-${index}`,
        deletedMeta: undefined,
      }));

      return [...currentRows.slice(0, lastSelectedIndex + 1), ...copies, ...currentRows.slice(lastSelectedIndex + 1)];
    });
  };

  const moveSelectedRows = (direction: -1 | 1) => {
    if (selectedRows.length === 0) {
      return;
    }

    updateRows((currentRows) => moveRowsBySelection(currentRows, selectionState.selectedRowIds, direction));
  };

  const handleWordsKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>, row: ScriptRow) => {
    if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key === "Backspace") {
      event.preventDefault();
      deleteRowById(row.id, true);
      return;
    }

    if (event.key === "Backspace" && selectionState.selectedRowIds.size > 1 && selectionState.selectedRowIds.has(row.id)) {
      event.preventDefault();
      deleteSelectedRows();
      return;
    }

    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      addRowAfter(row.id);
      return;
    }

    if (event.key === "Backspace" && !row.words.trim() && visibleRows.length > 1) {
      event.preventDefault();
      deleteEmptyRow(row);
    }
  };

  const handleWordsPaste = (event: ClipboardEvent<HTMLTextAreaElement>, row: ScriptRow) => {
    const text = event.clipboardData.getData("text");
    const lines = text
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length <= 1) {
      return;
    }

    event.preventDefault();
    setHasTypedThisSession(true);
    setHasEditedThisSession(true);
    updateRows((currentRows) => {
      const rowIndex = currentRows.findIndex((currentRow) => currentRow.id === row.id);

      if (rowIndex === -1) {
        return currentRows;
      }

      const extraRows = lines.slice(1).map((line, index) => ({
        ...createEmptyRow(currentRows.length + index + 1),
        words: line,
      }));

      return [
        ...currentRows.slice(0, rowIndex),
        { ...currentRows[rowIndex], words: lines[0] },
        ...extraRows,
        ...currentRows.slice(rowIndex + 1),
      ];
    });
  };

  const selectRow = (rowId: string, event: ReactMouseEvent<HTMLButtonElement>) => {
    const isRange = event.shiftKey && selectionState.lastRowId;
    const isToggle = event.metaKey || event.ctrlKey;

    setActiveCommentAnchor({
      kind: "row",
      label: getRowLabel(rowId, rows),
      rowId,
    });

    setSelectionState((currentSelection) => {
      if (isRange && currentSelection.lastRowId) {
        return {
          lastRowId: rowId,
          selectedRowIds: getRowsInRange(rows, currentSelection.lastRowId, rowId),
        };
      }

      if (isToggle) {
        const nextSelectedRows = new Set(currentSelection.selectedRowIds);

        if (nextSelectedRows.has(rowId)) {
          nextSelectedRows.delete(rowId);
        } else {
          nextSelectedRows.add(rowId);
        }

        return { lastRowId: rowId, selectedRowIds: nextSelectedRows };
      }

      return { lastRowId: rowId, selectedRowIds: new Set([rowId]) };
    });
  };

  const inputFor = (rowId: string, field: ScriptTextField) =>
    (field === "words" ? wordInputRefs : visualInputRefs).current.get(rowId);

  const selectionAnchor = (rowId: string, field: ScriptTextField, selection: NonNullable<ReturnType<typeof getTrimmedSelection>>): ScriptCommentAnchor => ({
    kind: "selection",
    label: field === "visuals" ? `${getRowLabel(rowId, rows)} · Visuals` : getRowLabel(rowId, rows),
    rowId,
    field,
    snippet: selection.text.length > 44 ? `${selection.text.slice(0, 44)}...` : selection.text,
    range: { start: selection.start, end: selection.end },
  });

  const captureSelectionAnchor = (row: ScriptRow, field: ScriptTextField, target: HTMLTextAreaElement) => {
    const selection = getTrimmedSelection(target);
    if (!selection) {
      setFloatingToolbar(current => current.visible ? { ...current, visible: false } : current);
      setActiveCommentAnchor(current => current.kind === "selection" && current.rowId === row.id
        && (current.field ?? "words") === field
        ? { kind: "row", label: getRowLabel(row.id, rows), rowId: row.id } : current);
      return;
    }

    const anchor = selectionAnchor(row.id, field, selection);
    setFloatingToolbar({
      visible: true,
      selection: {
        rowId: row.id, field, versionId: previewVersionId ?? selectedVersionId, text: row[field],
        range: { start: selection.start, end: selection.end },
      },
      ...getFloatingToolbarPosition(target),
    });
    setActiveCommentAnchor(anchor);
  };

  const addMediaItem = (rowId: string, type: ScriptMediaType) => {
    setOpenMediaMenuRowId(null);
    if (type === "upload") {
      if (!guardEditable() || !canEditCurrentScript || uploadInProgress.current) return;
      uploadTarget.current = { rowId, versionId: selectedVersionId, scope: uploadScope };
      uploadInput.current?.click();
      return;
    }
    if (type === "link") {
      if (guardEditable() && canActOnProject(viewer, project, prototypeState, "edit", "script")) {
        setLinkTarget({ rowId, versionId: selectedVersionId });
      }
      return;
    }
    updateRows((currentRows) =>
      currentRows.map((row) =>
        row.id === rowId
          ? {
              ...row,
              media: [...row.media, createMediaItem(type, row.media.length + 1)],
            }
          : row,
      ),
    );
  };

  const reorderRows = (sourceRowId: string, targetRowId: string) => {
    if (sourceRowId === targetRowId) {
      setDraggingRowId(null);
      setDropRowId(null);
      return;
    }

    updateRows((currentRows) => {
      const sourceIndex = currentRows.findIndex((row) => row.id === sourceRowId);
      const targetIndex = currentRows.findIndex((row) => row.id === targetRowId);

      if (sourceIndex === -1 || targetIndex === -1) {
        return currentRows;
      }

      const nextRows = [...currentRows];
      const [movingRow] = nextRows.splice(sourceIndex, 1);
      nextRows.splice(targetIndex, 0, movingRow);
      return nextRows;
    });
    setDraggingRowId(null);
    setDropRowId(null);
  };

  const loadRowsFromVersion = (version: ScriptVersion) => {
    const nextRows = cloneRows(version.rows);

    setRows(nextRows);
    setRowHistory([cloneRows(nextRows)]);
    setHistoryIndex(0);
    setHasTypedThisSession(nextRows.some((row) => row.words.trim() || row.visuals.trim()));
    setSelectionState({ lastRowId: null, selectedRowIds: new Set<string>() });
  };

  const returnToCurrentVersion = () => {
    loadRowsFromVersion(selectedVersion);
    setPreviewVersionId(null);
    setRestoreCandidateId(null);
  };

  const previewVersionForReadOnly = (versionId: string) => {
    const version = versions.find((item) => item.id === versionId);

    if (!version) {
      return;
    }

    if (version.id === selectedVersionId) {
      returnToCurrentVersion();
      setIsVersionsPanelOpen(false);
      return;
    }

    setPreviewVersionId(version.id);
    loadRowsFromVersion(version);
    setSaveState("Saved");
    setIsVersionsPanelOpen(false);
  };

  const createScriptVersion = (
    label: string,
    nextRows: ScriptRow[],
    snapshotName: string,
    displayName: string,
  ): ScriptVersion => ({
    id: `${label}-${Date.now()}`,
    label,
    displayName,
    snapshotName,
    approvedSnapshot: false,
    createdBy: role === "customer" ? "Customer" : "Studio",
    createdAt: formatSnapshotDate(new Date()),
    rows: cloneRows(nextRows),
  });

  const activateVersion = (version: ScriptVersion, nextRows: ScriptRow[], message: string) => {
    setSelectedVersionId(version.id);
    setRows(cloneRows(nextRows));
    setRowHistory([cloneRows(nextRows)]);
    setHistoryIndex(0);
    setHasTypedThisSession(nextRows.some((row) => row.words.trim() || row.visuals.trim()));
    setSelectionState({ lastRowId: null, selectedRowIds: new Set<string>() });
    setSaveState("Saved");
    setLastSavedAt(new Date());
    setIsScriptApproved(version.approvedSnapshot);
    setToastMessage(message);
    setPreviewVersionId(null);
    setRestoreCandidateId(null);
    setIsVersionsPanelOpen(false);
    setIsCurrentVersionMenuOpen(false);
  };

  const createNewScriptDocument = () => {
    const nextRows: ScriptRow[] = [];
    const nextLabel = getNextVersionLabel(versions);
    const nextVersion = createScriptVersion(
      nextLabel,
      nextRows,
      `Script ${nextLabel} - Current`,
      activeVersionName,
    );

    setVersions((currentVersions) => [...currentVersions, nextVersion]);
    if (scriptStageStatus.state === "done") setProjectStageStatus(project.id, "script", { state: "in_progress", daysAgo: 0 });
    setVersionMetaById((currentMeta) => ({
      ...currentMeta,
      [nextVersion.id]: { ...defaultVersionMeta },
    }));
    setStatus("In script");
    addDocHistoryEntry({
      title: `Tom created ${nextLabel}`,
      detail: "Started a fresh script version.",
      actor: "Tom",
      time: "Just now",
    });
    activateVersion(nextVersion, nextRows, `${nextLabel} created`);
  };

  const duplicateVersion = (versionId: string) => {
    const sourceVersion = versions.find((version) => version.id === versionId);

    if (!sourceVersion) {
      return;
    }

    const nextLabel = getNextVersionLabel(versions);
    const nextVersion = createScriptVersion(
      nextLabel,
      sourceVersion.rows,
      `${getVersionHistoryBaseTitle(sourceVersion)} copy`,
      getVersionDisplayName(sourceVersion, defaultVersionName),
    );

    setVersions((currentVersions) => [...currentVersions, nextVersion]);
    if (scriptStageStatus.state === "done") setProjectStageStatus(project.id, "script", { state: "in_progress", daysAgo: 0 });
    setVersionMetaById((currentMeta) => ({
      ...currentMeta,
      [nextVersion.id]: { ...defaultVersionMeta },
    }));
    addDocHistoryEntry({
      title: `Tom duplicated ${getVersionHistoryBaseTitle(sourceVersion)}`,
      detail: "Duplicated the selected script version.",
      actor: "Tom",
      time: "Just now",
    });
    activateVersion(nextVersion, sourceVersion.rows, "Script duplicated");
  };

  const deleteVersion = (versionId: string) => {
    const version = versions.find((item) => item.id === versionId);

    if (!version) {
      return;
    }

    if (version.approvedSnapshot) {
      setToastMessage("The approved version can't be deleted. Unapprove or approve a different version first.");
      setIsVersionsPanelOpen(false);
      return;
    }

    if (versions.length <= 1) {
      setToastMessage("Keep at least one script version");
      setIsVersionsPanelOpen(false);
      return;
    }

    const selectedIndex = versions.findIndex((currentVersion) => currentVersion.id === versionId);
    const fallbackVersion = versions[selectedIndex - 1] ?? versions[selectedIndex + 1] ?? versions[0];

    setVersions((currentVersions) => currentVersions.filter((currentVersion) => currentVersion.id !== versionId));
    setVersionMetaById((currentMeta) => {
      const nextMeta = { ...currentMeta };
      delete nextMeta[versionId];
      return nextMeta;
    });
    if (versionId === selectedVersionId) {
      activateVersion(fallbackVersion, fallbackVersion.rows, "Version deleted");
    } else {
      if (previewVersionId === versionId) {
        returnToCurrentVersion();
      }

      setToastMessage("Version deleted");
      setIsVersionsPanelOpen(false);
    }
  };

  const requestVersionDelete = (versionId: string) => {
    const version = versions.find((item) => item.id === versionId);

    if (!version) {
      return;
    }

    if (version.approvedSnapshot || versions.length <= 1) {
      deleteVersion(versionId);
      return;
    }

    setDeleteCandidateVersionId(versionId);
    setIsCurrentVersionMenuOpen(false);
  };

  const downloadCurrentVersion = () => {
    const versionLabel = getVersionButtonLabel(
      selectedVersion,
      versionMetaById[selectedVersion.id] ?? defaultVersionMeta,
    );
    const payload: ScriptExportPayload = {
      kind: "script",
      projectId: project.id,
      projectName: project.name,
      clientName: project.clientName,
      studioName: studioCompanyName,
      documentTitle: getVersionHistoryTitle(
        selectedVersion,
        versionMetaById[selectedVersion.id] ?? defaultVersionMeta,
      ),
      versionLabel,
      createdAt: selectedVersion.createdAt,
      rows: visibleRows.map((row) => ({
        id: row.id,
        words: row.words,
        visuals: row.visuals,
        durationSeconds: row.durationSeconds,
        media: row.media.map((item) => ({ ...item })),
      })),
    };

    openDocumentExportPreview(payload);
    setIsCurrentVersionMenuOpen(false);
    setToastMessage(`PDF preview opened for ${versionLabel}.`);
  };

  const startScriptTitleRename = () => {
    isCancellingScriptTitleRenameRef.current = false;
    setScriptTitleDraft(activeVersionName);
    setIsRenamingScriptTitle(true);
    setIsVersionsPanelOpen(false);
    setIsCurrentVersionMenuOpen(false);
  };

  const saveScriptTitleRename = () => {
    if (isCancellingScriptTitleRenameRef.current) {
      isCancellingScriptTitleRenameRef.current = false;
      return;
    }

    const nextTitle = scriptTitleDraft.trim();

    if (nextTitle && nextTitle !== activeVersionName) {
      setVersions((currentVersions) => currentVersions.map((version) =>
        version.id === dropdownVersion.id
          ? { ...version, displayName: nextTitle }
          : version));
      setLastSavedAt(new Date());
      setToastMessage("Version name updated");
    }

    setIsRenamingScriptTitle(false);
    setScriptTitleDraft("");
  };

  const cancelScriptTitleRename = () => {
    isCancellingScriptTitleRenameRef.current = true;
    setIsRenamingScriptTitle(false);
    setScriptTitleDraft("");
  };

  const openRestoreConfirmation = (versionId: string) => {
    const version = versions.find((item) => item.id === versionId);

    if (!version || version.id === selectedVersionId) {
      return;
    }

    setRestoreCandidateId(version.id);
    setIsVersionsPanelOpen(false);
  };

  const restoreVersionAsNew = () => {
    if (!restoreCandidate) {
      return;
    }

    const nextLabel = getNextVersionLabel(versions);
    const nextVersion = createScriptVersion(
      nextLabel,
      restoreCandidate.rows,
      `Script ${nextLabel} - Current`,
      getVersionDisplayName(restoreCandidate, defaultVersionName),
    );

    setVersions((currentVersions) => [...currentVersions, nextVersion]);
    if (scriptStageStatus.state === "done") setProjectStageStatus(project.id, "script", { state: "in_progress", daysAgo: 0 });
    setVersionMetaById((currentMeta) => ({
      ...currentMeta,
      [nextVersion.id]: { ...defaultVersionMeta },
    }));
    addDocHistoryEntry({
      title: `Tom restored ${restoreCandidate.label} as ${nextLabel}`,
      detail: "Restored an older script as the current version.",
      actor: "Tom",
      time: "Just now",
    });
    activateVersion(nextVersion, restoreCandidate.rows, `${nextLabel} restored`);
  };

  const approveScript = () => {
    if (!canActOnProject(viewer, project, prototypeState, "approve", "script")) return;
    const approvalVersion = dropdownVersion;
    if (!approvalVersion.rows.some((row) => !row.deletedMeta && (row.words.trim() || row.visuals.trim() || row.media.length > 0))) {
      setToastMessage("Add Script content first.");
      return;
    }
    const approvedAt = formatSnapshotDate(new Date());
    const approver = scriptUsers.find((user) => user.id === currentUserId)?.name ?? (selectedRole === "Customer" ? project.clientName : "Studio Staff");
    const previouslyApprovedVersion = versions.find((version) => version.approvedSnapshot && version.id !== approvalVersion.id);

    if (isPreviewingVersion) {
      setSelectedVersionId(approvalVersion.id);
      setPreviewVersionId(null);
    }

    setIsScriptApproved(true);
    setStatus("Approved");
    setProjectStageStatus(project.id, "script", {
      state: "done",
      daysAgo: 0,
      approvedAt,
      approvedBy: approver,
    });
    setVersions((currentVersions) =>
      currentVersions.map((version) =>
        version.id === approvalVersion.id
          ? {
              ...version,
              approvedSnapshot: true,
              approvedBy: approver,
              approvedAt,
              snapshotName: `${version.label} - Approved`,
            }
          : {
              ...version,
              approvedSnapshot: false,
              approvedBy: undefined,
              approvedAt: undefined,
            },
      ),
    );
    if (previouslyApprovedVersion) {
      addDocHistoryEntry({
        title: `Tom unapproved ${previouslyApprovedVersion.label}`,
        detail: `${previouslyApprovedVersion.label} is no longer marked approved.`,
        actor: "Tom",
        time: "Just now",
      });
    }
    addDocHistoryEntry({
      title: `${approver} approved ${approvalVersion.label}`,
      detail: "Approval recorded for this version.",
      actor: approver,
      time: "Just now",
    });
    setToastMessage(
      previouslyApprovedVersion
        ? `${approvalVersion.label} approved. ${previouslyApprovedVersion.label} no longer marked approved.`
        : `${approvalVersion.label} approved.`,
    );
  };

  const unapproveScript = (shouldDuplicateSnapshot: boolean) => {
    if (!canActOnProject(viewer, project, prototypeState, "approve", "script")) return;
    const approvalVersion = dropdownVersion;
    setIsScriptApproved(false);
    setStatus("In script");
    setProjectStageStatus(project.id, "script", {
      state: "in_progress",
      daysAgo: 0,
    });
    setVersions((currentVersions) => currentVersions.map((version) => version.id === approvalVersion.id
      ? { ...version, approvedSnapshot: false, approvedBy: undefined, approvedAt: undefined }
      : version));

    if (shouldDuplicateSnapshot) {
      const actor = role === "customer" ? "Customer" : "Studio";
      const editLabel = role === "customer" ? "Client Edit" : "Studio Edit";
      const snapshotDate = formatSnapshotDate(new Date());
      const snapshotLabel = `${approvalVersion.label} (${editLabel})`;
      const snapshotName = `${snapshotLabel} - ${snapshotDate}`;
      const snapshot: ScriptVersion = {
        id: `${snapshotLabel.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "")}-${Date.now()}`,
        label: snapshotLabel,
        snapshotName,
        approvedSnapshot: false,
        approvedBy: undefined,
        approvedAt: undefined,
        createdBy: actor,
        createdAt: snapshotDate,
        rows: cloneRows(approvalVersion.rows),
      };

      setVersions((currentVersions) => [...currentVersions, snapshot]);
      setVersionMetaById((currentMeta) => ({
        ...currentMeta,
        [snapshot.id]: { ...defaultVersionMeta },
      }));
      addDocHistoryEntry({
        title: `${actor} edited an approved script`,
        detail: "A new editable snapshot was created.",
        actor,
        time: "Just now",
      });
      setSelectedVersionId(snapshot.id);
      setPreviewVersionId(null);
      setRows(cloneRows(snapshot.rows));
      setRowHistory([cloneRows(snapshot.rows)]);
      setHistoryIndex(0);
    }

    setToastMessage("Script approval removed. Review the current version before approving again.");
  };

  const proceedWithApprovedEdit = () => {
    setIsApprovedEditModalOpen(false);
    unapproveScript(true);
  };

  const rowForSelection = (selection: ScriptTextSelection) => {
    if (selection.versionId !== (previewVersionId ?? selectedVersionId)) return undefined;
    return visibleRows.find(row => row.id === selection.rowId && row[selection.field] === selection.text);
  };

  const finishTextSelection = ({ rowId, field }: ScriptTextSelection, caret: number) => {
    setFloatingToolbar(current => ({ ...current, visible: false }));
    setActiveCommentAnchor({ kind: "row", rowId, label: getRowLabel(rowId, rows) });
    requestAnimationFrame(() => {
      const input = inputFor(rowId, field);
      input?.focus();
      input?.setSelectionRange(caret, caret);
    });
  };

  const applyTextMark = (selection: ScriptTextSelection, getMarks: (marks?: ScriptTextMark[]) => ScriptTextMark[]) => {
    const row = rowForSelection(selection);
    if (!row || !canEditCurrentScript || !guardEditable()) return false;
    const key = scriptTextMarksKey(selection.field);
    pushRows(rows.map(candidate => candidate === row ? { ...row, [key]: getMarks(row[key]) } : candidate));
    setHasEditedThisSession(true);
    finishTextSelection(selection, selection.range.end);
    return true;
  };

  const openSelectionComment = (selection: ScriptTextSelection) => {
    const input = inputFor(selection.rowId, selection.field);
    if (!input || !rowForSelection(selection)) return;
    const { start, end } = selection.range;
    setActiveCommentAnchor(selectionAnchor(selection.rowId, selection.field, {
      start, end, text: selection.text.slice(start, end),
    }));
    setOpenCommentRowId(selection.rowId);
    setIsCommentComposerOpen(true);
    setFloatingCommentPosition(getFloatingCommentPosition(input.getBoundingClientRect()));
    setIsCommentsOverviewOpen(false);
    setFloatingToolbar((currentToolbar) => ({ ...currentToolbar, visible: false }));
    focusCommentComposer();
  };

  const handleAiInsert = (request: ScriptAiInsertRequest) => {
    if (request.mode === "replace_selection") {
      replaceSelectedTextWithAi(request.text);
      return;
    }

    if (request.mode === "replace_script_new_version") {
      createScriptDocumentFromAi(request.rows);
      return;
    }

    if (request.mode === "replace_row_visuals") {
      replaceActiveRowVisuals(request.visuals);
      return;
    }

    insertAiRowsAfterActive(request.rows);
  };

  const replaceSelectedTextWithAi = (text: string) => {
    if (activeCommentAnchor.kind !== "selection" || !activeCommentAnchor.rowId || !activeCommentAnchor.range) {
      setToastMessage("Select script text before replacing it.");
      return;
    }

    const { rowId, range, field = "words" } = activeCommentAnchor;
    updateRows(currentRows => currentRows.map(row => row.id === rowId
      ? updateScriptRowText(row, field, row[field].slice(0, range.start) + text + row[field].slice(range.end))
      : row));
    setFloatingToolbar((currentToolbar) => ({ ...currentToolbar, visible: false }));
    setToastMessage("Selection replaced by Brisk.");
  };

  const createScriptDocumentFromAi = (draftRows: ScriptAiRowDraft[]) => {
    const nextRows = createRowsFromAiDrafts(draftRows);
    const nextLabel = getNextVersionLabel(versions);
    const nextVersion = createScriptVersion(
      nextLabel,
      nextRows,
      `Script ${nextLabel} - AI draft`,
      activeVersionName,
    );

    setVersions((currentVersions) => [...currentVersions, nextVersion]);
    setVersionMetaById((currentMeta) => ({
      ...currentMeta,
      [nextVersion.id]: { ...defaultVersionMeta },
    }));
    addDocHistoryEntry({
      title: `Tom created ${nextLabel} with Brisk`,
      detail: "Generated a fresh script version from the brief.",
      actor: "Tom",
      time: "Just now",
    });
    activateVersion(nextVersion, nextRows, `${nextLabel} created from Brisk`);
  };

  const replaceActiveRowVisuals = (visuals: string) => {
    const activeRowId = activeCommentAnchor.rowId ?? selectionState.lastRowId ?? rows[0]?.id;

    if (!activeRowId) {
      setToastMessage("Choose a script row before inserting visuals.");
      return;
    }

    updateRows((currentRows) =>
      currentRows.map(row => row.id === activeRowId ? updateScriptRowText(row, "visuals", visuals) : row),
    );
    setVisualsOverride(true);
    setToastMessage("Visual direction inserted.");
  };

  const insertAiRowsAfterActive = (draftRows: ScriptAiRowDraft[]) => {
    updateRows((currentRows) => {
      const activeRowId = activeCommentAnchor.rowId ?? selectionState.lastRowId ?? currentRows[0]?.id;
      const activeIndex = activeRowId ? currentRows.findIndex((row) => row.id === activeRowId) : currentRows.length - 1;
      const insertIndex = activeIndex === -1 ? currentRows.length : activeIndex + 1;
      const aiRows = createRowsFromAiDrafts(draftRows, currentRows.length);

      return [...currentRows.slice(0, insertIndex), ...aiRows, ...currentRows.slice(insertIndex)];
    });
    setToastMessage("Brisk rows inserted.");
  };

  const replaceWordsColumnWithAiDraft = (draft: string) => {
    const formattedWords = formatAiDraftAsScriptRows(draft);

    if (formattedWords.length === 0 || !guardEditable()) {
      return false;
    }

    const reusableRows = rows.filter((row) => !row.deletedMeta);
    const nextRows = Array.from(
      { length: Math.max(formattedWords.length, reusableRows.length) },
      (_, index): ScriptRow | null => {
        const words = formattedWords[index] ?? "";
        const existingRow = reusableRows[index];

        if (!words && existingRow) {
          const hasAnchoredContent = Boolean(
            existingRow.visuals.trim()
            || existingRow.media.length > 0
            || commentsByRow.has(existingRow.id),
          );

          return hasAnchoredContent
            ? {
                ...existingRow,
                words: "",
                textMarks: undefined,
                durationSeconds: 0,
                source: undefined,
              }
            : null;
        }

        const row = existingRow ?? createEmptyRow(index + 1);

        return {
          ...row,
          words,
          durationSeconds: Math.max(1, Math.ceil(countWords(words) / 2.5)),
          source: undefined,
          deletedMeta: undefined,
          textMarks: undefined,
          change: {
            added: "Added by Brisk just now",
            author: "Brisk",
          },
        };
      },
    ).filter((row): row is ScriptRow => row !== null);

    pushRows(nextRows);
    setHasTypedThisSession(true);
    setHasEditedThisSession(true);
    setSelectionState({ lastRowId: null, selectedRowIds: new Set<string>() });
    setActiveCommentAnchor(overallCommentAnchor);
    setFloatingToolbar((currentToolbar) => ({ ...currentToolbar, visible: false }));
    setStarted(true);
    setToastMessage("Script added to the Words column.");
    return true;
  };

  applyAiDraftRef.current = ({ draft, visuals, visualEdits, stockReference }) => {
    if (!visuals?.length && !visualEdits?.length && !stockReference) return replaceWordsColumnWithAiDraft(draft);
    if (!guardEditable()) return false;
    const nextRows = stockReference ? attachMagnificClip(rows, stockReference.rowId, stockReference.clip) : visualEdits?.length
      ? replaceScriptVisualDescriptions(rows, visualEdits)
      : insertScriptVisuals(rows, visuals ?? []);
    if (!nextRows) {
      setToastMessage(stockReference ? "This Script row changed. Find footage for the current row again." : visualEdits?.length
        ? "The Visuals column changed. Ask Brisk for a new edit."
        : "These visuals no longer match the script rows. Ask Brisk for an updated visual pass.");
      return false;
    }
    if (nextRows !== rows) pushRows(nextRows);
    setActiveSubtabId("script");
    setVisualsOverride(true);
    setHasEditedThisSession(true);
    setToastMessage(stockReference ? "Stock reference added to Visuals." : visualEdits?.length ? "Visual descriptions updated." : "Visuals added to the script.");
    return true;
  };

  useEffect(() => registerResponseDraftHandler((response) => (
    response.stage === "script" ? applyAiDraftRef.current(response) : false
  )), [registerResponseDraftHandler]);

  const focusCommentComposer = () => {
    window.setTimeout(() => {
      document.querySelector<HTMLTextAreaElement>(".floating-comment-shell .composer-input")?.focus();
    }, 0);
  };

  const openUniversalRowAnchor = (anchor: ScriptRowUniversalAnchor, triggerRect: DOMRect) => {
    if (anchor.surfaceType !== "script" || anchor.surfaceId !== scriptSurfaceId || anchor.anchorType !== "row") {
      return;
    }

    const selectedTextAnchor =
      activeCommentAnchor.kind === "selection" && activeCommentAnchor.rowId === anchor.anchorRef
        ? activeCommentAnchor
        : null;
    const field = selectedTextAnchor?.field ?? "words";
    const target = inputFor(anchor.anchorRef, field);
    const selection = target && getTrimmedSelection(target);
    const liveSelectionAnchor = selection ? selectionAnchor(anchor.anchorRef, field, selection) : null;
    const nextAnchor =
      liveSelectionAnchor ??
      selectedTextAnchor ??
      ({
        kind: "row",
        label: getRowLabel(anchor.anchorRef, rows),
        rowId: anchor.anchorRef,
      } satisfies ScriptCommentAnchor);

    setActiveCommentAnchor(nextAnchor);
    setOpenCommentRowId(anchor.anchorRef);
    setIsCommentComposerOpen(true);
    setFloatingCommentPosition(getFloatingCommentPosition(triggerRect));
    setIsCommentsOverviewOpen(false);
    focusCommentComposer();
  };

  const mergeScopedComments = (previousScope: ScriptComment[], nextScope: ScriptComment[]) => {
    const previousIds = new Set(previousScope.map((comment) => comment.id));

    setComments((currentComments) => [
      ...currentComments.filter((comment) => !previousIds.has(comment.id)),
      ...cloneComments(nextScope),
    ]);

    if (nextScope.length > previousScope.length) {
      const actor: VersionRoleLabel = role === "customer" ? "Customer" : "Studio";
      const commentCount = nextScope.filter((comment) => {
        const author = commentUsers.find((user) => user.id === comment.authorId);
        return actor === "Customer" ? author?.team === "customer" : author?.team === "studio";
      }).length;

      setSelectedVersionLatestAction({
        kind: "commented",
        actor,
        count: Math.max(commentCount, 1),
        date: formatSnapshotDate(new Date()),
      });
    }
  };

  const selectCommentAnchor = (comment: ScriptComment) => {
    const rowId = comment.anchor.rowId;

    if (!rowId) {
      return;
    }

    rowRefs.current.get(rowId)?.scrollIntoView({ block: "center", behavior: "smooth" });
    setHighlightedRowId(rowId);
    window.setTimeout(() => setHighlightedRowId(null), 1500);
    setActiveCommentAnchor(comment.anchor);
    setOpenCommentRowId(rowId);
    setIsCommentsOverviewOpen(false);
  };

  const openAllComments = () => {
    if (isCommentsOverviewOpen) {
      setIsCommentsOverviewOpen(false);
      return;
    }

    const bodyTop = scriptBodyRef.current?.getBoundingClientRect().top ?? 0;
    setCommentsPanelTop(Math.max(0, Math.round(bodyTop)));
    setActiveCommentAnchor(overallCommentAnchor);
    setIsCommentsOverviewOpen(true);
    setIsVersionsPanelOpen(false);
    setIsCurrentVersionMenuOpen(false);
    setOpenCommentRowId(null);
    setIsCommentComposerOpen(false);
    setFloatingCommentPosition(null);
  };

  const copyCurrentScriptContent = async (includeVisuals: boolean) => {
    const clipboardText = includeVisuals
      ? formatWordsAndVisualsForClipboard(visibleRows)
      : formatWordsForClipboard(visibleRows);

    setIsCurrentVersionMenuOpen(false);

    try {
      await navigator.clipboard.writeText(clipboardText);
    } catch {
      const textArea = document.createElement("textarea");
      textArea.value = clipboardText;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      textArea.remove();
    }

    setToastMessage(includeVisuals ? "Words and visuals copied to clipboard" : "Words copied to clipboard");
  };

  async function releaseScript(recipient: RequestReviewRecipient) {
    if (recipient === "customer") {
      try {
        await shared.release(dropdownVersion.id, sharedDocument);
      } catch (error) {
        throw new Error(error instanceof SharedScriptError ? error.message : "Script release could not be confirmed. Try again.");
      }
    }
  }

  const handleReviewRequestSent = (recipient: RequestReviewRecipient, message: string) => {
    setProjectStageStatus(project.id, "script", {
      state: "waiting",
      daysAgo: 0,
      assignedTo: recipient === "customer" ? project.clientName : studioCompanyName,
      reviewVersion: dropdownVersion.id,
    });
    setSelectedVersionLatestAction({
      kind: "shared",
      target: recipient === "customer" ? "Customer" : "Studio",
      date: formatSnapshotDate(new Date()),
    }, dropdownVersion.id);
    void message;
  };

  const sendCurrentVersionToStudio = () => {
    setProjectStageStatus(project.id, "script", {
      state: "in_progress",
      daysAgo: 0,
      assignedTo: studioCompanyName,
      reviewVersion: dropdownVersion.id,
    });
    setSelectedVersionLatestAction({
      kind: "shared",
      target: "Studio",
      date: formatSnapshotDate(new Date()),
    }, dropdownVersion.id);
  };

  const returnFromTranscriptsToScript = () => {
    setActiveSubtabId("script");
    setFloatingToolbar((currentToolbar) => ({ ...currentToolbar, visible: false }));
    setIsVersionsPanelOpen(false);
    setIsCurrentVersionMenuOpen(false);
    setOpenCommentRowId(null);
    setIsCommentComposerOpen(false);
    setFloatingCommentPosition(null);
    setIsCommentsOverviewOpen(false);

    const url = new URL(window.location.href);
    url.pathname = `/projects/${project.id}/script`;
    url.searchParams.delete("view");
    url.searchParams.delete("from");
    url.searchParams.delete("clip");
    url.searchParams.set("subtab", "script");
    url.searchParams.set("version", selectedVersionId);
    url.hash = "";
    window.history.pushState({}, "", url);
  };

  const openTranscriptPaperEdit = (clips: TranscriptClip[]) => {
    const assetsById = new Map(mediaAssets.map((asset) => [asset.id, asset]));
    const transcriptSources = clips.map((clip) => ({
      id: clip.id,
      label: assetsById.get(clip.mediaAssetId)?.name ?? clip.id,
      kind: "transcript" as const,
      attached: true,
    }));

    setAiPanelPreset({
      id: `transcript-paper-edit-${Date.now()}`,
      sources: [
        { id: "brief", label: "Project brief", kind: "brief", attached: true },
        ...transcriptSources,
      ],
      promptChips: [
        "Paper edit from transcripts",
        "Summarise transcripts",
        "Pull best quotes",
        "Suggest structure for the edit",
      ],
    });
    setIsAiPanelOpen(true);
    setIsAiPanelMinimised(false);
  };

  const scriptVersionControl = (
    <ScriptVersionControl
      currentShortLabel={getVersionShortLabel(dropdownVersion)}
      isOpen={isVersionsPanelOpen}
      isPreviewing={isPreviewingVersion}
      items={versions.map((version) => {
        const isCurrent = version.id === selectedVersionId;
        const isPreviewing = version.id === previewVersionId;
        const versionMeta = versionMetaById[version.id] ?? defaultVersionMeta;
        return {
          id: version.id,
          shortLabel: getVersionShortLabel(version),
          displayName: getVersionDisplayName(version, defaultVersionName),
          metaLabel: isCurrent
            ? connected
              ? (shared.status === "saving" ? "Current • Saving…" : shared.savedAt ? `Current • Saved ${formatSavedTime(new Date(shared.savedAt))}` : "Current")
              : `Current • ${saveState === "Saving..." ? "Saving..." : `Saved ${formatSavedTime(lastSavedAt)}`}`
            : `Last edited ${getVersionLastEditedLabel(version, versionMeta)}`,
          isCurrent,
          isSelected: isPreviewing || (!previewVersionId && isCurrent),
        };
      })}
      onCreateVersion={createNewScriptDocument}
      onDuplicateCurrentVersion={() => duplicateVersion(selectedVersion.id)}
      onOpenChange={(isOpen) => {
        setIsVersionsPanelOpen(isOpen);
        if (isOpen) {
          setIsCurrentVersionMenuOpen(false);
          setIsCommentsOverviewOpen(false);
          setOpenCommentRowId(null);
          setIsCommentComposerOpen(false);
          setFloatingCommentPosition(null);
        }
      }}
      onRenameCurrentVersion={startScriptTitleRename}
      onSelectVersion={previewVersionForReadOnly}
    />
  );

  function renderScriptDocumentControls() {
    return (
      <ScriptDocumentControls
        actionsLabel="Script"
        actionMenu="quiet"
        commentsStyle="quiet"
        isActionsOpen={isCurrentVersionMenuOpen}
        isCommentsOpen={isCommentsOverviewOpen}
        onActionsOpenChange={(isOpen) => {
          setIsCurrentVersionMenuOpen(isOpen);
          if (isOpen) {
            setIsVersionsPanelOpen(false);
            setIsCommentsOverviewOpen(false);
          }
        }}
        onCommentsToggle={openAllComments}
        actions={[
          {
            id: "undo",
            label: "Undo",
            icon: "arrow-counter-clockwise",
            onSelect: undoRows,
          },
          {
            id: "redo",
            label: "Redo",
            icon: "arrow-clockwise",
            onSelect: redoRows,
          },
          {
            id: "copy-words",
            label: "Copy words",
            dividerBefore: true,
            onSelect: () => void copyCurrentScriptContent(false),
          },
          {
            id: "copy-words-and-visuals",
            label: "Copy words and visuals",
            onSelect: () => void copyCurrentScriptContent(true),
          },
          {
            id: "download-pdf",
            label: "Download PDF",
            onSelect: downloadCurrentVersion,
          },
          ...(canGenerateVoiceover ? [{
            id: "generate-voiceover",
            label: "Generate voiceover",
            icon: "microphone" as const,
            disabled: !hasScriptWords,
            title: !hasScriptWords ? "Add words to your Script first." : undefined,
            onSelect: () => setVoiceoverOpen(true),
          }] : []),
          ...(hasStoryboardStage ? [{
            id: "convert-to-storyboard",
            label: "Convert script to storyboard",
            dividerBefore: true,
            disabled: !canConvertScriptToStoryboard,
            title: !canConvertScriptToStoryboard ? "Approve the current Script version before converting it to a Storyboard." : undefined,
            onSelect: convertApprovedScriptToStoryboard,
          }] : []),
          {
            id: "delete-version",
            label: "Delete version",
            tone: "danger",
            disabled: selectedVersion.approvedSnapshot,
            title: selectedVersion.approvedSnapshot ? "The approved version can't be deleted. Unapprove or approve a different version first." : undefined,
            onSelect: () => requestVersionDelete(selectedVersion.id),
          },
        ]}
      />
    );
  }

  const renderDocumentHeader = (transcriptActions?: ReactNode) => (
    <header className="script-document-header" ref={scriptDocumentHeaderRef}>
      <div className="script-document-identity">
        <div className="script-document-title-row">
          {activeSubtabId === "transcripts" ? (
            <h1 className="script-document-title headings-xs-bold">Transcripts</h1>
          ) : isRenamingScriptTitle ? (
            <input
              ref={scriptTitleInputRef}
              aria-label="Rename version name"
              className="script-document-title-input label-l-semibold"
              value={scriptTitleDraft}
              onBlur={saveScriptTitleRename}
              onChange={(event) => setScriptTitleDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  saveScriptTitleRename();
                }

                if (event.key === "Escape") {
                  event.preventDefault();
                  cancelScriptTitleRename();
                }
              }}
            />
          ) : (
            <h1 className="script-document-title label-l-semibold">
              <button type="button" title="Rename version" onClick={startScriptTitleRename}>
                {activeVersionName}
              </button>
            </h1>
          )}
          {activeSubtabId === "script" ? scriptVersionControl : null}
        </div>
      </div>

      <div className="script-document-actions" aria-label={activeSubtabId === "transcripts" ? "Transcript controls" : "Script controls"}>
        {activeSubtabId === "transcripts" ? (
          <Button
            variant="ghost"
            size="S"
            type="button"
            aria-label={transcriptReturnToScript ? "Back to script" : "Back to Media"}
            onClick={() => {
              if (!transcriptReturnToScript) {
                router.push(`/projects/${project.id}/stages/media`);
              } else returnFromTranscriptsToScript();
            }}
          >
            {transcriptReturnToScript ? "Back to script" : "Back to Media"}
          </Button>
        ) : null}
        {transcriptActions ?? renderScriptDocumentControls()}
        {transcriptActions ? <Button
          size="S"
          variant="ghost"
          aria-label="Show all script comments"
          aria-expanded={isCommentsOverviewOpen}
          aria-pressed={isCommentsOverviewOpen}
          onClick={openAllComments}
        >Comments</Button> : null}
      </div>
    </header>
  );

  const scriptShareProps = {
    context: "script",
    userRole: selectedRole,
    scopeType: "version",
    shareTitle: `${getVersionShortLabel(dropdownVersion)} Script`,
    projectId: project.id,
    projectName: project.name,
    studioName: studioCompanyName,
    customerName: project.clientName,
    shareUrl: connected ? "/studio-onboard?view=invitations" : `/projects/${project.id}/script?version=${encodeURIComponent(dropdownVersion.id)}`,
  } satisfies ShareActionRowProps;

  const scriptDecisionActions = (
    <div className="script-word-footer-actions" aria-label="Script review actions">
      <ShareActionRow
        {...scriptShareProps}
        stageDecisionActions
        showCopyLink={false}
        reviewScopeKey={dropdownVersion.id}
        reviewFingerprint={JSON.stringify(dropdownVersion)}
        allowProjectScope
        initialLinkOpens="stageOnly"
        isWaitingOnReview={scriptStageStatus.state === "waiting" && scriptStageStatus.reviewVersion === dropdownVersion.id}
        waitingOnCompany={scriptStageStatus.assignedTo}
        sendLabel={`Ask ${selectedRole === "Customer" || selectedRole === "Studio Freelancer" ? studioCompanyName : project.clientName} to review the ${getVersionShortLabel(dropdownVersion)} Script`}
        approveLabel={`Approve ${getVersionShortLabel(dropdownVersion)} Script`}
        approveDisabled={selectedRole === "Studio Freelancer" || !dropdownVersion.rows.some((row) => !row.deletedMeta && (row.words.trim() || row.visuals.trim() || row.media.length > 0))}
        approveDisabledTooltip={selectedRole === "Studio Freelancer" ? "Only Studio Staff or Clients can approve." : "Add Script content first."}
        approvedAt={dropdownVersion.approvedAt}
        approvedBy={dropdownVersion.approvedBy}
        isApproved={dropdownVersion.approvedSnapshot}
        onApprove={approveScript}
        releaseStage={connected ? releaseScript : undefined}
        onRequestReview={handleReviewRequestSent}
        onSendToStudio={sendCurrentVersionToStudio}
        onUnapprove={() => unapproveScript(true)}
      />
    </div>
  );

  const isNewScript = activeSubtabId === "script" && !started && !isScriptApproved && !isPreviewingVersion
    && versions.length === 1 && !selectedVersion.approvedSnapshot && !comments.length
    && !hasScriptContent && rows.every(row => row.id === emptyScriptRowId && !row.deletedMeta && !row.source)
    && canActOnProject(viewer, project, prototypeState, "edit", "script");
  const showStart = isNewScript && scriptReady;
  const showDocument = scriptReady && activeSubtabId === "script" && !isNewScript;
  const canDraft = studioPreviewAccess === "ready" || project.id === "loom-launch-film";
  const capturedSelection = floatingToolbar.selection;
  const toolbarSelection = capturedSelection && rowForSelection(capturedSelection) ? capturedSelection : null;
  const rewriteTarget = toolbarSelection && {
    before: toolbarSelection.text.slice(0, toolbarSelection.range.start),
    passage: toolbarSelection.text.slice(toolbarSelection.range.start, toolbarSelection.range.end),
    after: toolbarSelection.text.slice(toolbarSelection.range.end),
  };
  const textLinkRow = textLinkTarget && rowForSelection(textLinkTarget);
  const existingTextHref = textLinkRow && textLinkTarget
    ? textLinkRow[scriptTextMarksKey(textLinkTarget.field)]?.filter(mark => mark.type === "link")
      .find(mark => mark.start <= textLinkTarget.range.start && mark.end >= textLinkTarget.range.end)?.href
    : undefined;
  const canEditCurrentScript = !isPreviewingVersion && !isScriptApproved
    && canActOnProject(viewer, project, prototypeState, "edit", "script");
  const canRewrite = studioPreviewAccess === "ready" && canEditCurrentScript;
  const voicePreferences = voiceoverOpen
    ? parseVoiceoverValue(selectProjectBrief(prototypeState, project.id)?.fields.voiceover?.value ?? "")
    : null;
  const canResolveStock = studioPreviewAccess === "ready" && selectedRole === "Studio Staff" && studioWork?.hasProject(project.id);

  const requestScriptPreview = useCallback(async (
    endpoint: "stock-preview" | "script-link-preview" | "script-video",
    target: MagnificPreviewTarget | { url: string } | ScriptVideoRequest, signal: AbortSignal,
  ) => {
    const bearer = await getOnboardedBearer();
    signal.throwIfAborted();
    if (!bearer) throw new Error("Sign in to Brisk to preview a link.");
    return fetch(`/api/test/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
      body: JSON.stringify({ workspaceId: studioId, projectId: project.id, ...target }),
      signal, credentials: "omit", redirect: "error", mode: "same-origin", cache: "no-store",
    });
  }, [getOnboardedBearer, studioId, project.id]);

  const lookupStockPreview = useCallback(async (target: MagnificPreviewTarget, signal: AbortSignal) => {
    const reply = await requestScriptPreview("stock-preview", target, signal);
    if (!reply.ok) return null;
    const result = await reply.json();
    return "clipUrl" in target ? readMagnificClipReference(result.clip) : {
      preview: magnificUrl(result.preview, true), thumbnail: magnificUrl(result.thumbnail, "thumbnail"),
    };
  }, [requestScriptPreview]);

  const lookupLinkPreview = useCallback(async (href: string, signal: AbortSignal) => {
    const reply = await requestScriptPreview("script-link-preview", { url: href }, signal);
    if (!reply.ok) return null;
    const { preview } = await reply.json();
    if (!preview) return null;
    return {
      title: typeof preview.title === "string" ? preview.title : undefined,
      image: typeof preview.image === "string" && /^data:image\/(?:jpeg|png|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/u.test(preview.image)
        ? preview.image : undefined,
    };
  }, [requestScriptPreview]);

  const canShareScriptVideo = connected && selectedRole === "Studio Staff";
  const lookupScriptVideo = useCallback<ScriptVideoLookup>(async (mediaId, signal) => {
    const response = await requestScriptPreview("script-video", { action: "playback", mediaId }, signal);
    // An attachment can render while its Script revision is still saving.
    if (response.status === 202 || response.status === 404) return "processing";
    if (!response.ok) throw new Error("Shared preview unavailable");
    const stream = readScriptVideoStream(await response.json());
    if (!stream) throw new Error("Shared preview unavailable");
    return stream;
  }, [requestScriptPreview]);

  useLayoutEffect(() => {
    commitUpload.current = (target, item, replace) => {
      if (target.scope !== uploadScope || target.versionId !== selectedVersionId || !scriptReady
        || !canEditCurrentScript || activeSubtabId !== "script") return false;
      const draftRows = rows.length === 0 && target.rowId === emptyScriptRowId ? [emptyScriptPlaceholderRow] : rows;
      const row = draftRows.find(candidate => candidate.id === target.rowId && !candidate.deletedMeta);
      if (!row || (replace && !row.media.some(entry => entry.id === item.id))) return false;
      if (replace) {
        const update = (current: ScriptRow[]) => current.map(candidate => candidate.id === row.id
          ? { ...candidate, media: candidate.media.map(entry => entry.id === item.id ? item : entry) } : candidate);
        setRows(update);
        setVersions(current => current.map(version => version.id === target.versionId ? { ...version, rows: update(version.rows) } : version));
        // Upload completion is part of adding the file, so Undo removes it in one step.
        setRowHistory(current => current.map(update));
        markSaving();
      } else {
        pushRows(draftRows.map(candidate => candidate === row ? { ...row, media: [...row.media, item] } : candidate));
      }
      setHasEditedThisSession(true);
      return true;
    };
    return () => { commitUpload.current = null; };
  });

  async function addVisualFile(file: File | undefined) {
    const target = uploadTarget.current;
    uploadTarget.current = null;
    if (!file || !target || uploadInProgress.current || target.scope !== uploadScope
      || target.versionId !== selectedVersionId || !scriptReady || !canEditCurrentScript) return;
    const kind = file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : null;
    if (!kind || !file.size) {
      setToastMessage(kind ? "This file is empty. Choose another file." : "Choose an image or video file.");
      return;
    }

    const id = crypto.randomUUID();
    const key = scriptVisualFileKey(target.scope, id);
    const controller = new AbortController();
    uploadInProgress.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30 * 60_000)]);
    const share = kind === "video" && canShareScriptVideo;
    const item: ScriptMediaItem = { id, type: "upload", label: file.name, meta: "Saved in this browser", tone: "pink", browserFile: kind };
    let localAdded = false;
    setToastMessage("Adding file to Visuals…");
    try {
      const savedHere = await scriptVisualFiles.save(key, file).then(() => true, () => false);
      if (savedHere) {
        localAdded = !signal.aborted && Boolean(commitUpload.current?.(target, item));
        if (!localAdded) {
          await scriptVisualFiles.remove(key).catch(() => undefined);
          if (!signal.aborted) setToastMessage("The Script changed before the file could be added. Choose a row and try again.");
          return;
        }
      }
      if (!share) {
        setToastMessage(localAdded ? "File added to Visuals. The preview is saved in this browser."
          : "Brisk couldn’t save this file in your browser. Try again or add a link.");
        return;
      }

      setToastMessage("Uploading video for the Studio…");
      const response = await requestScriptPreview("script-video", { action: "start", mediaId: id, bytes: file.size }, signal);
      if (!response.ok) throw new Error(response.status === 503 ? "MUX_CONNECTION_REQUIRED" : "UPLOAD_FAILED");
      const result = await response.json();
      const upload = readScriptMuxUpload(result.upload);
      const address = muxUploadAddress(result.url);
      if (!upload || !address) throw new Error("UPLOAD_FAILED");
      const transfer = await fetch(address, { method: "PUT", body: file, credentials: "omit", redirect: "error", signal });
      if (!transfer.ok) throw new Error("UPLOAD_FAILED");
      const sharedItem = { ...item, browserFile: savedHere ? item.browserFile : undefined, muxUpload: upload, meta: "Studio video" };
      const sharedAdded = !signal.aborted && commitUpload.current?.(target, sharedItem, localAdded);
      if (!signal.aborted) setToastMessage(sharedAdded ? "Video uploaded. Preparing the shared preview…"
        : "The Script changed before the shared video could be added.");
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof Error && error.message === "MUX_CONNECTION_REQUIRED") {
        setToastMessage(localAdded ? "Video saved in this browser. Connect Mux to share uploads."
          : "Connect Mux so Brisk can upload this video.");
      } else {
        setToastMessage(localAdded ? "The video is saved in this browser. The shared upload failed."
          : "Brisk couldn’t upload this video. Try again.");
      }
    } finally {
      uploadInProgress.current = null;
    }
  }

  function applyMediaLink(href: string, clip?: MagnificClipReference) {
    if (!linkTarget || linkTarget.versionId !== selectedVersionId || !canEditCurrentScript || !guardEditable()) return false;
    const draftRows = rows.length === 0 && linkTarget.rowId === emptyScriptRowId ? [emptyScriptPlaceholderRow] : rows;
    const next = clip ? attachMagnificClip(draftRows, linkTarget.rowId, clip) : attachScriptLink(draftRows, linkTarget.rowId, href);
    if (!next) return false;
    if (next === draftRows) setToastMessage("This link is already on the row.");
    else {
      pushRows(next);
      setHasEditedThisSession(true);
      setToastMessage(clip?.preview ? "Magnific preview added to Visuals." : clip
        ? "Magnific reference added. A video preview is unavailable."
        : "Link added to Visuals.");
    }
    return true;
  }

  function applySketchEdit(rowId: string, index: number, original: StoryboardSketch, replacement: StoryboardSketch | null) {
    if (!canEditCurrentScript || !guardEditable()) return false;
    const next = changeScriptSketch(rows, rowId, index, original, replacement);
    if (!next) return false;
    pushRows(next);
    setHasEditedThisSession(true);
    setToastMessage(replacement ? "Storyboard sketch updated." : "Storyboard sketch removed.");
    requestAnimationFrame(() => visualInputRefs.current.get(rowId)?.focus({ preventScroll: true }));
    return true;
  }

  async function redrawSketch(row: ScriptRow, frame: StoryboardSketch, prompt: string, signal: AbortSignal) {
    const token = await getOnboardedBearer();
    if (!token) throw new Error("Sign in to Brisk to redraw this sketch.");
    const sharedScriptRevision = connected ? await shared.flush(sharedDocument) : undefined;
    const reply = await fetch("/api/test/ask-brisk/stage", {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId: studioId, projectId: project.id, projectName: project.name.slice(0, 240), stage: "script",
        prompt, studioGuidance: "", records: [], history: [], sharedScriptRevision,
        sharedScriptVersion: connected ? selectedVersion.id : undefined,
        sketchEdit: { rowId: row.id, frame, words: row.words.slice(0, 1500), visuals: row.visuals.slice(0, 1500) } }),
      signal, redirect: "error", mode: "same-origin", cache: "no-store",
    });
    const result = await reply.json().catch(() => null);
    if (result?.error?.code === "SCRIPT_CHANGED") throw new Error("A teammate updated the Script. Reload it and try again.");
    if (!reply.ok) throw new Error("Brisk couldn’t redraw this sketch. Try again.");
    const sketch = readStoryboardSketch(result?.sketch);
    if (sketch?.rowId !== row.id) throw new Error("Brisk didn’t return a sketch for this row. Try again.");
    if (sketch.lines === frame.lines && sketch.silhouette === frame.silhouette) throw new Error("Brisk returned the same sketch. Try again.");
    return sketch;
  }

  return (
    <main className={`script-shell script-density-${density} ${isCustomer ? "customer" : "studio"} ${activeSubtabId === "transcripts" ? "transcripts-active" : "script-ai-entry-active"} ${isCommentsOverviewOpen ? "comments-overview-open" : ""}`}>
      <ProjectStageHeader
        activeStage={activeSubtabId === "script" ? "script" : undefined}
        activeUtility={activeSubtabId === "transcripts" ? "media" : undefined}
        project={project}
        showProjectShare={false}
        actions={scriptReady && activeSubtabId === "script" ? <StageShareControl {...scriptShareProps} allowProjectScope initialLinkOpens="stageOnly" /> : undefined}
      />

      <input ref={uploadInput} className="sr-only" type="file" accept="image/*,video/*" tabIndex={-1}
        aria-label="Upload an image or video to Visuals" onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          void addVisualFile(file);
        }} />

      {showDocument ? renderDocumentHeader() : null}

      <section
        className={`script-body ${isCommentsOverviewOpen ? "comments-overview-open" : ""}`}
        ref={scriptBodyRef}
      >
        {connected && shared.status === "conflict" ? <section className="brief-section-panel" aria-label="Script changed">
          <p role="status">A teammate saved a newer Script. Your edits are kept in this browser.</p>
          <Button variant="secondary" size="S" onClick={() => {
            const link = document.createElement("a");
            link.href = URL.createObjectURL(new Blob([JSON.stringify(sharedDocument, null, 2)], { type: "application/json" }));
            link.download = "script-recovery.json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
          }}>Download my draft</Button>
          <Button variant="secondary" size="S" onClick={() => {
            if (shared.openSaved()) setLoadedDraftKey(null);
            else setToastMessage("Couldn’t keep a recovery copy. Download your draft first.");
          }}>Open saved Script</Button>
        </section> : null}
        {connected && shared.status === "error" ? <div className="brief-section-panel">
          <p role="status">Brisk couldn’t sync this Script.</p>
          <Button variant="secondary" size="S" onClick={() => shared.retry()}>Retry sync</Button>
        </div> : null}
        {connected && shared.status === "denied" ? <p role="status">Your access to this Script has changed.</p> : null}
        {connected && shared.status === "loading" ? <p role="status">Opening shared Script…</p> : null}
        {showStart ? (
          <div className="brief-landing-centre" aria-labelledby="script-start-heading">
            <h1 id="script-start-heading">How would you like to start your script?</h1>
            <div className="script-start-actions">
              <Button type="button" variant="secondary" onClick={() => {
                setStarted(true);
                focusRowWords(emptyScriptRowId);
              }}><DsIcon name="pencil-simple" size={16} />Write from scratch</Button>
              <Button type="button" variant="primary" disabled={!canDraft} onClick={() => {
                openAssistant({ scriptDraftProjectId: project.id, prompt: "Draft the words for this script from the Brief." });
              }}><DsIcon name="star-four" size={16} />Draft with Brisk</Button>
            </div>
            {legacyDraft ? <Button variant="secondary" size="S" onClick={() => {
              showSharedDocument({ ...legacyDraft, started: true }, legacyDraft.selectedVersionId);
              setLegacyDraft(null);
            }}>Use draft from this browser</Button> : null}
            {!canDraft ? <p className="brief-landing-guidance paragraph-s">Brisk drafting is available in the connected Studio preview.</p> : null}
          </div>
        ) : showDocument ? (
          <>
        <div className="script-editor-column">
          {previewVersion ? (
            <VersionPreviewBanner
              onRestore={() => openRestoreConfirmation(previewVersion.id)}
              onReturn={returnToCurrentVersion}
            />
          ) : null}
          <AvScriptEditor
            commentsByRow={commentsByRow}
            density={density}
            draggingRowId={draggingRowId}
            dropRowId={dropRowId}
            hasTypedThisSession={hasTypedThisSession}
            isApproved={isScriptApproved || isPreviewingVersion}
            highlightedRowId={highlightedRowId}
            openMediaMenuRowId={openMediaMenuRowId}
            openRowMenuId={openRowMenuId}
            confirmingDeleteRowId={confirmingDeleteRowId}
            rows={visibleRows}
            areVisualsVisible={areVisualsVisible}
            selectedRowIds={selectionState.selectedRowIds}
            showChanges={showChanges}
            uploadScope={uploadScope}
            lookupVideo={canShareScriptVideo ? lookupScriptVideo : undefined}
            sketchEditor={canEditCurrentScript ? {
              versionId: selectedVersion.id,
              change: applySketchEdit,
              redraw: canRewrite && selectedRole === "Studio Staff" ? redrawSketch : undefined,
            } : undefined}
            wordInputRefs={wordInputRefs}
            visualInputRefs={visualInputRefs}
            onAddMediaItem={addMediaItem}
            onAddRowAfter={addRowAfter}
            onAddRowBefore={addRowBefore}
            onCancelRowDelete={() => setConfirmingDeleteRowId(null)}
            onCaptureSelectionAnchor={captureSelectionAnchor}
            onDeleteRow={deleteRowById}
            visualsActionLabel={hasVisuals || isScriptApproved || isPreviewingVersion ? "Show visuals" : "Add visuals"}
            onToggleVisuals={() => {
              setVisualsOverride(!areVisualsVisible);
              if (!areVisualsVisible && !isScriptApproved && !isPreviewingVersion) {
                const firstRowId = visibleRows[0]?.id ?? emptyScriptRowId;
                requestAnimationFrame(() => visualInputRefs.current.get(firstRowId)?.focus());
              }
            }}
            onDragEnd={() => {
              setDraggingRowId(null);
              setDropRowId(null);
            }}
            onDragOverRow={(rowId) => setDropRowId(rowId)}
            onDragStartRow={setDraggingRowId}
            onDuplicateRow={duplicateRowById}
            onGuardApproved={isPreviewingVersion ? () => false : guardEditable}
            onLookupStockPreview={canResolveStock ? lookupStockPreview : undefined}
            onLookupLinkPreview={canResolveStock ? lookupLinkPreview : undefined}
            onOpenRowAnnotation={openUniversalRowAnchor}
            onPasteWords={handleWordsPaste}
            onReorderRows={(targetRowId) => {
              if (draggingRowId) {
                reorderRows(draggingRowId, targetRowId);
              }
            }}
            onSelectRow={selectRow}
            onSetField={setRowField}
            onSetMediaMenuRow={setOpenMediaMenuRowId}
            onSetOpenRowMenu={(rowId) => {
              setOpenRowMenuId(rowId);
              setConfirmingDeleteRowId(null);
            }}
            onWordsKeyDown={handleWordsKeyDown}
            registerRowRef={(rowId, node) => registerRowRef(rowRefs.current, rowId, node)}
          />
          {showChanges ? <RedlineLegend /> : null}
        </div>

        </>
        ) : activeSubtabId === "transcripts" ? (
          <TranscriptsPanel
            renderHeader={renderDocumentHeader}
            clips={projectTranscriptClips}
            comments={visibleComments}
            initialFocusAssetId={initialTranscriptClipId}
            isCustomer={isCustomer}
            projectId={project.id}
            projectName={project.name}
            clientName={project.clientName}
            studioName={studioCompanyName}
            sentSourceKeys={sentTranscriptSourceKeys}
            scriptDestination={{ id: selectedVersion.id, label: getVersionShortLabel(selectedVersion) }}
            onOpenScript={returnFromTranscriptsToScript}
            onCommentsChange={mergeScopedComments}
            onSendRows={appendTranscriptRows}
          />
        ) : null}

        {isCommentsOverviewOpen ? (
          <div
            className="script-comment-popover overview"
            style={{
              height: activeSubtabId === "script"
                ? `calc(100vh - ${commentsPanelTop}px - var(--script-footer-height))`
                : `calc(100vh - ${commentsPanelTop}px)`,
              top: `${commentsPanelTop}px`,
            }}
          >
            <CommentRail
              activeAnchor={overallCommentAnchor}
              comments={visibleComments}
              composerAnchor={overallCommentAnchor}
              composerPlacement="top"
              currentUserId={currentUserId}
              showComposer={false}
              users={commentUsers}
              canPostInternal={!isCustomer}
              canSeeInternal={!isCustomer}
              filterMode={isCustomer ? "customer" : "studio"}
              title={`Comments (${visibleComments.length})`}
              onClose={() => {
                setOpenCommentRowId(null);
                setIsCommentComposerOpen(false);
                setFloatingCommentPosition(null);
                setIsCommentsOverviewOpen(false);
              }}
              onCommentsChange={(nextScopedComments) =>
                mergeScopedComments(visibleComments, nextScopedComments)
              }
              onSelectComment={selectCommentAnchor}
            />
          </div>
        ) : null}

        {!isCommentsOverviewOpen && (openCommentRowId || isCommentComposerOpen) && floatingCommentPosition ? (
          <FloatingCommentShell
            anchor={activeCommentAnchor}
            canPostInternal={!isCustomer}
            comments={visibleOpenComments}
            currentUserId={currentUserId}
            position={floatingCommentPosition}
            users={commentUsers}
            onCommentsChange={(nextScopedComments) => mergeScopedComments(visibleOpenComments, nextScopedComments)}
            onDismiss={() => {
              setOpenCommentRowId(null);
              setIsCommentComposerOpen(false);
              setFloatingCommentPosition(null);
            }}
          />
        ) : null}
      </section>

      {showDocument ? <footer className={`script-word-footer word-${wordState}`}>
        <div className="script-word-footer-inner">
          <div className="script-word-footer-status">
            <div className="script-word-footer-copy">
              <span className="script-word-count">{totalWords} words</span>
              <span className="script-word-separator" aria-hidden="true">·</span>
              <span className="script-duration-pair" data-tooltip="Based on 150 words per minute.">
                <span className="script-duration-actual">{formatFooterDuration(actualDurationSeconds)}</span>
                <span className="script-duration-target"> / {formatFooterDuration(targetDurationSeconds)}</span>
              </span>
              {durationDeltaText ? <span className="script-word-delta">{durationDeltaText}</span> : null}
            </div>
          </div>
          {scriptDecisionActions}
        </div>
      </footer> : null}

      {showDocument && toolbarSelection ? <FloatingSelectionToolbar
        state={floatingToolbar}
        actions={[
          {
            id: "bold",
            label: "Bold",
            symbol: "B",
            disabled: !canEditCurrentScript,
            onSelect: () => applyTextMark(toolbarSelection, marks => toggleBoldTextMark(marks, toolbarSelection.range)),
          },
          {
            id: "link",
            label: "Link",
            icon: "link",
            disabled: !canEditCurrentScript,
            onSelect: () => {
              setTextLinkTarget(toolbarSelection);
              setFloatingToolbar(current => ({ ...current, visible: false }));
            },
          },
          {
            id: "ai",
            label: "AI",
            icon: "sparkle",
            showLabel: true,
            disabled: !canRewrite || !rewriteTarget?.passage.trim(),
            render: trigger => canRewrite && rewriteTarget?.passage.trim() ? (
              <ScriptSelectionRewrite
                key={JSON.stringify(toolbarSelection)}
                trigger={trigger}
                target={rewriteTarget}
                rewrite={async (target, instruction, signal) => {
                  const brief = selectProjectBrief(prototypeState, project.id);
                  const result = await requestPassageRewrite("draft-rewrite", getOnboardedBearer, {
                    ...target, instruction, projectName: project.name.slice(0, 240),
                    currentBrief: brief ? briefDraftContext(brief.fields, brief.configuration.excludedFieldIds) : undefined,
                    studioGuidance: selectedRole === "Studio Staff" ? playbook.customInstructions : undefined,
                  }, signal);
                  return result.replacement;
                }}
                onApply={replacement => {
                  if (!rowForSelection(toolbarSelection) || !canEditCurrentScript || !guardEditable()) return;
                  setRowField(toolbarSelection.rowId, toolbarSelection.field, rewriteTarget.before + replacement + rewriteTarget.after);
                  finishTextSelection(toolbarSelection, toolbarSelection.range.start + replacement.length);
                }}
              />
            ) : trigger(),
          },
          {
            id: "comment",
            label: "Comment",
            icon: "chat-circle",
            showLabel: true,
            onSelect: () => openSelectionComment(toolbarSelection),
          },
        ]}
      /> : null}

      {textLinkTarget && textLinkRow && canEditCurrentScript && <ScriptLinkDialog
        key={JSON.stringify([studioId, actorId, textLinkTarget])}
        initialHref={existingTextHref}
        onClose={() => setTextLinkTarget(null)}
        onAdd={href => {
          const applied = applyTextMark(textLinkTarget, marks => linkScriptText(marks, textLinkTarget.range, href));
          if (applied) setToastMessage("Link saved. Open it with Ctrl-click or ⌘-click while editing.");
          return applied;
        }}
      />}

      {linkTarget && linkTarget.versionId === selectedVersionId && canEditCurrentScript && <ScriptLinkDialog
        key={JSON.stringify([studioId, actorId, linkTarget.versionId, linkTarget.rowId])}
        onClose={() => setLinkTarget(null)}
        onAdd={applyMediaLink}
        resolveClip={canResolveStock ? async (clipUrl, signal) => {
          const reply = await requestScriptPreview("stock-preview", { clipUrl }, signal);
          if (!reply.ok) return null;
          const result = await reply.json().catch(() => null);
          return readMagnificClipReference(result?.clip);
        } : undefined}
      />}

      {voiceoverOpen && canGenerateVoiceover && <ScriptVoiceoverDialog
        key={JSON.stringify([studioId, actorId, project.id, selectedVersion.id])}
        workspaceId={studioId}
        actorId={actorId}
        projectId={project.id}
        versionLabel={getVersionShortLabel(selectedVersion)}
        words={visibleRows.map(row => row.words.trim()).filter(Boolean).join("\n\n")}
        initialVoice={voicePreferences?.gender === "Female" ? "talia" : "baxter"}
        voiceDirection={[voicePreferences?.tone ?? "", voicePreferences?.age ?? ""].filter(Boolean)}
        getBearer={getOnboardedBearer}
        saveAudio={addVoiceover}
        onClose={() => setVoiceoverOpen(false)}
        onOpenMedia={id => {
          setVoiceoverOpen(false);
          router.push(`/projects/${encodeURIComponent(project.id)}/stages/media?asset=${encodeURIComponent(id)}`);
        }}
      />}

      {isApprovedEditModalOpen ? (
        <ConfirmationDialog title="This script is approved." description="Any edits will un-approve it and move the video back into the script stage. Do you want to proceed?" confirmLabel="Proceed with edit" onCancel={() => setIsApprovedEditModalOpen(false)} onConfirm={proceedWithApprovedEdit} />
      ) : null}

      {restoreCandidate ? (
        <ConfirmationDialog title={`Restore ${restoreCandidate.label} as a new version?`} description={`Your current ${selectedVersion.label} will be preserved in the history. ${restoreCandidate.label} will be duplicated and become the new current version (${getNextVersionLabel(versions)}).`} confirmLabel={`Restore as ${getNextVersionLabel(versions)}`} onCancel={() => setRestoreCandidateId(null)} onConfirm={restoreVersionAsNew} />
      ) : null}

      {deleteCandidate ? (
        <ConfirmationDialog title={`Delete ${getVersionShortLabel(deleteCandidate)}?`} description={`This permanently removes ${getVersionShortLabel(deleteCandidate)} and its script content.`} onCancel={() => setDeleteCandidateVersionId(null)} actions={(
            <>
              <Button size="S" type="button" variant="secondary" onClick={() => setDeleteCandidateVersionId(null)}>
                Cancel
              </Button>
              <Button size="S" variant="danger"

                type="button"
                onClick={() => {
                  const versionId = deleteCandidate.id;
                  setDeleteCandidateVersionId(null);
                  deleteVersion(versionId);
                }}
              >
                Delete version
              </Button>
            </>
          )}> <p className="paragraph-s">
            This cannot be undone. Other script versions will remain available.
          </p> </ConfirmationDialog>
      ) : null}

      {toastMessage ? (
        <div className="script-toast label-s-semibold" role="status">
          {toastMessage}
        </div>
      ) : null}
    </main>
  );
}

function RedlineLegend() {
  return (
    <div className="script-redline-legend label-xs-semibold">
      <span><span className="legend-deleted" /> Deleted text</span>
      <span><span className="legend-added" /> Added text</span>
    </div>
  );
}

function groupVersionAuditEntriesByDay(entries: VersionAuditEntry[]): { date: string; entries: VersionAuditEntry[] }[] {
  const groups: { date: string; entries: VersionAuditEntry[] }[] = [];

  entries.forEach((entry) => {
    const currentGroup = groups[groups.length - 1];
    if (currentGroup?.date === entry.date) {
      currentGroup.entries.push(entry);
      return;
    }

    groups.push({
      date: entry.date,
      entries: [entry],
    });
  });

  return groups;
}

function VersionPreviewBanner({
  onRestore,
  onReturn,
}: {
  onRestore: () => void;
  onReturn: () => void;
}) {
  return (
    <div className="script-version-preview-banner" aria-label="Historical version actions">
      <button className="label-xs-semibold" type="button" onClick={onReturn}>
        Return to latest version
      </button>
      <button className="label-xs-semibold" type="button" onClick={onRestore}>
        Restore as new version
      </button>
    </div>
  );
}
function cloneVersions(versions: ScriptVersion[]) {
  const currentApprovedVersionId = [...versions].reverse().find((version) => version.approvedSnapshot)?.id;

  return versions.map((version) => ({
    ...version,
    approvedSnapshot: version.id === currentApprovedVersionId,
    approvedBy: version.id === currentApprovedVersionId ? version.approvedBy : undefined,
    approvedAt: version.id === currentApprovedVersionId ? version.approvedAt : undefined,
    rows: cloneRows(version.rows),
  }));
}

function createDocHistoryEntry(entry: Omit<DocHistoryEntry, "id">, index: number): DocHistoryEntry {
  return {
    ...entry,
    id: `doc-history-${Date.now()}-${index}`,
  };
}

function createInitialVersionMeta(versions: ScriptVersion[], masterVersionId: string | null) {
  return versions.reduce<Record<string, ScriptVersionMeta>>((metaById, version) => {
    metaById[version.id] = {
      isMaster: version.id === masterVersionId,
      latestAction: getInitialVersionLatestAction(version),
    };

    return metaById;
  }, {});
}

function getInitialVersionLatestAction(version: ScriptVersion): VersionLatestAction {
  if (version.id === "v1" && version.approvedSnapshot) {
    return {
      kind: "commented",
      actor: "Customer",
      count: 3,
      date: version.approvedAt ?? version.createdAt,
    };
  }

  if (version.id === "v2") {
    return {
      kind: "shared",
      target: "Customer",
      date: version.approvedAt ?? version.createdAt,
    };
  }

  return {
    kind: "edited",
    time: "12:31pm",
  };
}

function getVersionStateLine({
  isCurrent,
  isSaving,
  lastSavedAt,
  version,
  versionMeta,
}: {
  isCurrent: boolean;
  isSaving: boolean;
  lastSavedAt: Date;
  version: ScriptVersion;
  versionMeta: ScriptVersionMeta;
}): VersionStateLine {
  if (version.approvedSnapshot) {
    return {
      icon: "check",
      text: `Approved · ${version.approvedAt ?? version.createdAt}`,
      tone: "approved",
    };
  }

  if (isCurrent) {
    return isSaving
      ? {
          icon: "pencil-simple",
          text: "Editing · Just now",
          tone: "muted",
        }
      : {
          icon: "pencil-simple",
          text: `Last edit · ${formatSavedTime(lastSavedAt)}`,
          tone: "muted",
        };
  }

  const latestAction = versionMeta.latestAction ?? {
    kind: "edited",
    time: version.createdAt,
  };

  switch (latestAction.kind) {
    case "shared":
      return {
        icon: "link",
        text: `Shared with ${latestAction.target} · ${latestAction.date}`,
        tone: "muted",
      };
    case "viewed":
      return {
        icon: "eye",
        text: `Viewed by ${latestAction.actor} · ${latestAction.date}`,
        tone: "muted",
      };
    case "commented":
      return {
        icon: "chat-circle",
        text: `${latestAction.count} ${latestAction.count === 1 ? "comment" : "comments"} from ${latestAction.actor} · ${latestAction.date}`,
        tone: "attention",
      };
    case "silent":
      return {
        icon: "arrows-clockwise",
        text: `Shared ${latestAction.date} · no response`,
        tone: "quiet",
      };
    case "edited":
      return {
        icon: "pencil-simple",
        text: `Last edit · ${latestAction.time}`,
        tone: "muted",
      };
  }
}

function getVersionAuditEntries(version: ScriptVersion, versionMeta: ScriptVersionMeta): VersionAuditEntry[] {
  const label = getVersionHistoryBaseTitle(version);
  const createdAction =
    version.id === "v1"
      ? "Tom created v1"
      : version.id === "v2"
        ? "Tom created v2 from v1"
        : version.id === "v3"
          ? "Tom created v3 from v2"
          : `Tom created ${label}`;
  const entries: VersionAuditEntry[] = [
    {
      date: version.createdAt,
      time: "9:12am",
      action: createdAction,
    },
  ];

  if (version.id === "v1") {
    entries.push(
      {
        date: version.createdAt,
        time: "10:04am",
        action: "Tom shared with Customer",
      },
      {
        date: version.createdAt,
        time: "11:18am",
        action: "Viewed by Customer",
      },
      {
        date: version.createdAt,
        time: "12:05pm",
        action: "3 comments from Customer",
      },
      {
        date: version.createdAt,
        time: "12:42pm",
        action: "Tom replied to 2 comments",
      },
    );
  }

  if (version.id === "v2") {
    entries.push(
      {
        date: version.createdAt,
        time: "10:21am",
        action: "Tom edited rows 04, 07, 12",
      },
      {
        date: version.createdAt,
        time: "11:03am",
        action: "Tom shared with Customer",
      },
    );
  }

  if (version.id === "v3") {
    entries.push(
      {
        date: version.createdAt,
        time: "9:46am",
        action: "Tom edited rows 04, 05",
      },
      {
        date: version.createdAt,
        time: "12:31pm",
        action: "Tom renamed to 'Master'",
      },
    );
  }

  const latestAction = versionMeta.latestAction;

  if (latestAction?.kind === "shared" && !entries.some((entry) => entry.action === `Tom shared with ${latestAction.target}`)) {
    entries.push({
      date: latestAction.date,
      time: "11:03am",
      action: `Tom shared with ${latestAction.target}`,
    });
  }

  if (latestAction?.kind === "commented" && !entries.some((entry) => entry.action.includes(`comments from ${latestAction.actor}`))) {
    entries.push({
      date: latestAction.date,
      time: "12:05pm",
      action: `${latestAction.count} ${latestAction.count === 1 ? "comment" : "comments"} from ${latestAction.actor}`,
    });
  }

  if (version.approvedSnapshot) {
    entries.push({
      date: version.approvedAt ?? version.createdAt,
      time: "4:39pm",
      action: `Tom approved ${label}`,
    });
  }

  return entries;
}

function getVersionMarkerText(version: ScriptVersion, versionMeta: ScriptVersionMeta) {
  if (version.approvedSnapshot) {
    return "Approved";
  }

  if (versionMeta.isMaster) {
    return "Master";
  }

  return "";
}

function getVersionButtonLabel(version: ScriptVersion, versionMeta: ScriptVersionMeta) {
  const versionIdentifier = getVersionShortLabel(version);

  if (version.displayName) {
    return `${versionIdentifier} - ${version.displayName}`;
  }

  const markerText = getVersionMarkerText(version, versionMeta);

  return markerText ? `${versionIdentifier} - ${markerText}` : versionIdentifier;
}

function getVersionShortLabel(version: ScriptVersion) {
  return version.label.replace(/^v(?=\d)/u, "V");
}

function getVersionDisplayName(version: ScriptVersion, fallbackName: string) {
  return version.displayName?.trim() || fallbackName;
}

function getVersionLastEditedLabel(version: ScriptVersion, versionMeta: ScriptVersionMeta) {
  return versionMeta.latestAction?.kind === "edited"
    ? versionMeta.latestAction.time.replace(/(am|pm)$/u, " $1")
    : version.createdAt;
}

function getInitialScriptTitle(projectName: string) {
  return /\bscript$/iu.test(projectName.trim()) ? projectName.trim() : `${projectName.trim()} script`;
}

function getVersionHistoryTitle(version: ScriptVersion, versionMeta: ScriptVersionMeta) {
  if (version.displayName) {
    return `${getVersionShortLabel(version)} - ${version.displayName}`;
  }

  const markerText = getVersionMarkerText(version, versionMeta);

  return markerText ? `${getVersionHistoryBaseTitle(version)} - ${markerText}` : getVersionHistoryBaseTitle(version);
}

function getVersionHistoryBaseTitle(version: ScriptVersion) {
  if (version.displayName) {
    return `${getVersionShortLabel(version)} - ${version.displayName}`;
  }

  return version.snapshotName
    .replace(/^Script\s+/iu, "")
    .replace(/\s-\s(?:Current|Master|Internal|Studio approved|Customer approved|Approved|approved)$/iu, "");
}

function getNextVersionLabel(versions: ScriptVersion[]) {
  const highestVersionNumber = versions.reduce((highestNumber, version) => {
    const versionNumber = Number.parseInt(version.label.replace(/^v/iu, ""), 10);
    return Number.isNaN(versionNumber) ? highestNumber : Math.max(highestNumber, versionNumber);
  }, 0);

  return `v${highestVersionNumber + 1}`;
}

function getScriptSubtabFromLocation(): ScriptSubtabId {
  const url = new URL(window.location.href);
  return url.searchParams.get("subtab") === "transcripts"
    || (url.pathname.endsWith("/stages/media") && url.searchParams.get("view") === "transcripts")
    ? "transcripts" : "script";
}

function cloneRows(rows: ScriptRow[]) {
  return rows.map(cloneRow);
}

function cloneRow(row: ScriptRow): ScriptRow {
  return {
    ...row,
    media: row.media.map((mediaItem) => ({ ...mediaItem })),
    textMarks: row.textMarks?.map((mark) => ({ ...mark })),
    visualTextMarks: row.visualTextMarks?.map(mark => ({ ...mark })),
    change: row.change ? { ...row.change } : undefined,
    deletedMeta: row.deletedMeta ? { ...row.deletedMeta } : undefined,
    source: row.source
      ? {
          ...row.source,
          range: { ...row.source.range },
        }
      : undefined,
  };
}

function cloneComments(comments: ScriptComment[]) {
  return comments.map((comment) => ({
    ...comment,
    anchor: {
      ...comment.anchor,
      range: comment.anchor.range ? { ...comment.anchor.range } : undefined,
    },
    reactions: comment.reactions?.map((reaction) => ({
      ...reaction,
      selectedBy: [...reaction.selectedBy],
    })),
    replies: comment.replies.map((reply) => ({
      ...reply,
      reactions: reply.reactions?.map((reaction) => ({
        ...reaction,
        selectedBy: [...reaction.selectedBy],
      })),
    })),
  }));
}

function getTrimmedSelection(target: HTMLTextAreaElement) {
  const rawStart = target.selectionStart;
  const rawEnd = target.selectionEnd;
  const rawSelection = target.value.slice(rawStart, rawEnd);
  const text = rawSelection.trim();

  if (!text) {
    return null;
  }

  const leadingTrimLength = rawSelection.length - rawSelection.trimStart().length;
  const trailingTrimLength = rawSelection.length - rawSelection.trimEnd().length;

  return {
    end: rawEnd - trailingTrimLength,
    start: rawStart + leadingTrimLength,
    text,
  };
}

function createEmptyRow(index: number): ScriptRow {
  return {
    id: `row-${Date.now()}-${index}`,
    words: "",
    visuals: "",
    durationSeconds: 5,
    elementType: "action",
    media: [],
  };
}

function createRowsFromAiDrafts(draftRows: ScriptAiRowDraft[], baseIndex = 0): ScriptRow[] {
  return draftRows.map((draftRow, index) => ({
    ...createEmptyRow(baseIndex + index + 1),
    words: draftRow.words,
    visuals: draftRow.visuals,
  }));
}

function formatAiDraftAsScriptRows(draft: string) {
  return draft
    .replace(/\r\n?/gu, "\n")
    .split(/\n+/gu)
    .flatMap((line) => line
      .replace(/^\s*(?:[-*•]|\d+[.)])\s+/u, "")
      .trim()
      .replace(/([.!?]["'”’]?)\s+(?=[A-Z0-9“"'(])/gu, "$1\n")
      .split("\n"))
    .map((line) => line.trim())
    .filter(Boolean);
}

function createMediaItem(type: "library" | "stock", index: number): ScriptMediaItem {
  const labels = {
    library: { label: `Media ${index}`, meta: "Library clip", tone: "cyan" },
    stock: { label: `Stock ${index}`, meta: "Stock option", tone: "lime" },
  } as const;

  return {
    id: `media-${Date.now()}-${type}-${index}`,
    type,
    ...labels[type],
  };
}

function countWords(value: string) {
  return value.trim().split(/\s+/u).filter(Boolean).length;
}

function formatWordsForClipboard(rows: ScriptRow[]) {
  return rows
    .map((row) => row.words.trim())
    .filter(Boolean)
    .join("\n\n");
}

function formatWordsAndVisualsForClipboard(rows: ScriptRow[]) {
  return rows
    .filter((row) => row.words.trim() || row.visuals.trim())
    .map((row) => {
      const words = row.words.trim();
      const visuals = row.visuals.trim();

      return `Words:\n${words}\n\nVisuals:\n${visuals}`;
    })
    .join("\n\n");
}

function truncateText(value: string, maxLength: number) {
  return value.length > maxLength ? `${value.slice(0, maxLength - 3)}...` : value;
}

function groupCommentsByRow(comments: ScriptComment[]) {
  const commentsByRow = new Map<string, ScriptComment[]>();

  comments.forEach((comment) => {
    const rowId = comment.anchor.rowId;

    if (!rowId) {
      return;
    }

    commentsByRow.set(rowId, [...(commentsByRow.get(rowId) ?? []), comment]);
  });

  return commentsByRow;
}

function getRowsInRange(rows: ScriptRow[], firstRowId: string, secondRowId: string) {
  const firstIndex = rows.findIndex((row) => row.id === firstRowId);
  const secondIndex = rows.findIndex((row) => row.id === secondRowId);

  if (firstIndex === -1 || secondIndex === -1) {
    return new Set<string>([secondRowId]);
  }

  const start = Math.min(firstIndex, secondIndex);
  const end = Math.max(firstIndex, secondIndex);
  return new Set(rows.slice(start, end + 1).map((row) => row.id));
}

function moveRowsBySelection(rows: ScriptRow[], selectedRowIds: Set<string>, direction: -1 | 1) {
  const nextRows = [...rows];

  if (direction === -1) {
    for (let index = 1; index < nextRows.length; index += 1) {
      if (selectedRowIds.has(nextRows[index].id) && !selectedRowIds.has(nextRows[index - 1].id)) {
        [nextRows[index - 1], nextRows[index]] = [nextRows[index], nextRows[index - 1]];
      }
    }
  } else {
    for (let index = nextRows.length - 2; index >= 0; index -= 1) {
      if (selectedRowIds.has(nextRows[index].id) && !selectedRowIds.has(nextRows[index + 1].id)) {
        [nextRows[index], nextRows[index + 1]] = [nextRows[index + 1], nextRows[index]];
      }
    }
  }

  return nextRows;
}

function registerRowRef(refs: Map<string, HTMLDivElement>, rowId: string, node: HTMLDivElement | null) {
  if (node) {
    refs.set(rowId, node);
  } else {
    refs.delete(rowId);
  }
}

function getFloatingToolbarPosition(target: HTMLTextAreaElement) {
  const rect = target.getBoundingClientRect();
  const shouldFlipBelow = rect.top < 56;

  return {
    x: Math.min(window.innerWidth - 16, Math.max(16, rect.left + rect.width / 2)),
    y: shouldFlipBelow ? rect.bottom + 8 : rect.top - 40,
  };
}

function formatSnapshotDate(date: Date) {
  return new Intl.DateTimeFormat("en-AU", { day: "2-digit", month: "short" }).format(date);
}

function formatSavedTime(date: Date) {
  return new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Australia/Sydney" })
    .format(date)
    .toLowerCase()
    .replace(/\s*(am|pm)$/u, " $1");
}

function formatFooterDuration(totalSeconds: number) {
  const safeSeconds = Math.max(0, Math.ceil(totalSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;

  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function formatFooterDelta(secondsDelta: number, wordsDelta: number) {
  const direction = secondsDelta >= 0 ? "over" : "under";
  const absoluteSecondsDelta = Math.abs(secondsDelta);

  if (absoluteSecondsDelta < 30) {
    return `${absoluteSecondsDelta}s ${direction}`;
  }

  return `${Math.round(Math.abs(wordsDelta))} words ${direction}`;
}
