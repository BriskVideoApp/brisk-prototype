import { maxPlaybookCharacters } from "@/data/studio-ai-playbook";
import { briefFootageOptions, briefToneOptions, briefVideoTypes, createInitialBriefFields, deliverablePlatformGroups, type BriefDraft, type BriefFieldId, type BriefFields } from "@/data/brief";
import { maxStudioNameLength, validStudioName } from "./first-studio";
import type { StudioBriefConfiguration } from "@/data/studio-onboard";

export const draftBriefTool = "draft_brief_from_notes";
export const briefDraftNotesLimit = 2400;
const briefIntakeNotesLimit = 12_000;
export const briefReferenceImageLimit = 96_000;
export const briefSourceLinkLimit = 3;
export const briefDraftFields = [
  "workingTitle", "description", "videoType", "platform", "purpose", "audience", "callToAction", "feeling", "liveFootage", "voiceover",
] as const;
type DraftField = (typeof briefDraftFields)[number];
const briefFormQuestionFields = [...briefDraftFields, "deliverables", "deadline"] as const;
const storyQuestions = {
  theme: "What angle do you want the story to take?",
  keyPoints: "What are the most important points the video should cover?",
  keyMessage: "What’s the one thing you want viewers to take away?",
} as const;
const storyFields = ["theme", "keyPoints", "keyMessage"] as const;
export const briefQuestionFields = [...briefFormQuestionFields, ...storyFields] as const;
type QuestionField = (typeof briefQuestionFields)[number];
export type BriefFollowUp = { field: QuestionField; question: string };
export type BriefDraftRequest = {
  notes: string;
  clarify?: boolean;
  sourceLinks?: readonly string[];
  studioGuidance?: string;
  referenceNotes?: string;
  projectName?: string;
  pendingQuestions?: BriefFollowUp[];
  currentBrief?: Partial<Record<QuestionField, string>>;
  referenceImage?: string;
  videoTypeOptions?: readonly string[];
};
export const briefFollowUpLimit = 2;
export const briefVideoTypeOptionsLimit = briefVideoTypes.length + 20;
export const briefVideoTypeNameLimit = maxStudioNameLength;

export function briefDraftContext(fields: BriefFields, excluded?: readonly BriefFieldId[]) {
  const currentBrief: BriefDraftRequest["currentBrief"] = {};
  for (const key of briefFormQuestionFields) {
    const field = fields[key];
    if (excluded?.includes(key) || isAiDraftGuess(field) || !field.value.trim()) continue;
    currentBrief[key] = field.value.trim().slice(0, 240);
  }
  return currentBrief;
}

export function validReferenceImage(image: unknown): image is string {
  return typeof image === "string" && image.length <= briefReferenceImageLimit && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(image);
}

export function validBriefSourceLink(value: unknown): value is string {
  if (typeof value !== "string" || value !== value.trim() || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port;
  } catch {
    return false;
  }
}

export function parseBriefDraftRequest(input: unknown): BriefDraftRequest | null {
  const args = record(input);
  if (!args || Object.keys(args).some(key => !["notes", "clarify", "sourceLinks", "currentBrief", "referenceImage", "videoTypeOptions", "pendingQuestions", "studioGuidance", "projectName", "referenceNotes"].includes(key))
    || typeof args.notes !== "string") return null;
  const { clarify, studioGuidance, projectName, referenceNotes } = args;
  if (clarify !== undefined && typeof clarify !== "boolean") return null;
  if (referenceNotes !== undefined && (typeof referenceNotes !== "string" || referenceNotes.length > 6000)) return null;
  if (studioGuidance !== undefined && (typeof studioGuidance !== "string" || studioGuidance.length > maxPlaybookCharacters)) return null;
  if (projectName !== undefined && (typeof projectName !== "string" || projectName.length > 240)) return null;
  const notes = args.notes.trim();
  const encoder = new TextEncoder();
  if (encoder.encode(notes).length > (clarify ? briefIntakeNotesLimit : briefDraftNotesLimit)) return null;
  const currentBrief = args.currentBrief === undefined ? {} : record(args.currentBrief);
  if (!currentBrief || Object.entries(currentBrief).some(([key, value]) =>
    !briefQuestionFields.some(field => key === field) || typeof value !== "string" || value.length > 240)
    || encoder.encode(JSON.stringify(currentBrief)).length > briefDraftNotesLimit * 2) return null;
  const referenceImage = args.referenceImage;
  if (referenceImage !== undefined && !validReferenceImage(referenceImage)) return null;
  const sourceLinks = args.sourceLinks;
  if (sourceLinks !== undefined && (!Array.isArray(sourceLinks)
    || sourceLinks.length > briefSourceLinkLimit || !sourceLinks.every(validBriefSourceLink))) return null;
  if (!notes && !referenceImage && !sourceLinks?.length
    && !Object.values(currentBrief).some(value => typeof value === "string" && value.trim())) return null;
  const { videoTypeOptions } = args;
  if (videoTypeOptions !== undefined && (!Array.isArray(videoTypeOptions)
    || videoTypeOptions.length > briefVideoTypeOptionsLimit
    || videoTypeOptions.some(name => !validStudioName(name)))) return null;
  const pendingQuestions = args.pendingQuestions === undefined ? undefined : parseBriefFollowUps(args.pendingQuestions);
  if (pendingQuestions && (!Array.isArray(args.pendingQuestions) || pendingQuestions.length !== args.pendingQuestions.length)) return null;
  return { notes, clarify, sourceLinks: sourceLinks ? [...new Set(sourceLinks as string[])] : undefined,
    referenceNotes, studioGuidance: studioGuidance?.trim(), projectName: projectName?.trim(), pendingQuestions, currentBrief, referenceImage, videoTypeOptions: videoTypeOptions?.map(name => name.trim()) };
}

