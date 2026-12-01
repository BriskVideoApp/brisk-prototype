"use client";

import { ConfirmationDialog } from "../../../Brisk DS/src/app/components/ConfirmationDialog";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { StudioEntryCard } from "./StudioEntryCard";
import { StudioOwnerNameStep } from "./StudioOwnerNameStep";
import {
  StudioAiFollowUp,
} from "@/components/studio-onboard/StudioAiFollowUp";
import { StudioAiQuestion } from "@/components/studio-onboard/StudioAiQuestion";
import { StudioProfileReview } from "@/components/studio-onboard/StudioProfileReview";
import { getStudioWebsiteProfile } from "@/data/studio-website-profiles";
import { usePeople } from "@/components/people/PeopleDataContext";
import { prototypeStudioPersonId } from "@/data/people";
import { DsIcon } from "@/components/video-review/DsIcon";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { useStudioSettings } from "@/components/settings/StudioSettingsContext";
import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";
import type { PrototypeOnboardingAiPhase, PrototypeOnboardingProgress } from "@/data/prototype-state";
import {
  createStudioReviewDraft,
  selectStudioOnboardingScenario,
  type StudioFollowUpAnswers,
  type StudioFollowUpStepId,
  type StudioOnboardingAnswer,
  type StudioReviewDraft,
} from "@/data/studio-onboard";

type StudioSignInMethod = "google" | "magic-link";
type GoogleSignIn = {
  busy: boolean;
  signedIn: boolean;
  message: string;
  onStart: () => void;
  onSignOut: () => void;
  email?: {
    requested: boolean;
    request: (email: string) => void;
    reset: () => void;
  };
};
type StudioOnboardStageId = "studio-setup" | "first-client";

type StudioOnboardStage = {
  id: StudioOnboardStageId;
  label: string;
};

const studioOnboardStages: readonly StudioOnboardStage[] = [
  { id: "studio-setup", label: "Set up Studio" },
  { id: "first-client", label: "Add first Client" },
];

type OnboardingHistoryStep = "sign-in" | "inbox" | "your-name" | "studio-name" | "studio-website" | "studio-manual" | "studio-review" | "contextual"
  | "production-model" | "production-scale" | "video-types" | "first-client";

const onboardingHistorySteps: readonly OnboardingHistoryStep[] = [
  "sign-in", "inbox", "your-name", "studio-name", "studio-website", "studio-manual", "studio-review", "contextual", "production-model",
  "production-scale", "video-types", "first-client",
];
const onboardingStepQuery = "onboarding-step";

function readOnboardingHistoryStep(): OnboardingHistoryStep {
  const step = new URLSearchParams(window.location.search).get(onboardingStepQuery);
  if (step === "contextual") return "production-model";
  if (step === "studio-name" || step === "studio-description") return "studio-website";
  if (step === "brand-review") return "first-client";
  return onboardingHistorySteps.find((candidate) => candidate === step) ?? "sign-in";
}

function progressForHistoryStep(step: OnboardingHistoryStep): Partial<PrototypeOnboardingProgress> {
  if (step === "sign-in" || step === "inbox") return { view: "sign-in", step: "studio-setup" };
  if (["your-name", "studio-name", "studio-website", "studio-manual", "studio-review"].includes(step)) return { view: "ai-setup", aiPhase: "question", step: "studio-setup" };
  if (step === "first-client") return { view: "first-project", step: "first-client" };
  return {
    view: "ai-setup",
    aiPhase: "follow-up",
    step: "studio-setup",
    followUpStepId: step === "video-types" ? "video-types" : "production-model",
  };
}

