"use client";

import { BriskPassageEditor } from "@/components/ai/BriskPassageEditor";
import type { DescriptionPassage, DescriptionRewriteRequest } from "@/backend/ask-brisk-rewrite";
import { AskBriskSendButton } from "@/components/ai/AskBriskSendButton";
import Link from "next/link";
import { captureVideoContactSheet, captureVideoPoster } from "@/lib/video-poster";
import { useBriskAi, useBriefAiState } from "@/components/ai/BriskAiContext";
import { BriskAiProgress } from "@/components/ai/BriskAiProgress";
import { briefProgressLabels, getAskInsights, getAskProjectResponse, groupBriefQuestions, isProjectProgressQuestion, type BriefProgress } from "@/data/ask-brisk";
import { usePrototypeViewer } from "@/components/prototype-state/usePrototypeViewer";
import { canViewBrief, canActOnProject } from "@/data/prototype-access";

import { DialogSurface } from "../../../Brisk DS/src/app/components/DialogSurface";
import { ConfirmationDialog } from "../../../Brisk DS/src/app/components/ConfirmationDialog";
import { applyBriefDraftSuggestion, briefDraftContext, briefReferenceImageLimit, briefSourceLinkLimit, matchBriefVideoTypes, validBriefSourceLink, type BriefDraftBudget, type BriefDraftRequest, type BriefDraftResult } from "@/backend/ask-brisk-draft";

import { useSearchSource } from "@/components/search/SearchContext";
import { useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  useEffect,
  useLayoutEffect,
  useId,
  useContext,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Checkbox } from "../../../Brisk DS/src/app/components/Checkbox";
import { BriefApprovalConfetti, briefCelebrationDurationMs } from "@/components/brief/BriefApprovalConfetti";
import { videoTypeIconMap } from "@/components/brief/videoTypeIcons";
import { BriskSelect } from "@/components/form/BriskSelect";
import { IconButton } from "../../../Brisk DS/src/app/components/IconButton";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { Popover } from "../../../Brisk DS/src/app/components/Popover";
import { DsIcon, type DsIconName } from "@/components/video-review/DsIcon";
import type { Project } from "@/components/active-videos/types";
import { ProjectStageHeader } from "@/components/project/ProjectStageHeader";
import { useProjectFlow } from "@/components/project/ProjectFlowContext";
import { useProjectCompletion } from "@/components/project/ProjectCompletionContext";
import { useProjectStageStatus } from "@/components/project/ProjectStageStatusContext";
import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";
import { useNotificationInbox } from "@/components/notifications/NotificationInboxContext";
import { useInvitations } from "@/components/invitations/InvitationContext";
import { BriefLibraryPicker } from "@/components/studio-references/StudioReferences";
import { videoPath } from "@/components/studio-references/reference-video";
import { useProjectReferenceSources } from "@/components/studio-references/useStudioReferences";
import { getReferenceEmbedUrl } from "@/data/reference-embed";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { useStudioCompanyName } from "@/components/prototype-state/useStudioCompanyName";
import { ShareActionRow, StageShareControl, type ShareAccess } from "@/components/share/ShareActionRow";
import type { SubmitDestination } from "@/data/submit-review";
import { getProjectStageHref } from "@/data/project-fixtures";
import {
  briefAudienceOptions,
  briefClarifyingQuestions,
  briefDraftOptions,
  briefFilmingContentOptions,
  briefFootageOptions,
  briefSteps,
  briefToneOptions,
  briefVideoTypeDetails,
  deliverablePlatformGroups,
  confidenceChipLabels,
  fallbackBriefDraft,
  fieldRegenerationValues,
  initialBriefFields,
  initialChatMessages,
  type BriefDraft,
  type BriefField,
  type BriefFieldId,
  type BriefFields,
  type BriefFilmingContentChoice,
  type BriefFootageChoice,
  type BriefStepId,
  type BriefVideoTypeId,
  type ChatMessage,
  type ConfidenceState,
  type InputAttachment,
  type Logline,
  parseReferenceVideos,
  type ReferenceVideoCard,
} from "@/data/brief";
import { productionFlowStages } from "@/data/production-flow";
import { getStudioBriefFieldOrder, getStudioCustomVideoTypes, showClientDeliveryDates, type StudioBriefConfiguration } from "@/data/studio-onboard";
import { BriskDatePicker } from "@/components/form/BriskDatePicker";
import { formatBriefDate, parseBriefDateValue } from "@/lib/brief-dates";
import { useProjectTiming } from "@/components/project-timing/ProjectTimingContext";
import { useDeadlineDialog } from "@/components/project-timing/DeadlineDialogContext";
import { briefDeliveryDate, deliveryAgreementSide, deliveryDateParts, getPendingDeliveryProposal, type DeliveryDateProposal, type ProjectDeliveryAgreement } from "@/data/project-delivery";
import { BriefTimingSuggestion } from "@/components/project-timing/ProjectTimingNotice";

type BriefPageProps = {
  project: Project;
  briefConfiguration?: StudioBriefConfiguration;
  studioName?: string;
  approvalDestination?: string;
  initialFields?: BriefFields;
  onFieldsChange?: (fields: BriefFields) => void;
  requestDescriptionRewrite?: (request: DescriptionRewriteRequest, signal: AbortSignal) => Promise<{ replacement: string; budget: BriefDraftBudget }>;
  requestAiDraft?: (request: BriefDraftRequest) => Promise<BriefDraftResult>;
};

type BriefVideoTypeOption = { name: string; iconId?: DsIconName };

function scopedVideoTypeField(field: BriefField, options: readonly string[]) {
  const value = matchBriefVideoTypes(field.value, options).join(", ");
  if (value === field.value) return field;
  return value ? { ...field, value } : { ...field, value: "", confidence: "missing", source: "missing" } as const;
}

type BriefEdit = {
  step: BriefStepId;
  ids: BriefFieldId[];
  before: BriefFields;
  after: BriefFields;
};
type BriefHistory = { undo: BriefEdit[]; redo: BriefEdit[] };
const emptyBriefHistory: BriefHistory = { undo: [], redo: [] };

function sameBriefAnswer(first: BriefField, second: BriefField) {
  return first.value === second.value && first.source === second.source && first.confidence === second.confidence;
}

const BriefFieldOrderContext = createContext<readonly BriefFieldId[] | null>(null);
// The Studio template preview supplies its own field controls outside the project editor.
const BriefDraftReviewContext = createContext<boolean | null>(null);

const briefStepFields: Partial<Record<BriefStepId, readonly BriefFieldId[]>> = {
  basics: ["workingTitle", "description"],
  videoType: ["videoType", "platform"],
  purposeAudience: ["purpose", "audience", "callToAction", "feeling"],
  similarVideos: ["referenceVideos"],
  brandKit: ["brandKit"],
  contentProduction: ["liveFootage", "voiceover"],
  deliverablesTiming: ["deliverables", "deadline"],
};

function isBriefFieldMissing(field: BriefField) {
  return !field.value.trim() || field.confidence === "missing"
    || (field.id === "liveFootage" && !isLiveFootageValueComplete(field.value));
}

function getBriefFieldsToReview(stepId: BriefStepId, fields: BriefFields, excluded: readonly BriefFieldId[],
  needsDueDate: boolean) {
  return (briefStepFields[stepId] ?? []).filter(fieldId => !excluded.includes(fieldId)
    && (fieldId === "deadline" ? needsDueDate : isBriefFieldMissing(fields[fieldId]) || fields[fieldId].confidence === "guess"));
}

function getConfiguredBriefSteps(configuration: StudioBriefConfiguration | undefined, fields: BriefFields) {
  if (!configuration) return briefSteps;
  const order = getStudioBriefFieldOrder(configuration, fields);
  const included = new Set(order.filter((fieldId) => !configuration.excludedFieldIds.includes(fieldId)));
  const contentSteps = briefSteps.filter((step) => step.id !== "summary" && briefStepFields[step.id]?.some((fieldId) => included.has(fieldId)));
  contentSteps.sort((a, b) => {
    const firstA = Math.min(...(briefStepFields[a.id] ?? []).filter((id) => included.has(id)).map((id) => order.indexOf(id)));
    const firstB = Math.min(...(briefStepFields[b.id] ?? []).filter((id) => included.has(id)).map((id) => order.indexOf(id)));
    return firstA - firstB;
  });
  return [...contentSteps, briefSteps[briefSteps.length - 1]];
}

type BriefReviewAuditEntry = {
  id: string;
  action: "sent" | "reminded" | "updated";
  actor: string;
  company: string;
  recipients: string[];
  occurredAt: string;
  requestId?: string;
  fingerprint?: string;
  message?: string;
};

type BriefActionAuditEntry =
  | BriefReviewAuditEntry
  | { id: string; action: "approved" | "unapproved"; actor: string; actorId?: string; occurredAt: string };

type BriefMode = "landing" | "steps";

type BriefAiSubmit = {
  prompt: string;
  attachments: InputAttachment[];
};

const maxBriefWords = 1000;
const briefDraftReadyMessage = "I have enough to draft your Brief.";
const briefSourceNote = "Attached sources for the brief.";
const summaryMissingSelector =
  ".brief-summary-page .brief-summary-reference-caption .is-guess, .brief-summary-page .brief-summary-add-references.is-missing, .brief-summary-page .brief-written-slot.is-missing, .brief-summary-page .brief-written-slot.is-guess, .brief-summary-page .brief-summary-static-chip.is-missing, .brief-summary-page .brief-summary-static-chip.is-guess, .brief-summary-page .brief-summary-deadline-value.is-missing, .brief-summary-page .brief-summary-deadline-value.is-guess";

const placeholderStepCopy: Record<Exclude<BriefStepId, "basics" | "summary">, string> = {
  videoType: "The video format, production category and primary platform will be shaped here.",
  purposeAudience: "Audience and viewer action will be shaped here.",
  similarVideos: "Reference videos and style examples will be shaped here.",
  brandKit: "Brand direction and styling rules will be shaped here.",
  contentProduction: "Talent, locations, assets and production notes will be shaped here.",
  deadline: "The main approval deadline will be confirmed here.",
  deliverablesTiming: "Outputs, formats and versions will be shaped here.",
};

type BriefSectionTone = "basics" | "purpose" | "look" | "production" | "deliverables" | "summary";

type BriefSectionIntroModel = {
  guidance?: string;
  step: number;
  totalSteps?: number;
  title: string;
  tone: BriefSectionTone;
};

const briefSectionIntros: Record<BriefStepId, BriefSectionIntroModel> = {
  basics: {
    step: 1,
    title: "Description",
    tone: "basics",
  },
  videoType: {
    step: 2,
    title: "Video type and platform",
    tone: "basics",
  },
  purposeAudience: {
    step: 3,
    title: "Audience and action",
    tone: "purpose",
  },
  similarVideos: {
    step: 4,
    title: "Similar videos",
    tone: "look",
  },
  brandKit: {
    step: 5,
    title: "Brand kit",
    tone: "summary",
  },
  contentProduction: {
    step: 6,
    title: "Footage and filming",
    tone: "production",
  },
  deadline: {
    step: 7,
    title: "Deadline",
    tone: "deliverables",
  },
  deliverablesTiming: {
    step: 7,
    title: "Deliverables",
    tone: "deliverables",
  },
  summary: {
    step: 8,
    title: "Review your brief",
    tone: "summary",
  },
};

const briefGuidedExperienceIntros: Record<BriefStepId, BriefSectionIntroModel> = {
  basics: briefSectionIntros.basics,
  videoType: {
    ...briefSectionIntros.videoType,
    guidance: "Choose the type of video and where the main version will be used.",
  },
  purposeAudience: briefSectionIntros.purposeAudience,
  similarVideos: briefSectionIntros.similarVideos,
  brandKit: {
    ...briefSectionIntros.brandKit,
    guidance: "Choose the brand kit the video should follow.",
  },
  contentProduction: briefSectionIntros.contentProduction,
  deadline: {
    ...briefSectionIntros.deadline,
    guidance: "Confirm when the main video needs to be approved.",
  },
  deliverablesTiming: briefSectionIntros.deliverablesTiming,
  summary: {
    ...briefSectionIntros.summary,
  },
};

type BrandKitOption = {
  colours: readonly string[];
  name: string;
  primaryFont: string;
  description: string;
  thumbnailLabel: string;
};

type VoiceArtist = {
  name: string;
  group: "AI voices" | "Human artists";
  duration: string;
};

type DeliverableRow = {
  id: string;
  name: string;
  subtitle: string;
  notes: string;
  platform: string;
  format: string;
  customFormat: string;
  duration: string;
  customMinutes: string;
  customSeconds: string;
  captions: boolean;
  captionOptions?: DeliverableCaptionOption[];
  deadline: string;
  usesProjectDeadline?: boolean;
  isMain: boolean;
};

type DeliverableCaptionOption = "SRT file" | "Baked in captions" | "None";

const referenceVideoTagSets = [
  ["Energetic", "Product-led", "Clean edit", "Bold titles"],
  ["Warm", "Interview-led", "Natural light", "Human"],
  ["Cinematic", "Premium", "Slow reveal", "Brand-led"],
  ["Fast-paced", "Social-first", "Punchy", "Graphic"],
  ["Clear", "Explainer", "Simple", "Useful"],
] as const;

const brandKitOptions: BrandKitOption[] = [
  {
    name: "House kit",
    description: "Default production styling with clean typography, confident accents and flexible motion rules.",
    colours: ["#625DF5", "#F4F3FF", "#FF6BCE", "#1B1B1F"],
    primaryFont: "\"Plus Jakarta Sans\"",
    thumbnailLabel: "House",
  },
  {
    name: "Client kit - Nike",
    description: "A bold client kit with high-contrast marks, athletic pacing and sharp graphic treatments.",
    colours: ["#1B1B1F", "#FFFFFF", "#D7FF38", "#FF6BCE"],
    primaryFont: "\"Arial Black\", \"Helvetica Neue\"",
    thumbnailLabel: "Nike",
  },
  {
    name: "Minimal kit",
    description: "A stripped-back visual system for quiet launches, elegant edits and restrained brand presence.",
    colours: ["#111418", "#FFFFFF", "#F5F7FA", "#A8B3C0"],
    primaryFont: "Georgia",
    thumbnailLabel: "Min",
  },
];

const voiceArtists: VoiceArtist[] = [
  { name: "Alex", group: "AI voices", duration: "0:12" },
  { name: "Kai", group: "AI voices", duration: "0:10" },
  { name: "Mick", group: "AI voices", duration: "0:11" },
  { name: "Patrick", group: "Human artists", duration: "0:14" },
  { name: "Steve", group: "Human artists", duration: "0:13" },
  { name: "Will", group: "Human artists", duration: "0:15" },
];

const briefPurposeOptions = [
  "Advocacy - Mobilise people to act",
  "Awareness - Make more people know about your topic",
  "Education - Explain clearly",
  "Engagement - Build and energise community",
  "Fundraising - Inspire giving",
  "Internal Communication - Align and strengthen teams",
  "Policy Influence - Persuade decision makers",
  "Recruitment - Attract volunteers or staff",
  "Something else",
] as const;

const briefCallToActionOptions = [
  "Learn more",
  "Shop now",
  "Contact us",
  "Book now",
  "Sign up",
  "Get quote",
  "Download",
  "Subscribe",
  "Apply now",
  "Watch more",
  "Something else",
] as const;

const briefCallToActionIconMap: Record<(typeof briefCallToActionOptions)[number], DsIconName> = {
  "Learn more": "book-open",
  "Shop now": "cursor",
  "Contact us": "phone-call",
  "Book now": "calendar",
  "Sign up": "pencil-simple",
  "Get quote": "file-text",
  "Download": "download-simple",
  "Subscribe": "bell",
  "Apply now": "clipboard-text",
  "Watch more": "play",
  "Something else": "plus",
};

const briefCustomOptionLabel = "Add Custom";
const briefCustomCallToActionLabel = "Add custom CTA";

function isBriefCustomOption(option: string) {
  return option === "Something else" || option === "Custom/Other";
}

function getBriefCallToActionIcon(option: string): DsIconName {
  return briefCallToActionIconMap[option as (typeof briefCallToActionOptions)[number]] ?? "cursor";
}

function getBriefCallToActionDisplayLabel(option: string) {
  return isBriefCustomOption(option) ? briefCustomCallToActionLabel : option;
}

function getBriefOptionDisplayLabel(option: string) {
  return isBriefCustomOption(option) ? briefCustomOptionLabel : option;
}

function useBriefOutsidePointerClose<T extends HTMLElement>(
  isOpen: boolean,
  onClose: () => void,
) {
  const containerRef = useRef<T | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function closeOnPointerDown(event: PointerEvent) {
      const target = event.target;

      if (target instanceof Node && containerRef.current?.contains(target)) {
        return;
      }

      onClose();
    }

    document.addEventListener("pointerdown", closeOnPointerDown, true);

    return () => {
      document.removeEventListener("pointerdown", closeOnPointerDown, true);
    };
  }, [isOpen, onClose]);

  return containerRef;
}

const deliverablePlatformIconMap: Record<string, DsIconName> = {
  "Your website": "link",
  "Training/Internal": "clipboard-text",
  Event: "film-slate",
  Facebook: "image-square",
  "YouTube (Main)": "play",
  "Instagram (Reels)": "film-strip",
  LinkedIn: "columns",
  "X (Twitter)": "x-close-cross",
  TikTok: "speaker-high",
  "TV Commercials": "video-camera",
  "Custom/Other": "grid-four",
};

const deliverableFormatOptions = [
  { label: "Landscape", helper: "16:9", iconClass: "landscape" },
  { label: "Vertical", helper: "9:16", iconClass: "vertical" },
  { label: "Square", helper: "1:1", iconClass: "square" },
  { label: "Custom", helper: "Custom ratio", iconClass: "custom" },
] as const;

const deliverableDurationOptions = [
  { label: "15s", helper: "Reels length" },
  { label: "30s", helper: "Short social" },
  { label: "45s", helper: "Extended social" },
  { label: "60s", helper: "Standard format" },
  { label: "1m 30s", helper: "Mid-length" },
  { label: "2m", helper: "Long-form" },
  { label: "3m", helper: "YouTube content" },
  { label: "4m", helper: "Deep dive" },
  { label: "5m", helper: "Tutorial length" },
  { label: "10m", helper: "Full presentation" },
  { label: "15m", helper: "Webinar/Course" },
  { label: "Custom", helper: "Set minutes and seconds" },
] as const;

const deliverableCaptionOptions: Array<{ label: DeliverableCaptionOption; helper: string }> = [
  {
    label: "SRT file",
    helper: "Separate file",
  },
  {
    label: "Baked in captions",
    helper: "In the video",
  },
  {
    label: "None",
    helper: "No captions",
  },
];

export type BriefConfigurableOption = {
  value: string;
  label: string;
  description?: string;
};

export function getBriefConfigurableOptions(
  fieldId: BriefFieldId,
): BriefConfigurableOption[] {
  if (fieldId === "videoType") {
    return briefVideoTypeDetails
      .map((videoType) => ({
        value: videoType.name,
        label: videoType.name,
        description: videoType.summary,
      }));
  }

  if (fieldId === "platform") {
    return deliverablePlatformGroups.flatMap((group) => group.options.map((option) => ({
      value: option,
      label: getBriefOptionDisplayLabel(option),
      description: group.label,
    })));
  }

  if (fieldId === "purpose") {
    return briefPurposeOptions.map((option) => {
      const [label, description] = option.split(" - ");
      return { value: option, label: isBriefCustomOption(option) ? briefCustomOptionLabel : label, description };
    });
  }

  if (fieldId === "callToAction") {
    return briefCallToActionOptions.map((option) => ({
      value: option,
      label: getBriefCallToActionDisplayLabel(option),
    }));
  }

  if (fieldId === "feeling") {
    return briefToneOptions.map((option) => ({ value: option, label: isBriefCustomOption(option) ? "Custom tone" : option }));
  }

  if (fieldId === "brandKit") {
    return brandKitOptions.map((option) => ({
      value: option.name,
      label: option.name,
      description: option.description,
    }));
  }

  return [];
}

function useBriefStepNavigation(activeStepId: BriefStepId, setStep: (step: BriefStepId) => void) {
  const regionRef = useRef<HTMLElement | null>(null);
  const [request, setRequest] = useState(0);
  const handledRequest = useRef(0);
  const selectStep = (step: BriefStepId) => {
    setStep(step);
    setRequest((current) => current + 1);
  };

  useLayoutEffect(() => {
    if (!request || handledRequest.current === request) return;
    const heading = regionRef.current?.querySelector<HTMLElement>("h2");
    if (!heading) return;
    handledRequest.current = request;
    // Programmatic heading focus does not add a stop to the ordinary Tab order.
    heading.tabIndex = -1;
    if (!heading.closest("[inert]")) heading.focus({ preventScroll: true });
    let scroller = heading.parentElement;
    while (scroller && scroller !== document.body) {
      if (/(auto|scroll)/u.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight) {
        const headerBottom = document.querySelector(".app-global-header")?.getBoundingClientRect().bottom ?? 0;
        const gap = parseFloat(getComputedStyle(heading).getPropertyValue("--brisk-space-xl"));
        const visibleTop = Math.max(scroller.getBoundingClientRect().top, headerBottom) + gap;
        const top = regionRef.current?.querySelector(".brief-summary-return") ?? heading.closest(".brief-section-intro") ?? heading;
        scroller.scrollTo({ top: scroller.scrollTop + top.getBoundingClientRect().top - visibleTop, behavior: "instant" });
        break;
      }
      scroller = scroller.parentElement;
    }
  }, [activeStepId, request]);

  return { regionRef, selectStep };
}

const draftBudgetCurrency = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4,
});
const formatDraftBudget = (nanoUsd: number) => draftBudgetCurrency.format(nanoUsd / 1_000_000_000);

