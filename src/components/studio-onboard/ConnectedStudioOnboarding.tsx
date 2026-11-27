"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { studioOnboardingFinish, studioOnboardingSave, studioPrototypeDraft, type StudioOnboardingState } from "@/backend/studio-onboarding";
import { requestStudioOnboarding } from "@/backend/first-studio-client";
import type { TestSdkClient } from "@/backend/test-session";
import { createStudioReviewDraft, getStudioCustomVideoTypes, selectStudioOnboardingScenario,
  type StudioFollowUpAnswers, type StudioOnboardingAnswer, type StudioReviewDraft } from "@/data/studio-onboard";
import { getStudioWebsiteProfile } from "@/data/studio-website-profiles";
import { StudioAiSetupShell, StudioFirstClientStep, StudioOnboardHeader, StudioOnboardProgress, StudioOpeningScreen } from "./StudioOnboardScreen";
import { StudioProfileReview } from "./StudioProfileReview";

type Step = "studio-website" | "studio-manual" | "studio-review" | "production-model" | "video-types"
  | "first-client" | "client-preview" | "complete";

function initialStep(setup: StudioOnboardingState | null): Step {
  if (setup?.finished) return "complete";
  return setup?.profile ? "first-client" : "studio-website";
}

export function ConnectedStudioOnboarding({ initialSetup, getClient, onSignOut, takeClient }: {
  initialSetup: StudioOnboardingState | null;
  getClient: () => TestSdkClient;
  onSignOut: () => void;
  takeClient?: () => TestSdkClient | undefined;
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

  function openManual(input?: StudioOnboardingAnswer) {
    setAnswer({ studioName: setup?.studio.name ?? "", studioDescription: "", sources: input?.sources ?? [] });
    navigate("studio-manual");
  }

  function analyse(input: StudioOnboardingAnswer) {
    const website = input.sources.find(source => source.type === "website")?.label;
    const suggestion = website && getStudioWebsiteProfile(website);
    const resolved = input.studioName ? input : {
      ...input, studioName: suggestion ? suggestion.name : "", studioDescription: suggestion ? suggestion.description : "",
    };
    if (!resolved.studioName || !resolved.studioDescription.trim()) {
      openManual(input);
      return;
    }
    setAnswer(resolved);
    setReview({ ...createStudioReviewDraft(resolved, selectStudioOnboardingScenario(resolved)),
      videoTypeIds: suggestion ? [...suggestion.videoTypeIds] : [], logoPreviewUrl: suggestion ? suggestion.logoUrl : null,
      brandSuggestionSource: "default", brandAccentId: "purple", brandColours: undefined });
    setFollowUp(null);
    setReviewBack(step === "studio-manual" ? "studio-manual" : "studio-website");
    navigate("studio-review");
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
  const backFromQuestion = () => {
    if (step === "studio-manual") navigate("studio-website");
    else onSignOut();
  };

  return <div className="studio-onboard-shell">
    <StudioOnboardHeader />
    <StudioOnboardProgress activeStageId={step === "first-client" ? "first-client" : "studio-setup"} />
    {step === "first-client" ? <>
      <StudioFirstClientStep busy={busy} message={message}
        onAdd={name => void commit(studioOnboardingFinish, { name })}
        onSkip={() => void commit(studioOnboardingFinish, { name: null })} />
    </> : step === "studio-review" && review ? <StudioProfileReview connected draft={review} canOpenSettings={false}
      onChange={setReview} onBack={() => navigate(reviewBack)} onOpenSettings={() => {}} onContinue={() => {
        setFollowUp(current => current ?? { contextualAnswer: "", productionModel: null, productionScale: null,
          videoTypeIds: [...review.videoTypeIds], customVideoType: null });
        navigate("production-model");
      }} /> : <>
      {message ? <p role="alert" className="paragraph-s studio-review-validation">{message}</p> : null}
      <StudioAiSetupShell key={step} historyStep={step === "studio-manual" ? "studio-manual" : "studio-website"}
        answer={answer} followUpAnswers={followUp} followUpStepId={step === "video-types" ? "video-types" : "production-model"}
        phase={followUpStep ? "follow-up" : "question"} onAnalyse={analyse} onManual={() => openManual()}
        onBackToSignIn={backFromQuestion} onBackToStudioQuestion={() => {
          if (!busy) navigate(step === "video-types" ? "production-model" : "studio-review");
        }} onStudioDraftChange={setAnswer} onFollowUp={saveProfile} onFollowUpAnswersChange={setFollowUp}
        onFollowUpStepChange={next => navigate(next === "video-types" ? next : "production-model")} />
    </>}
  </div>;
}