export function StudioOnboardScreen({ googleSignIn }: { googleSignIn?: GoogleSignIn } = {}) {
  const { applyOnboardingSetup, studio, updateDetails, updateBranding } = useStudioSettings();
  const { canManageStudio } = usePrototypeRole();
  const { updatePersonIdentity } = usePeople();
  const { state, hasHydrated, updateOnboardingOwner, updateOnboardingProgress } = usePrototypeState();
  const {
    aiPhase,
    followUpAnswers,
    followUpStepId,
    reviewDraft,
    studioAnswer,
    view,
  } = state.onboarding;
  const [signInMethod, setSignInMethod] = useState<StudioSignInMethod | null>(null);
  const [workEmail, setWorkEmail] = useState("");
  const [ownerNameDraft, setOwnerNameDraft] = useState("");
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [showSetupSavedToast, setShowSetupSavedToast] = useState(false);
  const [historyStep, setHistoryStep] = useState<OnboardingHistoryStep>("sign-in");
  const googleSignInRequired = Boolean(googleSignIn && !googleSignIn.signedIn);
  const showSignIn = view === "sign-in" || googleSignInRequired || (googleSignIn && historyStep === "sign-in");
  const updateProgressRef = useRef(updateOnboardingProgress);
  updateProgressRef.current = updateOnboardingProgress;

  useEffect(() => {
    if (!hasHydrated || googleSignInRequired) return;
    setOwnerNameDraft(state.onboarding.ownerName ?? "");
    const restoreStep = () => {
      const requestedStep = new URLSearchParams(window.location.search).get(onboardingStepQuery);
      if (requestedStep === "brand-review") {
        const setupDraft = state.onboarding.reviewDraft;
        if (setupDraft && !state.onboarding.studioSetupCommitted) {
          applyOnboardingSetup(setupDraft);
          setShowSetupSavedToast(true);
        }
        const currentUrl = new URL(window.location.href);
        currentUrl.searchParams.set(onboardingStepQuery, "first-client");
        window.history.replaceState(window.history.state, "", currentUrl);
        updateProgressRef.current({ view: "first-project", step: "first-client" });
      }
      const step = readOnboardingHistoryStep();
      if (["contextual", "studio-name", "studio-description"].includes(requestedStep ?? "")) {
        const currentUrl = new URL(window.location.href);
        currentUrl.searchParams.set(onboardingStepQuery, step);
        window.history.replaceState(window.history.state, "", currentUrl);
      }
      const historyState: unknown = window.history.state;
      const email = historyState && typeof historyState === "object"
        ? (historyState as Record<string, unknown>).briskOnboardingEmail : null;
      if (typeof email === "string") setWorkEmail(email);
      setMagicLinkSent(step === "inbox");
      setHistoryStep(step);
      updateProgressRef.current(progressForHistoryStep(step));
    };
    restoreStep();
    window.addEventListener("popstate", restoreStep);
    return () => window.removeEventListener("popstate", restoreStep);
  }, [applyOnboardingSetup, googleSignInRequired, hasHydrated, state.onboarding.reviewDraft, state.onboarding.studioSetupCommitted]);

  function advanceToStep(step: OnboardingHistoryStep) {
    const url = new URL(window.location.href);
    url.searchParams.set(onboardingStepQuery, step);
    const currentHistoryState: unknown = window.history.state;
    const currentState = currentHistoryState && typeof currentHistoryState === "object"
      ? currentHistoryState as Record<string, unknown> : {};
    window.history.pushState({ ...currentState, briskOnboardingEmail: workEmail }, "", url);
    setHistoryStep(step);
  }

  useEffect(() => {
    if (!showSetupSavedToast) return;
    const timeout = window.setTimeout(() => setShowSetupSavedToast(false), 4000);
    return () => window.clearTimeout(timeout);
  }, [showSetupSavedToast]);

  useEffect(() => {
    document.querySelector<HTMLElement>(".prototype-test-content")?.scrollTo({ top: 0, left: 0 });
  }, [aiPhase, followUpStepId, state.onboarding.step, view]);

  function enterStudioSetup(method: StudioSignInMethod) {
    setSignInMethod(method);
    updateOnboardingProgress({ view: "ai-setup", aiPhase: "question", step: "studio-setup" });
    advanceToStep("your-name");
  }

  function saveOwnerName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = ownerNameDraft.trim();
    if (!name) return;
    updateOnboardingOwner(name, workEmail.trim());
    updatePersonIdentity(prototypeStudioPersonId, { name, ...(workEmail.trim() ? { email: workEmail.trim() } : {}) });
    updateOnboardingProgress({ view: "ai-setup", aiPhase: "question", step: "studio-setup" });
    advanceToStep("studio-website");
  }

  function requestMagicLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!workEmail.trim()) {
      return;
    }

    setSignInMethod("magic-link");
    setMagicLinkSent(true);
    advanceToStep("inbox");
  }

  function analyseStudio(answer: StudioOnboardingAnswer) {
    const website = answer.sources.find((source) => source.type === "website")?.label;
    const profile = website ? getStudioWebsiteProfile(website) : undefined;
    const resolvedAnswer = answer.studioName?.trim() ? answer : {
      ...answer,
      studioName: profile?.name ?? "",
      studioDescription: profile?.description ?? "",
    };
    if (!resolvedAnswer.studioName?.trim() || !resolvedAnswer.studioDescription.trim()) {
      updateStudioDraft(resolvedAnswer);
      advanceToStep("studio-manual");
      return;
    }
    const scenario = selectStudioOnboardingScenario(resolvedAnswer);
    const previousProfile = reviewDraft?.studioName === resolvedAnswer.studioName
      && reviewDraft.studioWebsite === (website ?? "") ? reviewDraft : null;
    updateOnboardingProgress({
      aiPhase: "question",
      followUpAnswers: null,
      followUpStepId: "production-model",
      hasCompletedFollowUps: false,
      hasAnalysedStudio: true,
      reviewDraft: {
        ...createStudioReviewDraft(resolvedAnswer, scenario),
        videoTypeIds: previousProfile?.videoTypeIds ?? (profile ? [...profile.videoTypeIds] : []),
        logoPreviewUrl: previousProfile ? previousProfile.logoPreviewUrl : profile?.logoUrl ?? null,
        logoOptions: previousProfile?.logoOptions ?? [],
        brandAccentId: "purple",
        brandColours: undefined,
        brandSuggestionSource: "default",
      },
      studioAnswer: resolvedAnswer,
    });
    advanceToStep("studio-review");
  }

  function updateProfileDraft(draft: StudioReviewDraft) {
    updateOnboardingProgress({
      reviewDraft: draft,
      studioAnswer: studioAnswer ? { ...studioAnswer, studioName: draft.studioName, studioDescription: draft.studioDescription,
        sources: [...studioAnswer.sources.filter((source) => source.type !== "website"),
          ...(draft.studioWebsite ? [{ id: "studio-website", type: "website" as const, label: draft.studioWebsite }] : [])] } : null,
    });
  }

  function confirmStudioProfile() {
    if (!reviewDraft) return;
    updateOnboardingProgress({
      aiPhase: "follow-up",
      followUpAnswers: followUpAnswers ?? {
        contextualAnswer: "", productionModel: null, productionScale: null,
        videoTypeIds: [...reviewDraft.videoTypeIds], customVideoTypes: [], customVideoType: null,
      },
    });
    advanceToStep("production-model");
  }

  function openProfileSettings() {
    if (!reviewDraft || !canManageStudio) return;
    // Save the identity for editing without completing setup or replacing the production defaults.
    updateDetails({ ...studio.details, name: reviewDraft.studioName,
      description: reviewDraft.studioDescription, website: reviewDraft.studioWebsite ?? "" });
    updateBranding({ ...studio.branding, logoPreviewUrl: reviewDraft.logoPreviewUrl,
      logoOptions: [...reviewDraft.logoOptions] });
  }

  function updateStudioDraft(answer: StudioOnboardingAnswer) {
    updateOnboardingProgress({
      studioAnswer: answer,
      followUpAnswers: null,
      followUpStepId: "production-model",
      hasCompletedFollowUps: false,
      hasAnalysedStudio: false,
      reviewDraft: null,
    });
  }

  function updateFollowUpAnswers(answers: StudioFollowUpAnswers) {
    updateOnboardingProgress({ followUpAnswers: answers, hasCompletedFollowUps: false });
  }

  function completeFollowUps(answers: StudioFollowUpAnswers) {
    let nextReviewDraft = reviewDraft;

    if (studioAnswer) {
      const scenarioAnswer = answers.productionModel === "post-production-only"
        ? { ...studioAnswer, studioDescription: "post-production studio" }
        : answers.videoTypeIds.includes("Animation")
          ? { ...studioAnswer, studioDescription: "animation studio" }
          : { ...studioAnswer, studioDescription: "" };
      const scenario = selectStudioOnboardingScenario(scenarioAnswer);
      const generatedDraft = createStudioReviewDraft(studioAnswer, scenario);

      nextReviewDraft = {
        ...generatedDraft,
        ...(reviewDraft ? {
          studioName: reviewDraft.studioName,
          studioDescription: reviewDraft.studioDescription,
          studioWebsite: reviewDraft.studioWebsite,
          logoPreviewUrl: reviewDraft.logoPreviewUrl,
          logoOptions: reviewDraft.logoOptions,
        } : {}),
        brandAccentId: "purple",
        brandColours: undefined,
        brandSuggestionSource: "default",
        studioType: answers.productionModel === "post-production-only"
          ? "Post-production studio"
          : generatedDraft.studioType,
        videoTypeIds: [...answers.videoTypeIds],
        customVideoTypes: answers.customVideoTypes?.map((videoType) => ({ ...videoType })) ?? [],
        customVideoType: answers.customVideoTypes?.[0]?.name ?? answers.customVideoType,
      };
    }

    if (!nextReviewDraft) return;

    applyOnboardingSetup(nextReviewDraft);
    updateOnboardingProgress({
      aiPhase: "follow-up",
      followUpAnswers: answers,
      hasCompletedFollowUps: true,
      reviewDraft: nextReviewDraft,
      view: "first-project",
      step: "first-client",
    });
    advanceToStep("first-client");
    setShowSetupSavedToast(true);
  }

  function revisitOnboardingStage(stageId: StudioOnboardStageId) {
    if (stageId === "studio-setup") {
      updateOnboardingProgress({
        view: "ai-setup",
        step: "studio-setup",
        aiPhase: "question",
      });
      advanceToStep("studio-website");
      return;
    }

    if (stageId === "first-client") {
      updateOnboardingProgress({ view: "first-project", step: "first-client" });
      advanceToStep("first-client");
    }
  }

  if (!hasHydrated) {
    return <div className="studio-onboard-shell is-sign-in"><StudioOnboardHeader /></div>;
  }

  return (
    <div className={`studio-onboard-shell${showSignIn ? " is-sign-in" : ""}`}>
      <StudioOnboardHeader />
      {!showSignIn ? (
        <StudioOnboardProgress
          activeStageId={getActiveOnboardingStage(state.onboarding)}
          onStageSelect={revisitOnboardingStage}
        />
      ) : null}
      {showSignIn ? (
        <StudioSignIn
          googleSignIn={googleSignIn}
          magicLinkSent={magicLinkSent}
          workEmail={workEmail}
          onContinue={() => enterStudioSetup(signInMethod ?? "magic-link")}
          onEmailChange={setWorkEmail}
          onEmailSubmit={requestMagicLink}
          onSignIn={enterStudioSetup}
        />
      ) : historyStep === "your-name" ? (
        <StudioOwnerNameStep name={ownerNameDraft} onNameChange={setOwnerNameDraft} onSubmit={saveOwnerName}
          onBack={() => window.history.back()} canContinue={Boolean(ownerNameDraft.trim())} />
      ) : historyStep === "studio-review" && reviewDraft ? (
        <StudioProfileReview draft={reviewDraft} onChange={updateProfileDraft}
          onBack={() => window.history.back()} onContinue={confirmStudioProfile}
          canOpenSettings={canManageStudio} onOpenSettings={openProfileSettings} />
      ) : view === "first-project" ? (
        <>
          <StudioFirstClientHandoff />
          {showSetupSavedToast ? (
            <div className="studio-onboarding-toast label-s-semibold" role="status">
              <DsIcon name="check-circle" size={16} /> Studio setup saved
            </div>
          ) : null}
        </>
      ) : (
        <StudioAiSetupShell
          key={historyStep}
          answer={studioAnswer}
          followUpAnswers={followUpAnswers}
          phase={aiPhase}
          onAnalyse={analyseStudio}
          onManual={() => {
            updateStudioDraft({ studioName: "", studioDescription: "", sources: [] });
            advanceToStep("studio-manual");
          }}
          historyStep={historyStep}
          onBackToSignIn={() => window.history.back()}
          onBackToStudioQuestion={() => window.history.back()}
          onStudioDraftChange={updateStudioDraft}
          onFollowUp={completeFollowUps}
          onFollowUpAnswersChange={updateFollowUpAnswers}
          followUpStepId={followUpStepId}
          onFollowUpStepChange={(stepId) => {
            updateOnboardingProgress({ followUpStepId: stepId });
            advanceToStep(stepId);
          }}
        />
      )}
    </div>
  );
}

