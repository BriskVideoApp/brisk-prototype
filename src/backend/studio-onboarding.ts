import { normaliseStudioWebsite } from "@/data/studio-website-profiles";
import { createStudioReviewDraft, selectStudioOnboardingScenario, studioOnboardingVideoTypeLabels,
  type StudioCustomVideoType, type StudioReviewDraft } from "@/data/studio-onboard";
import type { BriefVideoTypeId } from "@/data/brief";
import { parseFirstStudio, validStudioName, type FirstStudio } from "./first-studio";

export function studioPrototypeDraft(setup: StudioOnboardingState, profile: NonNullable<StudioOnboardingState["profile"]>): StudioReviewDraft {
  const answer = {
    studioName: setup.studio.name,
    studioDescription: profile.description,
    sources: profile.website ? [{ id: "studio-website", type: "website" as const, label: profile.website }] : [],
  };
  const scenario = selectStudioOnboardingScenario(profile.production_model === "post-production-only"
    ? { ...answer, studioDescription: "post-production studio" } : answer);
  return { ...createStudioReviewDraft(answer, scenario),
    logoPreviewUrl: profile.logo, videoTypeIds: profile.video_types as BriefVideoTypeId[],
    customVideoTypes: profile.custom_video_types as StudioCustomVideoType[],
  };
}

export const studioOnboardingRead = "read_studio_onboarding";
export const studioOnboardingSave = "save_studio_onboarding_profile";
export const studioOnboardingFinish = "finish_studio_onboarding";
export const studioOnboardingWebsite = "suggest_studio_website_profile";
export const studioLogoMaxBytes = 256 * 1024;
export const studioLogoMaxLength = 350_000;
const logoPattern = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const productionModels = ["shoot-and-post", "post-production-only"] as const;
const videoTypes = Object.keys(studioOnboardingVideoTypeLabels);
const videoIcons = ["bezier-curve", "circles-three", "file-video", "fire-simple", "folder", "globe", "image-square", "pen-nib", "smiley", "users-three"];
const clientIdPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export const studioOnboardingTools = [{
  name: studioOnboardingSave,
  description: "Save the Studio profile and production preferences confirmed by the signed-in Studio owner.",
  inputSchema: { type: "object", additionalProperties: false,
    properties: {
      name: { type: "string", minLength: 1, maxLength: 100 },
      description: { type: "string", minLength: 1, maxLength: 3000 },
      website: { type: ["string", "null"], maxLength: 2048 },
      logo: { type: ["string", "null"], maxLength: studioLogoMaxLength },
      production_model: { type: "string", enum: productionModels },
      video_types: { type: "array", maxItems: videoTypes.length, items: { type: "string", enum: videoTypes } },
      custom_video_types: { type: "array", maxItems: 20, items: { type: "object", additionalProperties: false,
        properties: { name: { type: "string", minLength: 1, maxLength: 100 }, iconId: { type: "string", enum: videoIcons } },
        required: ["name", "iconId"] } },
    }, required: ["name", "description", "production_model", "video_types", "custom_video_types"] },
}, {
  name: studioOnboardingFinish,
  description: "Finish Studio onboarding. Add the explicitly named first Client without inviting them, or use null if the Studio owner chose to skip.",
  inputSchema: { type: "object", additionalProperties: false, required: ["name"],
    properties: { name: { type: ["string", "null"], minLength: 1, maxLength: 100 } } },
}] as const;

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export type StudioWebsiteSuggestion = {
  name: string;
  description: string;
  sourceUrl: string;
  logo: string | null;
};

export function parseStudioWebsiteSuggestion(input: unknown): StudioWebsiteSuggestion | null {
  const value = object(input);
  const name = validStudioName(value?.name);
  const description = value?.description;
  const sourceUrl = typeof value?.sourceUrl === "string" && value.sourceUrl.length <= 2048
    ? normaliseStudioWebsite(value.sourceUrl) : null;
  const logo = value?.logo;
  if (!name || typeof description !== "string" || description.length > 600 || !sourceUrl
    || (logo !== null && (typeof logo !== "string" || logo.length > studioLogoMaxLength || !logoPattern.test(logo)))) return null;
  return { name, description, sourceUrl, logo };
}

export function parseStudioOnboardingProfile(input: unknown) {
  const value = object(input);
  if (!value || Object.keys(value).some(key => !Object.hasOwn(studioOnboardingTools[0].inputSchema.properties, key))) return null;
  const name = validStudioName(value.name);
  const description = typeof value.description === "string" ? value.description.trim() : "";
  const website = typeof value.website === "string" ? normaliseStudioWebsite(value.website) : null;
  const logo = typeof value.logo === "string" ? value.logo : null;
  const model = productionModels.find(model => model === value.production_model);
  if (!name || !description || description.length > 3000 || !model
    || (value.website != null && (!website || website.length > 2048))
    || (value.logo != null && (!logo || logo.length > studioLogoMaxLength || !logoPattern.test(logo)))) return null;
  if (!Array.isArray(value.video_types) || value.video_types.length > videoTypes.length || !Array.isArray(value.custom_video_types)
    || value.custom_video_types.length > 20 || value.video_types.length + value.custom_video_types.length === 0) return null;
  const types: string[] = [];
  for (const item of value.video_types) {
    if (typeof item !== "string" || !videoTypes.includes(item) || types.includes(item)) return null;
    types.push(item);
  }
  const custom: { name: string; iconId: string }[] = [];
  for (const item of value.custom_video_types) {
    const entry = object(item);
    const label = validStudioName(entry?.name);
    if (!entry || Object.keys(entry).length !== 2 || !label || typeof entry.iconId !== "string" || !videoIcons.includes(entry.iconId)) return null;
    custom.push({ name: label, iconId: entry.iconId });
  }
  return { name, description, website, logo, production_model: model, video_types: types, custom_video_types: custom };
}

export type StudioOnboardingProfile = NonNullable<ReturnType<typeof parseStudioOnboardingProfile>>;
export type StudioOnboardingState = {
  studio: FirstStudio;
  profile: StudioOnboardingProfile | null;
  finished: boolean;
  firstClient: { id: string; name: string } | null;
};

export function parseStudioOnboardingState(input: unknown): StudioOnboardingState | null {
  const value = object(input);
  const studio = parseFirstStudio(value?.studio);
  if (!value || !studio || typeof value.finished !== "boolean") return null;
  const profile = parseStudioOnboardingProfile(value.profile);
  if (value.profile !== null && !profile) return null;
  const client = object(value.first_client);
  const clientName = validStudioName(client?.name);
  const firstClient = client && typeof client.id === "string" && clientIdPattern.test(client.id) && clientName
    ? { id: client.id, name: clientName } : null;
  if (value.first_client !== null && !firstClient) return null;
  return { studio, profile, finished: value.finished, firstClient };
}