function isAiDraftGuess(field: BriefFields[BriefFieldId]) {
  return field.source === "ai_inferred" && field.confidence === "guess";
}
type ChoiceField = { options: readonly string[]; limit: number; label: string };
export const briefDraftChoices: Partial<Record<DraftField, ChoiceField>> = {
  videoType: { options: briefVideoTypes, limit: 2, label: "Suggest the closest suitable Brisk video type when the subject, purpose or treatment supports a reasonable choice, even when the notes do not name the type." },
  platform: { options: deliverablePlatformGroups.flatMap(group => [...group.options]).filter(value => value !== "Custom/Other"),
    limit: 1, label: "Choose the primary publishing platform when the notes identify one." },
  feeling: { options: briefToneOptions.filter(value => value !== "Something else"), limit: 3, label: "Choose tones supported by the desired style or mood." },
  liveFootage: { options: briefFootageOptions.map(option => option.value), limit: 2, label: "Only include existing footage or new filming when the notes call for it." },
  voiceover: { options: ["Yes", "No", "We'll do our own"], limit: 1, label: "Only indicate whether voiceover is wanted or supplied by the client if the notes specify it." },
};
const draftKeys = ["logline", ...briefDraftFields] as const;
export type BriefDraftSuggestion = Record<(typeof draftKeys)[number], string>;

export type BriefDraftBudget = { model: string; estimatedNanoUsd: number | null; remainingNanoUsd: number };
export type BriefDraftResult = {
  data: BriefDraftSuggestion | null;
  acknowledgement?: string;
  deferredFields?: QuestionField[];
  budget: BriefDraftBudget;
  followUps: BriefFollowUp[];
  referenceAnalysed: boolean;
  sources?: { label: string; href: string }[];
  unreadableLinks?: string[];
};

export function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function parseBriefDecisionFields(value: unknown): QuestionField[] {
  return Array.isArray(value) ? briefQuestionFields.filter(field => value.includes(field)) : [];
}

export function readBriefDraftFields(value: unknown, videoTypeOptions?: readonly string[]): BriefDraftSuggestion | null {
  const incoming = record(value);
  if (!incoming || Object.keys(incoming).length !== draftKeys.length) return null;
  const entries: Array<[typeof draftKeys[number], string]> = [];
  for (const key of draftKeys) {
    const field = incoming[key];
    if (typeof field !== "string" || field.length > 1600) return null;
    const choice = key === "logline" ? undefined : briefDraftChoices[key];
    const value = field.trim();
    if (key === "videoType" && videoTypeOptions) {
      entries.push([key, matchBriefVideoTypes(value, videoTypeOptions).join(", ")]);
      continue;
    }
    entries.push([key, choice ? normaliseDraftChoices(value, choice).join(", ") : value]);
  }
  return Object.fromEntries(entries) as BriefDraftSuggestion;
}

export function isBriefDraftReady(draft: BriefDraftSuggestion, deferredFields: readonly QuestionField[] = []) {
  return Boolean(draft.logline && (draft.description || deferredFields.includes("description")));
}

export function parseBriefDraftSuggestion(value: unknown, videoTypeOptions?: readonly string[], deferredFields: readonly QuestionField[] = []): BriefDraftSuggestion | null {
  const draft = readBriefDraftFields(value, videoTypeOptions);
  return draft && isBriefDraftReady(draft, deferredFields) ? draft : null;
}

export function parseBriefFollowUps(value: unknown, currentBrief: BriefDraftRequest["currentBrief"] = {}): BriefFollowUp[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<QuestionField>();
  const followUps: BriefFollowUp[] = [];
  for (const item of value) {
    const entry = record(item);
    const field = briefQuestionFields.find(key => key === entry?.field);
    const question = typeof entry?.question === "string" ? entry.question.trim() : "";
    if (!field || seen.has(field) || currentBrief[field]?.trim() || !question || question.length > 200) continue;
    seen.add(field);
    followUps.push({ field, question });
    if (followUps.length === briefFollowUpLimit) break;
  }
  return followUps;
}