export function StudioOpeningScreen() {
  return <div className="studio-onboard-shell is-sign-in">
    <StudioOnboardHeader />
    <StudioEntryCard labelledBy="studio-opening-heading">
      <div className="studio-sign-in-intro" role="status">
        <div>
          <h1 className="headings-m-bold" id="studio-opening-heading">Opening Brisk…</h1>
        </div>
      </div>
    </StudioEntryCard>
  </div>;
}

export type StudioOnboardAccount = { email: string; onSwitch: () => void; disabled: boolean };

export function StudioOnboardHeader({ account }: { account?: StudioOnboardAccount } = {}) {
  return (
    <header className="studio-onboard-header">
      <div className="studio-onboard-brand" aria-label="Brisk">
        <Image src="/assets/logos/brisk.svg" alt="" width={24} height={16} priority />
        <span className="label-m-semibold">Brisk</span>
      </div>
      {account ? <div className="studio-onboard-account">
        <p className="paragraph-s">Signed in as <strong>{account.email}</strong></p>
        <Button size="S" variant="ghost" className="studio-review-text-button" type="button"
          disabled={account.disabled} onClick={account.onSwitch}>Switch account</Button>
      </div> : null}
    </header>
  );
}

function StudioSignIn({
  googleSignIn,
  magicLinkSent,
  workEmail,
  onContinue,
  onEmailChange,
  onEmailSubmit,
  onSignIn,
}: {
  googleSignIn?: GoogleSignIn;
  magicLinkSent: boolean;
  workEmail: string;
  onContinue: () => void;
  onEmailChange: (email: string) => void;
  onEmailSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onSignIn: (method: StudioSignInMethod) => void;
}) {
  const [workEmailIsValid, setWorkEmailIsValid] = useState(false);
  const emailSignIn = googleSignIn?.email;
  const showMagicLink = emailSignIn?.requested || (!googleSignIn && magicLinkSent);

  return (
    <StudioEntryCard labelledBy={showMagicLink ? "studio-magic-link-heading" : "studio-sign-in-heading"}>
        {showMagicLink ? (
          <div className="studio-magic-link-state" role="status">
            <div>
              <h1 className="headings-m-bold" id="studio-magic-link-heading">Check your inbox</h1>
              {emailSignIn ? <p className="paragraph-s">
                If this email can access Brisk, you’ll receive a sign-in link. Open it in this browser.
              </p> : <p className="paragraph-s">
                We sent a sign-in link to <strong>{workEmail}</strong>.
              </p>}
            </div>
            <Button size="M" type="button" variant={emailSignIn ? "secondary" : "primary"}
              onClick={emailSignIn?.reset ?? onContinue} className="studio-full-width-button">
              {emailSignIn ? "Back to sign-in" : "Open sign-in link"}
            </Button>
          </div>
        ) : (
          <>
            <div className="studio-sign-in-intro">
              <div>
                <h1 className="headings-m-bold" id="studio-sign-in-heading">
                  Start your Brisk studio
                </h1>
              </div>
            </div>

            {googleSignIn?.signedIn ? (
              <div className="studio-sign-in-options">
                <p role="status" className="paragraph-s">You’re signed in with Google. You can preview Studio setup now.</p>
                <Button size="M" className="studio-full-width-button" disabled={googleSignIn.busy} onClick={() => onSignIn("google")}>
                  Continue to Studio setup
                </Button>
                <Button size="M" variant="secondary" className="studio-full-width-button" disabled={googleSignIn.busy} onClick={googleSignIn.onSignOut}>
                  Sign out
                </Button>
              </div>
            ) : <div className="studio-sign-in-options">
              <Button
                size="M"
                type="button"
                variant={workEmailIsValid ? "secondary" : "primary"}
                disabled={googleSignIn?.busy}
                onClick={googleSignIn?.onStart ?? (() => onSignIn("google"))}
                className="studio-full-width-button studio-google-button"
              >
                {!emailSignIn ? <Image src="/assets/logos/google.svg" alt="" width={20} height={20} /> : null}
                Continue with Google
              </Button>
            </div>}
            {googleSignIn?.message ? <p role="status" className="paragraph-s">{googleSignIn.message}</p> : null}

            {(!googleSignIn || (emailSignIn && !googleSignIn.signedIn)) && <>
            <div className="studio-sign-in-divider" aria-hidden="true">
              <span />
              <strong className="label-xs-semibold">or</strong>
              <span />
            </div>

            <form className="studio-email-sign-in" onSubmit={event => {
              if (emailSignIn) {
                event.preventDefault();
                if (workEmailIsValid && !googleSignIn?.busy) emailSignIn.request(workEmail);
              } else onEmailSubmit(event);
            }}>
              <Input
                id="studio-work-email"
                name="email"
                autoComplete="email"
                label="Work email"
                type="email"
                required={Boolean(emailSignIn)}
                disabled={googleSignIn?.busy}
                placeholder="you@yourstudio.com"
                value={workEmail}
                onChange={(event) => {
                  onEmailChange(event.target.value);
                  setWorkEmailIsValid(Boolean(event.target.value.trim()) && event.target.validity.valid);
                }}
              />
              <Button
                size="M"
                type="submit"
                variant={workEmailIsValid ? "primary" : "secondary"}
                disabled={googleSignIn?.busy}
                className="studio-full-width-button"
              >
                Email me a sign-in link
              </Button>
            </form>
            </>}
          </>
        )}
    </StudioEntryCard>
  );
}