export function BriefPage({ approvalDestination, briefConfiguration, initialFields, onFieldsChange, project,
  studioName: providedStudioName, requestAiDraft, requestDescriptionRewrite }: BriefPageProps) {
  const [draftBudget, setDraftBudget] = useState<BriefDraftBudget | null>(null);
  const pendingAiDraft = useRef<BriefDraftResult | null>(null);
  const draftReferenceFile = useRef<{ id: string; file: File; image?: Promise<string | undefined> } | null>(null);
  const router = useRouter();
  const viewer = usePrototypeViewer();
  const { assistantName, playbook, model, registerBriefHandler, briefHandoff, consumeBriefHandoff, setAssistantView } = useBriskAi();
  const searchParams = useSearchParams();
  const currentStudioName = useStudioCompanyName();
  const studioName = providedStudioName ?? currentStudioName;
  const { selectedRole } = usePrototypeRole();
  // A signed-in Studio operator can test this same flow in the current project's Client preview.
  // The server still authorises and accounts for the enrolled operator's authenticated request.
  const connectedDraft = Boolean(requestAiDraft &&
    (selectedRole === "Studio Staff" || (selectedRole === "Customer" && viewer?.testPreviewProjectId === project.id)));
  const referenceSources = useProjectReferenceSources(connectedDraft, project.id);
  const referenceNotes = referenceSources.map(source => source.label + "\n" + source.detail).join("\n\n").slice(0, 6000) || undefined;
  const { submitBriefTiming, getDeliveryAgreement, getVersionDeliveryAgreement } = useProjectTiming();
  const openDeadline = useDeadlineDialog();
  const { completionRecords } = useProjectCompletion();
  const { publishStageReviewFollowUp } = useNotificationInbox();
  const { openInvitePerson } = useInvitations();
  const { state, hasHydrated } = usePrototypeState();
  const { getProjectFlow } = useProjectFlow();
  const projectFlow = getProjectFlow(project);
  const { getProjectStages, setProjectStageStatus } = useProjectStageStatus();
  const briefStageStatus = getProjectStages(project).brief;
  const projectState = state.projects.find((candidate) => candidate.id === project.id);
  const briefVisible = canViewBrief(viewer, project, state);
  const projectClient = state.clients.find((candidate) => candidate.id === project.clientId);
  const clientRecipientNames = projectClient?.contacts
    .filter((contact) => (projectState?.clientMemberIds.includes(contact.id) ?? contact.projectIds.includes(project.id)) && contact.portalAccess !== "Paused")
    .map((contact) => contact.name) ?? [];
  const activeUser = state.users.find((user) => user.id === state.session.activeUserId);
  const initialBriefHasContent = Object.values(initialFields ?? initialBriefFields).some((field) => field.value.trim());
  const clientHasBriefToApprove = selectedRole === "Customer"
    && briefStageStatus.state === "waiting"
    && !briefStageStatus.inputRequired
    && briefStageStatus.assignedTo === project.clientName
    && initialBriefHasContent;
  const briefActorName = selectedRole === "Customer"
    ? clientRecipientNames[0] ?? project.clientName
    : activeUser?.name ?? (selectedRole === "Studio Freelancer" ? "Filmmaker" : studioName);
  const auditStorageKey = `brisk-brief-action-audit-v1:${state.session.activeWorkspaceId}:${project.id}`;
  const isBriefApproved = briefStageStatus.state === "done";
  const [briefMode, setBriefMode] = useBriefAiState(project.id, "mode", () => clientHasBriefToApprove ? "steps" : "landing");
  const [savedActiveStepId, setActiveStepId] = useBriefAiState(project.id, "step", () => clientHasBriefToApprove
    ? "summary"
    : getConfiguredBriefSteps(briefConfiguration, initialFields ?? initialBriefFields)[0].id);
  const activeStepId = savedActiveStepId === "deadline" ? "deliverablesTiming" : savedActiveStepId;
  const { regionRef: stepRegionRef, selectStep: navigateToStep } = useBriefStepNavigation(activeStepId, setActiveStepId);
  const [editingFromSummary, setEditingFromSummary] = useState(false);
  function selectStep(step: BriefStepId) {
    setEditingFromSummary(false);
    navigateToStep(step);
  }
  function editStepFromSummary(step: BriefStepId) {
    setEditingFromSummary(true);
    navigateToStep(step);
  }
  const [draftFields, setBriefFields] = useBriefAiState(project.id, "fields", () => cloneBriefFields(initialFields ?? initialBriefFields));
  const studioTemplate = state.studioBriefTemplates.find((template) => template.workspaceId === projectState?.workspaceId);
  const excludedVideoTypes = briefConfiguration?.excludedOptionValues?.videoType ?? [];
  const videoTypeOptions: BriefVideoTypeOption[] = [
    ...briefVideoTypeDetails.filter((option) => studioTemplate?.videoTypeIds?.includes(option.name)),
    ...(studioTemplate ? getStudioCustomVideoTypes(studioTemplate) : []),
  ].filter((option, index, options) => !excludedVideoTypes.includes(option.name)
    && options.findIndex((other) => other.name.toLowerCase() === option.name.toLowerCase()) === index);
  const videoTypeNames = videoTypeOptions.map(option => option.name);
  const fields = initialFields ?? draftFields;
  const videoType = fields.videoType.source === "ai_inferred" && fields.videoType.confidence === "guess"
    ? scopedVideoTypeField(fields.videoType, videoTypeNames)
    : fields.videoType;
  const briefFields = videoType === fields.videoType ? fields : { ...fields, videoType };
  const [searchFieldFocus, setSearchFieldFocus] = useState<BriefFieldId | null>(null);
  const revealSearchField = (fieldId: BriefFieldId, fromSummary = false) => {
    const step = Object.entries(briefStepFields).find(([, fieldIds]) => fieldIds?.includes(fieldId))?.[0] as BriefStepId | undefined;
    if (!step) return;
    setBriefMode("steps");
    if (fromSummary) editStepFromSummary(step);
    else selectStep(step);
    setSearchFieldFocus(fieldId);
  };
  useEffect(() => {
    if (!searchFieldFocus || briefMode !== "steps") return;
    const target = document.querySelector<HTMLElement>(`[data-search-brief-field="${searchFieldFocus}"]`);
    if (!target) return;
    target.scrollIntoView({ block: "center" });
    target.classList.add("search-match-target");
    const timer = window.setTimeout(() => { target.classList.remove("search-match-target"); setSearchFieldFocus(null); }, 3000);
    return () => { window.clearTimeout(timer); target.classList.remove("search-match-target"); };
  }, [searchFieldFocus, activeStepId, briefMode]);

  const searchedField = searchParams.get("searchField");
  useEffect(() => {
    if (searchedField && searchedField in briefFields) revealSearchField(searchedField as BriefFieldId);
    // Search navigation reveals content; it does not edit or save answers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchedField, project.id]);
  useSearchSource({ label: "This Brief", replaceSource: `brief:${project.id}`, entries: Object.values(briefFields)
    .filter((field) => briefVisible && field.value.trim() && !briefConfiguration?.excludedFieldIds.includes(field.id))
    .map((field) => ({ id: `brief:${project.id}:${field.id}`, source: `brief:${project.id}`, kind: "Briefs" as const,
      title: field.label, text: field.value, meta: `${project.clientName} · ${project.name}`, projectId: project.id,
      href: `/projects/${project.id}/stages/brief?searchField=${field.id}`, onSelect: () => revealSearchField(field.id) })) });
  const timingRequestedDate = briefDeliveryDate(briefFields);
  const deliveryAgreement = getDeliveryAgreement(project);
  const finalDeadline = deliveryAgreement.agreedDate ?? undefined;
  const pendingDeliveryProposal = project.status === "Completed" || project.status === "Archived" || completionRecords[project.id]
    ? null : getPendingDeliveryProposal(deliveryAgreement);
  const versionAgreements = Object.fromEntries(parseDeliverables(briefFields.deliverables.value)
    .filter((row) => !row.isMain)
    .map((row) => {
      const agreement = getVersionDeliveryAgreement(project, row.id, row.name, row.deadline);
      return [row.id, project.status === "Completed" || project.status === "Archived" || completionRecords[project.id]
        ? { ...agreement, proposals: agreement.proposals.filter((proposal) => proposal.status !== "pending") } : agreement];
    })) as Record<string, ProjectDeliveryAgreement>;
  const studioBriefConfiguration = state.studioBriefTemplates.find((template) => template.workspaceId === state.session.activeWorkspaceId)?.configuration;
  const showDeliveryDates = selectedRole !== "Customer" || showClientDeliveryDates(studioBriefConfiguration ?? briefConfiguration);
  const deadlineReadOnly = project.status === "Completed" || project.status === "Archived" || Boolean(completionRecords[project.id]) || !canActOnProject(viewer, project, state, "approve");
  const changeFinalDeadline = (date: string) => {
    if (deadlineReadOnly || !showDeliveryDates) return;
    if (finalDeadline) {
      if (date && date !== deliveryDateParts(finalDeadline).date) openDeadline(project.id, { date });
    } else {
      const { deliverables, deadline, platform } = briefFieldsRef.current;
      const rows = parseDeliverables(deliverables.value, deadline.value, platform.value);
      updateBriefField("deliverables", serialiseDeliverables(rows.map((row) => row.isMain ? { ...row, deadline: date, usesProjectDeadline: false } : row)));
    }
  };
  function changeVersionDeadline(rowId: string, date: string) {
    const row = parseDeliverables(briefFieldsRef.current.deliverables.value).find((entry) => entry.id === rowId && !entry.isMain);
    if (!row || deadlineReadOnly || !showDeliveryDates) return;
    if (!date) { updateVersionAgreedDate(rowId, "", false); return; }
    const agreement = getVersionDeliveryAgreement(project, row.id, row.name, row.deadline);
    if (date === deliveryDateParts(agreement.agreedDate ?? "").date) {
      openDeadline(project.id, { version: { id: row.id, name: row.name, date: row.deadline,
        onAgreedDateChange: (next) => updateVersionAgreedDate(row.id, next) } });
      return;
    }
    openDeadline(project.id, { date, version: { id: row.id, name: row.name, date: row.deadline,
      onAgreedDateChange: (next) => updateVersionAgreedDate(row.id, next) } });
  }
  function updateVersionAgreedDate(rowId: string, date: string, agreed = true) {
    const rows = parseDeliverables(briefFieldsRef.current.deliverables.value);
    if (!rows.some((row) => row.id === rowId && !row.isMain)) return;
    updateBriefField("deliverables", serialiseDeliverables(rows.map((row) => row.id === rowId
      ? { ...row, deadline: date, usesProjectDeadline: false } : row)), agreed);
  }
  const openedVersionDeadlineRef = useRef<string | null>(null);
  const requestedVersionDeadline = searchParams.get("versionDeadline");
  useEffect(() => {
    if (!requestedVersionDeadline) { openedVersionDeadlineRef.current = null; return; }
    const requestKey = `${project.id}:${requestedVersionDeadline}`;
    if (!hasHydrated || openedVersionDeadlineRef.current === requestKey) return;
    const row = parseDeliverables(briefFields.deliverables.value).find((entry) => entry.id === requestedVersionDeadline && !entry.isMain);
    if (!row) return;
    openedVersionDeadlineRef.current = requestKey;
    setBriefMode("steps"); setActiveStepId("summary");
    openDeadline(project.id, { version: { id: row.id, name: row.name, date: row.deadline,
      onAgreedDateChange: (next) => updateVersionAgreedDate(row.id, next) } });
  // The URL identifies one request. Subsequent Brief edits should not reopen its dialog.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedVersionDeadline, project.id, hasHydrated, briefFields.deliverables.value]);
  const timingSuggestion = finalDeadline || !showDeliveryDates ? undefined
    : <BriefTimingSuggestion projectId={project.id} requestedDate={timingRequestedDate} />;
  const briefFieldsRef = useRef(briefFields);
  useEffect(() => { briefFieldsRef.current = briefFields; }, [briefFields]);
  const [logline, setLogline] = useBriefAiState(project.id, "logline", { text: "", status: "not_generated" });
  const [chatMessages, setChatMessages] = useBriefAiState(project.id, "messages", []);
  const [hasStartedClarifying, setHasStartedClarifying] = useBriefAiState(project.id, "started", false);
  const [clarifyingAnswerCount, setClarifyingAnswerCount] = useBriefAiState(project.id, "answerCount", 0);
  const [briefProgress, setBriefProgress] = useBriefAiState(project.id, "progress", null);
  const isDraftingBrief = Boolean(briefProgress);
  const [hasDraftedBrief, setHasDraftedBrief] = useBriefAiState(project.id, "drafted", false);
  const [sourcePrompt, setSourcePrompt] = useBriefAiState(project.id, "sourcePrompt", "");
  const [history, setHistory] = useState<BriefHistory>(emptyBriefHistory);
  const inputInProgress = useRef<EventTarget | null>(null);
  const lastTextInput = useRef<EventTarget | null>(null);
  const [briefAudit, setBriefAudit] = useState<BriefActionAuditEntry[]>([]);
  const [approvalRemovalToast, setApprovalRemovalToast] = useState<{ scope: string } | null>(null);
  const [briefShareAccess, setBriefShareAccess] = useState<ShareAccess>("viewOnly");
  const [isApprovalConfirmationOpen, setIsApprovalConfirmationOpen] = useState(false);
  const [isApprovalCelebrationVisible, setIsApprovalCelebrationVisible] = useState(false);
  const approvalNavigationTimeoutRef = useRef<number | null>(null);
  const configuredSteps = getConfiguredBriefSteps(briefConfiguration, initialFields ?? initialBriefFields);
  const activeStepIndex = configuredSteps.findIndex((step) => step.id === activeStepId);
  const activeStep = configuredSteps[activeStepIndex] ?? configuredSteps[0];
  const isGuidedDraftReview = connectedDraft && hasDraftedBrief && briefMode === "steps";
  const excludedFields = briefConfiguration?.excludedFieldIds ?? [];
  const canRequestDueDate = showDeliveryDates && !deadlineReadOnly && !excludedFields.includes("deadline");
  const needsDueDate = canRequestDueDate && !finalDeadline && !parseBriefDateValue(timingRequestedDate);
  const activeQuestions = isGuidedDraftReview ? getBriefFieldsToReview(activeStepId, briefFields, excludedFields, needsDueDate) : [];
  const nextBriefStep = isGuidedDraftReview
    ? configuredSteps.slice(activeStepIndex + 1).find(step => step.id === "summary"
      || getBriefFieldsToReview(step.id, briefFields, excludedFields, needsDueDate).length > 0)
    : configuredSteps[activeStepIndex + 1];
  const intro = isGuidedDraftReview ? briefGuidedExperienceIntros[activeStepId] : briefSectionIntros[activeStepId];
  const activeStepIntro: BriefSectionIntroModel = {
    ...intro,
    title: activeStepId === "contentProduction" ? "Footage and voiceover" : intro.title,
    step: Math.max(activeStepIndex, 0) + 1,
    totalSteps: configuredSteps.length,
  };
  const nextStage = projectFlow.stages[projectFlow.stages.indexOf("brief") + 1] ?? "masters";
  const nextStageLabel = nextStage === "edit" && projectFlow.postProductionTerm === "animation"
    ? "Animation"
    : productionFlowStages[nextStage].label;
  const isSummaryStep = briefMode === "steps" && activeStepId === "summary";
  const summaryQuestions = getBriefReviewQuestions(briefFields, configuredSteps, excludedFields, needsDueDate);
  const summaryMissingCount = summaryQuestions.length;
  const hasBriefContent = Object.values(briefFields).some((field) => field.value.trim());
  const canSendBrief = canActOnProject(viewer, project, state, "send", "brief");
  const canApproveBrief = canActOnProject(viewer, project, state, "approve", "brief");
  const approvalDisabledReason = selectedRole === "Studio Freelancer"
    ? "Only Studio Staff and Clients can approve this Brief"
    : !canApproveBrief ? "You don't have access to approve this Brief"
    : !hasBriefContent ? "Add Brief details before approving" : undefined;
  useEffect(() => {
    if (!clientHasBriefToApprove) return;
    setBriefMode("steps");
    setActiveStepId("summary");
  }, [clientHasBriefToApprove]);
  useEffect(() => {
    if (hasHydrated && isBriefApproved && !hasBriefContent) {
      setProjectStageStatus(project.id, "brief", { state: "in_progress", daysAgo: 0 });
    }
  }, [hasHydrated, hasBriefContent, isBriefApproved, project.id, setProjectStageStatus]);
  useEffect(() => {
    if (!approvalRemovalToast) return;
    const timeout = window.setTimeout(() => setApprovalRemovalToast(null), 4000);
    return () => window.clearTimeout(timeout);
  }, [approvalRemovalToast]);

  const lastBriefAudit = briefAudit.at(-1);
  const latestInlineReview = lastBriefAudit?.action === "sent" || lastBriefAudit?.action === "reminded" || lastBriefAudit?.action === "updated"
    ? lastBriefAudit : undefined;
  const reviewCompany = selectedRole === "Customer" || selectedRole === "Studio Freelancer" ? studioName : project.clientName;
  const latestReviewRequest = [...briefAudit].reverse().find((entry): entry is BriefReviewAuditEntry => entry.action === "sent" && entry.company === reviewCompany);
  const pendingReviewRequest = !isBriefApproved && briefStageStatus.assignedTo === reviewCompany ? latestReviewRequest : undefined;
  const reviewFollowUps = pendingReviewRequest
    ? briefAudit.filter((entry): entry is BriefReviewAuditEntry => (entry.action === "reminded" || entry.action === "updated") && entry.requestId === pendingReviewRequest.id)
    : [];
  const lastReviewContact = reviewFollowUps.at(-1) ?? pendingReviewRequest;
  const lastBriefSent = [...reviewFollowUps].reverse().find((entry) => entry.action === "updated") ?? pendingReviewRequest;
  const briefHasChangedSinceSend = Boolean(lastBriefSent?.fingerprint && lastBriefSent.fingerprint !== getBriefReviewFingerprint(briefFields, logline.text));

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(auditStorageKey);
      const parsed: unknown = stored ? JSON.parse(stored) : [];
      setBriefAudit(Array.isArray(parsed) ? parsed.filter(isBriefActionAuditEntry).map((entry) => entry.action === "sent" && !entry.fingerprint
        ? { ...entry, fingerprint: getBriefReviewFingerprint(briefFieldsRef.current, logline.text) }
        : entry) : []);
    } catch {
      setBriefAudit([]);
    }
  }, [auditStorageKey]);

  useEffect(() => () => {
    if (approvalNavigationTimeoutRef.current !== null) {
      window.clearTimeout(approvalNavigationTimeoutRef.current);
    }
  }, []);

  function commitBriefFields(update: BriefFields | ((current: BriefFields) => BriefFields),
    options: { newBaseline?: boolean } = {}) {
    let nextFields = typeof update === "function" ? update(briefFieldsRef.current) : update;
    const previousFields = briefFieldsRef.current;
    pendingAiDraft.current = null;
    const requestedDate = briefDeliveryDate(nextFields);
    const previousDate = briefDeliveryDate(previousFields);
    if (finalDeadline && requestedDate !== previousDate) {
      if (!deadlineReadOnly && showDeliveryDates) openDeadline(project.id, { date: requestedDate || undefined, view: "calendar" });
      nextFields = { ...nextFields, deadline: previousFields.deadline, deliverables: {
        ...nextFields.deliverables,
        value: serialiseDeliverables(parseDeliverables(nextFields.deliverables.value, nextFields.deadline.value, nextFields.platform.value).map((row) => row.isMain
          ? { ...row, deadline: previousDate } : row)),
      } };
    }
    const ids = (Object.keys(nextFields) as BriefFieldId[]).filter(id => !sameBriefAnswer(previousFields[id], nextFields[id]));

    if (options.newBaseline) {
      setHistory(emptyBriefHistory);
      lastTextInput.current = null;
    } else if (ids.length) {
      const edit: BriefEdit = { step: activeStepId, ids, before: previousFields, after: nextFields };
      const input = inputInProgress.current;
      const continuedTyping = input !== null && input === lastTextInput.current;
      lastTextInput.current = input;
      setHistory(current => {
        const last = current.undo.at(-1);
        if (continuedTyping && last && ids.length === 1 && last.ids.length === 1 && ids[0] === last.ids[0]) {
          const id = ids[0];
          const undo = current.undo.slice(0, -1);
          if (!sameBriefAnswer(last.before[id], edit.after[id])) {
            undo.push({ ...edit, before: last.before });
          }
          return { undo, redo: [] };
        }
        return { undo: [...current.undo.slice(-99), edit], redo: [] };
      });
    }
    saveBriefAnswers(nextFields);
  }

  function saveBriefAnswers(nextFields: BriefFields) {
    if (isBriefApproved && Object.values(nextFields).some(field => field.value !== briefFieldsRef.current[field.id].value)) {
      unapproveBrief();
    }
    briefFieldsRef.current = nextFields;
    if (onFieldsChange) onFieldsChange(cloneBriefFields(nextFields));
    else setBriefFields(nextFields);
  }

  function moveBriefHistory(direction: "undo" | "redo") {
    const edit = history[direction].at(-1);
    if (!edit) return;
    const undo = direction === "undo";
    const expected = undo ? edit.after : edit.before;
    const restored = undo ? edit.before : edit.after;
    const next = { ...briefFieldsRef.current };
    // Only restore answers this action changed. An independently updated answer wins.
    if (edit.ids.some(id => !sameBriefAnswer(next[id], expected[id]))) {
      setHistory(emptyBriefHistory);
      return;
    }
    for (const id of edit.ids) next[id] = { ...next[id], value: restored[id].value,
      source: restored[id].source, confidence: restored[id].confidence };
    if (finalDeadline && briefDeliveryDate(next) !== briefDeliveryDate(briefFieldsRef.current)) {
      setHistory(emptyBriefHistory);
      return;
    }
    lastTextInput.current = null;
    pendingAiDraft.current = null;
    saveBriefAnswers(next);
    setHistory(undo
      ? { undo: history.undo.slice(0, -1), redo: [...history.redo, edit] }
      : { undo: [...history.undo, edit], redo: history.redo.slice(0, -1) });
    if (edit.ids.some(id => expected[id].value !== restored[id].value)) markLoglineOutOfSync();
    if (edit.step !== activeStepId) selectStep(edit.step);
  }

  useEffect(() => {
    if (briefMode !== "steps" || !briefVisible) return;
    function onShortcut(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey)) return;
      const target = event.target;
      if (!(target instanceof HTMLElement) || (target !== document.body && !target.closest(".brief-shell"))) return;
      if (target.isContentEditable || target.closest("dialog, [role=dialog], [role=menu]")) return;
      // Search, unsubmitted reference links and other transient inputs keep native text undo.
      if (target.matches("input, textarea") && (!target.closest("[data-search-brief-field]") ||
        target.closest(".brief-reference-link-entry") || target.matches("input[type=search]"))) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      const direction = key === "y" || event.shiftKey ? "redo" : "undo";
      if (!history[direction].length) return;
      event.preventDefault();
      moveBriefHistory(direction);
    }
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  });

  function appendChatMessages(nextMessages: ChatMessage[]) {
    setChatMessages((currentMessages) => [...currentMessages, ...nextMessages]);
  }

  function appendAiMessage(
    body: string,
    meta: Partial<ChatMessage> = {},
  ) {
    appendChatMessages([createChatMessage("ai", body, meta)]);
  }

  function submitBriefPrompt({ attachments, prompt }: BriefAiSubmit, source: BriefMode) {
    const trimmedPrompt = prompt.trim();
    const promptContext = `${trimmedPrompt} ${describeAttachmentsForPrompt(attachments)}`.trim();

    if (!promptContext) {
      return;
    }

    const clientMessage = createChatMessage("client", trimmedPrompt || "Attached sources for the brief.", {
      authorLabel: "You",
      attachments: [...attachments],
    });

    if (!hasStartedClarifying) {
      setHasStartedClarifying(true);
      setSourcePrompt(promptContext);
      setClarifyingAnswerCount(0);
      appendChatMessages([
        clientMessage,
        createChatMessage("ai", `Nice - a few quick questions before I draft this.\n\n${briefClarifyingQuestions[0]}`, {
          questionIndex: 1,
          questionTotal: briefClarifyingQuestions.length,
          tone: "question",
        }),
      ]);
      return;
    }

    const nextSourcePrompt = `${sourcePrompt} ${promptContext}`.trim();
    const answeredQuestionCount = clarifyingAnswerCount + 1;

    setSourcePrompt(nextSourcePrompt);
    setClarifyingAnswerCount(answeredQuestionCount);

    const nextQuestionIndex = answeredQuestionCount;

    if (nextQuestionIndex < briefClarifyingQuestions.length) {
      appendChatMessages([
        clientMessage,
        createChatMessage("ai", briefClarifyingQuestions[nextQuestionIndex], {
          questionIndex: nextQuestionIndex + 1,
          questionTotal: briefClarifyingQuestions.length,
          tone: "question",
        }),
      ]);
      return;
    }

    if (!hasDraftedBrief && source === "landing") {
      appendChatMessages([
        clientMessage,
        createChatMessage("ai", briefDraftReadyMessage, { tone: "draft-ready" }),
      ]);
      return;
    }

    appendChatMessages([clientMessage]);
    appendAiMessage("Noted. I have added that context to the working brief.");
  }

  function rememberReferenceFile(id: string, file: File) {
    pendingAiDraft.current = null;
    draftReferenceFile.current = { id, file };
  }

  function submitLandingPrompt(submission: BriefAiSubmit) {
    if (connectedDraft && !submission.attachments.length && isProjectProgressQuestion(submission.prompt)) {
      const current = model.projects.find(item => item.id === project.id);
      if (!current) return;
      const isClient = selectedRole === "Customer";
      const insights = getAskInsights([current], isClient, model.priorities);
      const response = getAskProjectResponse(submission.prompt, [current], insights, isClient);
      const reply = [response.body, ...(response.categoryRows ?? []).map(row => row.body)].join("\n\n");
      appendChatMessages([
        createChatMessage("client", submission.prompt, { scope: "project", authorLabel: "You" }),
        createChatMessage("ai", reply, { scope: "project", sources: response.links }),
      ]);
      return;
    }
    if (connectedDraft) draftLandingBrief(submission, true);
    else submitBriefPrompt(submission, "landing");
  }

  function draftLandingBrief(submission?: BriefAiSubmit, askQuestions = false) {
    if (hasDraftedBrief || isDraftingBrief) return;
    if (!submission && pendingAiDraft.current) {
      useAiDraft(pendingAiDraft.current, chatMessages);
      return;
    }
    pendingAiDraft.current = null;
    const prompt = submission?.prompt.trim() ?? "";
    const attachments = submission?.attachments ?? [];
    const pendingContext = `${prompt} ${describeAttachmentsForPrompt(attachments)}`.trim();
    const draftPrompt = `${sourcePrompt} ${pendingContext}`.trim();
    if (!draftPrompt && !connectedDraft) return;

    const clientMessage = pendingContext ? createChatMessage("client", prompt || "Attached sources for the brief.", {
      authorLabel: "You",
      attachments: [...attachments],
    }) : undefined;
    if (pendingContext) {
      setHasStartedClarifying(true);
      setSourcePrompt(draftPrompt);
    }
    if (connectedDraft && requestAiDraft) {
      const messages = [...chatMessages, ...(clientMessage ? [clientMessage] : [])];
      const notes = messages.flatMap(message => {
        if (message.scope === "project") return [];
        if (message.role === "client" && message.body !== briefSourceNote) return [`User: ${message.body.trim()}`];
        if (message.tone === "question" && message.questionIndex === undefined) {
          return [`Question from Brisk: ${message.pendingQuestions?.[0]?.question ?? message.body}`];
        }
        return [];
      }).filter(Boolean).join("\n");
      const sourceLinks = [...new Set(messages.flatMap(message => message.role !== "client" || message.scope === "project"
        ? [] : (message.attachments ?? []).filter(attachment => attachment.kind === "link").map(attachment => attachment.source)))]
        .filter(validBriefSourceLink).slice(-briefSourceLinkLimit);
      const lastReply = chatMessages.filter(message => message.role === "ai" && !message.scope &&
        (message.tone === "question" || message.tone === "draft-ready")).at(-1);
      const pendingQuestions = lastReply?.pendingQuestions?.filter(({ field }) => !briefConfiguration?.excludedFieldIds.some(id => id === field));
      const currentBrief = briefDraftContext(briefFieldsRef.current, briefConfiguration?.excludedFieldIds);
      const refs = briefConfiguration?.excludedFieldIds.includes("referenceVideos") ? [] : [
        ...parseReferenceVideos(briefFieldsRef.current.referenceVideos.value),
        ...getReferenceVideoAttachments(messages),
      ];
      if (clientMessage) appendChatMessages([clientMessage]);
      const reference = draftReferenceFile.current;
      const selectedReference = reference && refs.some(video => video.id === reference.id) ? reference : null;
      setBriefProgress(selectedReference && !selectedReference.image ? "preparing-reference" : askQuestions ? "reviewing" : "drafting");
      void (async () => {
        const image = selectedReference
          ? await (selectedReference.image ??= captureVideoContactSheet(selectedReference.file)) : undefined;
        const referenceImage = image && image.length <= briefReferenceImageLimit ? image : undefined;
        if (!notes && !referenceImage && !sourceLinks.length && !Object.keys(currentBrief).length) {
          appendAiMessage("Add a short description to draft the Brief, or upload your reference clip.");
          return;
        }
        setBriefProgress(askQuestions ? (referenceImage ? "reviewing-reference" : "reviewing") : "drafting");
        const result = await requestAiDraft({
          notes, clarify: true, sourceLinks: sourceLinks.length ? sourceLinks : undefined, currentBrief, pendingQuestions, referenceImage, videoTypeOptions: videoTypeNames,
          projectName: project.name.slice(0, 240),
          studioGuidance: playbook.customInstructions, referenceNotes,
        });
        const unreadableSites = [...new Set(result.unreadableLinks?.map(link => new URL(link).hostname.replace(/^www\./, "")))];
        const sourceWarning = unreadableSites.length
          ? `I couldn’t get the text from ${unreadableSites.join(", ")}. You can paste the part you want me to use.`
          : undefined;
        const questions = result.followUps.filter(({ field }) => !briefConfiguration?.excludedFieldIds.some(id => id === field));
        pendingAiDraft.current = result.data && !questions.length ? result : null;
        if (askQuestions || !result.data || questions.length) {
          const reply = questions[0]?.question ?? (result.data ? briefDraftReadyMessage : "Add a little more about what you’d like the video to cover.");
          appendAiMessage([sourceWarning, result.acknowledgement, reply].filter(Boolean).join(" "), {
            tone: questions.length || !result.data ? "question" : "draft-ready",
            pendingQuestions: questions,
            sources: result.sources,
          });
          return;
        }
        if (sourceWarning || result.sources?.length) {
          appendAiMessage(sourceWarning ?? "I used these pages to draft your Brief.", { sources: result.sources });
        }
        useAiDraft(result, messages);
      })().catch((error: unknown) => {
        appendAiMessage(error instanceof Error ? error.message : "Brisk couldn’t draft these notes.");
      }).finally(() => setBriefProgress(null));
    } else {
      draftBriefFromPrompt(draftPrompt, "landing", clientMessage);
    }
  }

  function rewindLandingConversation(messageId: string) {
    pendingAiDraft.current = null;
    const rewindIndex = chatMessages.findIndex((message) => message.id === messageId);
    if (rewindIndex < 0) return;
    const remainingMessages = chatMessages.slice(0, rewindIndex);
    const remainingClientMessages = remainingMessages.filter((message) => message.role === "client" && message.scope !== "project");
    setChatMessages(remainingMessages);
    setHasStartedClarifying(remainingClientMessages.length > 0);
    setClarifyingAnswerCount(Math.max(0, remainingClientMessages.length - 1));
    setHasDraftedBrief(false);
    setSourcePrompt(remainingClientMessages.map((message) => `${message.body} ${describeAttachmentsForPrompt(message.attachments ?? [])}`.trim()).join(" "));
  }

  function applyBriefDraft(draft: BriefDraft) {
    if (isBriefApproved && sentenceCase(draft.logline) !== logline.text
      && !Object.keys(draft.fields).some((key) => {
        const fieldId = key as BriefFieldId;
        return draft.fields[fieldId].value !== briefFieldsRef.current[fieldId].value;
      })) unapproveBrief();
    commitBriefFields(cloneBriefFields(draft.fields), { newBaseline: true });
    setLogline({
      text: sentenceCase(draft.logline),
      status: "synced",
      lastRegeneratedAt: "Just now",
    });
  }

  function draftBriefFromPrompt(prompt: string, source: BriefMode, clientMessage?: ChatMessage) {
    if (isDraftingBrief) return;
    setBriefProgress("drafting");
    setHasDraftedBrief(true);
    const draftMessages = [...chatMessages, ...(clientMessage ? [clientMessage] : [])].filter((message) => message.scope !== "project");
    const draftAudience = getClarifyingAudienceAnswer(draftMessages);
    const draftDescriptionNotes = getClarifyingDescriptionNotes(draftMessages);
    const draftReferenceVideos = getReferenceVideoAttachments(draftMessages);
    appendChatMessages([
      ...(clientMessage ? [clientMessage] : []),
      createChatMessage("ai", "Great, drafting your brief now...", { tone: "drafting" }),
    ]);

    window.setTimeout(() => {
      const draft = getDraftForPrompt(prompt, draftAudience, draftDescriptionNotes, draftReferenceVideos);
      draft.fields.videoType = scopedVideoTypeField(draft.fields.videoType, videoTypeNames);
      applyBriefDraft(draft);
      enterStepFlow();
      setBriefProgress(null);
    }, 1200);
  }

  function updateBriefField(fieldId: BriefFieldId, nextValue: string, newBaseline = false) {
    const value = fieldId === "description" ? limitWords(nextValue, maxBriefWords) : nextValue;
    const hasCompleteValue = fieldId === "liveFootage"
      ? isLiveFootageValueComplete(value)
      : Boolean(value.trim());

    commitBriefFields((currentFields) => ({
      ...currentFields,
      [fieldId]: {
        ...currentFields[fieldId],
        value,
        confidence: hasCompleteValue ? "confident" : "missing",
        source: hasCompleteValue ? "manual_edit" : "missing",
      },
    }), { newBaseline });
    markLoglineOutOfSync();
  }

  function confirmBriefField(fieldId: BriefFieldId) {
    updateBriefField(fieldId, briefFieldsRef.current[fieldId].value);
    if (editingFromSummary || !isGuidedDraftReview || !nextBriefStep || !activeQuestions.includes(fieldId)) return;
    const updatedFields = briefFieldsRef.current;
    const dueDateMissing = canRequestDueDate && !finalDeadline && !parseBriefDateValue(briefDeliveryDate(updatedFields));
    if (getBriefFieldsToReview(activeStepId, updatedFields, excludedFields, dueDateMissing).length === 0) {
      selectStep(nextBriefStep.id);
    }
  }

  function regenerateBriefField(fieldId: BriefFieldId) {
    const draft = getDraftForPrompt(
      sourcePrompt || "Client supplied brief details.",
      getClarifyingAudienceAnswer(chatMessages),
      getClarifyingDescriptionNotes(chatMessages),
      getReferenceVideoAttachments(chatMessages),
    );
    const regenerated = createRegeneratedField(fieldId, briefFields[fieldId], draft.fields[fieldId] ?? fallbackBriefDraft.fields[fieldId]);
    const regeneratedField = fieldId === "videoType" ? scopedVideoTypeField(regenerated, videoTypeNames) : regenerated;

    commitBriefFields((currentFields) => ({
      ...currentFields,
      [fieldId]: {
        ...currentFields[fieldId],
        value: regeneratedField.value,
        confidence: regeneratedField.confidence,
        source: regeneratedField.source,
      },
    }));
    markLoglineOutOfSync();
  }

  function regenerateLogline() {
    if (isBriefApproved && sentenceCase(createLoglineFromFields(briefFields)) !== logline.text) unapproveBrief();
    setLogline({
      text: sentenceCase(createLoglineFromFields(briefFields)),
      status: "synced",
      lastRegeneratedAt: "Just now",
    });
  }

  function updateLogline(nextText: string) {
    if (isBriefApproved && nextText !== logline.text) unapproveBrief();
    setLogline((currentLogline) => ({
      ...currentLogline,
      text: nextText,
      status: nextText.trim() ? "synced" : "not_generated",
    }));
  }

  function markLoglineOutOfSync() {
    setLogline((currentLogline) =>
      currentLogline.status === "synced"
        ? {
            ...currentLogline,
            status: "out_of_sync",
          }
        : currentLogline,
    );
  }

  function recordBriefAudit(entry: BriefActionAuditEntry) {
    setBriefAudit((currentEntries) => {
      const nextEntries = [...currentEntries, entry];
      try {
        window.localStorage.setItem(auditStorageKey, JSON.stringify(nextEntries));
        window.setTimeout(() => window.dispatchEvent(new Event("brisk:brief-activity-updated")), 0);
      } catch {
        // The visible Brief controls still work when prototype audit storage is unavailable.
      }
      return nextEntries;
    });
  }

  function sendBrief(destination: SubmitDestination, message: string, notifiedPeople: readonly string[]) {
    if (!hasBriefContent || !canSendBrief) return;
    const sendsToStudio = destination === "studio";
    const company = sendsToStudio ? studioName : project.clientName;
    const recipients = [...notifiedPeople];
    const occurredAt = new Date().toISOString();

    if (sendsToStudio) submitBriefTiming(project.id, timingRequestedDate, occurredAt);

    setProjectStageStatus(project.id, "brief", {
      state: "waiting",
      daysAgo: 0,
      assignedTo: company,
    });
    recordBriefAudit({
      id: `brief-send-${project.id}-${Date.now()}`,
      action: "sent",
      actor: briefActorName,
      company,
      recipients,
      occurredAt,
      fingerprint: getBriefReviewFingerprint(briefFieldsRef.current, logline.text),
      message,
    });
    if (recipients.length > 0) publishStageReviewFollowUp({
      projectId: project.id,
      projectName: project.name,
      stage: "brief",
      targetLabel: "Brief",
      actorName: briefActorName,
      recipientRole: sendsToStudio ? "Studio Staff" : "Customer",
      reviewers: recipients,
      href: `/projects/${project.id}/stages/brief`,
      message,
      kind: "request",
      occurredAt,
    });
  }

  function checkBriefClientAccess(destination: SubmitDestination, message: string) {
    if (!hasBriefContent || !canSendBrief) return false;
    if (destination !== "customer") return true;

    const hasClientProjectAccess = Boolean(projectClient && projectState?.clientMemberIds.some((contactId) => {
      const contact = projectClient.contacts.find((candidate) => candidate.id === contactId);
      return contact && contact.portalAccess !== "Paused" && state.invitations.some((invitation) =>
        invitation.workspaceId === state.session.activeWorkspaceId
        && invitation.clientId === project.clientId
        && invitation.userId === contactId
        && invitation.projectIds.includes(project.id)
        && invitation.status !== "Expired");
    }));

    if (hasClientProjectAccess) return true;

    const contactToInvite = projectClient?.contacts.find((contact) => contact.id === projectClient.primaryContactId && contact.portalAccess !== "Paused")
      ?? projectClient?.contacts.find((contact) => contact.portalAccess !== "Paused");
    openInvitePerson({
      role: "Customer",
      clientId: project.clientId,
      projectId: project.id,
      purpose: "brief-send",
      briefMessage: message,
      ...(contactToInvite ? { name: contactToInvite.name, email: contactToInvite.email } : {}),
    }, (person, submission) => {
      sendBrief("customer", submission.briefMessage ?? message, [person.name]);
    });
    return false;
  }

  function followUpBriefReview(action: "reminded" | "updated", message: string) {
    if (!canSendBrief || !pendingReviewRequest || !lastReviewContact || !lastBriefSent) return;
    const changed = lastBriefSent.fingerprint && lastBriefSent.fingerprint !== getBriefReviewFingerprint(briefFieldsRef.current, logline.text);
    if (action === "reminded" && changed) return;
    if (action === "updated" && !changed) return;

    const occurredAt = new Date().toISOString();
    recordBriefAudit({
      id: `brief-${action}-${project.id}-${Date.now()}`,
      action,
      actor: briefActorName,
      company: pendingReviewRequest.company,
      recipients: pendingReviewRequest.recipients,
      occurredAt,
      requestId: pendingReviewRequest.id,
      fingerprint: action === "updated" ? getBriefReviewFingerprint(briefFieldsRef.current, logline.text) : undefined,
      message: message.trim() || undefined,
    });
    publishStageReviewFollowUp({
      projectId: project.id,
      projectName: project.name,
      stage: "brief",
      targetLabel: "Brief",
      actorName: briefActorName,
      recipientRole: pendingReviewRequest.company === studioName ? "Studio Staff" : "Customer",
      reviewers: pendingReviewRequest.recipients,
      href: `/projects/${project.id}/stages/brief`,
      message: message.trim(),
      kind: action === "updated" ? "updated" : "reminder",
      occurredAt,
    });
  }

  function requestApproveBrief() {
    if (!canApproveBrief || isBriefApproved || !hasBriefContent) return;
    if (summaryMissingCount > 0) {
      setIsApprovalConfirmationOpen(true);
      return;
    }
    approveBrief();
  }

  function approveBrief() {
    if (!canApproveBrief || isBriefApproved || !hasBriefContent) return;
    const now = new Date();
    submitBriefTiming(project.id, timingRequestedDate, now.toISOString());
    const approvedAt = formatBriefApprovalDate(now);
    setProjectStageStatus(project.id, "brief", {
      state: "done",
      daysAgo: 0,
      approvedAt,
      approvedBy: briefActorName,
    });
    recordBriefAudit({
      id: `brief-approval-${project.id}-${now.getTime()}`,
      action: "approved",
      actor: briefActorName,
      occurredAt: now.toISOString(),
    });
    if (selectedRole === "Customer") {
      const studioReviewers = state.users
        .filter((user) => user.workspaceId === state.session.activeWorkspaceId && user.role === "Studio Staff")
        .map((user) => user.name);
      if (studioReviewers.length) publishStageReviewFollowUp({
        projectId: project.id,
        projectName: project.name,
        stage: "brief",
        targetLabel: "Brief",
        actorName: briefActorName,
        recipientRole: "Studio Staff",
        reviewers: studioReviewers,
        href: `/projects/${project.id}/stages/brief`,
        message: `${briefActorName} approved the Brief.`,
        kind: "approved",
        occurredAt: now.toISOString(),
      });
    }
    setIsApprovalConfirmationOpen(false);
    if (approvalDestination) {
      router.push(withBriefApprovalToast(approvalDestination, briefActorName));
      return;
    }
    setIsApprovalCelebrationVisible(true);
    const celebrationDuration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 700 : briefCelebrationDurationMs;
    approvalNavigationTimeoutRef.current = window.setTimeout(goToNextStageAfterApproval, celebrationDuration);
  }

  function goToNextStageAfterApproval() {
    if (approvalNavigationTimeoutRef.current !== null) {
      window.clearTimeout(approvalNavigationTimeoutRef.current);
      approvalNavigationTimeoutRef.current = null;
    }
    setIsApprovalCelebrationVisible(false);
    const nextStageHref = getProjectStageHref(project.id, nextStage);
    router.push(nextStage === "script" ? withBriefApprovalToast(nextStageHref, briefActorName) : nextStageHref);
  }

  function unapproveBrief() {
    if (!canApproveBrief || !isBriefApproved) return;
    const now = new Date();
    setProjectStageStatus(project.id, "brief", {
      state: selectedRole === "Customer" ? "waiting" : "in_progress",
      daysAgo: 0,
    });
    recordBriefAudit({
      id: `brief-unapproval-${project.id}-${now.getTime()}`,
      action: "unapproved",
      actor: viewer?.name ?? briefActorName,
      actorId: viewer?.id,
      occurredAt: now.toISOString(),
    });
    setApprovalRemovalToast({ scope: auditStorageKey });
  }

  function selectStepFromFooter(step: BriefStepId) {
    if (isGuidedDraftReview && activeStepId === "deliverablesTiming" && !excludedFields.includes("deliverables")
      && configuredSteps.findIndex(candidate => candidate.id === step) > activeStepIndex) {
      const fields = briefFieldsRef.current;
      if (!fields.deliverables.value.trim()) {
        const date = finalDeadline ? deliveryDateParts(finalDeadline).date : briefDeliveryDate(fields);
        updateBriefField("deliverables", serialiseDeliverables([createMainDeliverableRow(date, fields.platform.value)]));
      }
    }
    selectStep(step);
  }

  function goToRelativeStep(direction: -1 | 1) {
    const nextStep = direction === 1 ? nextBriefStep : configuredSteps[activeStepIndex - 1];

    if (nextStep) {
      selectStepFromFooter(nextStep.id);
    }
  }

  function enterStepFlow() {
    setBriefMode("steps");
    selectStep(configuredSteps[0].id);
  }

  function resetToLanding() {
    setEditingFromSummary(false);
    setBriefMode("landing");
    if (connectedDraft) {
      pendingAiDraft.current = null;
      setHasDraftedBrief(false);
      return;
    }
    setActiveStepId(configuredSteps[0].id);
    commitBriefFields(cloneBriefFields(initialFields ?? initialBriefFields), { newBaseline: true });
    setLogline({ text: "", status: "not_generated" });
    setChatMessages([]);
    setHasStartedClarifying(false);
    setClarifyingAnswerCount(0);
    setHasDraftedBrief(false);
    setSourcePrompt("");
  }

  function jumpToStepFromLanding(stepId: BriefStepId) {
    if (chatMessages.length === 0) {
      setChatMessages([...initialChatMessages]);
    }

    setBriefMode("steps");
    selectStep(stepId);
  }

  function useAiDraft(result: BriefDraftResult, messages: ChatMessage[]) {
    if (!result.data) return;
    const next = applyBriefDraftSuggestion(result.data, briefFieldsRef.current, briefConfiguration, videoTypeNames, result.deferredFields);
    if (!briefConfiguration?.excludedFieldIds.includes("referenceVideos")) {
      const existing = next.fields.referenceVideos;
      const cards = new Map(parseReferenceVideos(existing.value).map(video => [video.source, video]));
      for (const attachment of getReferenceVideoAttachments(messages)) {
        if (!cards.has(attachment.source) && cards.size < 5) {
          cards.set(attachment.source, {
            id: attachment.id, source: attachment.source, title: attachment.label, duration: "", tags: [],
          });
        }
      }
      const value = serialiseReferenceVideos([...cards.values()]);
      if (value && value !== existing.value) {
        next.fields.referenceVideos = { ...existing, value, confidence: "confident", source: "client_input" };
      }
    }
    applyBriefDraft(next);
    if (selectedRole === "Studio Staff") setDraftBudget(result.budget);
    setHasDraftedBrief(true);
    setBriefMode("steps");
    const dueDateMissing = canRequestDueDate && !finalDeadline && !parseBriefDateValue(briefDeliveryDate(next.fields));
    const firstStep = configuredSteps.find(step => step.id === "summary"
      || getBriefFieldsToReview(step.id, next.fields, excludedFields, dueDateMissing).length > 0);
    selectStep(firstStep?.id ?? "summary");
    setAssistantView("closed");
  }

  function addBriefNotesFromAssistant(submission: BriefAiSubmit) {
    if (!connectedDraft) {
      submitBriefPrompt(submission, briefMode);
      return;
    }
    if (briefMode === "landing") {
      submitLandingPrompt(submission);
      return;
    }
    const prompt = submission.prompt.trim();
    const context = `${prompt} ${describeAttachmentsForPrompt(submission.attachments)}`.trim();
    if (!context) return;
    appendChatMessages([createChatMessage("client", prompt || "Attached sources for the brief.", {
      authorLabel: "You", attachments: submission.attachments,
    })]);
    setSourcePrompt(current => `${current} ${context}`.trim());
    resetToLanding();
    setAssistantView("closed");
  }

  const canUseBriefAssistant = briefVisible
    && (selectedRole !== "Studio Freelancer" || canActOnProject(viewer, project, state, "edit", "brief"));
  useEffect(() => {
    if (!canUseBriefAssistant) return;
    return registerBriefHandler({
      projectId: project.id,
      isConnectedIntake: connectedDraft && briefMode === "landing",
      submit: (prompt, attachments = []) => addBriefNotesFromAssistant({ prompt, attachments }),
      draft: draftLandingBrief,
      reveal: () => {
        if (!isGuidedDraftReview) { setBriefMode("steps"); setActiveStepId("summary"); }
      },
    });
  });
  const consumedHandoffRef = useRef<number | null>(null);
  useEffect(() => {
    if (!canUseBriefAssistant || briefHandoff?.projectId !== project.id || consumedHandoffRef.current === briefHandoff.id) return;
    consumedHandoffRef.current = briefHandoff.id;
    consumeBriefHandoff();
    addBriefNotesFromAssistant({ prompt: briefHandoff.prompt, attachments: [] });
  });
  const briefActionsRow = (
    <ShareActionRow
      context="brief"
      userRole={selectedRole}
      density="compact"
      stageDecisionActions
      showCopyLink={false}
      briefControls
      projectId={project.id}
      projectName={project.name}
      studioName={studioName}
      customerName={project.clientName}
      scopeType="stage"
      shareTitle="Brief"
      shareUrl={`/projects/${project.id}/stages/brief`}
      sendCompanyName={reviewCompany}
      sendMessageEnabled
      isWaitingOnReview={!isBriefApproved && briefStageStatus.state === "waiting" && Boolean(pendingReviewRequest)}
      waitingOnCompany={reviewCompany}
      pendingReviewDetails={pendingReviewRequest && lastReviewContact ? {
        requestedBy: pendingReviewRequest.actor,
        requestedAt: pendingReviewRequest.occurredAt,
        recipients: pendingReviewRequest.recipients,
        lastSentAt: lastReviewContact.occurredAt,
        lastSentKind: lastReviewContact.action === "reminded" ? "reminder" : lastReviewContact.action === "updated" ? "updated" : "request",
        hasChanged: briefHasChangedSinceSend,
        onSendReminder: (message) => followUpBriefReview("reminded", message),
        onSendUpdated: (message) => followUpBriefReview("updated", message),
      } : undefined}
      sendDisabled={!hasBriefContent || !canSendBrief}
      sendDisabledTooltip={!canSendBrief ? "You don't have access to send this Brief" : "Add Brief details before sending"}
      approveLabel="Approve Brief"
      approveDisabled={Boolean(approvalDisabledReason)}
      approveDisabledTooltip={approvalDisabledReason}
      approvedAt={briefStageStatus.approvedAt}
      approvedBy={briefStageStatus.approvedBy ?? briefActorName}
      isApproved={isBriefApproved}
      onSubmit={sendBrief}
      ensureReviewAccess={checkBriefClientAccess}
      onApprove={requestApproveBrief}
      onUnapprove={unapproveBrief}
    />
  );

  if (hasHydrated && !briefVisible && selectedRole === "Customer") return (
    <main className="client-not-found">
      <h1 className="headings-s-bold">This Brief is unavailable</h1>
      <p className="paragraph-s">You need access to this project to view its Brief.</p>
      <Link className="client-secondary-button label-s-semibold" href={`/projects/${project.id}`}>Back to project</Link>
    </main>
  );

  return (
    <main className="brief-shell"
      onBlurCapture={() => { lastTextInput.current = null; }}
      onInputCapture={event => {
        const target = event.target;
        if (!(target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && ["text", "url", "number"].includes(target.type)))) return;
        inputInProgress.current = target;
        queueMicrotask(() => { inputInProgress.current = null; });
      }}
    >
      <div className="brief-main">
        <ProjectStageHeader
          activeStage="brief"
          project={project}
          showProjectShare={false}
          actions={<>
            {briefMode === "steps" && (
              <div role="group" aria-label="Brief edit history" className="brief-history-actions">
                <IconButton aria-label="Undo Brief edit" tooltip="Undo (Ctrl/⌘ Z)" disabled={!history.undo.length}
                  onClick={() => moveBriefHistory("undo")}><DsIcon name="arrow-counter-clockwise" size={16} /></IconButton>
                <IconButton aria-label="Redo Brief edit" tooltip="Redo (Ctrl/⌘ Shift Z)" disabled={!history.redo.length}
                  onClick={() => moveBriefHistory("redo")}><DsIcon name="arrow-clockwise" size={16} /></IconButton>
              </div>
            )}
            <StageShareControl
              context="brief"
              userRole={selectedRole}
              density="compact"
              allowProjectScope
              initialAccess={briefShareAccess}
              onAccessChange={setBriefShareAccess}
              briefVisibility="project-clients"
              initialLinkOpens="stageOnly"
              projectId={project.id}
              projectName={project.name}
              studioName={studioName}
              customerName={project.clientName}
              scopeType="stage"
              shareTitle="Brief"
              shareUrl={`/projects/${project.id}/stages/brief`}
            />
          </>}
        />
        {approvalRemovalToast?.scope === auditStorageKey && !isBriefApproved ? (
          <div className="brief-approval-toast label-s-semibold" role="status">Brief approval removed</div>
        ) : null}
        {latestInlineReview ? <p
          className="brief-action-audit brief-action-audit-inline label-xs"
          role="status"
          title={describeBriefAuditEntry(latestInlineReview)}
          aria-label={describeBriefAuditEntry(latestInlineReview)}
        >{summariseBriefAuditEntry(latestInlineReview)}</p> : null}
        {briefMode === "landing" ? (
          <BriefLandingScreen
            steps={configuredSteps}
            usage={selectedRole === "Studio Staff" ? draftBudget : null}
            backHref={selectedRole === "Customer" ? "/customer-dashboard" : "/active-videos"}
            canDraft={!hasDraftedBrief}
            connectedDraft={connectedDraft}
            onReferenceFile={connectedDraft ? rememberReferenceFile : undefined}
            hasDraftContext={Boolean(sourcePrompt.trim()) || (connectedDraft
              && (Boolean(Object.keys(briefDraftContext(briefFields, briefConfiguration?.excludedFieldIds)).length)
                || parseReferenceVideos(briefFields.referenceVideos.value).some(video => video.id === draftReferenceFile.current?.id)))}
            progress={briefProgress}
            messages={chatMessages}
            onDraft={draftLandingBrief}
            onRewind={rewindLandingConversation}
            onSelectStep={jumpToStepFromLanding}
            onSubmit={submitLandingPrompt}
            assistantName={assistantName}
          />
        ) : (
          <BriefStepShell
            stepRegionRef={stepRegionRef}
            activeStepId={activeStepId}
            activeStepIndex={activeStepIndex}
            steps={configuredSteps}
            footerAction={
              isSummaryStep ? null : (
                <Button size="S" type="button" variant="primary" onClick={() => editingFromSummary ? selectStepFromFooter("summary") : goToRelativeStep(1)}>
                  {editingFromSummary ? "Back to Summary" : <>
                    {nextBriefStep?.id === "summary" ? "Review Brief" : "Next"}<DsIcon name="arrow-right" size={14} />
                  </>}
                </Button>
              )
            }
            footerShare={isSummaryStep ? briefActionsRow : null}
            onBack={!editingFromSummary && activeStepIndex > 0 ? () => goToRelativeStep(-1) : undefined}
            onStartWithAi={resetToLanding}
            onSelectStep={selectStepFromFooter}
          >
            {editingFromSummary && !isSummaryStep && (
              <Button className="brief-summary-return" size="S" variant="ghost" onClick={() => selectStepFromFooter("summary")}>
                <DsIcon name="arrow-left" size={14} />Back to Summary
              </Button>
            )}
            <BriefDraftReviewContext.Provider value={isGuidedDraftReview && !isSummaryStep}>
            <BriefFieldOrderContext.Provider value={briefConfiguration ? getStudioBriefFieldOrder(briefConfiguration, briefFields) : null}>
            {activeStepId === "basics" ? (
              <BriefBasicsSection
                hideDescriptionLabel
                rewrite={connectedDraft && requestDescriptionRewrite ? async (target, instruction, signal) => {
                  const currentBrief = briefDraftContext(briefFieldsRef.current, briefConfiguration?.excludedFieldIds);
                  delete currentBrief.description;
                  const result = await requestDescriptionRewrite({ ...target, instruction, currentBrief,
                    projectName: project.name.slice(0, 240), studioGuidance: playbook.customInstructions }, signal);
                  if (!signal.aborted) setDraftBudget(result.budget);
                  return result.replacement;
                } : undefined}
                intro={activeStepIntro}
                excludedFieldIds={briefConfiguration?.excludedFieldIds}
                fields={briefFields}
                onConfirmField={confirmBriefField}
                onFieldChange={updateBriefField}
                onRegenerateField={regenerateBriefField}
              />
            ) : null}
            {activeStepId === "videoType" ? (
              <BriefVideoTypeSection
                videoTypeOptions={videoTypeOptions}
                intro={activeStepIntro}
                excludedFieldIds={briefConfiguration?.excludedFieldIds}
                excludedOptionValues={briefConfiguration?.excludedOptionValues}
                fields={briefFields}
                onConfirmField={confirmBriefField}
                onFieldChange={updateBriefField}
                onRegenerateField={regenerateBriefField}
              />
            ) : null}
            {activeStepId === "purposeAudience" ? (
              <BriefPurposeAudienceSection
                onUndoPurpose={history.undo.at(-1)?.ids.length === 1 && history.undo.at(-1)?.ids[0] === "purpose"
                  ? () => moveBriefHistory("undo") : undefined}
                intro={activeStepIntro}
                excludedFieldIds={briefConfiguration?.excludedFieldIds}
                excludedOptionValues={briefConfiguration?.excludedOptionValues}
                fields={briefFields}
                onConfirmField={confirmBriefField}
                onFieldChange={updateBriefField}
                onRegenerateField={regenerateBriefField}
              />
            ) : null}
            {activeStepId === "similarVideos" ? (
              <BriefSimilarVideosSection
                hideReferenceLabel
                onReferenceFile={connectedDraft ? rememberReferenceFile : undefined}
                intro={activeStepIntro}
                excludedFieldIds={briefConfiguration?.excludedFieldIds}
                fields={briefFields}
                onConfirmField={confirmBriefField}
                onFieldChange={updateBriefField}
                onRegenerateField={regenerateBriefField}
              />
            ) : null}
            {activeStepId === "brandKit" ? (
              <BriefBrandKitSection
                intro={activeStepIntro}
                excludedFieldIds={briefConfiguration?.excludedFieldIds}
                excludedOptionValues={briefConfiguration?.excludedOptionValues}
                fields={briefFields}
                onConfirmField={confirmBriefField}
                onFieldChange={updateBriefField}
                onRegenerateField={regenerateBriefField}
              />
            ) : null}
            {activeStepId === "contentProduction" ? (
              <BriefContentProductionSection
                intro={activeStepIntro}
                excludedFieldIds={briefConfiguration?.excludedFieldIds}
                clientName={project.clientName}
                fields={briefFields}
                onConfirmField={confirmBriefField}
                onFieldChange={updateBriefField}
                onRegenerateField={regenerateBriefField}
                studioName={studioName}
              />
            ) : null}
            {activeStepId === "deliverablesTiming" ? (
              <BriefDeliverablesSection
                hideVersionsLabel
                agreedDeadline={finalDeadline}
                showDeliveryDates={showDeliveryDates}
                deadlineReadOnly={deadlineReadOnly}
                onDeadlineChange={changeFinalDeadline}
                pendingProposal={pendingDeliveryProposal}
                versionAgreements={versionAgreements}
                onVersionDeadlineChange={changeVersionDeadline}
                timingSuggestion={timingSuggestion}
                intro={activeStepIntro}
                excludedFieldIds={briefConfiguration?.excludedFieldIds}
                fields={briefFields}
                onConfirmField={confirmBriefField}
                onFieldChange={updateBriefField}
                onRegenerateField={regenerateBriefField}
              />
            ) : null}
            {activeStepId !== "basics" &&
            activeStepId !== "videoType" &&
            activeStepId !== "purposeAudience" &&
            activeStepId !== "similarVideos" &&
            activeStepId !== "brandKit" &&
            activeStepId !== "contentProduction" &&
            activeStepId !== "deliverablesTiming" &&
            activeStepId !== "summary" ? (
              <BriefPlaceholderSection stepLabel={activeStep.label} copy={placeholderStepCopy[activeStepId]} />
            ) : null}
            {isSummaryStep ? (
              <ProjectBriefReview
                fields={briefFields}
                title={project.name}
                steps={configuredSteps}
                excluded={excludedFields}
                logline={logline}
                questions={summaryQuestions}
                agreedDate={finalDeadline}
                showDates={showDeliveryDates && !excludedFields.includes("deadline")}
                pendingProposal={pendingDeliveryProposal}
                versionAgreements={versionAgreements}
                onEditStep={editStepFromSummary}
                onReviewField={fieldId => revealSearchField(fieldId, true)}
              />
            ) : null}
            </BriefFieldOrderContext.Provider>
            </BriefDraftReviewContext.Provider>
          </BriefStepShell>
        )}
      </div>
      {isApprovalConfirmationOpen ? <BriefApprovalConfirmation
        missingCount={summaryMissingCount}
        onClose={() => setIsApprovalConfirmationOpen(false)}
        onApprove={approveBrief}
      /> : null}
      {isApprovalCelebrationVisible ? <BriefApprovalCelebration
        nextStageLabel={nextStageLabel}
        onContinue={goToNextStageAfterApproval}
      /> : null}
    </main>
  );
}

