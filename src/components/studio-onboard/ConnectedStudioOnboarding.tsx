"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { studioOnboardingFinish, studioOnboardingSave, studioPrototypeDraft,
  type StudioOnboardingState, type StudioWebsiteSuggestion } from "@/backend/studio-onboarding";
import { requestStudioOnboarding, requestStudioWebsiteSuggestion } from "@/backend/first-studio-client";
import type { TestSdkClient } from "@/backend/test-session";
import { createStudioReviewDraft, getStudioCustomVideoTypes, selectStudioOnboardingScenario,
  type StudioFollowUpAnswers, type StudioOnboardingAnswer, type StudioReviewDraft } from "@/data/studio-onboard";
import { StudioAiSetupShell, StudioFirstClientStep, StudioOnboardHeader, StudioOnboardProgress, StudioOpeningScreen,
  type StudioOnboardAccount } from "./StudioOnboardScreen";
import { StudioProfileReview } from "./StudioProfileReview";

type Step = "studio-website" | "studio-manual" | "studio-review" | "production-model" | "video-types"
  | "first-client" | "client-preview" | "complete";

function initialStep(setup: StudioOnboardingState | null): Step {
  if (setup?.finished) return "complete";
  return setup?.profile ? "first-client" : "studio-website";
}

function answerWebsite(answer?: StudioOnboardingAnswer) {
  return answer?.sources.find(source => source.type === "website")?.label ?? "";
}