export function StudioAiSetupShell({
  answer,
  followUpAnswers,
  followUpStepId,
  historyStep,
  phase,
  lookingUpWebsite,
  onAnalyse,
  onManual,
  onBackToSignIn,
  onBackToStudioQuestion,
  onStudioDraftChange,
  onFollowUp,
  onFollowUpAnswersChange,
  onFollowUpStepChange,
}: {
  answer: StudioOnboardingAnswer | null;
  followUpAnswers: StudioFollowUpAnswers | null;
  followUpStepId: StudioFollowUpStepId;
  historyStep: OnboardingHistoryStep;
  phase: PrototypeOnboardingAiPhase;
  lookingUpWebsite?: boolean;
  onAnalyse: (answer: StudioOnboardingAnswer) => void;
  onManual: () => void;
  onBackToSignIn: () => void;
  onBackToStudioQuestion: () => void;
  onStudioDraftChange: (answer: StudioOnboardingAnswer) => void;
  onFollowUp: (answers: StudioFollowUpAnswers) => void;
  onFollowUpAnswersChange: (answers: StudioFollowUpAnswers) => void;
  onFollowUpStepChange: (stepId: StudioFollowUpStepId) => void;
}) {
  const scenario = answer ? selectStudioOnboardingScenario(answer) : null;

  return (
    <main className="studio-onboard-flow">
      {phase === "question" ? (
        <section className="studio-onboard-stage" aria-labelledby="studio-ai-setup-heading">
          <div className="studio-ai-question-centre">
            <h1 className="headings-m-bold" id="studio-ai-setup-heading">
              {historyStep === "studio-manual" ? "Tell us about your Studio" : "What’s your Studio’s website?"}
            </h1>
            {historyStep !== "studio-manual" ? <p className="paragraph-s studio-review-dialog-note">We’ll suggest your Studio details and the kinds of videos you make.</p> : null}
            <StudioAiQuestion
              manual={historyStep === "studio-manual"}
              loading={lookingUpWebsite}
              onManual={onManual}
              initialAnswer={answer}
              onAnalyse={onAnalyse}
              onBack={onBackToSignIn}
              onDraftChange={onStudioDraftChange}
            />
          </div>
        </section>
      ) : null}
      {phase === "follow-up" && scenario ? (
        <StudioAiFollowUp
          key={historyStep}
          initialAnswers={followUpAnswers}
          initialStepId={followUpStepId}
          scenario={scenario}
          onAnswersChange={onFollowUpAnswersChange}
          onBack={onBackToStudioQuestion}
          onContinue={onFollowUp}
          onStepChange={onFollowUpStepChange}
        />
      ) : null}
    </main>
  );
}