export function BriefGuidedExperience({
  clientName,
  doneLabel,
  excludedFieldIds = [],
  excludedOptionValues = {},
  fields,
  initialStepId = "basics",
  onDone,
  onEditFieldOptions,
  onFieldsChange,
  onToggleFieldExcluded,
  readOnly = false,
  showDeliveryDates = true,
  onDeliveryDatesVisibilityChange,
  studioName,
  videoTypeAction,
  videoTypeIds,
  videoTypeOptionIds,
}: {
  clientName?: string;
  doneLabel: string;
  excludedFieldIds?: readonly BriefFieldId[];
  excludedOptionValues?: Partial<Record<BriefFieldId, readonly string[]>>;
  fields: BriefFields;
  initialStepId?: BriefStepId;
  onDone: () => void;
  onEditFieldOptions?: (fieldId: BriefFieldId) => void;
  onFieldsChange?: (fields: BriefFields) => void;
  onToggleFieldExcluded?: (fieldId: BriefFieldId) => void;
  readOnly?: boolean;
  showDeliveryDates?: boolean;
  onDeliveryDatesVisibilityChange?: (show: boolean) => void;
  studioName: string;
  videoTypeAction?: ReactNode;
  videoTypeIds: readonly BriefVideoTypeId[];
  videoTypeOptionIds?: readonly BriefVideoTypeId[];
}) {
  const [activeStepId, setActiveStepId] = useState<BriefStepId>(initialStepId === "deadline" ? "deliverablesTiming" : initialStepId);
  const { regionRef: stepRegionRef, selectStep } = useBriefStepNavigation(activeStepId, setActiveStepId);
  const [logline, setLogline] = useState<Logline>({ text: "", status: "not_generated" });
  const activeStepIndex = briefSteps.findIndex((step) => step.id === activeStepId);
  const availableVideoTypeIds = videoTypeOptionIds ?? videoTypeIds;
  const videoTypeOptions = briefVideoTypeDetails.filter((videoType) => availableVideoTypeIds.includes(videoType.name));

  function updateField(fieldId: BriefFieldId, value: string) {
    if (readOnly || !onFieldsChange) {
      return;
    }
    const hasCompleteValue = fieldId === "liveFootage"
      ? isLiveFootageValueComplete(value)
      : Boolean(value.trim());

    const nextFields: BriefFields = {
      ...fields,
      [fieldId]: {
        ...fields[fieldId],
        value,
        confidence: hasCompleteValue ? "confident" : "missing",
        source: hasCompleteValue ? "manual_edit" : "missing",
      },
    };
    onFieldsChange(nextFields);
  }

  function confirmField(fieldId: BriefFieldId) {
    updateField(fieldId, fields[fieldId].value);
  }

  function regenerateField(fieldId: BriefFieldId) {
    const nextValue = fieldRegenerationValues[fieldId].find((value) => value.trim()) ?? fields[fieldId].value;
    updateField(fieldId, nextValue);
  }

  function goToRelativeStep(direction: -1 | 1) {
    const nextStep = briefSteps[activeStepIndex + direction];

    if (nextStep) {
      selectStep(nextStep.id);
    }
  }

  return (
    <section className={`brief-guided-experience ${readOnly ? "read-only" : "editable"} ${onToggleFieldExcluded ? "exclusion-mode" : ""}`} aria-label="Client Brief">
      <div className="brief-guided-experience-stage">
        <div
          ref={stepRegionRef as RefObject<HTMLDivElement | null>}
          className="brief-guided-experience-content"
          aria-readonly={readOnly || undefined}
          inert={readOnly && (!onToggleFieldExcluded || activeStepId === "summary") ? true : undefined}
        >
          {activeStepId === "basics" ? (
            <BriefBasicsSection
              excludedFieldIds={excludedFieldIds}
              fields={fields}
              intro={briefGuidedExperienceIntros.basics}
              onToggleFieldExcluded={onToggleFieldExcluded}
              onConfirmField={confirmField}
              onFieldChange={updateField}
              onRegenerateField={regenerateField}
            />
          ) : null}
          {activeStepId === "videoType" ? (
            <BriefVideoTypeSection excludedFieldIds={excludedFieldIds} excludedOptionValues={excludedOptionValues} fields={fields} intro={briefGuidedExperienceIntros.videoType} onConfirmField={confirmField} onEditFieldOptions={onEditFieldOptions} onFieldChange={updateField} onRegenerateField={regenerateField} onToggleFieldExcluded={onToggleFieldExcluded} videoTypeAction={videoTypeAction} videoTypeOptions={videoTypeOptions} />
          ) : null}
          {activeStepId === "purposeAudience" ? (
            <BriefPurposeAudienceSection excludedFieldIds={excludedFieldIds} excludedOptionValues={excludedOptionValues} fields={fields} intro={briefGuidedExperienceIntros.purposeAudience} onConfirmField={confirmField} onEditFieldOptions={onEditFieldOptions} onFieldChange={updateField} onRegenerateField={regenerateField} onToggleFieldExcluded={onToggleFieldExcluded} />
          ) : null}
          {activeStepId === "similarVideos" ? (
            <BriefSimilarVideosSection excludedFieldIds={excludedFieldIds} fields={fields} intro={briefGuidedExperienceIntros.similarVideos} onConfirmField={confirmField} onFieldChange={updateField} onRegenerateField={regenerateField} onToggleFieldExcluded={onToggleFieldExcluded} />
          ) : null}
          {activeStepId === "brandKit" ? (
            <BriefBrandKitSection excludedFieldIds={excludedFieldIds} excludedOptionValues={excludedOptionValues} fields={fields} intro={briefGuidedExperienceIntros.brandKit} onConfirmField={confirmField} onEditFieldOptions={onEditFieldOptions} onFieldChange={updateField} onRegenerateField={regenerateField} onToggleFieldExcluded={onToggleFieldExcluded} />
          ) : null}
          {activeStepId === "contentProduction" ? (
            <BriefContentProductionSection clientName={clientName} excludedFieldIds={excludedFieldIds} fields={fields} intro={briefGuidedExperienceIntros.contentProduction} onConfirmField={confirmField} onFieldChange={updateField} onRegenerateField={regenerateField} onToggleFieldExcluded={onToggleFieldExcluded} studioName={studioName} />
          ) : null}
          {activeStepId === "deliverablesTiming" ? (
            <BriefDeliverablesSection showDeliveryDates={showDeliveryDates} deadlineReadOnly={readOnly} onDeliveryDatesVisibilityChange={onDeliveryDatesVisibilityChange} excludedFieldIds={excludedFieldIds} fields={fields} intro={briefGuidedExperienceIntros.deliverablesTiming} onConfirmField={confirmField} onFieldChange={updateField} onRegenerateField={regenerateField} onToggleFieldExcluded={onToggleFieldExcluded} />
          ) : null}
          {activeStepId === "summary" ? (
            <BriefSummaryPage
              fields={fields}
              showDeliveryDates={showDeliveryDates}
              deadlineReadOnly={readOnly}
              intro={briefGuidedExperienceIntros.summary}
              logline={logline}
              onConfirmField={confirmField}
              onFieldChange={updateField}
              onGoToStep={selectStep}
              studioName={studioName}
            />
          ) : null}
        </div>
      </div>
      <footer className="brief-step-footer brief-guided-experience-footer">
        <div className="brief-step-footer-inner">
          <span className="brief-footer-side">
            {activeStepIndex > 0 ? <Button size="S" variant="secondary" onClick={() => goToRelativeStep(-1)}>Back</Button> : null}
          </span>
          <BriefStepDots activeStepIndex={activeStepIndex} showAi={false} onSelectStep={selectStep} onStartWithAi={() => selectStep("basics")} />
          <span className="brief-footer-side right">
            {activeStepId === "summary" ? (
              <Button className="brief-client-primary-action" size="S" variant="primary" onClick={onDone}>{doneLabel}</Button>
            ) : (
              <Button className="brief-client-primary-action" size="S" variant="primary" onClick={() => goToRelativeStep(1)}>Next</Button>
            )}
          </span>
        </div>
      </footer>
    </section>
  );
}

function BriefApprovalConfirmation({ missingCount, onClose, onApprove }: { missingCount: number; onClose: () => void; onApprove: () => void }) {
  const missingDetailsCopy = missingCount === 1
    ? "One detail is still to decide. You can still approve this Brief."
    : `${missingCount} details are still to decide. You can still approve this Brief.`;
  return <ConfirmationDialog title="Approve this Brief?" description={missingDetailsCopy} cancelLabel="Go back" confirmLabel="Approve anyway" onCancel={onClose} onConfirm={onApprove} />;
}

function BriefApprovalCelebration({
  nextStageLabel,
  onContinue,
}: {
  nextStageLabel: string;
  onContinue: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="brief-approval-celebration"
      aria-labelledby="brief-approval-celebration-title"
      onCancel={(event) => { event.preventDefault(); onContinue(); }}
    >
      <BriefApprovalConfetti />
      <div className="brief-approval-celebration-card">
        <span className="brief-approval-celebration-icon" aria-hidden="true">
          <DsIcon name="check" size={28} />
        </span>
        <h2 className="headings-m-bold" id="brief-approval-celebration-title">Brief approved</h2>
        <Button size="S" type="button" variant="secondary" onClick={onContinue}>
          Continue to {nextStageLabel}
        </Button>
      </div>
    </dialog>
  );
}

function isBriefActionAuditEntry(value: unknown): value is BriefActionAuditEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  if (typeof entry.id !== "string" || typeof entry.actor !== "string" || typeof entry.occurredAt !== "string") return false;
  if (entry.action === "approved") return true;
  if (entry.action === "unapproved") return true;
  return ["sent", "reminded", "updated"].includes(String(entry.action))
    && typeof entry.company === "string"
    && Array.isArray(entry.recipients)
    && entry.recipients.every((recipient) => typeof recipient === "string")
    && (entry.action === "sent" || typeof entry.requestId === "string")
    && (entry.fingerprint === undefined || typeof entry.fingerprint === "string")
    && (entry.message === undefined || typeof entry.message === "string");
}

function getBriefReviewFingerprint(fields: BriefFields, logline: string) {
  return JSON.stringify({ fields, logline });
}

function formatBriefAuditDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function describeBriefAuditEntry(entry: BriefReviewAuditEntry) {
  const date = formatBriefAuditDate(entry.occurredAt);
  if (entry.action === "sent") {
    return `${entry.actor} submitted the Brief to ${entry.company} at ${date}. ${entry.recipients.length ? `Notified ${entry.recipients.join(", ")}.` : "No one was directly notified."}`;
  }
  if (entry.action === "reminded") {
    return `${entry.actor} reminded ${entry.company} to review the Brief at ${date}.${entry.message ? ` Message: ${entry.message}` : ""}`;
  }
  return `${entry.actor} sent the updated Brief to ${entry.company} at ${date}.${entry.message ? ` Message: ${entry.message}` : ""}`;
}

function summariseBriefAuditEntry(entry: BriefReviewAuditEntry) {
  const date = formatBriefAuditDate(entry.occurredAt);
  if (entry.action === "sent") {
    return `${entry.actor} submitted Brief to ${entry.company} · ${date}`;
  }
  if (entry.action === "reminded") {
    return `${entry.actor} reminded ${entry.company} to review the Brief · ${date}`;
  }
  return `${entry.actor} sent the updated Brief to ${entry.company} · ${date}`;
}

function BriefStepShell({
  stepRegionRef,
  activeStepId,
  activeStepIndex,
  steps,
  children,
  footerAction,
  footerShare,
  footerNotice,
  onBack,
  onStartWithAi,
  onSelectStep,
}: {
  stepRegionRef: RefObject<HTMLElement | null>;
  activeStepId: BriefStepId;
  activeStepIndex: number;
  steps: typeof briefSteps;
  children: ReactNode;
  footerAction: ReactNode;
  footerShare: ReactNode;
  footerNotice?: ReactNode;
  onBack?: () => void;
  onStartWithAi: () => void;
  onSelectStep: (stepId: BriefStepId) => void;
}) {
  const isSummary = activeStepId === "summary";
  const stepTracker = <BriefStepDots activeStepIndex={activeStepIndex} steps={steps}
    onSelectStep={onSelectStep} onStartWithAi={onStartWithAi} />;

  return (
    <section ref={stepRegionRef} className={`brief-stage-area brief-step-${activeStepId}`} aria-label="Brief step">
      <div className="brief-workspace brief-project-workspace">
        {children}
        <footer className={`brief-form-actions ${isSummary ? "has-summary-actions" : "has-step-actions"}`}>
          {isSummary ? stepTracker : null}
          <div>{onBack ? (
            <Button size="S" variant="ghost" onClick={onBack}><DsIcon name="arrow-left" size={14} />Back</Button>
          ) : null}</div>
          {isSummary ? null : stepTracker}
          <div className="brief-footer-side right">{footerAction}{footerNotice}{footerShare}</div>
        </footer>
      </div>
    </section>
  );
}

function BriefStepDots({
  activeStepIndex,
  steps = briefSteps,
  onSelectStep,
  onStartWithAi,
  showAi = true,
}: {
  activeStepIndex: number | null;
  steps?: typeof briefSteps;
  onSelectStep: (stepId: BriefStepId) => void;
  onStartWithAi: () => void;
  showAi?: boolean;
}) {
  return (
    <nav className="brief-step-dots" aria-label="Brief steps">
      {showAi ? (
        <button
          className={`brief-step-dot brief-step-dot-ai label-xs-semibold ${activeStepIndex === null ? "active" : ""}`}
          type="button"
          aria-current={activeStepIndex === null ? "step" : undefined}
          data-tooltip="Start with AI"
          onClick={onStartWithAi}
        >
          <DsIcon name="sparkle" size={14} />
          <span className="sr-only">Start with AI</span>
        </button>
      ) : null}
      {steps.map((step, index) => (
        <button
          className={`brief-step-dot label-xs-semibold ${index === activeStepIndex ? "active" : ""} ${
            activeStepIndex !== null && index < activeStepIndex ? "complete" : ""
          } ${step.id === "summary" ? "summary" : ""}`}
          key={step.id}
          type="button"
          aria-current={index === activeStepIndex ? "step" : undefined}
          data-tooltip={`${index + 1}. ${step.label}`}
          onClick={() => onSelectStep(step.id)}
        >
          {step.id === "summary" ? step.shortLabel : index + 1}
        </button>
      ))}
    </nav>
  );
}

