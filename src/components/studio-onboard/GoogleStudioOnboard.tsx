"use client";

import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { studioConnectionReady, type TestConnectionConfig } from "@/backend/connected-test-workflow";
import { maxStudioNameLength, validStudioName } from "@/backend/first-studio";
import { requestFirstStudio, requestStudioOwnerName } from "@/backend/first-studio-client";
import { createGoogleStudioClient, finishGoogleStudioSignIn, googleStudioSignInUrl, hasStoredStudioSession,
  requestStudioEmailSignIn, resumeStudioSignIn, signOutStudioClient, type StudioSignInDestination } from "@/backend/google-studio-sign-in";
import { connectedHttpWorkflow } from "@/backend/http-test-client";
import type { TestSdkClient } from "@/backend/test-session";
import { ConnectedTestWorkspace } from "@/components/test-connection/ConnectedTestScreen";
import { ConnectedStudioOnboarding } from "./ConnectedStudioOnboarding";
import { InvitedProjects } from "./InvitedProjects";
import { FirstStudioSetup } from "./FirstStudioSetup";
import { StudioOnboardHeader, StudioOnboardProgress, StudioOnboardScreen, StudioOpeningScreen } from "./StudioOnboardScreen";
import { StudioOwnerNameStep } from "./StudioOwnerNameStep";