function StudioFirstClientHandoff() {
  const router = useRouter();
  const {
    state,
    hasHydrated,
    completeOnboarding,
    createClient,
  } = usePrototypeState();
  const onboardingClient = state.clients.find((client) => client.workspaceId === state.session.activeWorkspaceId
    && client.id === state.onboarding.clientId) ?? null;
  const dashboardDestinationRef = useRef<string | null>(null);

  useEffect(() => {
    document.querySelector<HTMLElement>(".prototype-test-content")?.scrollTo({ top: 0, left: 0 });
  }, [state.onboarding.step]);

  useEffect(() => {
    if (!hasHydrated || !onboardingClient) return;
    const destination = `/workspaces/${encodeURIComponent(state.session.activeWorkspaceId)}/clients/${encodeURIComponent(onboardingClient.id)}/portal?studio-preview=1&client-added=1`;
    if (dashboardDestinationRef.current === destination) return;
    dashboardDestinationRef.current = destination;
    if (state.onboarding.step !== "complete") completeOnboarding();
    router.replace(destination);
  }, [completeOnboarding, hasHydrated, onboardingClient, router, state.onboarding.step, state.session.activeWorkspaceId]);

  function skipClientSetup() {
    completeOnboarding();
    router.push("/active-videos");
  }

  if (!hasHydrated || onboardingClient) return null;
  return <StudioFirstClientStep onAdd={name => createClient({ name })} onSkip={skipClientSetup} />;
}