function BriefLandingScreen({
  usage,
  backHref,
  canDraft,
  connectedDraft,
  hasDraftContext,
  progress,
  steps,
  messages,
  onDraft,
  onReferenceFile,
  onRewind,
  onSelectStep,
  onSubmit,
  assistantName,
}: {
  usage: BriefDraftBudget | null;
  backHref: string;
  canDraft: boolean;
  connectedDraft: boolean;
  hasDraftContext: boolean;
  progress: BriefProgress | null;
  steps: typeof briefSteps;
  messages: ChatMessage[];
  onDraft: (submission?: BriefAiSubmit) => void;
  onReferenceFile?: (id: string, file: File) => void;
  onRewind: (messageId: string) => void;
  onSelectStep: (stepId: BriefStepId) => void;
  onSubmit: (submission: BriefAiSubmit) => void;
  assistantName: string;
}) {
  const [inputValue, setInputValue] = useState("");
  const [attachments, setAttachments] = useState<InputAttachment[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const canSendMessage = inputValue.trim().length > 0 || attachments.length > 0;
  const isDrafting = Boolean(progress);
  const isClarifying = messages.length > 0 || isDrafting;
  const canDraftNow = canDraft && !isDrafting && (hasDraftContext || canSendMessage);
  const canContinue = canSendMessage && !isDrafting;
  const readyToDraft = !isDrafting && messages.filter(message => !message.scope).at(-1)?.tone === "draft-ready";
  const inputPlaceholder = isClarifying ? "Write a reply…" : "A 2-minute investor launch film…";

  function submitLandingPrompt(): boolean {
    if (!canContinue) return false;

    onSubmit({
      prompt: inputValue || "Attached sources for the brief.",
      attachments,
    });
    setInputValue("");
    setAttachments([]);
    return true;
  }

  function handleDraft() {
    if (!canDraftNow) return;
    onDraft(canSendMessage ? {
      prompt: inputValue,
      attachments,
    } : undefined);
    setInputValue("");
    setAttachments([]);
  }

  function editMessage(message: ChatMessage) {
    if (message.role !== "client" || isDrafting) {
      return;
    }

    setInputValue(message.body);
    setAttachments(message.attachments ?? []);
    onRewind(message.id);
    window.setTimeout(() => {
      document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Describe the video brief"]')?.focus();
    }, 0);
  }

  function deleteMessage(message: ChatMessage) {
    if (message.role !== "client" || isDrafting) {
      return;
    }

    setInputValue("");
    setAttachments([]);
    onRewind(message.id);
  }

  function handleBack() {
    if (!isClarifying) {
      window.location.href = backHref;
      return;
    }

    const latestClientMessage = [...messages].reverse().find((message) => message.role === "client");

    if (latestClientMessage) {
      editMessage(latestClientMessage);
    }
  }

  function addAttachment(attachment: InputAttachment) {
    setAttachments((currentAttachments) => {
      if (currentAttachments.some((currentAttachment) => getAttachmentKey(currentAttachment) === getAttachmentKey(attachment))) {
        return currentAttachments;
      }

      return [...currentAttachments, attachment];
    });
  }

  function addAttachments(nextAttachments: InputAttachment[]) {
    nextAttachments.forEach(addAttachment);
  }

  function addFiles(files: FileList | File[]) {
    const nextAttachments = Array.from(files).flatMap(file => {
      if (onReferenceFile && file.type.startsWith("video/")) {
        const video = createReferenceVideoFromFile(file);
        onReferenceFile(video.id, file);
        return [{ id: video.id, kind: "reference_video" as const, label: video.title, source: video.source }];
      }
      return isAcceptedLandingFile(file) ? [createAttachmentFromFile(file)] : [];
    });

    addAttachments(nextAttachments);
  }

  function handleDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsDraggingOver(true);
  }

  function handleDragLeave(event: DragEvent<HTMLElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }

    setIsDraggingOver(false);
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsDraggingOver(false);

    if (event.dataTransfer.files.length > 0) {
      addFiles(event.dataTransfer.files);
    }
  }

  return (
    <section
      className={`brief-landing-screen ${isDraggingOver ? "dragging" : ""}`}
      aria-label="Brief intake"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className={`brief-landing-centre ${isClarifying ? "is-clarifying" : ""}`}>
        <div className="brief-landing-intro">
          <h1 id="brief-landing-title">{isClarifying ? assistantName : "What video are we making?"}</h1>
          <p className="brief-landing-guidance paragraph-s">
            {connectedDraft ? "Describe your video. Add a reference clip if you have one."
              : "Answer a few questions and Brisk will draft your Brief for you to review."}
          </p>
        </div>
        {isClarifying ? (
          <BriefClarifyingThread
            draftAction={canDraftNow && readyToDraft ? (
              <Button size="S" variant="primary" onClick={handleDraft}>Draft Brief now</Button>
            ) : null}
            progress={progress}
            messages={messages}
            onDeleteMessage={deleteMessage}
            onEditMessage={editMessage}
            assistantName={assistantName}
          />
        ) : null}
        <BriefRichInput
          attachments={attachments}
          allowReferenceUpload={connectedDraft}
          landingActions={
            <AskBriskSendButton disabled={!canContinue} busy={isDrafting} onClick={submitLandingPrompt} />
          }
          placeholder={inputPlaceholder}
          value={inputValue}
          variant="landing"
          onAddAttachment={addAttachment}
          onRemoveAttachment={(attachmentId) =>
            setAttachments((currentAttachments) =>
              currentAttachments.filter((currentAttachment) => currentAttachment.id !== attachmentId),
            )
          }
          onAddAttachments={addAttachments}
          onFilesAdded={addFiles}
          onSubmit={submitLandingPrompt}
          onValueChange={setInputValue}
          showInlineSend
        />
      </div>
      <footer className="brief-landing-footer">
        <Button size="S" variant="ghost" className="brief-landing-back" type="button" disabled={isDrafting} onClick={handleBack}>
          Back
        </Button>
        <div className="brief-landing-footer-centre">
          <BriefStepDots activeStepIndex={null} steps={steps} onSelectStep={onSelectStep} onStartWithAi={() => undefined} />
        </div>
        {usage ? <details className="label-xs">
          <summary>AI usage</summary>
          {usage.estimatedNanoUsd !== null ? `Estimated draft cost US${formatDraftBudget(usage.estimatedNanoUsd)} · ` : ""}
          US{formatDraftBudget(usage.remainingNanoUsd)} available
        </details> : null}
      </footer>
    </section>
  );
}

function BriefClarifyingThread({
  draftAction,
  progress,
  messages,
  onDeleteMessage,
  onEditMessage,
  assistantName,
}: {
  draftAction?: ReactNode;
  progress: BriefProgress | null;
  messages: ChatMessage[];
  onDeleteMessage: (message: ChatMessage) => void;
  onEditMessage: (message: ChatMessage) => void;
  assistantName: string;
}) {
  const [openMenuMessageId, setOpenMenuMessageId] = useState<string | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const groupedMessages = groupBriefQuestions(messages);
  const lastBriefMessage = groupedMessages.filter(message => !message.scope).at(-1);

  useEffect(() => {
    const thread = threadRef.current;

    if (thread) thread.scrollTop = thread.scrollHeight;
  }, [progress, messages]);

  return (
    <div ref={threadRef} className="brisk-ai-thread brief-clarifying-thread" role="log" aria-label="Brief chat thread" tabIndex={0}>
      {groupedMessages.map((message) => {
        const isClient = message.role === "client";
        const bodyBlocks = message.body.split(/\n\s*\n/u).filter(Boolean);

        return (
          <article className={`brisk-ai-message ${isClient ? "is-user" : "is-assistant"}`} key={message.id} aria-label={isClient ? message.authorLabel ?? "Client" : assistantName}>
            {isClient && !message.scope ? (
              <div className="brief-message-menu-wrap">
                <BriskSelect mode="action" value="" clearable={false} ariaLabel="Message options" placeholder="Message options" actionMenuSize="compact"
                  open={openMenuMessageId === message.id} onOpenChange={(open) => setOpenMenuMessageId((current) => open ? message.id : current === message.id ? null : current)}
                  options={[{value: "edit", label: "Edit"}, {value: "delete", label: "Delete", tone: "danger", dividerAbove: true}]}
                  actionFallbackFocus={(trigger) => trigger?.closest('.brief-clarifying-thread')?.parentElement?.querySelector<HTMLTextAreaElement>('textarea') ?? null}
                  onChange={(value) => { if (value === "edit") onEditMessage(message); else if (value === "delete") onDeleteMessage(message); }}
                  actionTrigger={(props) => <IconButton {...props} aria-label="Message options" disabled={Boolean(progress)} tooltipAlign="end"><DsIcon name="dots-three" size={16} /></IconButton>}
                />
              </div>
            ) : null}
            <div className="brief-message-body">
              {bodyBlocks.map((bodyBlock, bodyBlockIndex) => (
                <p className="paragraph-s" key={`${message.id}-${bodyBlockIndex}`}>
                  {bodyBlock}
                </p>
              ))}
            </div>
            {message.sources?.map((source) => <Link className="label-xs-semibold" key={source.href} href={source.href}>{source.label}</Link>)}
            {message.attachments && message.attachments.length > 0 ? (
              <div className="brief-message-attachments" aria-label="Attached sources">
                {message.attachments.map((attachment) => (
                  <AttachmentChip attachment={attachment} key={attachment.id} />
                ))}
              </div>
            ) : null}
            {message.id === lastBriefMessage?.id && draftAction ? <div>{draftAction}</div> : null}
          </article>
        );
      })}
      {progress ? <BriskAiProgress label={briefProgressLabels[progress]} /> : null}
    </div>
  );
}

function BriefRichInput({
  allowReferenceUpload = false,
  attachments,
  landingActions,
  placeholder,
  showInlineSend = false,
  value,
  variant,
  onAddAttachment,
  onAddAttachments,
  onFilesAdded,
  onRemoveAttachment,
  onSubmit,
  onValueChange,
}: {
  allowReferenceUpload?: boolean;
  attachments: InputAttachment[];
  landingActions?: ReactNode;
  placeholder: string;
  showInlineSend?: boolean;
  value: string;
  variant: "landing" | "panel";
  onAddAttachment: (attachment: InputAttachment) => void;
  onAddAttachments?: (attachments: InputAttachment[]) => void;
  onFilesAdded?: (files: FileList | File[]) => void;
  onRemoveAttachment: (attachmentId: string) => void;
  onSubmit?: () => void;
  onValueChange: (value: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isSourcePickerOpen, setIsSourcePickerOpen] = useState(false);
  const [isLinkInputOpen, setIsLinkInputOpen] = useState(false);
  const [linkValue, setLinkValue] = useState("");
  const wordCount = countWords(value);
  const canSubmit = value.trim().length > 0 || attachments.length > 0;

  useEffect(() => {
    if (!showInlineSend || !textareaRef.current) {
      return;
    }

    textareaRef.current.style.height = "auto";
    textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
  }, [showInlineSend, value]);

  function addMockDocument(label: string) {
    onAddAttachment(createMockAttachment("document", label));
  }

  function handleTextareaPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const pastedText = event.clipboardData.getData("text");
    const textAttachments = createAttachmentsFromText(pastedText);
    const imageAttachments = createAttachmentsFromClipboard(event.clipboardData);
    const nextAttachments = [...textAttachments, ...imageAttachments];

    if (nextAttachments.length === 0) {
      return;
    }

    event.preventDefault();
    addAttachmentBatch(nextAttachments);

    const remainingText = removeUrlsFromText(pastedText);

    if (remainingText) {
      onValueChange(limitWords(`${value} ${remainingText}`.trim(), maxBriefWords));
    }
  }

  function addAttachmentBatch(nextAttachments: InputAttachment[]) {
    if (onAddAttachments) {
      onAddAttachments(nextAttachments);
      return;
    }

    nextAttachments.forEach(onAddAttachment);
  }

  function submitLink() {
    const attachmentsFromText = createAttachmentsFromText(linkValue);

    if (attachmentsFromText.length === 0) {
      return;
    }

    addAttachmentBatch(attachmentsFromText);
    setLinkValue("");
    setIsLinkInputOpen(false);
  }

  function handleLinkKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") {
      return;
    }

    event.preventDefault();
    submitLink();
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files && onFilesAdded) {
      onFilesAdded(event.target.files);
    }

    event.target.value = "";
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!onSubmit || event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
      return;
    }

    event.preventDefault();

    if (canSubmit) {
      onSubmit();
    }
  }

  return (
    <div className={`brief-rich-input ${variant}${variant === "landing" ? " ask-brisk-message-box brief-assistant-composer" : ""}`}>
      <div className={`brief-rich-textarea-shell ${variant} ${showInlineSend ? "with-inline-send" : ""}`}>
        <textarea
          ref={textareaRef}
          className={`brief-rich-textarea ${variant} label-s`}
          aria-label={variant === "landing" ? "Describe the video brief" : "Message studio assistant"}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onValueChange(limitWords(event.target.value, maxBriefWords))}
          onKeyDown={handleTextareaKeyDown}
          onPaste={handleTextareaPaste}
        />
        {variant === "landing" && attachments.length > 0 ? (
          <div className="brief-attachment-row in-composer" aria-label="Attached sources">
            {attachments.map((attachment) => (
              <AttachmentChip
                attachment={attachment}
                key={attachment.id}
                onRemove={() => onRemoveAttachment(attachment.id)}
              />
            ))}
          </div>
        ) : null}
        {variant === "panel" ? (
          <span className="brief-ai-word-count label-xs">
            {wordCount}/{maxBriefWords} words
          </span>
        ) : null}
      </div>
      {variant === "landing" ? (
        <div className="brief-composer-underbar brisk-ai-composer-actions">
          <div className="brief-composer-tools" aria-label="Attachment tools">
            <Popover
              title="Add source"
              variant="actions"
              open={isSourcePickerOpen}
              onOpenChange={setIsSourcePickerOpen}
              trigger={(props) => (
                <Button {...props} size="S" variant="ghost">
                  <DsIcon name="plus" size={16} /> Add source
                </Button>
              )}
            >
              <div className="brief-source-options">
                <Button size="S" variant="ghost" onClick={() => {
                  setIsSourcePickerOpen(false);
                  setIsLinkInputOpen(true);
                  linkInputRef.current?.focus();
                }}><DsIcon name="link-simple-horizontal" size={16} />Paste a link</Button>
                <Button size="S" variant="ghost" onClick={() => {
                  setIsSourcePickerOpen(false);
                  fileInputRef.current?.click();
                }}><DsIcon name="upload-simple" size={16} />Upload a file</Button>
              </div>
            </Popover>
            <input
              ref={fileInputRef}
              className="brief-hidden-file-input"
              type="file"
              accept={`image/*,.pdf,.doc,.docx,.txt,.md,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown${allowReferenceUpload ? ",video/*" : ""}`}
              multiple
              onChange={handleFileChange}
            />
          </div>
          {landingActions ? <div className="brief-landing-composer-actions">{landingActions}</div> : null}
        </div>
      ) : null}
      {variant === "panel" && attachments.length > 0 ? (
        <div className="brief-attachment-row" aria-label="Attached sources">
          {attachments.map((attachment) => (
            <AttachmentChip
              attachment={attachment}
              key={attachment.id}
              onRemove={() => onRemoveAttachment(attachment.id)}
            />
          ))}
        </div>
      ) : null}
      {variant === "panel" ? (
        <div className="brief-rich-actions panel">
          <>
            <Button size="S" variant="secondary"
              className="brief-toolbar-button"
              type="button"
              onClick={() => addMockDocument("Uploaded brief notes")}
            >
              <DsIcon name="upload-simple" size={14} />
              Upload
            </Button>
            <label className="brief-panel-link-entry label-xs" aria-label="Paste a link">
              <DsIcon name="link" size={14} />
              <input
                value={linkValue}
                placeholder="Paste link"
                onChange={(event) => setLinkValue(event.target.value)}
                onKeyDown={handleLinkKeyDown}
                onPaste={(event) => {
                  const attachment = createAttachmentFromPastedText(event.clipboardData.getData("text"));

                  if (attachment) {
                    onAddAttachment(attachment);
                  }
                }}
              />
            </label>
            <Button size="S" variant="primary"
              className="brief-ai-send-button"
              type="button"
              disabled={!canSubmit}
              onClick={onSubmit}
            >
              <DsIcon name="paper-plane-tilt" size={14} />
              Send
            </Button>
          </>
        </div>
      ) : null}
      {variant === "landing" && isLinkInputOpen ? (
        <label className="brief-inline-link-entry label-s" aria-label="Paste a link">
          <DsIcon name="link-simple-horizontal" size={16} />
          <input
            value={linkValue}
            ref={linkInputRef}
            type="url"
            aria-label="Source URL"
            placeholder="Paste a URL and hit Enter"
            autoFocus
            onChange={(event) => setLinkValue(event.target.value)}
            onKeyDown={handleLinkKeyDown}
            onPaste={(event) => {
              const attachmentsFromText = createAttachmentsFromText(event.clipboardData.getData("text"));

              if (attachmentsFromText.length > 0) {
                event.preventDefault();
                addAttachmentBatch(attachmentsFromText);
                setLinkValue("");
                setIsLinkInputOpen(false);
              }
            }}
          />
        </label>
      ) : null}
    </div>
  );
}

function AttachmentChip({
  attachment,
  onRemove,
}: {
  attachment: InputAttachment;
  onRemove?: () => void;
}) {
  const file = attachmentImages.get(attachment);
  const [imageUrl, setImageUrl] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const iconByKind: Record<InputAttachment["kind"], DsIconName> = {
    document: "clipboard-text",
    link: "link",
    reference_video: "film-strip",
  };
  const chipClass = onRemove ? "brief-attachment-chip" : "brief-message-attachment-chip";
  return (
    <span className={`${chipClass} ${file ? "with-image" : attachment.kind} label-xs-semibold`} title={attachment.source}>
      {file ? (
        <button className="brief-image-opener" type="button" aria-label={`Preview ${attachment.label}`}
          title={`Preview ${attachment.label}`} onClick={() => setPreviewOpen(true)}>
          {imageUrl && !imageFailed ? (
            <img src={imageUrl} alt="" onError={() => setImageFailed(true)} />
          ) : <DsIcon name="image-square" size={16} />}
          <span>{attachment.label}</span>
        </button>
      ) : (
        <><DsIcon name={iconByKind[attachment.kind]} size={13} /><span>{attachment.label}</span></>
      )}
      {onRemove ? (
        <button className="brief-remove-attachment" type="button" aria-label={`Remove ${attachment.label}`} onClick={onRemove}>
          <DsIcon name="x-close-cross" size={10} />
        </button>
      ) : null}
      {previewOpen && (
        <DialogSurface title={attachment.label} size="wide" onCancel={() => setPreviewOpen(false)}
          actions={<Button size="S" variant="secondary" onClick={() => setPreviewOpen(false)}>Close</Button>}>
          {imageFailed ? <p role="status">Your browser could not display this image.</p> :
            imageUrl && <img className="brief-image-preview" src={imageUrl} alt={attachment.label} onError={() => setImageFailed(true)} />}
        </DialogSurface>
      )}
    </span>
  );
}

type BriefFieldExclusionProps = {
  excludedFieldIds?: readonly BriefFieldId[];
  excludedOptionValues?: Partial<Record<BriefFieldId, readonly string[]>>;
  onEditFieldOptions?: (fieldId: BriefFieldId) => void;
  onToggleFieldExcluded?: (fieldId: BriefFieldId) => void;
};

function BriefBasicsSection({
  excludedFieldIds = [],
  fields,
  hideDescriptionLabel = false,
  rewrite,
  intro = briefSectionIntros.basics,
  onConfirmField,
  onFieldChange,
  onRegenerateField,
  onToggleFieldExcluded,
  summaryMode = false,
}: {
  fields: BriefFields;
  hideDescriptionLabel?: boolean;
  rewrite?: (target: DescriptionPassage, instruction: string, signal: AbortSignal) => Promise<string>;
  intro?: BriefSectionIntroModel;
  onConfirmField: (fieldId: BriefFieldId) => void;
  onFieldChange: (fieldId: BriefFieldId, value: string) => void;
  onRegenerateField: (fieldId: BriefFieldId) => void;
  summaryMode?: boolean;
} & BriefFieldExclusionProps) {
  const guidedReview = useContext(BriefDraftReviewContext);
  return (
    <section
      className={`brief-section-panel ${summaryMode ? "summary-mode" : ""}`}
      aria-label={summaryMode ? undefined : "The basics"}
      aria-labelledby={summaryMode ? "brief-basics-title" : "brief-basics-step-title"}
    >
      {summaryMode ? (
        <BriefSectionHeader
          hideCopy
          hideEyebrow
          titleId="brief-basics-title"
          title="Description"
        />
      ) : (
        <BriefSectionIntro
          intro={intro}
          titleId="brief-basics-step-title"
        />
      )}
      <div className="brief-field-list">
        {guidedReview ? <BriefFieldRow excludedFieldIds={excludedFieldIds} field={fields.workingTitle} onConfirm={onConfirmField} onRegenerate={onRegenerateField}>
          <Input aria-label="Working title" value={fields.workingTitle.value}
            onChange={event => onFieldChange("workingTitle", event.target.value)} />
        </BriefFieldRow> : null}
        <BriskPassageEditor value={fields.description.value} onChange={value => onFieldChange("description", value)}
          maxWords={maxBriefWords} rewrite={rewrite} renderField={(action, editor) => (
            <BriefFieldRow hideLabel={hideDescriptionLabel && !guidedReview} metaAction={action} excludedFieldIds={excludedFieldIds}
              field={fields.description} onConfirm={onConfirmField} onRegenerate={onRegenerateField} onToggleFieldExcluded={onToggleFieldExcluded}>
              {editor}
            </BriefFieldRow>
          )} />
      </div>
    </section>
  );
}

function BriefVideoTypeSection({
  excludedFieldIds = [],
  excludedOptionValues = {},
  fields,
  intro = briefSectionIntros.videoType,
  onConfirmField,
  onFieldChange,
  onRegenerateField,
  onEditFieldOptions,
  onToggleFieldExcluded,
  summaryMode = false,
  videoTypeAction,
  videoTypeOptions = briefVideoTypeDetails,
}: {
  fields: BriefFields;
  intro?: BriefSectionIntroModel;
  onConfirmField: (fieldId: BriefFieldId) => void;
  onFieldChange: (fieldId: BriefFieldId, value: string) => void;
  onRegenerateField: (fieldId: BriefFieldId) => void;
  summaryMode?: boolean;
  videoTypeAction?: ReactNode;
  videoTypeOptions?: readonly BriefVideoTypeOption[];
} & BriefFieldExclusionProps) {
  return (
    <section
      className={`brief-section-panel ${summaryMode ? "summary-mode" : ""}`}
      aria-label={summaryMode ? undefined : "Video type and platform"}
      aria-labelledby={summaryMode ? "brief-video-type-title" : "brief-video-type-step-title"}
    >
      {summaryMode ? (
        <BriefSectionHeader
          hideCopy
          hideEyebrow
          titleId="brief-video-type-title"
          title="Video type and platform"
        />
      ) : (
        <BriefSectionIntro
          intro={intro}
          titleId="brief-video-type-step-title"
        />
      )}
      <div className="brief-field-list">
        <BriefFieldRow
          canEditOptions
          excludedFieldIds={excludedFieldIds}
          field={fields.videoType}
          metaAction={videoTypeAction}
          onConfirm={onConfirmField}
          onEditFieldOptions={onEditFieldOptions}
          onRegenerate={onRegenerateField}
          onToggleFieldExcluded={onToggleFieldExcluded}
        >
          <BriefVideoTypeMultiSelect
            options={videoTypeOptions.filter((option) => !excludedOptionValues.videoType?.includes(option.name))}
            value={fields.videoType.value}
            onChange={(value) => onFieldChange("videoType", value)}
          />
        </BriefFieldRow>
        <BriefFieldRow canEditOptions excludedFieldIds={excludedFieldIds} field={fields.platform} onConfirm={onConfirmField} onEditFieldOptions={onEditFieldOptions} onRegenerate={onRegenerateField} onToggleFieldExcluded={onToggleFieldExcluded}>
          <BriefDeliverablePlatformSelect
            excludedOptions={excludedOptionValues.platform}
            selectedCard
            value={fields.platform.value}
            onChange={(value) => onFieldChange("platform", value)}
          />
        </BriefFieldRow>
      </div>
    </section>
  );
}

function BriefSectionHeader({
  copy,
  eyebrow,
  hideCopy = false,
  hideEyebrow = false,
  titleId,
  title,
}: {
  copy?: string;
  eyebrow?: string;
  hideCopy?: boolean;
  hideEyebrow?: boolean;
  titleId?: string;
  title: string;
}) {
  return (
    <header className="brief-section-header">
      {!hideEyebrow && eyebrow ? <span className="brief-section-eyebrow label-xs-semibold">{eyebrow}</span> : null}
      <h2 id={titleId}>{title}</h2>
      {!hideCopy && copy ? <p className="paragraph-s">{copy}</p> : null}
    </header>
  );
}

function BriefSectionIntro({
  intro,
  titleId,
}: {
  intro: BriefSectionIntroModel;
  titleId?: string;
}) {
  const totalSteps = intro.totalSteps ?? briefSteps.length;
  return (
    <header className={`brief-section-intro tone-${intro.tone}`}>
      <span className="brief-section-intro-accent" aria-hidden="true" />
      <div className="brief-section-intro-main">
        <div className="brief-section-intro-copy">
          <div className="brief-section-step-row">
            <span className="brief-section-step-chip label-xs-semibold">
              {intro.step === totalSteps ? "Summary" : `Step ${intro.step} of ${totalSteps}`}
            </span>
          </div>
          <h2 id={titleId}>{intro.title}</h2>
          {intro.guidance ? <p className="brief-section-guidance paragraph-s">{intro.guidance}</p> : null}
        </div>
      </div>
    </header>
  );
}

function BriefPurposeAudienceSection({
  excludedFieldIds = [],
  excludedOptionValues = {},
  fields,
  intro = briefSectionIntros.purposeAudience,
  onUndoPurpose,
  onConfirmField,
  onFieldChange,
  onRegenerateField,
  onEditFieldOptions,
  onToggleFieldExcluded,
  summaryMode = false,
}: {
  fields: BriefFields;
  onUndoPurpose?: () => void;
  intro?: BriefSectionIntroModel;
  onConfirmField: (fieldId: BriefFieldId) => void;
  onFieldChange: (fieldId: BriefFieldId, value: string) => void;
  onRegenerateField: (fieldId: BriefFieldId) => void;
  summaryMode?: boolean;
} & BriefFieldExclusionProps) {
  const guidedReview = useContext(BriefDraftReviewContext);
  return (
    <section
      className={`brief-section-panel ${summaryMode ? "summary-mode" : ""}`}
      aria-label={summaryMode ? undefined : "Audience and action"}
      aria-labelledby={summaryMode ? "brief-purpose-audience-title" : "brief-purpose-audience-step-title"}
    >
      {summaryMode ? (
        <BriefSectionHeader
          hideCopy
          hideEyebrow
          titleId="brief-purpose-audience-title"
          title="Audience and action"
        />
      ) : (
        <BriefSectionIntro
          intro={intro}
          titleId="brief-purpose-audience-step-title"
        />
      )}
      <div className="brief-field-list">
        {guidedReview !== null ? <BriefFieldRow excludedFieldIds={excludedFieldIds} field={fields.purpose} onConfirm={onConfirmField} onRegenerate={onRegenerateField}>
          <BriefPurposeEditor onUndo={onUndoPurpose} excludedOptions={excludedOptionValues.purpose} value={fields.purpose.value}
            onChange={value => onFieldChange("purpose", value)} />
        </BriefFieldRow> : null}
        <BriefFieldRow excludedFieldIds={excludedFieldIds} field={fields.audience} onConfirm={onConfirmField} onRegenerate={onRegenerateField} onToggleFieldExcluded={onToggleFieldExcluded}>
          <BriefAudienceList
            value={fields.audience.value}
            onChange={(value) => onFieldChange("audience", value)}
          />
        </BriefFieldRow>
        <BriefFieldRow canEditOptions excludedFieldIds={excludedFieldIds} field={fields.callToAction} onConfirm={onConfirmField} onEditFieldOptions={onEditFieldOptions} onRegenerate={onRegenerateField} onToggleFieldExcluded={onToggleFieldExcluded}>
          <BriefCallToActionSelect
            excludedOptions={excludedOptionValues.callToAction}
            value={fields.callToAction.value}
            onChange={(value) => onFieldChange("callToAction", value)}
          />
        </BriefFieldRow>
        {guidedReview ? <BriefFieldRow excludedFieldIds={excludedFieldIds} field={fields.feeling} onConfirm={onConfirmField} onRegenerate={onRegenerateField}>
          <BriefTonePicker excludedOptions={excludedOptionValues.feeling}
            value={fields.feeling.value} onChange={value => onFieldChange("feeling", value)} />
        </BriefFieldRow> : null}
      </div>
    </section>
  );
}