export function GoogleStudioOnboard({ config, signupEnabled = false, ownerNameEnabled = false, fullFlowEnabled = false,
  emailSignInEnabled = false, retainStudioSession = false }: {
  config: TestConnectionConfig; signupEnabled?: boolean; ownerNameEnabled?: boolean; fullFlowEnabled?: boolean; emailSignInEnabled?: boolean;
  retainStudioSession?: boolean;
}) {
  const router = useRouter();
  const { setSelectedAccessLevel } = usePrototypeRole();
  const client = useRef<TestSdkClient | null>(null);
  const callback = useRef<Promise<StudioSignInDestination> | null>(null);
  const starting = useRef(false);
  const [ready, setReady] = useState<boolean | null>(null);
  const [destination, setDestination] = useState<StudioSignInDestination>(null);
  const [checkingSignIn, setCheckingSignIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [emailRequested, setEmailRequested] = useState(false);

  const takeClient = useCallback(() => {
    const active = client.current;
    client.current = null;
    return active ?? undefined;
  }, []);

  const getClient = useCallback(() => {
    client.current ??= createGoogleStudioClient(config, location.origin, sessionStorage,
      emailSignInEnabled || retainStudioSession ? localStorage : undefined, retainStudioSession);
    if (!client.current) throw new Error("Sign-in is unavailable.");
    return client.current;
  }, [config, emailSignInEnabled, retainStudioSession]);

  const endSession = useCallback(async () => {
    const active = client.current;
    if (!active) return;
    client.current = null;
    await signOutStudioClient(active, retainStudioSession ? localStorage : undefined).catch(() => {});
  }, [retainStudioSession]);

  useEffect(() => {
    function resetOnBack(event: PageTransitionEvent) {
      if (event.persisted && starting.current) {
        starting.current = false;
        setBusy(false);
      }
    }
    window.addEventListener("pageshow", resetOnBack);
    return () => {
      window.removeEventListener("pageshow", resetOnBack);
      void client.current?.auth.dispose();
    };
  }, []);

  useEffect(() => {
    const isReady = studioConnectionReady(config, location.origin);
    setReady(isReady);
    if (!isReady) return;
    if (!callback.current) {
      const url = new URL(location.href);
      if (url.searchParams.get("view") === "invitations") sessionStorage.setItem("brisk-open-invitations", "1");
      const fragment = new URLSearchParams(url.hash.slice(1));
      const code = url.searchParams.get("code");
      const flowId = url.searchParams.get("sb_flow_id");
      const failed = [url.searchParams, fragment].some(params => params.has("error") || params.has("error_code"));
      const restoring = !code && !failed && retainStudioSession && hasStoredStudioSession(sessionStorage, localStorage);
      if (!code && !failed && !restoring) return;
      if (code || failed) window.history.replaceState(window.history.state, "", url.pathname);
      if (!failed && fullFlowEnabled) router.prefetch("/active-videos");
      callback.current = Promise.resolve().then(async () => {
        if (failed) throw new Error("Google sign-in was interrupted.");
        const active = getClient();
        const options = { signupEnabled, fullFlowEnabled, ownerNameEnabled, production: config.deploymentMode === "production",
          invitations: sessionStorage.getItem("brisk-open-invitations") === "1" };
        return code ? finishGoogleStudioSignIn(active, code, flowId, options) : resumeStudioSignIn(active, options);
      }).catch(async (error: unknown) => {
        if (!restoring) await endSession();
        throw error;
      });
    }
    let mounted = true;
    setBusy(true);
    setCheckingSignIn(true);
    void callback.current.then(async (result) => {
      if (!mounted) return;
      if (result === "unavailable") {
        await endSession();
        if (mounted) setMessage(config.deploymentMode === "production" ? "This account has no Brisk invitation or Studio access."
          : "This account has no access to the test Studio. Choose a test account and try again.");
        return;
      }
      if (result === "references") {
        setSelectedAccessLevel("studio-staff");
        router.replace("/settings/studio/video-references");
        return;
      }
      if (result && typeof result === "object" && result.setup?.finished) setSelectedAccessLevel(result.memberEntry ? "studio-staff" : "studio-admin");
      setDestination(result);
    }, () => {
      if (!mounted) return;
      setMessage("Sign-in couldn’t be completed. Try again.");
    }).finally(() => {
      if (mounted) {
        setBusy(false);
        setCheckingSignIn(false);
      }
    });
    return () => { mounted = false; };
  }, [config, endSession, fullFlowEnabled, getClient, ownerNameEnabled, retainStudioSession, router, setSelectedAccessLevel, signupEnabled]);

  async function start(switchingAccount = false) {
    if (starting.current || busy) return;
    starting.current = true;
    setMessage("");
    setBusy(true);
    try {
      if (switchingAccount) {
        await endSession();
        leaveSession();
      }
      location.assign(await googleStudioSignInUrl(getClient(), config, location.origin));
    } catch {
      starting.current = false;
      setBusy(false);
      setMessage("Google sign-in couldn’t start. Try again.");
    }
  }

  async function requestEmail(email: string) {
    if (starting.current || busy || !emailSignInEnabled) return;
    starting.current = true;
    setMessage("");
    setBusy(true);
    try {
      await requestStudioEmailSignIn(getClient(), config, location.origin, email, sessionStorage.getItem("brisk-open-invitations") === "1");
      setEmailRequested(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "A sign-in link couldn’t be requested. Try again.");
    } finally {
      starting.current = false;
      setBusy(false);
    }
  }

  const leaveSession = useCallback(() => {
    setDestination(null);
    setMessage("");
    setOwnerName("");
    setEmailRequested(false);
    callback.current = null;
    sessionStorage.removeItem("brisk-open-invitations");
  }, []);

  async function signOut() {
    if (busy) return;
    setBusy(true);
    try {
      await endSession();
    } finally {
      leaveSession();
      setBusy(false);
    }
  }

  const createWorkflow = useCallback((invalidate: () => void) =>
    connectedHttpWorkflow(getClient(), invalidate, config, () => location.origin), [config, getClient]);

  async function saveOwnerName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = validStudioName(ownerName);
    if (!destination || typeof destination !== "object" || !destination.needsOwnerName || !name || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await requestStudioOwnerName(getClient(), name);
      setDestination({ ...destination, needsOwnerName: false });
      setOwnerName("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Your name could not be confirmed. Try again.");
    } finally { setBusy(false); }
  }

  if (ready === null || checkingSignIn) return <StudioOpeningScreen />;
  if (destination === "invited-projects") return <InvitedProjects client={getClient()} onSignOut={() => void signOut()} />;
  if (destination === "workspace") return <ConnectedTestWorkspace createWorkflow={createWorkflow} onLeaveGoogleSession={leaveSession} />;
  if (destination && typeof destination === "object") {
    const account = destination.email ? { email: destination.email, disabled: busy, onSwitch: () => void start(true) } : undefined;
    if (destination.needsOwnerName) return <div className="studio-onboard-shell">
      <StudioOnboardHeader account={account} />
      <StudioOnboardProgress activeStageId="studio-setup" />
      <StudioOwnerNameStep name={ownerName} onNameChange={setOwnerName} onSubmit={event => void saveOwnerName(event)}
        onBack={() => void signOut()} canContinue={Boolean(validStudioName(ownerName))} busy={busy}
        maxLength={maxStudioNameLength} message={message} />
    </div>;
    if (fullFlowEnabled) return <ConnectedStudioOnboarding initialSetup={destination.setup}
      getClient={getClient} onSignOut={() => void signOut()} takeClient={retainStudioSession ? takeClient : undefined} account={account} />;
    return <FirstStudioSetup initialStudio={destination.firstStudio} signingOut={busy}
      createStudio={name => requestFirstStudio(getClient(), name)} signOut={() => void signOut()} account={account} />;
  }
  return <StudioOnboardScreen googleSignIn={{ busy: ready !== true || busy, signedIn: destination === "setup",
    message: ready === false ? "Sign-in is unavailable." : message,
    onStart: () => void start(), onSignOut: () => void signOut(),
    email: emailSignInEnabled ? { requested: emailRequested, request: email => void requestEmail(email),
      reset: () => setEmailRequested(false) } : undefined }} />;
}