export function StudioFirstClientStep({ onAdd, onSkip, busy = false, message }: {
  onAdd: (name: string) => void;
  onSkip: () => void;
  busy?: boolean;
  message?: string;
}) {
  const [clientName, setClientName] = useState("");
  const [showSkipConfirmation, setShowSkipConfirmation] = useState(false);

  return (
    <section className="studio-first-project studio-first-client-step" aria-labelledby="studio-first-client-heading">
      <header className="studio-first-project-heading">
        <h1 className="headings-m-bold" id="studio-first-client-heading">Add your first Client</h1>
        <p className="paragraph-s">Add their company name to start a video together. They won&apos;t be notified until you invite them.</p>
      </header>
      <div className="studio-onboarding-step-card">
        <Input
          label="Client name"
          value={clientName}
          disabled={busy}
          onChange={(event) => setClientName(event.target.value)}
        />
        {message ? <p role="alert" className="paragraph-s studio-review-validation">{message}</p> : null}
        {showSkipConfirmation ? (
          <ConfirmationDialog title="Skip adding a Client?" description="You can add your first Client from the Studio dashboard whenever you are ready." cancelLabel="Back" confirmLabel="Skip for now" onCancel={() => setShowSkipConfirmation(false)} onConfirm={() => {
            if (busy) return;
            setShowSkipConfirmation(false);
            onSkip();
          }} />
        ) : (
          <div className="studio-onboarding-step-actions">
            <Button size="M" variant="secondary" disabled={busy} onClick={() => setShowSkipConfirmation(true)}>I don&apos;t have a Client yet</Button>
            <Button size="M" variant="primary" disabled={busy || !clientName.trim()} onClick={() => onAdd(clientName.trim())}>Add a Client</Button>
          </div>
        )}
      </div>
    </section>
  );
}