export function briefIntakeQuestions(proposed: BriefFollowUp[], remaining: BriefFollowUp[],
  currentBrief: BriefDraftRequest["currentBrief"], answered: QuestionField[], deferred: QuestionField[], hasDraft: boolean) {
  const open = (field: QuestionField) => !currentBrief?.[field]?.trim()
    && !answered.includes(field) && !deferred.includes(field);
  const story = storyFields.filter(open).map(field => ({ field, question: storyQuestions[field] }));
  const editorial = proposed.filter(({ field }) => field === "audience" || field === "description" || Object.hasOwn(storyQuestions, field));
  return {
    ready: hasDraft && story.length === 0,
    followUps: parseBriefFollowUps([
      ...remaining, ...editorial, ...(hasDraft ? story : []), ...proposed,
    ].filter(({ field }) => open(field))),
  };
}

export function parseBriefDraftResult(value: unknown, videoTypeOptions?: readonly string[]): BriefDraftResult | null {
  const payload = record(value);
  const deferredFields = parseBriefDecisionFields(payload?.deferredFields);
  const data = parseBriefDraftSuggestion(payload?.data, videoTypeOptions, deferredFields);
  const followUps = parseBriefFollowUps(payload?.followUps);
  const budget = record(payload?.budget);
  if ((!data && !(payload?.data === null && followUps.length)) || !budget || typeof budget.model !== "string") return null;
  const { estimatedNanoUsd, remainingNanoUsd } = budget;
  const validAmount = (amount: unknown): amount is number =>
    typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0;
  if (!validAmount(remainingNanoUsd) || (estimatedNanoUsd !== null && !validAmount(estimatedNanoUsd))) return null;
  return {
    data, deferredFields, acknowledgement: typeof payload?.acknowledgement === "string" ? payload.acknowledgement.trim() : undefined,
    budget: { model: budget.model, estimatedNanoUsd, remainingNanoUsd },
    followUps, referenceAnalysed: payload?.referenceAnalysed === true,
    sources: Array.isArray(payload?.sources) ? payload.sources.slice(0, briefSourceLinkLimit).map(record)
      .flatMap(source => source && typeof source.label === "string" && validBriefSourceLink(source.href)
        ? [{ label: source.label.slice(0, 140), href: source.href }] : []) : undefined,
    unreadableLinks: Array.isArray(payload?.unreadableLinks)
      ? payload.unreadableLinks.filter(validBriefSourceLink).slice(0, briefSourceLinkLimit) : undefined,
  };
}

function normaliseDraftChoices(value: string, choice: ChoiceField, excluded: readonly string[] = []) {
  const requested = value.split(",").map(item => item.trim().toLowerCase());
  const matches = requested.map(item => choice.options.find(option => option.toLowerCase() === item))
    .filter((option): option is string => Boolean(option && !excluded.includes(option)));
  return [...new Set(matches)].slice(0, choice.limit);
}

export function matchBriefVideoTypes(value: string, options: readonly string[]) {
  const input = value.trim().toLowerCase();
  const match = (label: string) => options.find(option => option.toLowerCase() === label);
  const single = match(input);
  if (single) return [single];
  // Older Briefs store comma-separated names. Match complete names first,
  // since a Studio's custom name can itself contain a comma.
  for (const first of options) {
    const prefix = first.toLowerCase() + ",";
    if (!input.startsWith(prefix)) continue;
    const second = match(input.slice(prefix.length).trim());
    if (second && second !== first) return [first, second];
  }
  return normaliseDraftChoices(value, { ...briefDraftChoices.videoType!, options });
}

export function applyBriefDraftSuggestion(suggestion: BriefDraftSuggestion, currentFields = createInitialBriefFields(),
  config?: Pick<StudioBriefConfiguration, "excludedFieldIds" | "excludedOptionValues">,
  videoTypeOptions?: readonly string[], deferredFields: readonly QuestionField[] = []): BriefDraft {
  const fields: BriefFields = { ...currentFields };
  for (const field of briefDraftFields) {
    const current = currentFields[field];
    if ((current.value.trim() && !isAiDraftGuess(current)) || config?.excludedFieldIds.includes(field)) continue;
    if (deferredFields.includes(field)) {
      if (isAiDraftGuess(current)) fields[field] = { ...current, value: "", confidence: "missing", source: "missing" };
      continue;
    }
    const excluded = config?.excludedOptionValues?.[field];
    const choice = briefDraftChoices[field];
    const value = field === "videoType" && videoTypeOptions
      ? matchBriefVideoTypes(suggestion[field], videoTypeOptions).filter(option => !excluded?.includes(option)).join(", ")
      : choice
      ? normaliseDraftChoices(suggestion[field], choice, excluded).join(field === "liveFootage" ? "+" : ", ")
      : suggestion[field];
    if (!value || value === current.value || excluded?.includes(value)) continue;
    fields[field] = { ...fields[field], value, confidence: "guess", source: "ai_inferred" };
  }
  return { logline: suggestion.logline, fields };
}