function BriefPurposeEditor({ excludedOptions = [], onChange, onUndo, value }: {
  excludedOptions?: readonly string[];
  onChange: (value: string) => void;
  onUndo?: () => void;
  value: string;
}) {
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const presets = briefPurposeOptions.filter(option => !isBriefCustomOption(option) && !excludedOptions.includes(option));
  function finish() {
    setEditing(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  if (!editing) return (
    <button ref={trigger} className="brief-purpose-answer paragraph-s" type="button" aria-label={value ? `Edit purpose: ${value}` : "Add purpose"}
      onClick={() => setEditing(true)}>
      {value || "Add purpose"} <DsIcon name="pencil-simple" size={14} />
    </button>
  );

  return <div className="brief-purpose-picker">
    <textarea autoFocus className="brief-textarea brief-textarea-compact paragraph-s" aria-label="Purpose wording"
      placeholder="Describe the purpose" value={value} onChange={event => onChange(event.target.value)}
      onKeyDown={event => { if (event.key === "Escape") finish(); }} />
    <div className="brief-tone-chip-row">
      {presets.length > 0 && <BriskSelect ariaLabel="Choose a preset" mode="action" placeholder="Choose a preset" value=""
        actionTrigger={props => <Button {...props} size="S" type="button" variant="secondary">Choose a preset</Button>}
        options={presets.map(option => ({ value: option, label: option.split(" - ")[0] }))}
        onChange={next => { if (next && next !== value) onChange(next); }} />}
      {onUndo && presets.some(option => option === value) && (
        <Button size="S" variant="ghost" type="button" onClick={onUndo}>Undo</Button>
      )}
      <Button size="S" variant="primary" type="button" onClick={finish}>Done</Button>
    </div>
  </div>;
}

function BriefCallToActionSelect({
  excludedOptions = [],
  onChange,
  value,
}: {
  excludedOptions?: readonly string[];
  onChange: (value: string) => void;
  value: string;
}) {
  const isKnownCallToAction = briefCallToActionOptions.includes(value as (typeof briefCallToActionOptions)[number]);
  const isCustomCallToAction = value === "Something else" || (!!value && !isKnownCallToAction);
  const customValue = isCustomCallToAction && value !== "Something else" ? value : "";
  return (
    <div className="brief-call-to-action-display">
      <div className="brief-video-type-menu" role="listbox" aria-label="Call to action options">
        {briefCallToActionOptions.filter((option) => !excludedOptions.includes(option)).map((option) => {
          const isCustomOption = isBriefCustomOption(option);
          const isSelected = option === (isCustomCallToAction ? "Something else" : value);

          if (isCustomOption && isSelected) {
            return (
              <div
                className="brief-video-type-option brief-call-to-action-inline selected"
                key={option}
                role="option"
                aria-selected="true"
              >
                <span className="brief-video-type-option-icon" aria-hidden="true">
                  <DsIcon name={getBriefCallToActionIcon(option)} size={16} />
                </span>
                <input
                  autoFocus
                  className="brief-call-to-action-inline-input label-s-semibold"
                  aria-label="Custom call to action"
                  placeholder={briefCustomCallToActionLabel}
                  value={customValue}
                  onChange={(event) => onChange(event.target.value || "Something else")}
                />
              </div>
            );
          }

          return (
            <button
              className={`brief-video-type-option${isSelected ? " selected" : ""}`}
              key={option}
              type="button"
              role="option"
              aria-selected={isSelected}
              onClick={() => onChange(isSelected ? "" : option)}
            >
              <span className="brief-video-type-option-icon" aria-hidden="true">
                <DsIcon name={getBriefCallToActionIcon(option)} size={16} />
              </span>
              <strong className="label-s-semibold">{getBriefCallToActionDisplayLabel(option)}</strong>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function BriefAudienceList({ autoOpen = false, onChange, value }: {
  autoOpen?: boolean;
  onChange: (value: string) => void;
  value: string;
}) {
  const audiences = parseAudienceList(value).filter(Boolean);
  const addId = useId();
  return <div className="brief-audience-list brief-tone-chip-row" role="group" aria-label="Audiences">
    {audiences.map((audience, index) => (
      <BriefChipPicker key={index} kind="audience" presets={briefAudienceOptions} current={audience} selected={audiences} autoOpen={autoOpen && index === 0}
        onSelect={next => onChange(serialiseAudienceList(audiences.map((item, i) => i === index ? next : item)))}
        onRemove={() => {
          onChange(serialiseAudienceList(audiences.filter((_, i) => i !== index)));
          requestAnimationFrame(() => document.getElementById(addId)?.focus());
        }} />
    ))}
    <BriefChipPicker id={addId} kind="audience" presets={briefAudienceOptions} selected={audiences} autoOpen={autoOpen && !audiences.length}
      onSelect={next => onChange(serialiseAudienceList([...audiences, next]))} />
  </div>;
}

function BriefChipPicker({ kind, presets, selected, current = "", excluded = [], allowCustom = true, autoOpen, id, onSelect, onRemove }: {
  kind: "audience" | "tone";
  presets: readonly string[];
  selected: readonly string[];
  current?: string;
  excluded?: readonly string[];
  allowCustom?: boolean;
  autoOpen?: boolean;
  id?: string;
  onSelect: (value: string) => void;
  onRemove?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [writingCustom, setWritingCustom] = useState(false);
  const typed = query.trim();
  const addLabel = `Add ${kind}`;
  const customLabel = `Custom ${kind}`;
  const blocked = [...selected.filter(item => item !== current), ...excluded].map(item => item.toLowerCase());
  const available = presets.filter(item => !blocked.includes(item.toLowerCase()) && item !== current);
  const options = (writingCustom ? [] : current ? [current, ...available] : available)
    .map(item => ({ value: item, label: item }));
  if (typed && allowCustom && typed !== current && !blocked.includes(typed.toLowerCase())
    && !options.some(option => option.value.toLowerCase() === typed.toLowerCase())) {
    const preset = available.find(item => item.toLowerCase() === typed.toLowerCase());
    options.push({ value: preset ?? typed, label: `${current ? "Use" : "Add"} “${preset ?? typed}”` });
  }

  return <BriskSelect id={id} className="brief-tone-add-picker" ariaLabel={current ? `Edit ${kind}: ${current}` : addLabel}
    triggerClassName={current ? "brief-tone-chip selected" : undefined} hideCaret clearable={false}
    triggerContent={current || <><DsIcon name="plus" size={12} /><span>{addLabel}</span></>}
    placeholderTone="label" placeholder={current || addLabel} value={current} autoOpen={autoOpen}
    searchable initialQuery={current} searchPlaceholder={writingCustom ? customLabel : kind === "tone" ? "Find a tone" : "Find an audience"}
    onSearchChange={setQuery} onOpenChange={open => { if (!open) setWritingCustom(false); }}
    options={options} onChange={next => { if (next && next !== current) onSelect(next); }}
    emptyLabel={typed && selected.some(item => item.toLowerCase() === typed.toLowerCase()) ? "Already added" : writingCustom && !typed ? "" : "No matches"}
    footerAction={onRemove ? { label: `Remove ${kind}`, icon: "x-close-cross", onSelect: onRemove } :
      allowCustom && !writingCustom && !typed ? { label: customLabel, icon: "plus", keepOpen: true, onSelect: () => setWritingCustom(true) } : undefined} />;
}

function BriefSimilarVideosSection({
  onReferenceFile,
  excludedFieldIds = [],
  fields,
  hideReferenceLabel = false,
  intro = briefSectionIntros.similarVideos,
  onConfirmField,
  onFieldChange,
  onRegenerateField,
  onToggleFieldExcluded,
  summaryMode = false,
}: {
  onReferenceFile?: (id: string, file: File) => void;
  fields: BriefFields;
  hideReferenceLabel?: boolean;
  intro?: BriefSectionIntroModel;
  onConfirmField: (fieldId: BriefFieldId) => void;
  onFieldChange: (fieldId: BriefFieldId, value: string) => void;
  onRegenerateField: (fieldId: BriefFieldId) => void;
  summaryMode?: boolean;
} & BriefFieldExclusionProps) {
  return (
    <section
      className={`brief-section-panel ${summaryMode ? "summary-mode" : ""}`}
      aria-label={summaryMode ? undefined : "Similar videos"}
      aria-labelledby={summaryMode ? "brief-similar-videos-title" : "brief-similar-videos-step-title"}
    >
      {summaryMode ? (
        <BriefSectionHeader
          hideCopy
          hideEyebrow
          titleId="brief-similar-videos-title"
          title="Similar videos"
        />
      ) : (
        <BriefSectionIntro
          intro={intro}
          titleId="brief-similar-videos-step-title"
        />
      )}
      <div className="brief-field-list">
        <BriefFieldRow hideLabel={hideReferenceLabel} excludedFieldIds={excludedFieldIds} field={fields.referenceVideos} onConfirm={onConfirmField} onRegenerate={onRegenerateField} onToggleFieldExcluded={onToggleFieldExcluded}>
          <BriefReferenceVideosField
            onReferenceFile={onReferenceFile}
            value={fields.referenceVideos.value}
            onChange={(value) => onFieldChange("referenceVideos", value)}
          />
        </BriefFieldRow>
      </div>
    </section>
  );
}

function BriefBrandKitSection({
  excludedFieldIds = [],
  excludedOptionValues = {},
  fields,
  intro = briefSectionIntros.brandKit,
  onConfirmField,
  onFieldChange,
  onRegenerateField,
  onEditFieldOptions,
  onToggleFieldExcluded,
  summaryMode = false,
}: {
  fields: BriefFields;
  intro?: BriefSectionIntroModel;
  onConfirmField: (fieldId: BriefFieldId) => void;
  onFieldChange: (fieldId: BriefFieldId, value: string) => void;
  onRegenerateField: (fieldId: BriefFieldId) => void;
  summaryMode?: boolean;
} & BriefFieldExclusionProps) {
  return (
    <section
      className={`brief-section-panel brief-brand-kit-section ${summaryMode ? "summary-mode" : ""}`}
      aria-label={summaryMode ? undefined : "Brand kit"}
      aria-labelledby={summaryMode ? "brief-brand-kit-title" : "brief-brand-kit-step-title"}
    >
      {summaryMode ? (
        <BriefSectionHeader
          hideCopy
          hideEyebrow
          titleId="brief-brand-kit-title"
          title="Brand kit"
        />
      ) : (
        <BriefSectionIntro
          intro={intro}
          titleId="brief-brand-kit-step-title"
        />
      )}
      <div className="brief-field-list">
        <BriefFieldRow canEditOptions excludedFieldIds={excludedFieldIds} field={fields.brandKit} onConfirm={onConfirmField} onEditFieldOptions={onEditFieldOptions} onRegenerate={onRegenerateField} onToggleFieldExcluded={onToggleFieldExcluded}>
          <BriefBrandKitPicker
            excludedOptions={excludedOptionValues.brandKit}
            value={fields.brandKit.value}
            onChange={(value) => onFieldChange("brandKit", value)}
          />
        </BriefFieldRow>
      </div>
    </section>
  );
}

function BriefContentProductionSection({
  clientName,
  excludedFieldIds = [],
  fields,
  intro = briefSectionIntros.contentProduction,
  onConfirmField,
  onFieldChange,
  onRegenerateField,
  onToggleFieldExcluded,
  summaryMode = false,
  studioName,
}: {
  clientName?: string;
  fields: BriefFields;
  intro?: BriefSectionIntroModel;
  onConfirmField: (fieldId: BriefFieldId) => void;
  onFieldChange: (fieldId: BriefFieldId, value: string) => void;
  onRegenerateField: (fieldId: BriefFieldId) => void;
  summaryMode?: boolean;
  studioName: string;
} & BriefFieldExclusionProps) {
  const guidedReview = useContext(BriefDraftReviewContext);
  return (
    <section
      className={`brief-section-panel ${summaryMode ? "summary-mode" : ""}`}
      aria-label={summaryMode ? undefined : "Footage and filming"}
      aria-labelledby={summaryMode ? "brief-content-production-title" : "brief-content-production-step-title"}
    >
      {summaryMode ? (
        <BriefSectionHeader
          hideCopy
          hideEyebrow
          titleId="brief-content-production-title"
          title="Footage and filming"
        />
      ) : (
        <BriefSectionIntro
          intro={intro}
          titleId="brief-content-production-step-title"
        />
      )}
      <div className="brief-field-list">
        <BriefFieldRow excludedFieldIds={excludedFieldIds} field={fields.liveFootage} onConfirm={onConfirmField} onRegenerate={onRegenerateField} onToggleFieldExcluded={onToggleFieldExcluded}>
          <BriefLiveFootageToggle
            clientName={clientName}
            studioName={studioName}
            value={fields.liveFootage.value}
            onChange={(value) => onFieldChange("liveFootage", value)}
          />
        </BriefFieldRow>
        {guidedReview ? <BriefFieldRow excludedFieldIds={excludedFieldIds} field={fields.voiceover} onConfirm={onConfirmField} onRegenerate={onRegenerateField}>
          <BriefVoiceoverControl value={fields.voiceover.value} onChange={value => onFieldChange("voiceover", value)} />
        </BriefFieldRow> : null}
      </div>
    </section>
  );
}

function BriefDeliverablesSection({
  agreedDeadline,
  pendingProposal,
  versionAgreements,
  onVersionDeadlineChange,
  deadlineReadOnly = false,
  showDeliveryDates = true,
  onDeliveryDatesVisibilityChange,
  excludedFieldIds = [],
  fields,
  hideVersionsLabel = false,
  intro = briefSectionIntros.deliverablesTiming,
  onConfirmField,
  onDeadlineChange,
  onFieldChange,
  onRegenerateField,
  onToggleFieldExcluded,
  summaryMode = false,
  timingSuggestion,
}: {
  agreedDeadline?: string;
  pendingProposal?: DeliveryDateProposal | null;
  versionAgreements?: Record<string, ProjectDeliveryAgreement>;
  onVersionDeadlineChange?: (rowId: string, date: string) => void;
  deadlineReadOnly?: boolean;
  showDeliveryDates?: boolean;
  onDeliveryDatesVisibilityChange?: (show: boolean) => void;
  fields: BriefFields;
  hideVersionsLabel?: boolean;
  intro?: BriefSectionIntroModel;
  onConfirmField: (fieldId: BriefFieldId) => void;
  onDeadlineChange?: (date: string) => void;
  onFieldChange: (fieldId: BriefFieldId, value: string) => void;
  onRegenerateField: (fieldId: BriefFieldId) => void;
  summaryMode?: boolean;
  timingSuggestion?: ReactNode;
} & BriefFieldExclusionProps) {
  const finalDate = agreedDeadline ? deliveryDateParts(agreedDeadline).date : briefDeliveryDate(fields);
  const showDates = showDeliveryDates && !excludedFieldIds.includes("deadline");
  const datesOnly = excludedFieldIds.includes("deliverables") && !onToggleFieldExcluded;
  return (
    <section
      className={`brief-section-panel ${summaryMode ? "summary-mode" : ""}`}
      aria-label={summaryMode ? undefined : "Deliverables"}
      aria-labelledby={summaryMode ? "brief-deliverables-title" : "brief-deliverables-step-title"}
    >
      {summaryMode ? (
        <BriefSectionHeader
          hideCopy
          hideEyebrow
          titleId="brief-deliverables-title"
          title="Deliverables"
        />
      ) : (
        <BriefSectionIntro
          intro={intro}
          titleId="brief-deliverables-step-title"
        />
      )}
      <BriefFieldOrderContext.Provider value={null}>
      <div className="brief-field-list">
        {onDeliveryDatesVisibilityChange ? <Checkbox label="Show delivery dates to Clients" checked={showDeliveryDates} onChange={onDeliveryDatesVisibilityChange} /> : null}
        {datesOnly && showDates ? (
          <BriefFieldRow excludedFieldIds={excludedFieldIds} field={fields.deadline} hideStatus onConfirm={onConfirmField} onRegenerate={onRegenerateField}>
            <BriefVersionDeadline name="Main Video" value={finalDate} readOnly={deadlineReadOnly} allowClear={!agreedDeadline}
              onChange={onDeadlineChange ?? (date => onFieldChange("deadline", date))} />
          </BriefFieldRow>
        ) : null}
        <BriefFieldRow hideLabel={hideVersionsLabel} excludedFieldIds={excludedFieldIds} field={fields.deliverables} onConfirm={onConfirmField} onRegenerate={onRegenerateField} onToggleFieldExcluded={onToggleFieldExcluded}>
          <BriefDeliverablesTable
            mainDeadline={finalDate}
            mainPlatform={fields.platform.value}
            pendingProposal={pendingProposal}
            versionAgreements={versionAgreements}
            onVersionDeadlineChange={onVersionDeadlineChange}
            showDeliveryDates={showDates}
            onMainDeadlineChange={onDeadlineChange}
            mainDeadlineEstablished={Boolean(agreedDeadline)}
            deadlineReadOnly={deadlineReadOnly}
            value={fields.deliverables.value}
            onChange={(value) => onFieldChange("deliverables", value)}
          />
          {showDates ? timingSuggestion : null}
        </BriefFieldRow>
      </div>
      </BriefFieldOrderContext.Provider>
    </section>
  );
}

function BriefTableViewport({ children, className, label }: { children: ReactNode; className: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const viewport = ref.current;
    if (!viewport) return;
    const measure = () => setOverflows(viewport.scrollWidth > viewport.clientWidth + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    if (viewport.firstElementChild) observer.observe(viewport.firstElementChild);
    measure();
    return () => observer.disconnect();
  }, []);
  return <div className="brief-table-viewport">
    <div ref={ref} className={className} role="region" aria-label={label} tabIndex={overflows ? 0 : undefined} aria-describedby={overflows ? hintId : undefined}>{children}</div>
    {overflows ? <p className="brief-table-scroll-hint label-xs" id={hintId}>Scroll horizontally to see all details.</p> : null}
  </div>;
}

export function BriefDeliverablesTable({
  emptyMainVideo,
  deadlineReadOnly = false,
  showDeliveryDates,
  mainDeadline,
  mainPlatform,
  pendingProposal,
  versionAgreements,
  onVersionDeadlineChange,
  mainDeadlineEstablished,
  onMainDeadlineChange,
  onChange,
  value,
}: {
  emptyMainVideo?: Pick<DeliverableRow, "duration" | "platform" | "format" | "captions" | "captionOptions">;
  deadlineReadOnly?: boolean;
  showDeliveryDates: boolean;
  mainDeadline: string;
  mainPlatform?: string;
  pendingProposal?: DeliveryDateProposal | null;
  versionAgreements?: Record<string, ProjectDeliveryAgreement>;
  onVersionDeadlineChange?: (rowId: string, date: string) => void;
  mainDeadlineEstablished: boolean;
  onMainDeadlineChange?: (date: string) => void;
  onChange: (value: string) => void;
  value: string;
}) {
  const rows = emptyMainVideo && (!value.trim() || value.trim() === "[]")
    ? [{ ...createMainDeliverableRow(mainDeadline), ...emptyMainVideo }]
    : parseDeliverables(value, mainDeadline, mainPlatform);
  const [openNotesRowIds, setOpenNotesRowIds] = useState<string[]>([]);


  function updateRows(nextRows: DeliverableRow[]) {
    onChange(serialiseDeliverables(nextRows));
  }

  function updateRow(rowId: string, updates: Partial<DeliverableRow>) {
    updateRows(rows.map((row) => (row.id === rowId ? { ...row, ...updates } : row)));
  }

  function addRow() {
    const rowNames = ["Platform cutdown", "Square cut", "Shorts cut", "Paid social cut"];
    const nextName = rowNames[Math.max(0, rows.length - 1)] ?? `Version ${rows.length + 1}`;

    updateRows([...rows, createBlankDeliverableRow(nextName)]);
  }

  function duplicateRow(row: DeliverableRow) {
    updateRows([
      ...rows,
      {
        ...row,
        id: `deliverable-${Date.now()}`,
        isMain: false,
        name: row.name ? `${row.name} copy` : "Version copy",
        deadline: "",
        usesProjectDeadline: false,
      },
    ]);
  }

  function removeRow(rowId: string) {
    updateRows(rows.filter((row) => row.id !== rowId || row.isMain));
  }

  function toggleNotes(rowId: string) {
    setOpenNotesRowIds((current) =>
      current.includes(rowId) ? current.filter((currentRowId) => currentRowId !== rowId) : [...current, rowId],
    );
  }

  return (
    <div className="brief-deliverables-control">
      <BriefTableViewport className="brief-deliverables-table-wrap brief-deliverables-editor-wrap" label="Deliverable specifications">
        <table className={`brief-deliverables-table brief-deliverables-table-input${showDeliveryDates ? " has-delivery-dates" : ""}`}>
          <thead>
            <tr>
              <BriefDeliverablesHeader title="Deliverable" />
              {showDeliveryDates ? <BriefDeliverablesHeader title="Delivery date" /> : null}
              <BriefDeliverablesHeader title="Duration" />
              <BriefDeliverablesHeader title="Platform" />
              <BriefDeliverablesHeader title="Format" />
              <BriefDeliverablesHeader title="Captions" />
              <th aria-label="Version actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr className={row.isMain ? "is-main" : ""} key={row.id}>
                <td className="brief-deliverable-name-cell">
                  {row.isMain ? (
                    <span className="brief-deliverable-main-name label-s-semibold">{row.name === "Main Video" ? "Main video" : row.name}</span>
                  ) : (
                    <label className="brief-deliverable-name-edit">
                      <input
                        className="brief-deliverable-name-input label-s-semibold"
                        aria-label="Deliverable name"
                        value={row.name}
                        onChange={(event) => updateRow(row.id, { name: event.target.value })}
                      />
                    </label>
                  )}
                  {openNotesRowIds.includes(row.id) || row.notes ? (
                    <textarea
                      className="brief-deliverable-notes-input label-xs"
                      aria-label={`${row.name || "Version"} notes`}
                      placeholder="Add notes for this version"
                      rows={2}
                      value={row.notes}
                      onChange={(event) => updateRow(row.id, { notes: event.target.value })}
                    />
                  ) : null}
                </td>
                {showDeliveryDates ? <td className="brief-deliverable-date-cell"><div className="brief-delivery-date-stack"><BriefVersionDeadline name={row.name}
                  value={row.isMain ? mainDeadline : versionAgreements?.[row.id]?.agreedDate ? deliveryDateParts(versionAgreements[row.id].agreedDate!).date : row.deadline}
                  readOnly={deadlineReadOnly} allowClear={row.isMain ? !mainDeadlineEstablished : !onVersionDeadlineChange || !row.deadline && !versionAgreements?.[row.id]?.agreedDate}
                  onChange={(deadline) => { if (deadlineReadOnly) return; if (row.isMain && onMainDeadlineChange) onMainDeadlineChange(deadline);
                    else if (onVersionDeadlineChange) onVersionDeadlineChange(row.id, deadline);
                    else updateRow(row.id, { deadline, usesProjectDeadline: false }); }} />
                  {row.isMain && pendingProposal ? <BriefPendingDeliveryStatus proposal={pendingProposal} /> : null}
                  {!row.isMain && versionAgreements?.[row.id] && getPendingDeliveryProposal(versionAgreements[row.id])
                    ? <BriefPendingDeliveryStatus proposal={getPendingDeliveryProposal(versionAgreements[row.id])!}
                      onReview={!deadlineReadOnly ? () => onVersionDeadlineChange?.(row.id, deliveryDateParts(versionAgreements[row.id].agreedDate ?? "").date) : undefined} /> : null}
                </div></td> : null}
                <td>
                  <BriefDeliverableDurationControl
                    row={row}
                    onChange={(updates) => updateRow(row.id, updates)}
                  />
                </td>
                <td>
                  <BriefDeliverablePlatformSelect
                    value={row.platform}
                    onChange={(platform) => updateRow(row.id, { platform })}
                  />
                </td>
                <td>
                  <BriefDeliverableFormatControl
                    row={row}
                    onChange={(updates) => updateRow(row.id, updates)}
                  />
                </td>
                <td>
                  <BriefDeliverableCaptionsControl
                    row={row}
                    onChange={(updates) => updateRow(row.id, updates)}
                  />
                </td>
                <td>
                  <BriskSelect<string> ariaLabel={`Open menu for ${row.name || "version"}`} mode="action" actionMenuSize="compact" placeholder="" value="" clearable={false} searchable={false}
                    options={[
                      { value: "notes", label: openNotesRowIds.includes(row.id) || row.notes ? "Hide notes" : "Notes" },
                      { value: "duplicate", label: "Duplicate" },
                      ...(!row.isMain ? [{ value: "delete", label: "Delete", tone: "danger" as const }] : []),
                    ]}
                    actionTrigger={(props) => <IconButton {...props} size="S" tooltipAlign="end" aria-label={`Open menu for ${row.name || "version"}`}><DsIcon name="dots-three" size={14} /></IconButton>}
                    onChange={(action) => { if (action === "notes") toggleNotes(row.id); else if (action === "duplicate") duplicateRow(row); else if (action === "delete") removeRow(row.id); }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </BriefTableViewport>
      <Button size="S" variant="secondary" className="brief-add-version-button" type="button" onClick={addRow}>
        <DsIcon name="plus" size={14} />
        <span>Add version</span>
      </Button>
    </div>
  );
}

function BriefDeliverablesHeader({
  title,
  tooltip,
}: {
  title: string;
  tooltip?: string;
}) {
  return (
    <th scope="col">
      <span
        className="brief-deliverables-heading"
        data-tooltip={tooltip}
        tabIndex={tooltip ? 0 : undefined}
      >
        {title}
      </span>
    </th>
  );
}

function BriefDeliverablePlatformSelect({ autoOpen = false, excludedOptions = [], onChange, selectedCard = false, value }: {
  autoOpen?: boolean; excludedOptions?: readonly string[]; onChange: (value: string) => void; selectedCard?: boolean; value: string;
}) {
  return <div className="brief-platform-select">
    <BriskSelect ariaLabel="Platform" autoOpen={autoOpen} clearable={false} placeholder="Choose platform" value={value}
      options={deliverablePlatformGroups.flatMap((group) => group.options.filter((option) => !excludedOptions.includes(option)).map((option) => ({
        value: option, label: getBriefOptionDisplayLabel(option), group: group.label,
        icon: isBriefCustomOption(option) ? "plus" as const : deliverablePlatformIconMap[option] ?? "grid-four" as const,
      })))} onChange={onChange} />
    {selectedCard && value ? <button className="brief-platform-clear label-xs-semibold" type="button" aria-label={`Clear ${getBriefOptionDisplayLabel(value)}`} onClick={() => onChange("")}>Clear platform</button> : null}
  </div>;
}

function BriefDeliverableFormatControl({ autoOpen = false, onChange, row }: {
  autoOpen?: boolean; onChange: (updates: Partial<DeliverableRow>) => void; row: DeliverableRow;
}) {
  const selectedFormat = deliverableFormatOptions.find((format) => format.label === row.format) ?? deliverableFormatOptions[0];
  return <div className="brief-deliverable-inline-control">
    <BriskSelect ariaLabel="Format" autoOpen={autoOpen} clearable={false} searchable={false} placeholder="Choose format" value={selectedFormat.label}
      options={deliverableFormatOptions.map((format) => ({ value: format.label, label: format.label === "Custom" ? briefCustomOptionLabel : format.label,
        description: format.label === "Custom" ? undefined : format.helper,
        content: <><span className="brief-format-option-icon" aria-hidden="true">{format.label === "Custom" ? <DsIcon name="plus" size={16} /> : <span className={`brief-aspect-icon ${format.iconClass}`} />}</span>{format.label === "Custom" ? briefCustomOptionLabel : format.label}</>,
      }))} onChange={(format) => onChange({ format, customFormat: "" })} />
    {row.format === "Custom" ? <input className="brief-table-mini-input label-xs" aria-label="Custom format" placeholder="4:5" value={row.customFormat} onChange={(event) => onChange({ customFormat: event.target.value })} /> : null}
  </div>;
}

function BriefDeliverableDurationControl({ autoOpen = false, onChange, row }: {
  autoOpen?: boolean; onChange: (updates: Partial<DeliverableRow>) => void; row: DeliverableRow;
}) {
  const selectedDuration = deliverableDurationOptions.find((duration) => duration.label === row.duration) ?? deliverableDurationOptions[0];
  return <div className="brief-deliverable-inline-control">
    <BriskSelect ariaLabel="Duration" autoOpen={autoOpen} clearable={false} searchable={false} placeholder="Choose duration" value={row.duration || selectedDuration.label}
      options={deliverableDurationOptions.map((duration) => ({ value: duration.label,
        label: duration.label === "Custom" ? briefCustomOptionLabel : formatDurationLabel(duration.label),
        description: duration.label === "Custom" ? undefined : duration.helper,
        icon: duration.label === "Custom" ? "plus" : undefined,
      }))} onChange={(duration) => onChange({ duration, customMinutes: duration === "Custom" ? row.customMinutes : "", customSeconds: duration === "Custom" ? row.customSeconds : "" })} />
    {row.duration === "Custom" ? <div className="brief-custom-duration">
      <input className="brief-table-mini-input label-xs" aria-label="Custom minutes" inputMode="numeric" placeholder="min" value={row.customMinutes} onChange={(event) => onChange({ customMinutes: event.target.value })} />
      <input className="brief-table-mini-input label-xs" aria-label="Custom seconds" inputMode="numeric" placeholder="sec" value={row.customSeconds} onChange={(event) => onChange({ customSeconds: event.target.value })} />
    </div> : null}
  </div>;
}

function BriefDeliverableCaptionsControl({ onChange, row }: { onChange: (updates: Partial<DeliverableRow>) => void; row: DeliverableRow }) {
  const selectedOptions = getDeliverableCaptionOptions(row);
  return <BriskSelect<DeliverableCaptionOption> multiple ariaLabel="Caption options" clearable={false} searchable={false}
    placeholder="Choose captions" triggerContent={<span>{formatDeliverableCaptionSummary(row)}</span>} value={selectedOptions}
    options={deliverableCaptionOptions.map((option) => ({ value: option.label, label: option.label, description: option.helper }))}
    onChange={(next) => {
      const changed = next.find((option) => !selectedOptions.includes(option)) ?? selectedOptions.find((option) => !next.includes(option));
      if (!changed) return;
      const captionOptions = getNextDeliverableCaptionOptions(selectedOptions, changed);
      onChange({ captionOptions, captions: captionOptions.some((option) => option !== "None") });
    }} />;
}

function BriefVersionDeadline({ name, value, readOnly, allowClear = true, variant = "field", onChange }: {
  name: string; value: string; readOnly?: boolean; allowClear?: boolean; variant?: "field" | "summary"; onChange: (date: string) => void;
}) {
  return <div className={`brief-version-deadline${variant === "summary" ? ` brief-summary-deadline-value${!value ? " is-missing" : ""}` : ""}`}>
    {readOnly ? <span className="label-xs-semibold">{formatBriefDate(value) || "TBC"}</span> :
      <BriskDatePicker ariaLabel={`${name || "Version"} delivery date`} placeholder={variant === "field" ? "Set date" : "TBC"} value={value} variant={variant}
        allowClear={allowClear} displayLabel={value ? formatBriefShortDate(value) : undefined} portalToBody popoverAlign="end" popoverSize="compact" onChange={onChange} />}
  </div>;
}

function BriefPendingDeliveryStatus({ proposal, onReview }: { proposal: DeliveryDateProposal; onReview?: () => void }) {
  const date = formatBriefShortDate(deliveryDateParts(proposal.date).date);
  const awaiting = deliveryAgreementSide(proposal) === "Customer" ? "Client" : "Studio";
  return <span className="brief-pending-delivery-status label-xs" role="status"
    aria-label={`Proposed delivery date ${date}, awaiting ${awaiting} approval`}>
    <span>Proposed {date}</span>
    <span className="brief-pending-delivery-chip label-xs-semibold">Awaiting {awaiting}</span>
    {onReview ? <button type="button" className="timing-review-deadline-link label-xs-semibold" onClick={onReview}>Review proposal</button> : null}
  </span>;
}


function BriefLiveFootageToggle({
  clientName,
  onChange,
  studioName,
  value,
}: {
  clientName?: string;
  onChange: (value: string) => void;
  studioName: string;
  value: string;
}) {
  const [footageChoices, shooterChoice, filmingContentChoices] = parseLiveFootageValue(value);
  const isShootingNew = footageChoices.includes("Shoot new");
  const clientTeamLabel = clientName || "Our team";
  const shooterOptions: Array<{
    description: string;
    label: string;
    value: "Client shoots" | "Studio shoots";
  }> = [
    {
      label: clientTeamLabel,
      value: "Client shoots",
      description: clientName
        ? `${clientName} will handle the crew, equipment and location.`
        : "We’ll handle the crew, equipment and location.",
    },
    {
      label: studioName,
      value: "Studio shoots",
      description: `${studioName} will handle the crew, equipment and direction.`,
    },
  ];

  function toggleFootageChoice(nextChoice: BriefFootageChoice) {
    const nextFootageChoices = footageChoices.includes(nextChoice)
      ? footageChoices.filter((choice) => choice !== nextChoice)
      : [...footageChoices, nextChoice];
    const keepsNewFootage = nextFootageChoices.includes("Shoot new");

    onChange(serializeLiveFootageValue(
      nextFootageChoices,
      keepsNewFootage ? shooterChoice : "",
      keepsNewFootage ? filmingContentChoices : [],
    ));
  }

  function selectShooterChoice(nextChoice: "Client shoots" | "Studio shoots") {
    onChange(serializeLiveFootageValue(footageChoices, nextChoice, filmingContentChoices));
  }

  function toggleFilmingContentChoice(nextChoice: BriefFilmingContentChoice) {
    const nextFilmingContentChoices: BriefFilmingContentChoice[] = nextChoice === "Not sure yet"
      ? filmingContentChoices.includes("Not sure yet") ? [] : ["Not sure yet"]
      : filmingContentChoices.includes(nextChoice)
        ? filmingContentChoices.filter((choice) => choice !== nextChoice)
        : [...filmingContentChoices.filter((choice) => choice !== "Not sure yet"), nextChoice];

    onChange(serializeLiveFootageValue(footageChoices, shooterChoice, nextFilmingContentChoices));
  }

  return (
    <div className="brief-live-footage-control">
      <div className="brief-production-choice-grid" aria-label="Footage sources" role="group">
        {briefFootageOptions.map((option) => (
          <BriefProductionChoiceCard
            checked={footageChoices.includes(option.value)}
            description={option.description}
            type="checkbox"
            key={option.value}
            label={option.label}
            onChange={() => toggleFootageChoice(option.value)}
          />
        ))}
      </div>
      {isShootingNew ? (
        <fieldset className="brief-live-footage-follow-up">
          <legend className="brief-live-footage-sub-label label-s-semibold">Who will film the new footage?</legend>
          <div className="brief-production-choice-grid">
            {shooterOptions.map((option) => (
              <BriefProductionChoiceCard
                checked={shooterChoice === option.value}
                description={option.description}
                type="radio"
                key={option.value}
                label={option.label}
                name="brief-filming-responsibility"
                onChange={() => selectShooterChoice(option.value)}
              />
            ))}
          </div>
        </fieldset>
      ) : null}
      {isShootingNew && shooterChoice ? (
        <fieldset className="brief-live-footage-follow-up">
          <legend className="brief-live-footage-sub-label label-s-semibold">What will you film?</legend>
          <div className="brief-production-choice-grid">
            {briefFilmingContentOptions.filter((option) => option.value !== "Not sure yet").map((option) => (
              <BriefProductionChoiceCard
                checked={filmingContentChoices.includes(option.value)}
                description={option.description}
                type="checkbox"
                key={option.value}
                label={option.label}
                onChange={() => toggleFilmingContentChoice(option.value)}
              />
            ))}
          </div>
          <Button
            className={`brief-production-not-sure ${filmingContentChoices.includes("Not sure yet") ? "is-selected" : ""}`}
            size="S"
            type="button"
            variant="secondary"
            onClick={() => toggleFilmingContentChoice("Not sure yet")}
          >
            Not sure yet - decide later
            {filmingContentChoices.includes("Not sure yet") ? <span className="sr-only"> Selected</span> : null}
          </Button>
        </fieldset>
      ) : null}
    </div>
  );
}

function BriefProductionChoiceCard({
  checked,
  description,
  type,
  label,
  name,
  onChange,
}: {
  checked: boolean;
  description?: string;
  type: "checkbox" | "radio";
  label: string;
  name?: string;
  onChange: () => void;
}) {
  return (
    <label className={`brief-video-type-option brief-production-choice-card${checked ? " selected" : ""}`}>
      <input
        className="sr-only"
        checked={checked}
        name={name}
        type={type}
        onChange={onChange}
      />
      <span className="brief-production-choice-copy">
        <strong className="label-s-semibold">{label}</strong>
        {description ? <span className="label-xs">{description}</span> : null}
      </span>
      {checked && (
        <span className="brief-video-type-option-check" aria-hidden="true"><DsIcon name="check-circle" size={16} /></span>
      )}
    </label>
  );
}

function BriefVoiceoverControl({
  onChange,
  value,
}: {
  onChange: (value: string) => void;
  value: string;
}) {
  const voiceoverGroupName = useId();
  const [playingVoice, setPlayingVoice] = useState("");
  const [voiceoverChoice, soundChoice, artistChoice] = parseVoiceoverValue(value);
  const wantsVoiceover = voiceoverChoice === "Yes";

  function selectVoiceoverChoice(nextChoice: "Yes" | "No" | "We'll do our own") {
    setPlayingVoice("");

    if (nextChoice !== "Yes") {
      onChange(nextChoice);
      return;
    }

    onChange(`Yes|${soundChoice || ""}|${artistChoice || ""}`);
  }

  function selectSoundChoice(nextChoice: "Male voiceover" | "Female voiceover") {
    onChange(`Yes|${nextChoice}|${artistChoice || ""}`);
  }

  function selectArtist(nextArtist: string) {
    onChange(`Yes|${soundChoice || "Male voiceover"}|${nextArtist}`);
  }

  function togglePreview(nextArtist: string) {
    setPlayingVoice((currentVoice) => (currentVoice === nextArtist ? "" : nextArtist));
  }

  return (
    <div className="brief-voiceover-control">
      <div className="brief-production-choice-grid" aria-label="Voiceover preference" role="radiogroup">
        {(["Yes", "No", "We'll do our own"] as const).map((option) => (
          <BriefProductionChoiceCard
            checked={voiceoverChoice === option}
            type="radio"
            key={option}
            label={option}
            name={voiceoverGroupName}
            onChange={() => selectVoiceoverChoice(option)}
          />
        ))}
      </div>
      {wantsVoiceover ? (
        <>
          <div className="brief-nested-field">
            <p className="label-s-semibold">How should it sound?</p>
            <div className="brief-pill-toggle-group" aria-label="Voiceover sound" role="group">
              {(["Male voiceover", "Female voiceover"] as const).map((option) => (
                <button
                  className={`brief-pill-toggle label-s-semibold ${soundChoice === option ? "selected" : ""}`}
                  key={option}
                  type="button"
                  aria-pressed={soundChoice === option}
                  onClick={() => selectSoundChoice(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
          {soundChoice ? (
            <div className="brief-nested-field">
              <div>
                <p className="label-s-semibold">In what voice?</p>
                <p className="brief-helper-copy label-xs">
                  Two options: AI voices are available immediately. Human artists add 3-4 days to the edit.
                </p>
              </div>
              {(["AI voices", "Human artists"] as const).map((group) => (
                <div className="brief-voice-group" key={group}>
                  <h3 className="label-xs-semibold">{group}</h3>
                  <div className="brief-voice-card-list">
                    {voiceArtists
                      .filter((artist) => artist.group === group)
                      .map((artist) => {
                        const isSelected = artistChoice === artist.name;
                        const isPlaying = playingVoice === artist.name;

                        return (
                          <article className={`brief-voice-card ${isSelected ? "selected" : ""}`} key={artist.name}>
                            <button
                              className="brief-voice-radio"
                              type="button"
                              aria-label={`Select ${artist.name}`}
                              aria-pressed={isSelected}
                              onClick={() => selectArtist(artist.name)}
                            >
                              <span />
                            </button>
                            <span className="brief-voice-name label-s-semibold">{artist.name}</span>
                            <button
                              className="brief-voice-play"
                              type="button"
                              aria-label={`${isPlaying ? "Stop" : "Play"} ${artist.name} preview`}
                              onClick={() => togglePreview(artist.name)}
                            >
                              <DsIcon name={isPlaying ? "pause" : "play"} size={14} />
                            </button>
                            <div className={`brief-voice-waveform ${isPlaying ? "playing" : ""}`} aria-hidden="true">
                              <span />
                            </div>
                            <span className="brief-voice-duration label-xs-semibold">{artist.duration}</span>
                          </article>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function BriefReferenceVideosField({
  onReferenceFile,
  autoFocus = false,
  onChange,
  value,
}: {
  onReferenceFile?: (id: string, file: File) => void;
  autoFocus?: boolean;
  onChange: (value: string) => void;
  value: string;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [linkValue, setLinkValue] = useState("");
  const videos = parseReferenceVideos(value).slice(0, 5);
  const canAddMore = videos.length < 5;

  function updateVideos(nextVideos: ReferenceVideoCard[]) {
    onChange(serialiseReferenceVideos(nextVideos.slice(0, 5)));
  }

  function addVideo(video: ReferenceVideoCard) {
    if (!canAddMore) return;
    const reference = onReferenceFile ? { ...video, duration: "", tags: [] } : video;
    updateVideos([...videos, reference]);
  }

  function submitLink() {
    const trimmedValue = linkValue.trim();

    if (!trimmedValue || !canAddMore) {
      return;
    }

    addVideo(createReferenceVideoFromUrl(trimmedValue));
    setLinkValue("");
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (file && canAddMore) {
      const video = createReferenceVideoFromFile(file);
      addVideo(video);
      onReferenceFile?.(video.id, file);
      void saveReferencePoster(video.id, file);
    }

    event.target.value = "";
  }

  return (
    <div className="brief-reference-videos">
      <div className="brief-reference-actions">
        <BriefLibraryPicker added={videos} disabled={!canAddMore} onPick={(reference, studio) => {
          const source = videoPath(reference.url, studio)
            ? `/settings/studio/video-references?studio=${studio}&reference=${reference.id}#reference-${reference.id}`
            : reference.url;
          addVideo({ id: reference.id, title: reference.title, source, duration: "", tags: [] });
        }} />
        <label className="brief-reference-link-entry label-s">
          <DsIcon name="link-simple-horizontal" size={16} />
          <input
            aria-label="Paste a YouTube, Vimeo or other video link"
            autoFocus={autoFocus}
            value={linkValue}
            placeholder="Paste a YouTube, Vimeo or other video link"
            disabled={!canAddMore}
            onChange={(event) => setLinkValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                submitLink();
              }
            }}
          />
        </label>
        <Button size="S" variant="secondary"
          className="brief-toolbar-button"
          type="button"
          disabled={!canAddMore}
          onClick={() => fileInputRef.current?.click()}
        >
          <DsIcon name="upload-simple" size={14} />
          Upload video
        </Button>
        <input
          ref={fileInputRef}
          className="brief-hidden-file-input"
          type="file"
          accept="video/*"
          onChange={handleFileChange}
        />
      </div>
      {videos.length > 0 ? (
        <div className="brief-reference-card-list">
          {videos.map((video) => (
            <article className="brief-reference-card" key={video.id}>
              <div className="brief-reference-thumb" aria-hidden="true">
                <DsIcon name="film-strip" size={22} />
              </div>
              <div className="brief-reference-body">
                <div className="brief-reference-head">
                  <h3 className="label-s-semibold">{video.title}</h3>
                  <button
                    className="brief-reference-remove"
                    type="button"
                    aria-label={`Remove ${video.title}`}
                    onClick={() => updateVideos(videos.filter((currentVideo) => currentVideo.id !== video.id))}
                  >
                    <DsIcon name="x-close-cross" size={12} />
                  </button>
                </div>
                <p className="label-xs">{isLibraryVideoLink(video.source) ? <a href={video.source}>View in Video References</a> : video.source}</p>
                {video.duration && !onReferenceFile ? <span className="brief-reference-duration label-xs-semibold">{video.duration}</span> : null}
                {video.tags.length && !onReferenceFile ? <div className="brief-reference-tags" aria-label="AI style tags">
                  {video.tags.slice(0, 5).map((tag) => (
                    <span className="brief-reference-tag label-xs-semibold" key={tag}>
                      {tag}
                    </span>
                  ))}
                </div> : null}
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function BriefBrandKitPicker({ excludedOptions = [], onChange, value }: {
  excludedOptions?: readonly string[]; onChange: (value: string) => void; value: string;
}) {
  const availableKits = brandKitOptions.filter((kit) => !excludedOptions.includes(kit.name));
  const activeKit = availableKits.find((kit) => kit.name === value) ?? availableKits[0] ?? brandKitOptions[0];
  return <BriskSelect ariaLabel="Brand kit" className="brief-brand-kit-picker" clearable={false} placeholder="Choose brand kit" value={activeKit.name}
    triggerContent={<><BriefBrandKitPreview kit={activeKit} /><span>{activeKit.name}</span></>}
    options={availableKits.map((kit) => ({ value: kit.name, label: kit.name,
      content: <span className="brief-brand-kit-choice"><BriefBrandKitPreview kit={kit} /><span className="brief-brand-kit-option-copy"><strong className="label-s-semibold">{kit.name}</strong><span className="brief-brand-kit-description label-xs">{kit.description}</span></span></span>,
    }))} onChange={onChange} />;
}

function BriefBrandKitPreview({ kit }: { kit: BrandKitOption }) {
  return <span className="brief-brand-kit-palette" aria-hidden="true">
    {kit.colours.slice(0, 4).map((colour, colourIndex) => <span key={`${colour}-${colourIndex}`} style={{ "--brief-brand-kit-swatch": colour } as CSSProperties} />)}
  </span>;
}

function parseTones(value: string) {
  // Bulleted lists preserve punctuation in custom tones. Older Briefs use comma-separated presets.
  const items = value.startsWith("• ") ? value.split("\n").map(line => line.replace(/^• /, "")) : parseMultiSelectValue(value);
  return items.filter(item => !isBriefCustomOption(item));
}

function BriefTonePicker({ excludedOptions = [], onChange, value }: {
  excludedOptions?: readonly string[];
  onChange: (value: string) => void;
  value: string;
}) {
  const tones = parseTones(value).slice(0, 3);
  const presets = briefToneOptions.filter(option => !isBriefCustomOption(option));
  function save(next: string[]) {
    onChange(next.some(tone => tone.includes(",") || tone.startsWith("• ")) ? next.map(tone => `• ${tone}`).join("\n") : next.join(", "));
  }
  return <div className="brief-tone-chip-picker" aria-label="Tone" role="group"><div className="brief-tone-chip-row">
    {tones.map(tone => <button className="brief-tone-chip selected label-xs-semibold" key={tone} type="button" aria-label={`Remove ${tone}`} onClick={() => save(tones.filter(item => item !== tone))}>
      {tone}<DsIcon name="x-close-cross" size={10} />
    </button>)}
    {tones.length < 3 ? <BriefChipPicker kind="tone" presets={presets} selected={tones} excluded={[...excludedOptions, "Something else", "Custom/Other"]}
      allowCustom={!excludedOptions.some(isBriefCustomOption)} onSelect={next => save([...tones, next])} /> : null}
  </div></div>;
}

function BriefInlineSelect({
  autoOpen = false,
  ariaLabel,
  getOptionLabel = getShortOptionLabel,
  onChange,
  onCommit,
  options,
  placeholder,
  value,
}: {
  autoOpen?: boolean;
  ariaLabel: string;
  getOptionLabel?: (option: string) => string;
  onChange: (value: string) => void;
  onCommit?: () => void;
  options: readonly string[];
  placeholder: string;
  value: string;
}) {
  return <BriskSelect
    ariaLabel={ariaLabel}
    autoOpen={autoOpen}
    clearable={false}
    options={options.map((option) => ({ value: option, label: getOptionLabel(option) }))}
    placeholder={placeholder}
    value={value}
    onChange={(nextValue) => { onChange(nextValue); onCommit?.(); }}
  />;
}

function BriefVideoTypeMultiSelect({
  onChange,
  options = briefVideoTypeDetails,
  value,
}: {
  onChange: (value: string) => void;
  options?: readonly BriefVideoTypeOption[];
  value: string;
}) {
  const projectEditor = useContext(BriefDraftReviewContext) !== null;
  const selectedValues = matchBriefVideoTypes(value, options.map(option => option.name));
  const canAddType = selectedValues.length < 2;

  function toggleType(nextValue: string) {
    const nextValues = selectedValues.includes(nextValue)
      ? selectedValues.filter((selectedValue) => selectedValue !== nextValue)
      : canAddType
        ? [...selectedValues, nextValue]
        : selectedValues;

    onChange(nextValues.join(", "));
  }

  if (options.length === 0) return <p className="paragraph-s">No video types are available for this Brief.</p>;

  return (
    <div className="brief-video-type-multi">
      <div
        className="brief-video-type-menu"
        aria-label="Choose video type"
        aria-multiselectable={projectEditor ? undefined : true}
        role={projectEditor ? "group" : "listbox"}
      >
        {options.map((videoType) => {
          const name = videoType.name;
          const isSelected = selectedValues.includes(name);
          return <button
            key={name}
            type="button"
            className={`brief-video-type-option ${isSelected ? "selected" : ""}`}
            data-video-type={name}
            role={projectEditor ? undefined : "option"}
            aria-selected={projectEditor ? undefined : isSelected}
            aria-pressed={projectEditor ? isSelected : undefined}
            disabled={!isSelected && !canAddType}
            onClick={() => toggleType(name)}
          >
            <span className="brief-video-type-option-icon" aria-hidden="true">
              <DsIcon name={videoType.iconId ?? videoTypeIconMap[name] ?? "film-strip"} size={16} />
            </span>
            <strong className="label-s-semibold">{name}</strong>
            {isSelected && <span className="brief-video-type-option-check" aria-hidden="true"><DsIcon name="check-circle" size={16} /></span>}
          </button>;
        })}
      </div>
    </div>
  );
}

function parseMultiSelectValue(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseAudienceList(value: string) {
  if (!value.trim()) {
    return [""];
  }

  const audiences = value
    .split("\n")
    .map((line) => line.replace(/^(Primary audience|Secondary audience|Audience \d+):\s*/i, "").trim());

  if (!/^Primary audience:/i.test(value) && audiences.length === 1 && audiences[0].includes(". ")) {
    const splitAudience = audiences[0]
      .split(". ")
      .map((item) => item.replace(/\.$/, "").trim())
      .filter(Boolean);

    if (splitAudience.length > 1) {
      return splitAudience;
    }
  }

  return audiences.length > 0 ? audiences : [""];
}

function serialiseAudienceList(audiences: string[]) {
  const normalisedAudiences = audiences
    .map((audience, index) => ({ label: getAudienceLabel(index), value: audience }));

  if (normalisedAudiences.length <= 1 && !normalisedAudiences.some((audience) => audience.value)) {
    return "";
  }

  return normalisedAudiences.map((audience) => `${audience.label}: ${audience.value}`).join("\n");
}

function getAudienceLabel(index: number) {
  if (index === 0) {
    return "Primary audience";
  }

  if (index === 1) {
    return "Secondary audience";
  }

  return `Audience ${index + 1}`;
}


function parseLiveFootageValue(value: string): [
  BriefFootageChoice[],
  "Client shoots" | "Studio shoots" | "",
  BriefFilmingContentChoice[],
] {
  const [footageValue = "", shooterChoice = "", filmingContentValue = ""] = value.split("|");
  const normalisedFootageChoices = footageValue
    .split("+")
    .map((choice) => choice === "Existing footage" ? "Use existing" : choice === "New footage" ? "Shoot new" : choice)
    .filter((choice): choice is BriefFootageChoice => choice === "Use existing" || choice === "Shoot new");
  const normalisedShooterChoice =
    shooterChoice === "Client shoots" || shooterChoice === "You shoot"
      ? "Client shoots"
      : shooterChoice === "Studio shoots"
        ? "Studio shoots"
        : "";
  const legacyFilmingContentValue = filmingContentValue === "Both"
    ? "Interviews+Scripted scenes"
    : filmingContentValue === "I'll decide later"
      ? "Not sure yet"
      : filmingContentValue;
  const parsedFilmingContentChoices = legacyFilmingContentValue
    .split("+")
    .filter((choice): choice is BriefFilmingContentChoice => (
      choice === "Interviews" || choice === "Scripted scenes" || choice === "Not sure yet"
    ));
  const normalisedFilmingContentChoices = parsedFilmingContentChoices.includes("Not sure yet")
    ? ["Not sure yet"] satisfies BriefFilmingContentChoice[]
    : parsedFilmingContentChoices;

  return [normalisedFootageChoices, normalisedShooterChoice, normalisedFilmingContentChoices];
}

function serializeLiveFootageValue(
  footageChoices: BriefFootageChoice[],
  shooterChoice: "Client shoots" | "Studio shoots" | "",
  filmingContentChoices: BriefFilmingContentChoice[],
) {
  if (footageChoices.length === 0) return "";
  const usesNewFootage = footageChoices.includes("Shoot new");
  return [
    footageChoices.join("+"),
    usesNewFootage ? shooterChoice : "",
    usesNewFootage ? filmingContentChoices.join("+") : "",
  ].join("|");
}

function isLiveFootageValueComplete(value: string) {
  const [footageChoices, shooterChoice, filmingContentChoices] = parseLiveFootageValue(value);
  return footageChoices.length > 0 && (
    !footageChoices.includes("Shoot new") || (Boolean(shooterChoice) && filmingContentChoices.length > 0)
  );
}

function parseVoiceoverValue(
  value: string,
): [
  "Yes" | "No" | "We'll do our own" | "",
  "Male voiceover" | "Female voiceover" | "",
  string,
] {
  const [voiceoverChoice = "", soundChoice = "", artistChoice = ""] = value.split("|");
  const normalisedVoiceoverChoice =
    voiceoverChoice === "Yes" || voiceoverChoice === "No" || voiceoverChoice === "We'll do our own"
      ? voiceoverChoice
      : voiceoverChoice === "No, or we'll do our own"
        ? "We'll do our own"
        : "";
  const normalisedSoundChoice =
    soundChoice === "Male voiceover" || soundChoice === "Female voiceover" ? soundChoice : "";

  return [normalisedVoiceoverChoice, normalisedSoundChoice, artistChoice];
}

function serialiseReferenceVideos(videos: ReferenceVideoCard[]) {
  return videos.length > 0 ? JSON.stringify(videos) : "";
}

function createReferenceVideoFromAttachment(attachment: InputAttachment): ReferenceVideoCard {
  return {
    id: attachment.id,
    title: attachment.label,
    source: attachment.source,
    duration: getMockReferenceDuration(attachment.source),
    tags: getMockReferenceTags(attachment.source),
  };
}

function createReferenceVideoFromUrl(url: string): ReferenceVideoCard {
  const host = getVideoHost(url);

  return {
    id: `reference-${slugify(url)}-${Date.now()}`,
    title: `${host} reference`,
    source: url,
    duration: getMockReferenceDuration(url),
    tags: getMockReferenceTags(url),
  };
}

function createReferenceVideoFromFile(file: File): ReferenceVideoCard {
  return {
    id: `reference-file-${slugify(file.name)}-${Date.now()}`,
    title: file.name,
    source: file.name,
    duration: getMockReferenceDuration(file.name),
    tags: getMockReferenceTags(file.name),
  };
}

function getReferenceDisplayTitle(video: ReferenceVideoCard) {
  const title = video.title.trim();
  const host = getVideoHost(video.source);

  if (title && title !== "Video reference" && title !== `${host} reference`) {
    return title;
  }

  return getReadableTitleFromUrl(video.source) || `${host} reference video`;
}

function isLibraryVideoLink(source: string) {
  return /^\/settings\/studio\/video-references\?studio=[a-f\d-]{36}&reference=([a-f\d-]{36})#reference-\1$/i.test(source);
}

function getReferenceExternalHref(source: string) {
  if (isLibraryVideoLink(source)) return source;
  try {
    const url = new URL(source);

    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.toString();
    }
  } catch {
    return "";
  }

  return "";
}

function getReadableTitleFromUrl(source: string) {
  try {
    const url = new URL(source);
    const pathParts = url.pathname.split("/").filter(Boolean);
    const possibleSlug = pathParts[pathParts.length - 1] ?? "";

    if (!possibleSlug || /^[a-z0-9_-]{8,}$/i.test(possibleSlug)) {
      return "";
    }

    return sentenceCase(possibleSlug.replace(/[-_]+/g, " "));
  } catch {
    return source.includes(".") ? "" : source;
  }
}

function getReferenceVideoUrl(source: string) {
  const trimmedSource = source.trim();

  if (!/\.(mp4|m4v|mov|ogg|webm)(?:[?#].*)?$/iu.test(trimmedSource)) {
    return "";
  }

  if (trimmedSource.startsWith("/") || trimmedSource.startsWith("blob:")) {
    return trimmedSource;
  }

  try {
    const url = new URL(trimmedSource);

    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function getMockReferenceDuration(source: string) {
  const seed = source.length;
  const minutes = (seed % 3) + 1;
  const seconds = ((seed * 7) % 50) + 10;

  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function isDeliverableCaptionOption(value: string): value is DeliverableCaptionOption {
  return deliverableCaptionOptions.some((option) => option.label === value);
}

function getDeliverableCaptionOptions(row: DeliverableRow): DeliverableCaptionOption[] {
  const validOptions = (row.captionOptions ?? []).filter(isDeliverableCaptionOption);

  if (validOptions.length > 0) {
    return validOptions.includes("None") && validOptions.length > 1 ? ["None"] : validOptions;
  }

  return row.captions ? ["Baked in captions"] : ["None"];
}

function getNextDeliverableCaptionOptions(
  currentOptions: DeliverableCaptionOption[],
  option: DeliverableCaptionOption,
): DeliverableCaptionOption[] {
  if (option === "None") {
    return ["None"];
  }

  const withoutNone = currentOptions.filter((currentOption) => currentOption !== "None");
  const nextOptions = withoutNone.includes(option)
    ? withoutNone.filter((currentOption) => currentOption !== option)
    : [...withoutNone, option];

  return nextOptions.length > 0 ? nextOptions : ["None"];
}

function formatDeliverableCaptionSummary(row: DeliverableRow) {
  return getDeliverableCaptionOptions(row).join(", ");
}

function parseDeliverables(value: string, legacyMainDeadline = "", mainPlatform = ""): DeliverableRow[] {
  if (!value.trim()) {
    return [createMainDeliverableRow(legacyMainDeadline, mainPlatform)];
  }

  try {
    const parsedValue: unknown = JSON.parse(value);

    if (!Array.isArray(parsedValue)) {
      return [createMainDeliverableRow(legacyMainDeadline, mainPlatform)];
    }

    const validRows = parsedValue.filter(isDeliverableRow);
    const parsedRows = validRows.map((row, rowIndex) => normaliseDeliverableRow(row, rowIndex, legacyMainDeadline));

    return parsedRows.length > 0 ? parsedRows : [createMainDeliverableRow(legacyMainDeadline, mainPlatform)];
  } catch {
    return [createMainDeliverableRow(legacyMainDeadline, mainPlatform)];
  }
}

function serialiseDeliverables(rows: DeliverableRow[]) {
  const usableRows = rows.filter((row) => row.name.trim() || row.platform.trim() || row.isMain);

  return usableRows.length > 0 ? JSON.stringify(usableRows) : "";
}

export function isDeliverableRow(value: unknown): value is DeliverableRow {
  if (!value || typeof value !== "object") {
    return false;
  }

  const maybeRow = value as Partial<DeliverableRow>;

  return (
    typeof maybeRow.id === "string" &&
    typeof maybeRow.name === "string" &&
    typeof maybeRow.subtitle === "string" &&
    (typeof maybeRow.notes === "undefined" || typeof maybeRow.notes === "string") &&
    typeof maybeRow.platform === "string" &&
    typeof maybeRow.format === "string" &&
    typeof maybeRow.customFormat === "string" &&
    typeof maybeRow.duration === "string" &&
    typeof maybeRow.customMinutes === "string" &&
    typeof maybeRow.customSeconds === "string" &&
    typeof maybeRow.captions === "boolean" &&
    (typeof maybeRow.captionOptions === "undefined" ||
      (Array.isArray(maybeRow.captionOptions) &&
        maybeRow.captionOptions.every((captionOption) => typeof captionOption === "string"))) &&
    (typeof maybeRow.deadline === "undefined" || typeof maybeRow.deadline === "string") &&
    (typeof maybeRow.usesProjectDeadline === "undefined" || typeof maybeRow.usesProjectDeadline === "boolean") &&
    typeof maybeRow.isMain === "boolean"
  );
}

function normaliseDeliverableRow(row: DeliverableRow, rowIndex = 0, legacyMainDeadline = ""): DeliverableRow {
  const captionOptions = getDeliverableCaptionOptions(row);

  return {
    ...row,
    captionOptions,
    captions: captionOptions.some((captionOption) => captionOption !== "None"),
    notes: row.notes ?? "",
    deadline: row.deadline || (row.isMain && row.usesProjectDeadline !== false ? legacyMainDeadline : ""),
    usesProjectDeadline: false,
    name: row.name || (rowIndex === 0 ? "Main Video" : `Version ${rowIndex + 1}`),
  };
}

function createMainDeliverableRow(deadline = "", platform = ""): DeliverableRow {
  return {
    id: "main-video",
    name: "Main Video",
    subtitle: "Primary campaign asset",
    notes: "",
    platform: platform || "YouTube (Main)",
    format: "Landscape",
    customFormat: "",
    duration: "3m",
    customMinutes: "",
    customSeconds: "",
    captions: true,
    captionOptions: ["Baked in captions"],
    deadline,
    usesProjectDeadline: false,
    isMain: true,
  };
}

function createBlankDeliverableRow(name = "Platform cutdown", deadline = ""): DeliverableRow {
  return {
    id: `deliverable-${Date.now()}`,
    name,
    subtitle: "",
    notes: "",
    platform: "",
    format: "Landscape",
    customFormat: "",
    duration: "30s",
    customMinutes: "",
    customSeconds: "",
    captions: true,
    captionOptions: ["Baked in captions"],
    deadline,
    usesProjectDeadline: false,
    isMain: false,
  };
}

function getMockReferenceTags(source: string) {
  const seed = source.length % referenceVideoTagSets.length;

  return [...referenceVideoTagSets[seed]];
}

function BriefFieldRow({
  canEditOptions = false,
  hideLabel = false,
  hideStatus = false,
  children,
  excludedFieldIds = [],
  field,
  metaAction,
  onConfirm,
  onRegenerate,
  onEditFieldOptions,
  onToggleFieldExcluded,
}: {
  canEditOptions?: boolean;
  hideLabel?: boolean;
  hideStatus?: boolean;
  children: ReactNode;
  excludedFieldIds?: readonly BriefFieldId[];
  field: BriefField;
  metaAction?: ReactNode;
  onConfirm: (fieldId: BriefFieldId) => void;
  onEditFieldOptions?: (fieldId: BriefFieldId) => void;
  onRegenerate: (fieldId: BriefFieldId) => void;
  onToggleFieldExcluded?: (fieldId: BriefFieldId) => void;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const fieldOrder = useContext(BriefFieldOrderContext);
  const guidedReview = useContext(BriefDraftReviewContext);
  const isExcluded = excludedFieldIds.includes(field.id);
  function focusFieldControl() {
    onConfirm(field.id);
    const fieldControl = rowRef.current?.querySelector<HTMLElement>(".brief-field-control");
    activateBriefEditableControl(fieldControl ?? rowRef.current);
  }

  if (isExcluded && !onToggleFieldExcluded) {
    return null;
  }

  return (
    <div data-search-brief-field={field.id} className={`brief-field-row ${isExcluded ? "is-excluded" : ""}`} ref={rowRef} style={fieldOrder ? { order: fieldOrder.indexOf(field.id) } : undefined}>
      <div className="brief-field-meta">
        {hideLabel ? null : <label className="label-s-semibold">{field.label}</label>}
        <div className="brief-field-meta-side">
          {metaAction}
          {onToggleFieldExcluded ? (
            <>
              {canEditOptions && onEditFieldOptions && !isExcluded ? (
                <Button size="S" variant="ghost" onClick={() => onEditFieldOptions(field.id)}>
                  Edit options
                </Button>
              ) : null}
              <Button
                size="S"
                variant="ghost"
                onClick={() => onToggleFieldExcluded(field.id)}
              >
                {isExcluded ? "Restore" : "Exclude"}
              </Button>
            </>
          ) : !hideStatus && guidedReview === null ? (
            <BriefFieldStatusDot field={field} onEdit={focusFieldControl} onRegenerate={onRegenerate} />
          ) : null}
        </div>
      </div>
      <div className="brief-field-control" inert={isExcluded ? true : undefined}>{children}</div>
    </div>
  );
}

function BriefFieldStatusDot({
  field,
  onEdit,
  onRegenerate,
}: {
  field: BriefField;
  onEdit: () => void;
  onRegenerate: (fieldId: BriefFieldId) => void;
}) {
  const [isRegenerating, setIsRegenerating] = useState(false);
  const confidence = confidenceChipLabels[field.confidence];
  const statusLabel = field.confidence === "guess" ? "Uncertain" : confidence.label;

  function handleRegenerate() {
    setIsRegenerating(true);
    onRegenerate(field.id);
    window.setTimeout(() => setIsRegenerating(false), 420);
  }

  return (
    <BriefStatusDotControl
      isRegenerating={isRegenerating}
      label={field.label}
      onEdit={onEdit}
      onRegenerate={handleRegenerate}
      status={confidence.state}
      statusLabel={statusLabel}
    />
  );
}

function activateBriefEditableControl(container: HTMLElement | null) {
  const editable = container?.querySelector<HTMLElement>(
    [
      "input:not([type='hidden'])",
      "textarea",
      "select",
      "[role='button'][tabindex]",
      "button[aria-expanded]",
      "button:not(.brief-status-dot)",
    ].join(", "),
  );

  if (!editable) {
    return;
  }

  editable.focus();

  if (editable.hasAttribute("aria-expanded")) {
    editable.click();
  }
}

function BriefPlaceholderSection({ copy, stepLabel }: { copy: string; stepLabel: string }) {
  const titleId = `brief-${slugify(stepLabel)}-title`;

  return (
    <section className="brief-section-panel placeholder" aria-labelledby={titleId}>
      <BriefSectionHeader hideEyebrow title={stepLabel} titleId={titleId} copy={copy} />
      <div className="brief-coming-soon">
        <span className="brief-coming-soon-icon">
          <DsIcon name="clipboard-text" size={20} />
        </span>
        <div>
          <h3 className="heading-3xs">Coming soon</h3>
          <p className="paragraph-s">This section is a placeholder for the next Brief build.</p>
        </div>
      </div>
    </section>
  );
}

type ReviewQuestion = { field: BriefFieldId; text: string };

function getBriefReviewQuestions(fields: BriefFields, steps: typeof briefSteps, excluded: readonly BriefFieldId[], needsDueDate: boolean) {
  const questions: ReviewQuestion[] = [];
  const prompts: Partial<Record<BriefFieldId, string>> = {
    workingTitle: "What should we call the video?",
    description: "What is the video about?",
    platform: "Where will the video be shown?",
    videoType: "What type of video are we making?",
    callToAction: "What should viewers do after watching?",
    deadline: "When is the video due?",
  };
  for (const step of steps) {
    for (const id of briefStepFields[step.id] ?? []) {
      if (excluded.includes(id)) continue;
      const field = fields[id];
      const missing = id === "deadline" ? needsDueDate : isBriefFieldMissing(field) && (field.required || Boolean(field.value.trim()));
      if (missing) questions.push({ field: id, text: prompts[id] ?? field.label });
    }
  }
  if (!excluded.includes("deliverables") && fields.deliverables.value.trim()) {
    for (const version of parseDeliverables(fields.deliverables.value)) {
      const missingSpecs = [
        !version.name.trim() && "name", !version.platform.trim() && "platform",
        !(version.format === "Custom" ? version.customFormat : version.format).trim() && "format",
        (!version.duration || version.duration === "Custom" && !version.customMinutes && !version.customSeconds) && "duration",
      ].filter((name): name is string => Boolean(name));
      if (missingSpecs.length) questions.push({ field: "deliverables", text:
        `Choose the ${joinWithAnd(missingSpecs)} for ${version.name || "the additional version"}.` });
    }
  }
  return questions;
}

function BriefReviewRow({ title, count, action, children }: { title: string; count?: number; action?: ReactNode; children: ReactNode }) {
  return <section className="brief-review-row" aria-label={title}>
    <div className="brief-review-heading">
      <h3 className="headings-2xs-bold">
        {title}
        {count !== undefined && <span className="brief-review-count label-xs-semibold">
          {count}<span className="sr-only">{count === 1 ? " open decision" : " open decisions"}</span>
        </span>}
      </h3>
      {action}
    </div>
    <div className="brief-review-values paragraph-s">{children}</div>
  </section>;
}

function BriefReviewDetail({ action, children }: { action: ReactNode; children: ReactNode }) {
  return <div className="brief-review-detail">
    <div className="brief-review-values">{children}</div>
    {action && <div className="brief-review-action">{action}</div>}
  </div>;
}

function ProjectBriefReview({ fields, title, steps, excluded, logline, agreedDate, showDates, questions,
  pendingProposal, versionAgreements, onEditStep, onReviewField }: {
  fields: BriefFields;
  title: string;
  steps: typeof briefSteps;
  excluded: readonly BriefFieldId[];
  logline: Logline;
  agreedDate?: string;
  showDates: boolean;
  questions: ReviewQuestion[];
  pendingProposal?: DeliveryDateProposal | null;
  versionAgreements: Record<string, ProjectDeliveryAgreement>;
  onEditStep: (id: BriefStepId) => void;
  onReviewField: (id: BriefFieldId) => void;
}) {
  const value = (id: BriefFieldId) => excluded.includes(id) ? "" : fields[id].value.trim();
  const references = parseReferenceVideos(value("referenceVideos"));
  const description = value("description");
  const headline = value("workingTitle") || title;
  const intro = logline.status !== "out_of_sync" && !excluded.length ? logline.text.trim() || description : description;
  const rows = value("deliverables") ? parseDeliverables(value("deliverables"), value("deadline"), value("platform")) : [];
  const mainDate = showDates && formatBriefDate(agreedDate ? deliveryDateParts(agreedDate).date : briefDeliveryDate(fields));
  const creative = [
    ["Tone", parseTones(value("feeling")).join(", ")], ["Purpose", value("purpose")],
    ["Audience", joinWithAnd(parseAudienceList(value("audience")).filter(Boolean))],
    ["Viewer action", value("callToAction")],
  ].filter(([, answer]) => answer);
  const production = [
    ["Footage", formatLiveFootageSummary(value("liveFootage")) || value("liveFootage")],
    ["Voiceover", parseVoiceoverValue(value("voiceover")).filter(Boolean).join(" · ") || value("voiceover")],
  ].filter(([, answer]) => answer);
  const hasStep = (id: BriefStepId) => steps.some(step => step.id === id);
  const edit = (step: BriefStepId, label: string) => hasStep(step) ? (
    <IconButton aria-label={label} tooltipAlign="end" onClick={() => onEditStep(step)}>
      <DsIcon name="pencil-simple" size={14} />
    </IconButton>
  ) : null;
  const hasVideoType = hasStep("videoType");
  const hasDeliverables = hasStep("deliverablesTiming") && (!excluded.includes("deliverables") || showDates);
  const platform = value("platform");
  const firstQuestion = questions[0];

  return <section className="brief-project-review" aria-labelledby="brief-summary-title">
    <header className="brief-review-intro">
      <BriefReviewDetail action={edit("basics", "Edit description")}>
        <h2 id="brief-summary-title" className="headings-m-bold">{headline}</h2>
        {intro && intro !== headline ? <p className="paragraph-m">{intro}</p> : null}
        {description && description !== intro ? <p className="paragraph-s">{description}</p> : null}
      </BriefReviewDetail>
    </header>
    {hasVideoType || hasDeliverables ? (
      <BriefReviewRow title="What we’re making">
        {hasVideoType ? <BriefReviewDetail action={edit("videoType", "Edit video type")}>
          {value("videoType") ? <strong>{value("videoType")}</strong> : null}
          {platform && (!value("videoType") || !rows.some(row => row.isMain && row.platform === platform))
            ? <p>Platform · {formatPlatformForSentence(platform)}</p> : null}
          {!value("videoType") && !platform ? <p>Video type and platform to be decided.</p> : null}
        </BriefReviewDetail> : null}
        {hasDeliverables ? <BriefReviewDetail action={edit("deliverablesTiming", excluded.includes("deliverables") ? "Edit delivery date" : "Edit deliverables")}>
          {rows.map(row => {
            const duration = row.duration === "Custom" ? formatCustomDuration(row) : formatDurationLabel(row.duration);
            const agreement = versionAgreements[row.id];
            const versionDate = agreement?.agreedDate ? deliveryDateParts(agreement.agreedDate).date : row.deadline;
            const proposal = !row.isMain && agreement && getPendingDeliveryProposal(agreement);
            return <div key={row.id}>
              <strong>{[row.isMain ? "Main video" : row.name, duration, formatPlatformForSentence(row.platform)].filter(Boolean).join(" · ")}</strong>
              <p>{[row.customFormat || row.format, formatDeliverableCaptionSummary(row),
                showDates && !row.isMain && versionDate ? `Due ${formatBriefDate(versionDate)}` : ""].filter(Boolean).join(" · ")}</p>
              {row.notes ? <p>{row.notes}</p> : null}
              {showDates && proposal ? <BriefPendingDeliveryStatus proposal={proposal} /> : null}
            </div>;
          })}
          {mainDate ? <p>Delivery date · {mainDate}</p> : null}
          {showDates && pendingProposal ? <BriefPendingDeliveryStatus proposal={pendingProposal} /> : null}
          {!rows.length && !mainDate && !(showDates && pendingProposal) ? <p>{excluded.includes("deliverables")
            ? "Delivery date to be decided." : "Deliverables to be decided."}</p> : null}
        </BriefReviewDetail> : null}
      </BriefReviewRow>
    ) : null}
    {(["purposeAudience", "contentProduction", "similarVideos", "brandKit"] as const).some(hasStep) ? (
      <BriefReviewRow title="Creative direction">
        {hasStep("purposeAudience") ? <BriefReviewDetail action={edit("purposeAudience", "Edit audience and action")}>
          {creative.length ? creative.map(([label, answer]) => <p key={label}><strong>{label}</strong> · {answer}</p>)
            : <p>Audience and action to be decided.</p>}
        </BriefReviewDetail> : null}
        {hasStep("contentProduction") ? <BriefReviewDetail action={edit("contentProduction", "Edit footage and voiceover")}>
          {production.length ? production.map(([label, answer]) => <p key={label}><strong>{label}</strong> · {answer}</p>)
            : <p>Footage and voiceover to be decided.</p>}
        </BriefReviewDetail> : null}
        {hasStep("similarVideos") ? <BriefReviewDetail action={edit("similarVideos", references.length ? "Edit reference videos" : "Add reference videos")}>
          {references.length ? references.map(reference => {
            const href = getReferenceExternalHref(reference.source);
            return <p key={reference.id}><strong>Reference video</strong> · {href
              ? <a href={href} target="_blank" rel="noreferrer">{getReferenceDisplayTitle(reference)}</a>
              : getReferenceDisplayTitle(reference)}</p>;
          }) : <p>Reference videos</p>}
        </BriefReviewDetail> : null}
        {hasStep("brandKit") ? <BriefReviewDetail action={value("brandKit") ? edit("brandKit", "Edit brand kit") :
          <button type="button" className="timing-review-deadline-link label-s-semibold" onClick={() => onEditStep("brandKit")}>Choose brand kit</button>}>
          <p><strong>Brand kit</strong>{value("brandKit") ? ` · ${value("brandKit")}` : ""}</p>
        </BriefReviewDetail> : null}
      </BriefReviewRow>
    ) : null}
    {firstQuestion ? <BriefReviewRow title="Still to decide" count={questions.length} action={
      <button type="button" className="timing-review-deadline-link label-s-semibold" onClick={() => onReviewField(firstQuestion.field)}>Review</button>}>
      <ul>{questions.map((question, index) => <li key={`${question.field}-${index}`}>{question.text}</li>)}</ul>
    </BriefReviewRow> : null}
  </section>;
}

function BriefSummaryPage({
  onReferenceFile,
  agreedDeadline,
  pendingProposal,
  versionAgreements,
  onVersionDeadlineChange,
  fields,
  intro = briefSectionIntros.summary,
  logline,
  onConfirmField,
  onDeadlineChange,
  deadlineReadOnly = false,
  showDeliveryDates = true,
  onFieldChange,
  onGoToStep,
  studioName,
  summaryMissingCount,
  approvalGuidance,
}: {
  onReferenceFile?: (id: string, file: File) => void;
  agreedDeadline?: string;
  pendingProposal?: DeliveryDateProposal | null;
  versionAgreements?: Record<string, ProjectDeliveryAgreement>;
  onVersionDeadlineChange?: (rowId: string, date: string) => void;
  fields: BriefFields;
  intro?: BriefSectionIntroModel;
  logline: Logline;
  onConfirmField: (fieldId: BriefFieldId) => void;
  onDeadlineChange?: (date: string) => void;
  deadlineReadOnly?: boolean;
  showDeliveryDates?: boolean;
  onFieldChange: (fieldId: BriefFieldId, value: string) => void;
  onGoToStep: (stepId: BriefStepId) => void;
  studioName: string;
  summaryMissingCount?: number;
  approvalGuidance?: string;
}) {
  const [editingFieldId, setEditingFieldId] = useState<BriefSummaryEditTarget | null>(null);
  const [editingDeliverableCell, setEditingDeliverableCell] = useState<string | null>(null);
  const deliverableRows = parseDeliverables(fields.deliverables.value, fields.deadline.value, fields.platform.value);
  const primaryDeliverable = deliverableRows.find((row) => row.isMain) ?? deliverableRows[0] ?? createMainDeliverableRow();
  const summaryModel = createWrittenSummaryModel(fields, deliverableRows, primaryDeliverable, studioName, agreedDeadline);
  const summaryRef = useRef<HTMLElement | null>(null);
  const activeReviewRef = useRef<HTMLElement | null>(null);
  const [reviewDetail, setReviewDetail] = useState<string | null>(null);

  useEffect(() => {
    setReviewDetail(null);
    activeReviewRef.current?.classList.remove("brief-summary-review-target");
    activeReviewRef.current = null;
    return () => { activeReviewRef.current?.classList.remove("brief-summary-review-target"); };
  }, [fields, agreedDeadline]);

  function cycleUnconfirmedDetail(direction: "previous" | "next") {
    const seen = new Set<string>();
    const missingItems = Array.from(summaryRef.current?.querySelectorAll<HTMLElement>(summaryMissingSelector) ?? [])
      .filter((element) => {
        const key = element.dataset.reviewKey;
        if (!key) return true;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    if (!missingItems.length) return;

    const currentIndex = activeReviewRef.current ? missingItems.indexOf(activeReviewRef.current) : -1;
    const nextIndex = currentIndex < 0
      ? direction === "next" ? 0 : missingItems.length - 1
      : (currentIndex + (direction === "next" ? 1 : -1) + missingItems.length) % missingItems.length;
    const target = missingItems[nextIndex];
    activeReviewRef.current?.classList.remove("brief-summary-review-target");
    activeReviewRef.current = target;
    target.classList.add("brief-summary-review-target");
    const label = target.dataset.reviewLabel ?? target.textContent?.trim() ?? "Detail";
    setReviewDetail(`${nextIndex + 1} of ${missingItems.length} · ${label} · ${target.classList.contains("is-missing") ? "Missing detail" : "Needs confirmation"}`);
    target.focus({ preventScroll: true });
    target.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "center",
      inline: "nearest",
    });
  }

  function stopEditing() {
    setEditingFieldId(null);
  }

  function handleEditKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (event.key === "Enter" && event.currentTarget instanceof HTMLInputElement) {
      event.currentTarget.blur();
    }

    if (event.key === "Escape") {
      setEditingFieldId(null);
    }
  }

  function jumpToStep(target: BriefStepId) {
    onGoToStep(target === "deadline" ? "deliverablesTiming" : target);
  }

  return (
    <section className="brief-summary-page" aria-labelledby="brief-summary-title" ref={summaryRef}>
      <BriefSummaryLogline
        onReferenceFile={onReferenceFile}
        intro={intro}
        deliverableRows={deliverableRows}
        editingFieldId={editingFieldId}
        fields={fields}
        logline={logline}
        model={summaryModel}
        primaryDeliverable={primaryDeliverable}
        onChange={onFieldChange}
        onConfirm={onConfirmField}
        onEdit={setEditingFieldId}
        onStopEditing={stopEditing}
      />
      <BriefSummarySpecStrip specGroups={summaryModel.specGroups} onJump={jumpToStep} showDeliveryDates={showDeliveryDates}
        deadlineValue={agreedDeadline ? deliveryDateParts(agreedDeadline).date : briefDeliveryDate(fields)}
        pendingProposal={pendingProposal}
        deadlineReadOnly={deadlineReadOnly} allowClear={!agreedDeadline}
        onDeadlineChange={onDeadlineChange ?? ((deadline) => {
          if (!deadlineReadOnly) onFieldChange("deliverables", serialiseDeliverables(deliverableRows.map((row) => row.id === primaryDeliverable.id ? { ...row, deadline, usesProjectDeadline: false } : row)));
        })} />
      <section className="brief-summary-deliverables-panel" aria-labelledby="brief-summary-versions-title">
        <h2 id="brief-summary-versions-title" className="brief-summary-heading headings-2xs-bold">Additional versions</h2>
        <BriefSummaryDeliverablesTable
          versionAgreements={versionAgreements}
          onVersionDeadlineChange={onVersionDeadlineChange}
          deadlineReadOnly={deadlineReadOnly}
          showDeliveryDates={showDeliveryDates}
          legacyMainDeadline={briefDeliveryDate(fields)}
          mainPlatform={fields.platform.value}
          editingCell={editingDeliverableCell}
          onChange={(value) => onFieldChange("deliverables", value)}
          onEditCell={setEditingDeliverableCell}
          value={fields.deliverables.value}
        />
      </section>
      {summaryMissingCount !== undefined && summaryMissingCount > 0 ? (
        <BriefSummaryConfirmationNote
          missingCount={summaryMissingCount}
          approvalGuidance={approvalGuidance}
          reviewDetail={reviewDetail}
          onCycle={cycleUnconfirmedDetail}
        />
      ) : null}
    </section>
  );
}

function BriefSummaryConfirmationNote({
  approvalGuidance,
  missingCount,
  onCycle,
  reviewDetail,
}: {
  approvalGuidance?: string;
  missingCount: number;
  onCycle: (direction: "previous" | "next") => void;
  reviewDetail: string | null;
}) {
  return (
    <div className="brief-summary-confirmation-note label-s-semibold">
      {reviewDetail ? (
        <span>{missingCount} unconfirmed {missingCount === 1 ? "detail" : "details"}</span>
      ) : (
        <Button variant="ghost" size="S" onClick={() => onCycle("next")}>
          Review {missingCount} unconfirmed {missingCount === 1 ? "detail" : "details"}
        </Button>
      )}
      {approvalGuidance ? <span className="paragraph-s">{approvalGuidance}</span> : null}
      <div className="brief-summary-review-progress">
        <span className="brief-summary-review-detail label-s-semibold" role="status" aria-atomic="true">{reviewDetail}</span>
        {reviewDetail ? (
          <span className="brief-summary-confirmation-cycler" aria-label="Cycle unconfirmed details">
            <button
              className="brief-summary-confirmation-arrow"
              type="button"
              aria-label="Review previous unconfirmed detail"
              onClick={() => onCycle("previous")}
            >
              <DsIcon name="caret-left" size={14} />
            </button>
            <button
              className="brief-summary-confirmation-arrow"
              type="button"
              aria-label="Review next unconfirmed detail"
              onClick={() => onCycle("next")}
            >
              <DsIcon name="caret-right" size={14} />
            </button>
          </span>
        ) : null}
      </div>
    </div>
  );
}

type BriefSummaryEditTarget =
  | BriefFieldId
  | "logline"
  | "durationSlot"
  | "deadlineSlot"
  | "referenceTitleSlot"
  | "voiceGenderSlot"
  | "voiceNameSlot"
  | "voiceKindSlot";

type BriefSummarySpecId =
  | "brand-kit"
  | "captions"
  | "deadline"
  | "duration"
  | "format"
  | "platform"
  | "shoot-mode"
  | "video-type";

type BriefSummarySpec = {
  id: BriefSummarySpecId;
  confidence: ConfidenceState;
  value: string;
  target: BriefStepId;
};

type BriefSummarySpecGroup = {
  label: string;
  specs: BriefSummarySpec[];
};

type WrittenSummaryModel = {
  audience: string;
  brandKit: string;
  brandKitProse: string;
  callToAction: string;
  deadline: string;
  deadlineCountdown: string;
  deliverablesInline: string;
  duration: string;
  durationsJoined: string;
  platform: string;
  referenceTitle: string;
  referenceUrl: string;
  shootMode: string;
  shootModeProse: string;
  footageSource: string;
  specGroups: BriefSummarySpecGroup[];
  versionsLabel: string;
  videoType: string;
  videoTypeProse: string;
};

function BriefSummarySpecStrip({
  deadlineValue,
  pendingProposal,
  deadlineReadOnly,
  allowClear,
  onDeadlineChange,
  showDeliveryDates,
  onJump,
  specGroups,
}: {
  deadlineValue: string;
  pendingProposal?: DeliveryDateProposal | null;
  deadlineReadOnly: boolean;
  allowClear: boolean;
  onDeadlineChange: (date: string) => void;
  showDeliveryDates: boolean;
  onJump: (target: BriefStepId) => void;
  specGroups: BriefSummarySpecGroup[];
}) {
  const specOrder: BriefSummarySpecId[] = [
    "video-type",
    "duration",
    "deadline",
    "platform",
    "format",
    "captions",
    "shoot-mode",
    "brand-kit",
  ];
  const specs = specGroups.flatMap((group) => group.specs)
    .filter((spec) => showDeliveryDates || spec.id !== "deadline")
    .sort((first, second) => specOrder.indexOf(first.id) - specOrder.indexOf(second.id));

  return (
    <section className="brief-summary-spec-groups" aria-labelledby="brief-summary-main-title">
      <h2 id="brief-summary-main-title" className="brief-summary-heading headings-xs-bold">Main video details</h2>
      <BriefTableViewport className="brief-summary-spec-table-wrap" label="Main Video Details specifications">
        <table className="brief-deliverables-table brief-deliverables-table-summary brief-summary-spec-table">
          <thead>
            <tr>
              {specs.map((spec) => <BriefDeliverablesHeader key={spec.id} title={getSummarySpecHeading(spec.id)} />)}
            </tr>
          </thead>
          <tbody>
            <tr>
              {specs.map((spec) => (
                <td key={spec.id}>
                  <span className="brief-summary-narrow-label label-s" aria-hidden="true">{getSummarySpecHeading(spec.id)}</span>
                  {spec.id === "deadline" ? <div className="brief-delivery-date-stack"><span
                    className={`brief-summary-deadline-value${!spec.value ? " is-missing" : spec.confidence === "guess" ? " is-guess" : ""}`}
                    data-review-key="deadline" data-review-label="Main Video · Delivery date" tabIndex={-1}>
                    <BriskDatePicker ariaLabel="Main Video delivery date" value={deadlineValue} displayLabel={spec.value || "TBC"} placeholder="TBC" variant="summary"
                      portalToBody disabled={deadlineReadOnly} allowClear={allowClear} onChange={onDeadlineChange} />
                  </span>{pendingProposal ? <BriefPendingDeliveryStatus proposal={pendingProposal} /> : null}</div> : <button
                    className={`brief-summary-static-chip label-xs-semibold ${spec.value.trim() ? spec.confidence === "guess" ? "is-guess" : "" : "is-missing"}`}
                    data-review-key={spec.id === "video-type" ? "videoType" : spec.id === "duration" ? "durationSlot" : spec.id}
                    data-review-label={`Main Video · ${getSummarySpecHeading(spec.id)}`}
                    type="button"
                    aria-label={spec.value.trim()
                      ? `${spec.confidence === "guess" ? "Review" : "Edit"} ${getSummarySpecHeading(spec.id)}`
                      : `Add ${getSummarySpecHeading(spec.id).toLocaleLowerCase("en-AU")}`}
                    onClick={() => onJump(spec.target)}
                  >
                    {spec.value.trim() ? spec.value : `+ Add ${getSummarySpecHeading(spec.id).toLocaleLowerCase("en-AU")}`}
                  </button>}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </BriefTableViewport>
    </section>
  );
}

function getSummarySpecHeading(id: BriefSummarySpecId) {
  const headings: Record<BriefSummarySpecId, string> = {
    "brand-kit": "Brand kit",
    captions: "Captions",
    deadline: "Delivery date",
    duration: "Duration",
    format: "Format",
    platform: "Platform",
    "shoot-mode": "Shoot mode",
    "video-type": "Video type",
  };

  return headings[id];
}

function referencePosterKey(id: string) {
  return `brisk-brief-reference-poster:${id}`;
}

async function saveReferencePoster(id: string, file: File) {
  const frame = await captureVideoPoster(file, 480);
  if (frame) {
    const key = referencePosterKey(id);
    try {
      window.localStorage.setItem(key, frame);
      window.dispatchEvent(new Event(key));
    } catch { /* The original reference still works when local storage is full. */ }
  }
  return frame;
}

function BriefSummaryReferenceVideo({ video, needsConfirmation, onConfirm }: {
  video: ReferenceVideoCard;
  needsConfirmation: boolean;
  onConfirm: () => void;
}) {
  const embedUrl = getReferenceEmbedUrl(video.source);
  const videoUrl = getReferenceVideoUrl(video.source);
  const href = getReferenceExternalHref(video.source);
  const title = getReferenceDisplayTitle(video);

  const inputRef = useRef<HTMLInputElement>(null);
  const [poster, setPoster] = useState("");
  const [feedback, setFeedback] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const key = referencePosterKey(video.id);
    const refresh = () => {
      try { setPoster(window.localStorage.getItem(key) ?? ""); } catch { setPoster(""); }
    };
    refresh();
    window.addEventListener(key, refresh);
    return () => window.removeEventListener(key, refresh);
  }, [video.id]);

  async function restorePreview(file?: File) {
    if (!file) return;
    if (file.name !== video.source) {
      setFeedback(`Choose ${video.source} to preview this reference.`);
      return;
    }
    setLoading(true);
    setFeedback("");
    const frame = await saveReferencePoster(video.id, file);
    if (frame) setPoster(frame);
    else setFeedback("This file could not be previewed.");
    setLoading(false);
  }

  return (
    <div className="brief-summary-reference-item">
      {embedUrl || videoUrl ? (
        <div className="brief-summary-reference-video">
          <div className="brief-summary-reference-media">
            {embedUrl ? (
              <iframe title={title} src={embedUrl} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen />
            ) : <video controls preload="metadata" src={videoUrl} aria-label={title} />}
          </div>
        </div>
      ) : poster ? (
        <img className="brief-summary-reference-poster" src={poster} alt={`Frame from ${title}`} />
      ) : (
        <div className="brief-reference-thumb brief-summary-file-preview">
          <DsIcon name="film-strip" size={40} />
          {href ? <a href={href} className="brief-summary-reference-link label-s-semibold" target="_blank" rel="noreferrer">Open video</a> : (
            <>
              <Button size="S" variant="secondary" disabled={loading} onClick={() => inputRef.current?.click()}>
                {loading ? "Loading preview…" : "Load preview"}
              </Button>
              <input ref={inputRef} type="file" accept="video/*" hidden aria-label={`Load preview for ${title}`}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  void restorePreview(file);
                }} />
              {feedback ? <span className="label-xs" role="status">{feedback}</span> : null}
            </>
          )}
        </div>
      )}
      <div className="brief-summary-reference-caption label-xs">
        {needsConfirmation ? (
          <button type="button" className="is-guess" onClick={onConfirm}
            data-review-key="referenceTitleSlot" data-review-label="Video concept · Reference"
            aria-label={`Confirm reference video ${title}`}>{title}</button>
        ) : href ? (
          <a href={href} target="_blank" rel="noreferrer">{title}</a>
        ) : <span>{title}</span>}
      </div>
    </div>
  );
}

function BriefWrittenSlot({
  className,
  editingFieldId,
  editor,
  editTarget,
  field,
  label,
  missingLabel = label,
  onConfirm,
  onEdit,
  onStopEditing,
  value,
}: {
  className?: "hero" | "supporting";
  editingFieldId: BriefSummaryEditTarget | null;
  editor: ReactNode;
  editTarget: BriefSummaryEditTarget;
  field: BriefField;
  label: string;
  missingLabel?: string;
  onConfirm: (fieldId: BriefFieldId) => void;
  onEdit: (fieldId: BriefSummaryEditTarget) => void;
  onStopEditing: () => void;
  value: string;
}) {
  const isEditing = editingFieldId === editTarget;
  const isGuess = field.confidence === "guess";
  const isMissing = !value.trim();
  const editorRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isEditing) {
      return;
    }

	    function handlePointerDown(event: PointerEvent) {
	      const target = event.target;
	
	      if (target instanceof Node && editorRef.current?.contains(target)) {
	        return;
	      }

	      if (target instanceof Element && target.closest(".brisk-select-menu")) {
	        return;
	      }
	
	      onStopEditing();
	    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) {
        onStopEditing();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isEditing, onStopEditing]);

  if (isEditing) {
    const Editor = className === "hero" ? "div" : "span";
    return (
      <Editor className="brief-written-inline-editor" ref={(element) => { editorRef.current = element; }}>
        {editor}
      </Editor>
    );
  }

  const Slot = className === "hero" ? "span" : "button";

  return (
    <Slot
      className={`brief-written-slot ${className ?? ""} ${isGuess ? "is-guess" : ""} ${isMissing ? "is-missing" : ""}`}
      data-review-key={editTarget}
      data-review-label={`${className === "hero" ? "Video concept · " : ""}${label}`}
      type={Slot === "button" ? "button" : undefined}
      role={Slot === "span" ? "button" : undefined}
      tabIndex={Slot === "span" ? 0 : undefined}
      aria-label={isMissing ? label : isGuess ? `Confirm ${label}` : `Edit ${label}`}
      onKeyDown={Slot === "span" ? (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.currentTarget.click();
        }
      } : undefined}
      onClick={() => {
        if (!isMissing && isGuess) {
          onConfirm(field.id);
          return;
        }

        onEdit(editTarget);
      }}
    >
      {value.trim() ? value : <BriefWrittenMissingControl label={missingLabel} />}
    </Slot>
  );
}

function BriefWrittenMissingControl({ label }: { label: string }) {
  return (
    <span className="brief-written-missing-control" aria-hidden="true">
      <DsIcon name="plus" size={12} />
      <span>{label}</span>
    </span>
  );
}

function createWrittenSummaryModel(
  fields: BriefFields,
  deliverableRows: DeliverableRow[],
  primaryDeliverable: DeliverableRow,
  studioName: string,
  agreedDeadline?: string,
): WrittenSummaryModel {
  const videoTypes = parseMultiSelectValue(fields.videoType.value);
  const referenceVideos = parseReferenceVideos(fields.referenceVideos.value);
  const referenceVideo = referenceVideos[0];
  const audiences = parseAudienceList(fields.audience.value).filter(Boolean);
  const [footageChoices, shooterChoice, filmingContentChoices] = parseLiveFootageValue(fields.liveFootage.value);
  const platform = primaryDeliverable.platform || fields.platform.value;
  const deadlineValue = agreedDeadline ? deliveryDateParts(agreedDeadline).date : briefDeliveryDate(fields);
  const deadline = formatBriefDate(deadlineValue);
  const shortDeadline = formatBriefShortDate(deadlineValue);
  const deadlineCountdown = formatDeadlineCountdown(deadlineValue);
  const duration = primaryDeliverable.duration === "Custom"
    ? formatCustomDuration(primaryDeliverable)
    : formatDurationLabel(primaryDeliverable.duration);
  const videoType = videoTypes.length > 0 ? videoTypes.join(" + ") : fields.videoType.value;
  const usesExistingFootage = footageChoices.includes("Use existing");
  const usesNewFootage = footageChoices.includes("Shoot new");
  const shootMode = usesExistingFootage && usesNewFootage
    ? "Existing and new footage"
    : usesNewFootage
      ? "New footage"
      : usesExistingFootage
        ? "Existing footage"
        : "";
  const shootModeDetail = usesNewFootage
    ? [
        filmingContentChoices.join(" + "),
        shooterChoice === "Studio shoots" ? `${studioName} shoots` : shooterChoice,
      ].filter(Boolean).join(" · ")
    : "Shoot mode";
  const footageSource = shootMode;
  const platformDisplay = formatPlatformForSentence(platform);
  const captionsState = formatDeliverableCaptionSummary(primaryDeliverable);
  const durationsJoined = deliverableRows
    .map((row) => (row.duration === "Custom" ? formatCustomDuration(row) : formatDurationLabel(row.duration)))
    .filter(Boolean)
    .join(" + ");
  const safeReferenceTitle = referenceVideo ? getReferenceDisplayTitle(referenceVideo) : "";

  return {
    audience: proseCase(joinWithAnd(audiences)),
    brandKit: fields.brandKit.value,
    brandKitProse: proseCase(fields.brandKit.value),
    callToAction: sentenceCase(getShortOptionLabel(fields.callToAction.value)),
    deadline,
    deadlineCountdown,
    deliverablesInline: formatDeliverablesInline(deliverableRows),
    duration,
    durationsJoined,
    platform: platformDisplay,
    referenceTitle: safeReferenceTitle,
    referenceUrl: referenceVideo?.source ?? "",
    shootMode,
    shootModeProse: sentenceCase(proseCase(shootMode)),
    footageSource,
    specGroups: [
      {
        label: "MAIN VIDEO",
        specs: [
          {
            id: "duration",
            confidence: fields.deliverables.confidence,
            value: duration,
            target: "deliverablesTiming",
          },
          {
            id: "platform",
            confidence: fields.deliverables.value && primaryDeliverable.platform ? fields.deliverables.confidence : fields.platform.confidence,
            value: platformDisplay,
            target: fields.deliverables.value && primaryDeliverable.platform ? "deliverablesTiming" : "videoType",
          },
          {
            id: "format",
            confidence: fields.deliverables.confidence,
            value: primaryDeliverable.format,
            target: "deliverablesTiming",
          },
          {
            id: "captions",
            confidence: fields.deliverables.confidence,
            value: captionsState,
            target: "deliverablesTiming",
          },
          {
            id: "deadline",
            confidence: agreedDeadline ? "confident" : primaryDeliverable.deadline ? fields.deliverables.confidence : fields.deadline.confidence,
            value: shortDeadline,
            target: "deadline",
          },
        ],
      },
      {
        label: "PRODUCTION",
        specs: [
          {
            id: "video-type",
            confidence: fields.videoType.confidence,
            value: videoType,
            target: "videoType",
          },
          {
            id: "shoot-mode",
            confidence: fields.liveFootage.confidence,
            value: shootMode,
            target: "contentProduction",
          },
          {
            id: "brand-kit",
            confidence: fields.brandKit.confidence,
            value: fields.brandKit.value,
            target: "brandKit",
          },
        ],
      },
    ],
    versionsLabel: `${deliverableRows.length} ${deliverableRows.length === 1 ? "version" : "versions"}`,
    videoType,
    videoTypeProse: proseCase(videoType).replace(/\bshort-form \/ reels\b/gi, "reel"),
  };
}

function getShortOptionLabel(value: string) {
  return value.split(" - ")[0]?.trim() ?? value;
}

function proseCase(value: string) {
  const preserveWords = new Set([
    "AI",
    "B2B",
    "Facebook",
    "Instagram",
    "LinkedIn",
    "Loom",
    "SRT",
    "TikTok",
    "TV",
    "X",
    "YouTube",
  ]);

  return value
    .split(/(\s+|\/)/)
    .map((part) => {
      if (!part.trim() || part === "/") {
        return part;
      }

      const cleanPart = part.replace(/[().,]/g, "");

      if (preserveWords.has(cleanPart) || /[A-Z].*[A-Z]/.test(cleanPart)) {
        return part;
      }

      return part.toLowerCase();
    })
    .join("");
}

function sentenceCase(value: string) {
  if (!value.trim()) {
    return "";
  }

  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatBriefApprovalDate(date: Date) {
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function withBriefApprovalToast(href: string, scriptWriter: string) {
  const [pathWithQuery, hash] = href.split("#");
  const [path, queryString] = pathWithQuery.split("?");
  const params = new URLSearchParams(queryString);
  params.set("briefApproved", "1");
  params.set("scriptWriter", scriptWriter);
  const query = params.toString();
  return `${path}${query ? `?${query}` : ""}${hash ? `#${hash}` : ""}`;
}

function formatBriefShortDate(value: string) {
  const date = parseBriefDateValue(value);

  if (!date) {
    return "";
  }

  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(date);
}

function formatDeadlineCountdown(value: string) {
  const targetDate = parseBriefDateValue(value);

  if (!targetDate) {
    return "";
  }

  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const targetStart = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
  const dayDifference = Math.round((targetStart.getTime() - todayStart.getTime()) / 86_400_000);

  if (dayDifference === 0) {
    return "today";
  }

  if (dayDifference === 1) {
    return "tomorrow";
  }

  if (dayDifference > 1) {
    return `${dayDifference} days away`;
  }

  if (dayDifference === -1) {
    return "yesterday";
  }

  return `${Math.abs(dayDifference)} days ago`;
}

function formatDeliverablesInline(rows: DeliverableRow[]) {
  const deliverableSummaries = rows.map((row) => {
    const platform = formatPlatformForSentence(row.platform);
    const format = row.customFormat || row.format;
    const duration = row.duration === "Custom" ? formatCustomDuration(row) : formatDurationLabel(row.duration);
    const captions = formatCaptionsForSentence(row);
    const details = [platform, duration, format.toLowerCase(), captions].filter(Boolean).join(", ");

    return `1× ${row.name} (${details})`;
  });

  return joinWithAnd(deliverableSummaries);
}

function joinWithAnd(items: string[]) {
  if (items.length <= 1) {
    return items[0] ?? "";
  }

  if (items.length === 2) {
    return `${items[0]} and ${items[1]}`;
  }

  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function formatPlatformForSentence(value: string) {
  const cleanValue = value.replace(/\s+\(Main\)$/u, "");

  if (value === "YouTube (Main)") {
    return "YouTube";
  }

  if (value === "Instagram (Reels)") {
    return "Instagram";
  }

  return cleanValue;
}

function formatCaptionsForSentence(row: DeliverableRow) {
  const options = getDeliverableCaptionOptions(row);

  if (options.includes("None")) {
    return "captions off";
  }

  if (options.includes("SRT file") && options.includes("Baked in captions")) {
    return "SRT file and baked-in captions";
  }

  if (options.includes("SRT file")) {
    return "SRT file";
  }

  return "captions on";
}

function formatCustomDuration(row: DeliverableRow) {
  const minutes = row.customMinutes ? formatDurationPart(row.customMinutes, "min", "mins") : "";
  const seconds = row.customSeconds ? formatDurationPart(row.customSeconds, "sec", "secs") : "";

  return [minutes, seconds].filter(Boolean).join(" ") || "Custom";
}

function formatDurationLabel(value: string) {
  if (!value.trim() || value === "Custom") {
    return value;
  }

  return value
    .replace(/(\d+)m/gu, (_, amount: string) => formatDurationPart(amount, "min", "mins"))
    .replace(/(\d+)s/gu, (_, amount: string) => formatDurationPart(amount, "sec", "secs"));
}

function formatDurationModifier(value: string) {
  const trimmedValue = value.trim();
  const minutesAndSecondsMatch = trimmedValue.match(/^(\d+)\s+mins?\s+(\d+)\s+secs?$/u);

  if (minutesAndSecondsMatch) {
    return `${minutesAndSecondsMatch[1]}-minute ${minutesAndSecondsMatch[2]}-second`;
  }

  const minutesMatch = trimmedValue.match(/^(\d+)\s+mins?$/u);

  if (minutesMatch) {
    return `${minutesMatch[1]}-minute`;
  }

  const secondsMatch = trimmedValue.match(/^(\d+)\s+secs?$/u);

  if (secondsMatch) {
    return `${secondsMatch[1]}-second`;
  }

  return trimmedValue;
}

function formatDurationPart(amount: string, singular: string, plural: string) {
  return `${amount} ${amount === "1" ? singular : plural}`;
}

function BriefSummaryLogline({
  onReferenceFile,
  deliverableRows,
  editingFieldId,
  fields,
  intro,
  logline,
  model,
  onChange,
  onConfirm,
  onEdit,
  onStopEditing,
  primaryDeliverable,
}: {
  onReferenceFile?: (id: string, file: File) => void;
  deliverableRows: DeliverableRow[];
  editingFieldId: BriefSummaryEditTarget | null;
  fields: BriefFields;
  intro: BriefSectionIntroModel;
  logline: Logline;
  model: WrittenSummaryModel;
  onChange: (fieldId: BriefFieldId, value: string) => void;
  onConfirm: (fieldId: BriefFieldId) => void;
  onEdit: (fieldId: BriefSummaryEditTarget) => void;
  onStopEditing: () => void;
  primaryDeliverable: DeliverableRow;
}) {
  const referenceVideos = parseReferenceVideos(fields.referenceVideos.value);
  const editingReferences = editingFieldId === "referenceTitleSlot";
  const referencesId = useId();
  const referenceActionRef = useRef<HTMLButtonElement>(null);
  const selectedVideoType = parseMultiSelectValue(fields.videoType.value)[0] ?? "";

  function updatePrimaryDeliverable(updates: Partial<DeliverableRow>) {
    const rows = deliverableRows.length > 0 ? deliverableRows : [primaryDeliverable];
    const nextRows = rows.map((row, index) => (index === 0 || row.isMain ? { ...row, ...updates } : row));

    onChange("deliverables", serialiseDeliverables(nextRows));
  }

  return (
    <div className="brief-summary-logline">
      <div className="brief-summary-logline-prose paragraph-m">
        <div className="brief-summary-concept-copy">
          <BriefSectionIntro intro={intro} titleId="brief-summary-title" />
          <div>
            A{" "}
            <BriefWrittenSlot
              className="hero"
              editTarget="durationSlot"
              editingFieldId={editingFieldId}
              field={fields.deliverables}
              label="Duration"
              value={formatDurationModifier(model.duration)}
              onConfirm={onConfirm}
              onEdit={onEdit}
              onStopEditing={onStopEditing}
              editor={
                <BriefDeliverableDurationControl
                  autoOpen
                  row={primaryDeliverable}
                  onChange={(updates) => {
                    updatePrimaryDeliverable(updates);

                    if (updates.duration !== "Custom") {
                      onStopEditing();
                    }
                  }}
                />
              }
            />{" "}
            <BriefWrittenSlot
              className="hero"
              editTarget="videoType"
              editingFieldId={editingFieldId}
              field={fields.videoType}
              label="Video type"
              value={model.videoTypeProse}
              onConfirm={onConfirm}
              onEdit={onEdit}
              onStopEditing={onStopEditing}
              editor={
                <BriefInlineSelect
                  autoOpen
                  ariaLabel="Choose video type"
                  options={briefVideoTypeDetails.map((videoType) => videoType.name)}
                  placeholder="Choose video type"
                  value={selectedVideoType}
                  onChange={(value) => onChange("videoType", value)}
                  onCommit={onStopEditing}
                />
              }
            />{" "}
            for{" "}
            <BriefWrittenSlot
              className="hero"
              editTarget="audience"
              editingFieldId={editingFieldId}
              field={fields.audience}
              label="Audience"
              value={model.audience}
              onConfirm={onConfirm}
              onEdit={onEdit}
              onStopEditing={onStopEditing}
              editor={
                <BriefAudienceList
                  autoOpen
                  value={fields.audience.value}
                  onChange={(value) => onChange("audience", value)}
                />
              }
            />
            .
          </div>
          <div className="brief-summary-call-to-action paragraph-s">
            Call to action:{" "}
            <BriefWrittenSlot
              className="hero"
              editTarget="callToAction"
              editingFieldId={editingFieldId}
              field={fields.callToAction}
              label="Call to action"
              value={model.callToAction}
              onConfirm={onConfirm}
              onEdit={onEdit}
              onStopEditing={onStopEditing}
              editor={
                <BriefInlineSelect
                  autoOpen
                  ariaLabel="Choose call to action"
                  getOptionLabel={getBriefCallToActionDisplayLabel}
                  options={briefCallToActionOptions}
                  placeholder="Choose call to action"
                  value={fields.callToAction.value}
                  onChange={(value) => onChange("callToAction", value)}
                  onCommit={onStopEditing}
                />
              }
            />
          </div>
        </div>
        <div className="brief-summary-reference-manager" id="brief-summary-reference-video">
          <div className="brief-summary-reference-header">
            <span className="label-s">Reference videos</span>
            <button
              ref={referenceActionRef}
              hidden={editingReferences}
              type="button"
              className={`brief-summary-reference-link label-xs-semibold${referenceVideos.length || editingReferences ? "" : " brief-summary-add-references is-missing"}`}
              aria-label={referenceVideos.length ? "Edit reference videos" : "Add reference videos"}
              aria-controls={referencesId}
              aria-expanded={editingReferences}
              data-review-key="referenceTitleSlot"
              data-review-label="Video concept · Reference"
              onClick={() => onEdit("referenceTitleSlot")}
            >
              {referenceVideos.length ? "Edit" : "Add reference videos"}
            </button>
          </div>
          <div id={referencesId}>
            {editingReferences ? (
              <BriefReferenceVideosField
                onReferenceFile={onReferenceFile}
                autoFocus
                value={fields.referenceVideos.value}
                onChange={(value) => onChange("referenceVideos", value)}
              />
            ) : referenceVideos.length > 0 ? (
              <div className="brief-summary-reference-videos">
                {referenceVideos.slice(0, 3).map((video, index) => (
                  <BriefSummaryReferenceVideo key={video.id} video={video}
                    needsConfirmation={index === 0 && fields.referenceVideos.confidence === "guess"}
                    onConfirm={() => onConfirm("referenceVideos")} />
                ))}
              </div>
            ) : null}
          </div>
          {editingReferences && (
            <div className="brief-summary-reference-footer">
              <span className="paragraph-s" role="status">
                {referenceVideos.length} {referenceVideos.length === 1 ? "reference" : "references"} in this brief
              </span>
              <Button size="S" variant="primary" onClick={() => {
                onStopEditing();
                requestAnimationFrame(() => referenceActionRef.current?.focus());
              }}>
                Done
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function BriefSummaryStatusDot({
  label,
  onRegenerate,
  status,
}: {
  label: string;
  onRegenerate: () => void;
  status: ConfidenceState;
}) {
  const [isRegenerating, setIsRegenerating] = useState(false);
  const statusLabel = status === "guess" ? "Uncertain" : confidenceChipLabels[status].label;

  function handleRegenerate() {
    setIsRegenerating(true);
    onRegenerate();
    window.setTimeout(() => setIsRegenerating(false), 420);
  }

  return (
    <BriefStatusDotControl
      isRegenerating={isRegenerating}
      label={label}
      onRegenerate={handleRegenerate}
      status={status}
      statusLabel={statusLabel}
    />
  );
}

function BriefStatusDotControl({
  isRegenerating,
  label,
  onEdit,
  onRegenerate,
  status,
  statusLabel,
}: {
  isRegenerating: boolean;
  label: string;
  onEdit?: () => void;
  onRegenerate: () => void;
  status: ConfidenceState;
  statusLabel: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const controlRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function closeOnPointerDown(event: PointerEvent) {
      const target = event.target;

      if (target instanceof Node && controlRef.current?.contains(target)) {
        return;
      }

      setIsOpen(false);
    }

    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnPointerDown, true);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("pointerdown", closeOnPointerDown, true);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  return (
    <span className={`brief-status-dot-wrap ${isOpen ? "is-open" : ""}`} ref={controlRef}>
      <button
        className={`brief-status-dot confidence-${status} ${isRegenerating ? "is-regenerating" : ""}`}
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={`Open AI suggestion actions for ${label}. Currently ${statusLabel}.`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setIsOpen((currentValue) => !currentValue);
        }}
      >
        <DsIcon name="sparkle" size={12} />
      </button>
      <span className="brief-status-mini-tooltip label-xs-semibold" role="tooltip">
        AI suggestion
      </span>
      {isOpen ? (
        <span className="brief-status-popover" role="dialog" aria-label={`${label} AI suggestion`}>
          <span className="brief-status-popover-copy label-xs-semibold">Suggested from your brief</span>
          <span className="brief-status-popover-actions">
            {onEdit ? (
              <button
                className="brief-status-popover-action"
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setIsOpen(false);
                  onEdit();
                }}
              >
                <DsIcon name="pencil-simple" size={13} />
                <span>Change</span>
              </button>
            ) : null}
            <button
              className="brief-status-popover-action"
              type="button"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setIsOpen(false);
                onRegenerate();
              }}
            >
              <span className={`brief-status-tooltip-icon ${isRegenerating ? "is-regenerating" : ""}`}>
                <DsIcon name="arrow-clockwise" size={14} />
              </span>
              <span>Try another</span>
            </button>
          </span>
        </span>
      ) : null}
    </span>
  );
}

function getSummaryLoglineConfidence(fields: BriefFields, model: WrittenSummaryModel, logline: Logline): ConfidenceState {
  const requiredValues = [
    model.duration,
    model.videoTypeProse,
    model.audience,
    model.callToAction,
    model.referenceTitle,
  ];

  if (requiredValues.some((value) => !value.trim())) {
    return "missing";
  }

  const sourceFields = [
    fields.deliverables,
    fields.videoType,
    fields.audience,
    fields.callToAction,
    fields.referenceVideos,
  ];

  if (logline.status === "out_of_sync" || sourceFields.some((field) => field.confidence === "guess")) {
    return "guess";
  }

  return "confident";
}

function BriefSummaryContainer({
  children,
  onDeepEdit,
  onRegenerate,
  title,
}: {
  children: ReactNode;
  onDeepEdit: () => void;
  onRegenerate: () => void;
  title: string;
}) {
  return (
    <section className="brief-summary-card" aria-labelledby={`summary-${slugify(title)}`}>
      <header className="brief-summary-card-header">
        <h3 id={`summary-${slugify(title)}`}>{title}</h3>
        <div className="brief-summary-card-actions">
          <button
            className="brief-field-regenerate"
            type="button"
            aria-label={`Regenerate ${title}`}
            data-tooltip={`Regenerate ${title}`}
            onClick={onRegenerate}
          >
            <DsIcon name="arrows-clockwise" size={15} />
          </button>
          <button
            className="brief-summary-edit-section"
            type="button"
            aria-label={`Edit ${title}`}
            data-tooltip={`Edit ${title}`}
            onClick={onDeepEdit}
          >
            <DsIcon name="pencil-simple" size={15} />
          </button>
        </div>
      </header>
      <div className="brief-summary-card-body">{children}</div>
    </section>
  );
}

function BriefSummaryReadField({
  children,
  field,
  label,
  onConfirm,
  onRegenerate,
}: {
  children: ReactNode;
  field: BriefField;
  label?: string;
  onConfirm: (fieldId: BriefFieldId) => void;
  onRegenerate: (fieldId: BriefFieldId) => void;
}) {
  const readFieldRef = useRef<HTMLDivElement | null>(null);

  function focusReadFieldControl() {
    onConfirm(field.id);
    const editableArea = Array.from(readFieldRef.current?.children ?? []).find(
      (child) => child instanceof HTMLElement && !child.classList.contains("brief-summary-field-label"),
    );

    activateBriefEditableControl(editableArea instanceof HTMLElement ? editableArea : readFieldRef.current);
  }

  return (
    <div data-search-brief-field={field.id} className="brief-summary-read-field" ref={readFieldRef}>
      <div className="brief-summary-field-label">
        <span className="label-s-semibold">{label ?? field.label}</span>
        <BriefFieldStatusDot field={field} onEdit={focusReadFieldControl} onRegenerate={onRegenerate} />
      </div>
      {children}
    </div>
  );
}

function BriefSummaryPair({
  children,
  editingFieldId,
  field,
  label,
  onChange,
  onConfirm,
  onEdit,
  onKeyDown,
  onRegenerate,
  onStopEditing,
}: {
  children?: ReactNode;
  editingFieldId: BriefFieldId | "logline" | null;
  field: BriefField;
  label?: string;
  onChange: (fieldId: BriefFieldId, value: string) => void;
  onConfirm: (fieldId: BriefFieldId) => void;
  onEdit: (fieldId: BriefFieldId) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onRegenerate: (fieldId: BriefFieldId) => void;
  onStopEditing: () => void;
}) {
  const isEditing = editingFieldId === field.id;

  return (
    <div data-search-brief-field={field.id} className="brief-summary-pair">
      <div className="brief-summary-pair-label">
        <span className="label-s-semibold">{label ?? field.label}</span>
        <BriefFieldStatusDot field={field} onEdit={() => onEdit(field.id)} onRegenerate={onRegenerate} />
      </div>
      <div className="brief-summary-pair-value">
        {isEditing ? (
          children ?? (
            <input
              autoFocus
              className="brief-summary-inline-input label-s"
              value={field.value}
              onBlur={onStopEditing}
              onChange={(event) => onChange(field.id, event.target.value)}
              onKeyDown={onKeyDown}
            />
          )
        ) : (
          <BriefSummaryValueButton value={field.value} onClick={() => onEdit(field.id)} />
        )}
      </div>
    </div>
  );
}

function BriefSummaryValueButton({
  onClick,
  value,
}: {
  onClick: () => void;
  value: string;
}) {
  return value.trim() ? (
    <button className="brief-summary-value-button label-s" type="button" onClick={onClick}>
      {value}
    </button>
  ) : (
    <button className="brief-summary-empty-button label-s" type="button" onClick={onClick}>
      <BriefSummaryEmptyValue />
    </button>
  );
}

function BriefSummaryEmptyValue() {
  return (
    <span className="brief-summary-empty-value">
      - Not set - <span>+ Add</span>
    </span>
  );
}

function BriefSummaryDeliverablesTable({
  deadlineReadOnly = false,
  showDeliveryDates,
  legacyMainDeadline,
  mainPlatform,
  versionAgreements,
  onVersionDeadlineChange,
  editingCell,
  onChange,
  onEditCell,
  value,
}: {
  deadlineReadOnly?: boolean;
  showDeliveryDates: boolean;
  legacyMainDeadline: string;
  mainPlatform: string;
  versionAgreements?: Record<string, ProjectDeliveryAgreement>;
  onVersionDeadlineChange?: (rowId: string, date: string) => void;
  editingCell: string | null;
  onChange: (value: string) => void;
  onEditCell: (cellId: string | null) => void;
  value: string;
}) {
  const rows = parseDeliverables(value, legacyMainDeadline, mainPlatform);
  const additionalRows = rows.filter((row) => !row.isMain);

  function updateRows(nextRows: DeliverableRow[]) {
    onChange(serialiseDeliverables(nextRows));
  }

  function updateRow(rowId: string, updates: Partial<DeliverableRow>) {
    updateRows(rows.map((row) => (row.id === rowId ? { ...row, ...updates } : row)));
  }

  function addRow() {
    const rowNames = ["Platform cutdown", "Square cut", "Shorts cut", "Paid social cut"];
    const nextName = rowNames[additionalRows.length] ?? `Version ${additionalRows.length + 2}`;

    updateRows([...rows, createBlankDeliverableRow(nextName, "")]);
  }

  return (
    <div className="brief-summary-deliverables">
      {additionalRows.length > 0 ? (
        <>
          <BriefTableViewport className="brief-summary-version-table-wrap" label="Additional version specifications">
          <table className={`brief-deliverables-table brief-deliverables-table-summary brief-summary-version-table${showDeliveryDates ? " has-delivery-dates" : ""}`}>
            <thead>
              <tr>
                <BriefDeliverablesHeader title="Deliverable" />
                {showDeliveryDates ? <BriefDeliverablesHeader title="Delivery date" /> : null}
                <BriefDeliverablesHeader title="Duration" />
                <BriefDeliverablesHeader title="Platform" />
                <BriefDeliverablesHeader title="Format" />
                <BriefDeliverablesHeader title="Captions" />
              </tr>
            </thead>
            <tbody>
              {additionalRows.map((row, index) => (
                <tr key={row.id}>
                  <td>
                    <span className="brief-summary-deliverable-name">
                      <span className="brief-summary-deliverable-number label-xs-semibold" aria-hidden="true">
                        {index + 1}
                      </span>
                      <span className="brief-deliverable-main-name label-s-semibold">{row.name}</span>
                    </span>
                  </td>
                  {showDeliveryDates ? <td className="brief-deliverable-date-cell"><div className="brief-delivery-date-stack">
                    <BriefVersionDeadline name={row.name} variant="summary"
                      value={versionAgreements?.[row.id]?.agreedDate ? deliveryDateParts(versionAgreements[row.id].agreedDate!).date : row.deadline}
                      readOnly={deadlineReadOnly} allowClear={!onVersionDeadlineChange || !row.deadline && !versionAgreements?.[row.id]?.agreedDate}
                      onChange={(deadline) => { if (deadlineReadOnly) return; if (onVersionDeadlineChange) onVersionDeadlineChange(row.id, deadline);
                        else updateRow(row.id, { deadline, usesProjectDeadline: false }); }} />
                    {versionAgreements?.[row.id] && getPendingDeliveryProposal(versionAgreements[row.id])
                      ? <BriefPendingDeliveryStatus proposal={getPendingDeliveryProposal(versionAgreements[row.id])!}
                        onReview={!deadlineReadOnly ? () => onVersionDeadlineChange?.(row.id, deliveryDateParts(versionAgreements[row.id].agreedDate ?? "").date) : undefined} /> : null}
                  </div></td> : null}
                  <td>
                    {editingCell === `${row.id}:duration` ? (
                      <BriefDeliverableDurationControl
                        autoOpen
                        row={row}
                        onChange={(updates) => {
                          updateRow(row.id, updates);
                          onEditCell(null);
                        }}
                      />
                    ) : (
                      <button
                        className={`brief-summary-static-chip label-xs-semibold ${row.duration ? "" : "is-missing"}`}
                        data-review-key={`${row.id}:duration`}
                        data-review-label={`${row.name || `Version ${index + 1}`} · Duration`}
                        type="button"
                        onClick={() => onEditCell(`${row.id}:duration`)}
                      >
                        {row.duration ? formatDurationLabel(row.duration) : "+ Add duration"}
                      </button>
                    )}
                  </td>
                  <td>
                    {editingCell === `${row.id}:platform` ? (
                      <BriefDeliverablePlatformSelect
                        autoOpen
                        value={row.platform}
                        onChange={(platform) => {
                          updateRow(row.id, { platform });
                          onEditCell(null);
                        }}
                      />
                    ) : (
                      <button
                        className={`brief-summary-static-chip label-xs-semibold ${row.platform ? "" : "is-missing"}`}
                        data-review-key={`${row.id}:platform`}
                        data-review-label={`${row.name || `Version ${index + 1}`} · Platform`}
                        type="button"
                        onClick={() => onEditCell(`${row.id}:platform`)}
                      >
                        {row.platform ? formatPlatformForSentence(row.platform) : "+ Add platform"}
                      </button>
                    )}
                  </td>
                  <td>
                    {editingCell === `${row.id}:format` ? (
                      <BriefDeliverableFormatControl
                        autoOpen
                        row={row}
                        onChange={(updates) => {
                          updateRow(row.id, updates);
                          onEditCell(null);
                        }}
                      />
                    ) : (
                      <button
                        className={`brief-summary-static-chip label-xs-semibold ${row.format ? "" : "is-missing"}`}
                        data-review-key={`${row.id}:format`}
                        data-review-label={`${row.name || `Version ${index + 1}`} · Format`}
                        type="button"
                        onClick={() => onEditCell(`${row.id}:format`)}
                      >
                        {row.format || "+ Add format"}
                      </button>
                    )}
                  </td>
                  <td>
                    {editingCell === `${row.id}:captions` ? (
                      <BriefDeliverableCaptionsControl
                        row={row}
                        onChange={(updates) => updateRow(row.id, updates)}
                      />
                    ) : (
                      <button
                        className="brief-summary-static-chip label-xs-semibold"
                        type="button"
                        aria-label={`Captions ${formatDeliverableCaptionSummary(row)}`}
                        onClick={() => onEditCell(`${row.id}:captions`)}
                      >
                        {formatDeliverableCaptionSummary(row)}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </BriefTableViewport>
          <Button size="S" variant="secondary" className="brief-add-version-button" type="button" onClick={addRow}>
            <DsIcon name="plus" size={14} />
            <span>Add version</span>
          </Button>
        </>
      ) : (
        <div className="brief-summary-empty-versions">
          <span className="label-s-semibold">No extra versions yet.</span>
          <Button size="S" variant="secondary" className="brief-add-version-button" type="button" onClick={addRow}>
            <DsIcon name="plus" size={14} />
            <span>Add cutdown</span>
          </Button>
          <span className="label-xs">Reels, square cut, or social ad?</span>
        </div>
      )}
    </div>
  );
}

function formatLiveFootageSummary(value: string) {
  const [footageChoices, shooterChoice, filmingContentChoices] = parseLiveFootageValue(value);
  const usesNewFootage = footageChoices.includes("Shoot new");
  const footageLabel = footageChoices
    .map((choice) => choice === "Use existing" ? "Existing footage" : "New footage")
    .join(" + ");

  return [
    footageLabel,
    usesNewFootage ? filmingContentChoices.join(" + ") : "",
    usesNewFootage ? shooterChoice : "",
  ].filter(Boolean).join(". ");
}

function formatVoiceoverSummary(value: string) {
  const [choice, sound, voice] = parseVoiceoverValue(value);

  if (choice !== "Yes") {
    return choice;
  }

  return [choice, sound, voice ? `${voice} (AI voice)` : ""].filter(Boolean).join(". ");
}

function getStepIdForField(fieldId: BriefFieldId): BriefStepId {
  if (fieldId === "videoType" || fieldId === "platform") {
    return "videoType";
  }

  if (fieldId === "purpose" || fieldId === "audience" || fieldId === "callToAction") {
    return "purposeAudience";
  }

  if (fieldId === "referenceVideos") {
    return "similarVideos";
  }

  if (fieldId === "brandKit") {
    return "brandKit";
  }

  if (fieldId === "liveFootage") {
    return "contentProduction";
  }

  if (fieldId === "deadline") {
    return "deliverablesTiming";
  }

  if (fieldId === "deliverables") {
    return "deliverablesTiming";
  }

  return "basics";
}

function BriefSummaryPlaceholder({ copy, stepLabel }: { copy: string; stepLabel: string }) {
  return (
    <section className="brief-summary-placeholder">
      <div>
        <span className="brief-section-eyebrow label-xs-semibold">{stepLabel}</span>
        <p className="paragraph-s">{copy}</p>
      </div>
      <span className="brief-placeholder-pill label-xs-semibold">Coming soon</span>
    </section>
  );
}

function cloneBriefFields(fields: BriefFields): BriefFields {
  return {
    workingTitle: { ...fields.workingTitle },
    videoType: { ...fields.videoType },
    platform: { ...fields.platform },
    description: { ...fields.description },
    purpose: { ...fields.purpose },
    audience: { ...fields.audience },
    feeling: { ...fields.feeling },
    referenceVideos: { ...fields.referenceVideos },
    brandKit: { ...fields.brandKit },
    liveFootage: { ...fields.liveFootage },
    voiceover: { ...fields.voiceover },
    callToAction: { ...fields.callToAction },
    deliverables: { ...fields.deliverables },
    deadline: { ...fields.deadline },
  };
}

function getDraftForPrompt(
  prompt: string,
  audienceAnswer = "",
  descriptionNotes = "",
  referenceVideoAttachments: InputAttachment[] = [],
): BriefDraft {
  const normalisedPrompt = prompt.toLowerCase();
  const matchedDraft = briefDraftOptions.find((option) =>
    option.keywords.some((keyword) => normalisedPrompt.includes(keyword)),
  );
  const draft = matchedDraft ? {
    logline: matchedDraft.draft.logline,
    fields: cloneBriefFields(matchedDraft.draft.fields),
  } : {
    logline: fallbackBriefDraft.logline,
    fields: cloneBriefFields(fallbackBriefDraft.fields),
  };

  if (audienceAnswer.trim()) {
    draft.fields.audience = {
      ...draft.fields.audience,
      value: audienceAnswer.trim(),
      confidence: "confident",
      source: "client_input",
    };
  }

  if (descriptionNotes.trim()) {
    draft.fields.description = {
      ...draft.fields.description,
      value: `${draft.fields.description.value}\n\nMust include or avoid: ${descriptionNotes.trim()}`,
      confidence: "confident",
      source: "client_input",
    };
  }

  const directToneMatches = briefToneOptions.filter((tone) => normalisedPrompt.includes(tone.toLowerCase()));

  if (directToneMatches.length > 0) {
    draft.fields.feeling = {
      ...draft.fields.feeling,
      value: directToneMatches.slice(0, 3).join(", "),
      confidence: "confident",
      source: "client_input",
    };
  }

  if (referenceVideoAttachments.length > 0) {
    draft.fields.referenceVideos = {
      ...draft.fields.referenceVideos,
      value: serialiseReferenceVideos(referenceVideoAttachments.slice(0, 5).map(createReferenceVideoFromAttachment)),
      confidence: "confident",
      source: "client_input",
    };
  }

  if (
    normalisedPrompt.includes("voiceover") ||
    normalisedPrompt.includes("voice over") ||
    normalisedPrompt.includes("narration") ||
    normalisedPrompt.includes("narrator")
  ) {
    draft.fields.voiceover = {
      ...draft.fields.voiceover,
      value: "Yes|Male voiceover|Alex",
      confidence: "guess",
      source: "ai_inferred",
    };
  }

  return draft;
}

function getClarifyingAudienceAnswer(messages: ChatMessage[]) {
  return getClarifyingAnswerAfterQuestion(messages, briefClarifyingQuestions[0] ?? "");
}

function getClarifyingDescriptionNotes(messages: ChatMessage[]) {
  const descriptionQuestion =
    briefClarifyingQuestions.find((question) => {
      const normalisedQuestion = question.toLowerCase();

      return (
        normalisedQuestion.includes("must") ||
        normalisedQuestion.includes("include") ||
        normalisedQuestion.includes("avoid")
      );
    }) ??
    briefClarifyingQuestions[briefClarifyingQuestions.length - 1] ??
    "";

  return getClarifyingAnswerAfterQuestion(messages, descriptionQuestion);
}

function getClarifyingAnswerAfterQuestion(messages: ChatMessage[], question: string) {
  if (!question.trim()) {
    return "";
  }

  const questionIndex = messages.findIndex((message) => message.role === "ai" && message.body.includes(question));

  if (questionIndex === -1) {
    return "";
  }

  const answer = messages.slice(questionIndex + 1).find((message) => message.role === "client");

  return answer?.body.trim() ?? "";
}

function getReferenceVideoAttachments(messages: ChatMessage[]) {
  return messages
    .flatMap((message) => message.attachments ?? [])
    .filter((attachment) => attachment.kind === "reference_video");
}

function createRegeneratedField(fieldId: BriefFieldId, currentField: BriefField, draftField: BriefField): BriefField {
  const regenerationValues = fieldRegenerationValues[fieldId];
  const regeneratedValue =
    regenerationValues.find((value) => value !== currentField.value) ?? regenerationValues[0] ?? draftField.value;

  return {
    ...draftField,
    value: regeneratedValue,
    confidence: fieldId === "audience" ? "guess" : draftField.confidence,
    source: fieldId === "audience" ? "ai_inferred" : draftField.source,
  };
}

function createChatMessage(role: ChatMessage["role"], body: string, meta: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: `brief-${role}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    role,
    body,
    createdAt: "Just now",
    ...meta,
  };
}

function createAttachmentFromPastedText(pastedText: string): InputAttachment | null {
  return createAttachmentsFromText(pastedText)[0] ?? null;
}

function createAttachmentsFromText(text: string): InputAttachment[] {
  const urls = extractUrls(text);

  return urls.map(createAttachmentFromUrl);
}

function createAttachmentFromUrl(url: string): InputAttachment {
  const videoHost = getRecognisedVideoHost(url);

  if (videoHost) {
    return {
      id: `brief-video-${Date.now()}`,
      kind: "reference_video",
      label: `${videoHost} reference`,
      source: url,
    };
  }

  return {
    id: `brief-link-${Date.now()}`,
    kind: "link",
    label: truncateAttachmentLabel(url),
    source: url,
  };
}

function getVideoHost(url: string) {
  return getRecognisedVideoHost(url) ?? "Video";
}

function getRecognisedVideoHost(url: string) {
  const normalisedUrl = url.toLowerCase();

  return normalisedUrl.includes("youtube.com") || normalisedUrl.includes("youtu.be")
    ? "YouTube"
    : normalisedUrl.includes("vimeo.com")
      ? "Vimeo"
      : normalisedUrl.includes("loom.com")
        ? "Loom"
        : null;
}

function createAttachmentsFromClipboard(clipboardData: DataTransfer): InputAttachment[] {
  return Array.from(clipboardData.files)
    .filter((file) => file.type.startsWith("image/"))
    .map(createAttachmentFromFile);
}

// Keep image bytes local to the lifetime of their draft or message attachment.
const attachmentImages = new WeakMap<InputAttachment, File>();

function createAttachmentFromFile(file: File): InputAttachment {
  const isImage = file.type.startsWith("image/");

  const attachment: InputAttachment = {
    id: `brief-file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: "document",
    label: file.name || (isImage ? "Pasted image" : "Uploaded document"),
    source: file.name || `mock-file-${Date.now()}`,
  };
  if (isImage) attachmentImages.set(attachment, file);
  return attachment;
}

function createMockAttachment(kind: InputAttachment["kind"], label: string): InputAttachment {
  return {
    id: `brief-${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind,
    label,
    source: `mock-${slugify(label)}-${Date.now()}`,
  };
}

function extractUrls(text: string) {
  return Array.from(new Set(text.match(/https?:\/\/[^\s]+/gi) ?? []));
}

function removeUrlsFromText(text: string) {
  return text.replace(/https?:\/\/[^\s]+/gi, "").replace(/\s+/g, " ").trim();
}

function truncateAttachmentLabel(value: string) {
  const cleanedValue = value.replace(/^https?:\/\//i, "");

  return cleanedValue.length > 34 ? `${cleanedValue.slice(0, 31)}...` : cleanedValue;
}

function isAcceptedLandingFile(file: File) {
  if (file.type.startsWith("image/")) {
    return true;
  }

  const acceptedExtensions = [".pdf", ".doc", ".docx", ".txt", ".md"];
  const lowerName = file.name.toLowerCase();

  return acceptedExtensions.some((extension) => lowerName.endsWith(extension));
}

function getAttachmentKey(attachment: InputAttachment) {
  return attachmentImages.has(attachment) ? attachment.id : attachment.source || attachment.label;
}

function describeAttachmentsForPrompt(attachments: InputAttachment[]) {
  if (attachments.length === 0) {
    return "";
  }

  return attachments.map((attachment) => `${attachment.kind}: ${attachment.label} ${attachment.source}`).join(" ");
}

function createLoglineFromFields(fields: BriefFields) {
  const workingTitle = fields.workingTitle.value || "this video";
  const videoType = fields.videoType.value || "video";
  const description = fields.description.value || "turns source notes into a clear story";
  const trimmedDescription = description.length > 112 ? `${description.slice(0, 109).trim()}...` : description;

  return sentenceCase(`${workingTitle} is a ${videoType.toLowerCase()} that ${trimmedDescription.charAt(0).toLowerCase()}${trimmedDescription.slice(1)}`);
}

function countWords(value: string) {
  const trimmedValue = value.trim();

  if (!trimmedValue) {
    return 0;
  }

  return trimmedValue.split(/\s+/).length;
}

function limitWords(value: string, maxWords: number) {
  const words = value.trim().split(/\s+/);

  if (!value.trim() || words.length <= maxWords) {
    return value;
  }

  return words.slice(0, maxWords).join(" ");
}

function slugify(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function isPlaceholderStepId(
  stepId: BriefStepId,
): stepId is Exclude<BriefStepId, "basics" | "summary"> {
  return stepId !== "basics" && stepId !== "summary";
}