function StudioAnalysisHandoff({
  onComplete,
}: {
  onComplete: () => void;
}) {
  useEffect(() => {
    const analysisTimer = window.setTimeout(onComplete, 900);

    return () => window.clearTimeout(analysisTimer);
  }, [onComplete]);

  return (
    <section className="studio-analysis-handoff" aria-labelledby="studio-analysis-heading" role="status">
      <span className="studio-analysis-icon">
        <DsIcon name="sparkle" size={20} />
      </span>
      <div>
        <h1 className="headings-m-bold" id="studio-analysis-heading">
          Learning how your studio works...
        </h1>
        <p className="paragraph-s">
          Brisk is preparing suggestions for your review. Nothing has been applied or published.
        </p>
      </div>
    </section>
  );
}

export function StudioOnboardProgress({
  activeStageId,
  onStageSelect,
}: {
  activeStageId: StudioOnboardStageId;
  onStageSelect?: (stageId: StudioOnboardStageId) => void;
}) {
  const activeStageIndex = studioOnboardStages.findIndex((stage) => stage.id === activeStageId);

  return (
    <section className="studio-onboard-progress" aria-label="Studio onboarding progress">
      <ol>
        {studioOnboardStages.map((stage, index) => {
          const state = index < activeStageIndex ? "complete" : index === activeStageIndex ? "active" : "upcoming";

          return (
            <li className={state} key={stage.id} aria-current={state === "active" ? "step" : undefined}>
              {state === "complete" && onStageSelect ? (
                <button
                  className="studio-progress-stage-action"
                  type="button"
                  aria-label={`Go to ${stage.label}`}
                  onClick={() => onStageSelect(stage.id)}
                >
                  <span className="studio-progress-marker label-xs-semibold" aria-hidden="true">
                    <DsIcon name="check" size={12} />
                  </span>
                  <span className="studio-progress-label label-xs-semibold">{stage.label}</span>
                </button>
              ) : (
                <span className="studio-progress-stage-label">
                  <span className="studio-progress-marker label-xs-semibold" aria-hidden="true">{index + 1}</span>
                  <span className="studio-progress-label label-xs-semibold">{stage.label}</span>
                </span>
              )}
              {index < studioOnboardStages.length - 1 ? <span className="studio-progress-connector" aria-hidden="true" /> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function getActiveOnboardingStage(onboarding: PrototypeOnboardingProgress): StudioOnboardStageId {
  return onboarding.view === "first-project" ? "first-client" : "studio-setup";
}