export function ConnectedStudioOnboarding({ initialSetup, getClient, onSignOut, takeClient, account }: {
  initialSetup: StudioOnboardingState | null;
  getClient: () => TestSdkClient;
  onSignOut: () => void;
  takeClient?: () => TestSdkClient | undefined;
  account?: StudioOnboardAccount;
}) {
  const router = useRouter();
  const { openOnboardedStudio } = usePrototypeState();
  const [setup, setSetup] = useState(initialSetup);
  const [step, setStep] = useState(() => initialStep(initialSetup));
  const [answer, setAnswer] = useState<StudioOnboardingAnswer | null>(null);
  const [review, setReview] = useState<StudioReviewDraft | null>(null);
  const [reviewBack, setReviewBack] = useState<"studio-website" | "studio-manual">("studio-website");
  const [followUp, setFollowUp] = useState<StudioFollowUpAnswers | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [lookingUpWebsite, setLookingUpWebsite] = useState(false);
  const [websiteSuggestion, setWebsiteSuggestion] = useState<{ website: string; profile: StudioWebsiteSuggestion } | null>(null);
  const websiteRequest = useRef(false);
  const saving = useRef(false);

  useEffect(() => {
    if (!setup?.profile || (step !== "complete" && step !== "client-preview")) return;
    openOnboardedStudio(setup.studio.studioId, studioPrototypeDraft(setup, setup.profile), setup.firstClient, takeClient?.());
    const client = step === "client-preview" ? setup.firstClient : null;
    router.replace(client
      ? `/workspaces/${encodeURIComponent(setup.studio.studioId)}/clients/${encodeURIComponent(client.id)}/portal?studio-preview=1&client-added=1`
      : "/active-videos");
  }, [openOnboardedStudio, router, setup, step, takeClient]);

  function navigate(next: Step) {
    setMessage("");
    setStep(next);
  }

  function openManual(input?: StudioOnboardingAnswer, suggestedName = "") {
    setAnswer({ studioName: suggestedName || setup?.studio.name || "", studioDescription: "", sources: input?.sources ?? [] });
    navigate("studio-manual");
  }

  function showReview(input: StudioOnboardingAnswer, logo: string | null, fromWebsite: boolean) {
    const draft = createStudioReviewDraft(input, selectStudioOnboardingScenario(input));
    setAnswer(input);
    setReview({ ...draft, videoTypeIds: fromWebsite ? draft.videoTypeIds : [],
      logoPreviewUrl: logo, logoOptions: logo ? [logo] : [],
      brandSuggestionSource: "default", brandAccentId: "purple", brandColours: undefined });
    setFollowUp(null);
    setReviewBack(step === "studio-manual" ? "studio-manual" : "studio-website");
    navigate("studio-review");
  }

  async function analyse(input: StudioOnboardingAnswer) {
    if (websiteRequest.current) return;
    const website = answerWebsite(input);
    if (step === "studio-manual") {
      const logo = review?.studioWebsite === website ? review.logoPreviewUrl
        : websiteSuggestion?.website === website ? websiteSuggestion.profile.logo : null;
      showReview(input, logo, false);
      return;
    }
    if (review?.studioWebsite === website && input.studioName) {
      navigate("studio-review");
      return;
    }

    websiteRequest.current = true;
    setLookingUpWebsite(true);
    setMessage("");
    try {
      const profile = await requestStudioWebsiteSuggestion(getClient(), website);
      setWebsiteSuggestion(profile ? { website, profile } : null);
      if (profile?.description) {
        showReview({ ...input, studioName: profile.name, studioDescription: profile.description }, profile.logo, true);
      } else if (profile) {
        openManual(input, profile?.name);
        setMessage("We couldn’t find a Studio description on that page. You can add your own.");
      } else {
        openManual(input);
        setMessage("We couldn’t read that website. You can add your Studio details here.");
      }
    } catch {
      setWebsiteSuggestion(null);
      openManual(input);
      setMessage("We couldn’t read that website. You can add your Studio details here.");
    } finally {
      websiteRequest.current = false;
      setLookingUpWebsite(false);
    }
  }

  function updateReview(draft: StudioReviewDraft) {
    setReview(draft);
    setAnswer({
      studioName: draft.studioName, studioDescription: draft.studioDescription,
      sources: draft.studioWebsite ? [{ id: "studio-website", type: "website", label: draft.studioWebsite }] : [],
    });
  }

  async function commit(action: typeof studioOnboardingSave | typeof studioOnboardingFinish, input: object) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setMessage("");
    try {
      const saved = await requestStudioOnboarding(getClient(), { action, input });
      if (!saved) throw new Error("Studio setup could not be confirmed. Try again.");
      setSetup(saved);
      navigate(action === studioOnboardingSave ? "first-client" : saved.firstClient ? "client-preview" : "complete");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Studio setup could not be confirmed. Try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function saveProfile(answers: StudioFollowUpAnswers) {
    if (!review) return;
    void commit(studioOnboardingSave, {
      name: review.studioName, description: review.studioDescription, website: review.studioWebsite || null,
      logo: review.logoPreviewUrl, production_model: answers.productionModel, video_types: answers.videoTypeIds,
      custom_video_types: getStudioCustomVideoTypes(answers),
    });
  }

  if (step === "complete" || step === "client-preview") return <StudioOpeningScreen />;

  const followUpStep = step === "production-model" || step === "video-types";
  const descriptionSource = review && websiteSuggestion?.website === review.studioWebsite
    && websiteSuggestion?.profile.description === review.studioDescription ? websiteSuggestion.profile.sourceUrl : undefined;
  const backFromQuestion = () => {
    if (step === "studio-manual") navigate("studio-website");
    else onSignOut();
  };

  return <div className="studio-onboard-shell">
    <StudioOnboardHeader account={account && { ...account, disabled: account.disabled || busy || lookingUpWebsite }} />
    <StudioOnboardProgress activeStageId={step === "first-client" ? "first-client" : "studio-setup"} />
    {step === "first-client" ? <>
      <StudioFirstClientStep busy={busy} message={message}
        onAdd={name => void commit(studioOnboardingFinish, { name })}
        onSkip={() => void commit(studioOnboardingFinish, { name: null })} />
    </> : step === "studio-review" && review ? <StudioProfileReview connected draft={review} canOpenSettings={false}
      descriptionSource={descriptionSource} onChange={updateReview} onBack={() => navigate(reviewBack)} onOpenSettings={() => {}} onContinue={() => {
        setFollowUp(current => current ?? { contextualAnswer: "", productionModel: null, productionScale: null,
          videoTypeIds: [...review.videoTypeIds], customVideoType: null });
        navigate("production-model");
      }} /> : <>
      {message ? <p role="alert" className="paragraph-s studio-review-validation">{message}</p> : null}
      <StudioAiSetupShell key={step} historyStep={step === "studio-manual" ? "studio-manual" : "studio-website"}
        answer={answer} followUpAnswers={followUp} followUpStepId={step === "video-types" ? "video-types" : "production-model"}
        phase={followUpStep ? "follow-up" : "question"} lookingUpWebsite={lookingUpWebsite}
        onAnalyse={input => void analyse(input)} onManual={() => openManual()}
        onBackToSignIn={backFromQuestion} onBackToStudioQuestion={() => {
          if (!busy) navigate(step === "video-types" ? "production-model" : "studio-review");
        }} onStudioDraftChange={setAnswer} onFollowUp={saveProfile} onFollowUpAnswersChange={setFollowUp}
        onFollowUpStepChange={next => navigate(next === "video-types" ? next : "production-model")} />
    </>}
  </div>;
}
