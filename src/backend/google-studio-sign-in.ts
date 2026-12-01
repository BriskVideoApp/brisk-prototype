import { studioConnectionReady, testStudioId, type TestConnectionConfig } from "./connected-test-workflow";
import { readInvitedWork } from "./invited-work";
import type { FirstStudio } from "./first-studio";
import { requestMemberWorkSetup, requestFirstStudio, requestStudioOnboarding, requestStudioOwnerName, StudioOnboardingAccessDenied } from "./first-studio-client";
import type { StudioOnboardingState } from "./studio-onboarding";
import { withTestRequestDeadline } from "./test-request-deadline";
import { createStudioClient, type TestSdkClient } from "./test-session";

const verifierLifetimeMs = 60 * 60 * 1000;
const studioSignInKey = "brisk-studio-sign-in";

// A distinct name keeps the account session outside the prototype scenario reset.
export const studioBrowserSessionKey = "sb-brisk-studio-preview-session";

type StudioEntryOptions = { invitations?: boolean; signupEnabled?: boolean; ownerNameEnabled?: boolean; fullFlowEnabled?: boolean; production?: boolean };

export type StudioSignInDestination = "workspace" | "invited-projects" | "setup" | "references" | "unavailable" | {
  firstStudio: FirstStudio | null;
  email?: string;
  memberEntry?: boolean;
  needsOwnerName: boolean;
  setup: StudioOnboardingState | null;
} | null;

export function hasStoredStudioSession(tabStorage: Storage, browserStorage: Storage) {
  const legacy = tabStorage.getItem(studioSignInKey);
  if (legacy !== null) {
    // Old builds retained this provider-token-free session only in the current tab.
    if (browserStorage.getItem(studioBrowserSessionKey) === null) browserStorage.setItem(studioBrowserSessionKey, legacy);
    tabStorage.removeItem(studioSignInKey);
  }
  return Boolean(browserStorage.getItem(studioBrowserSessionKey));
}

export async function signOutStudioClient(client: TestSdkClient, browserStorage?: Storage) {
  try {
    await client.auth.signOut({ scope: "local" });
  } finally {
    // An empty value prevents another old tab from importing a signed-out session.
    browserStorage?.setItem(studioBrowserSessionKey, "");
    await client.auth.dispose();
  }
}

export function createGoogleStudioClient(config: TestConnectionConfig, origin: string, tabStorage: Storage,
  crossTabStorage?: Storage, retainSession = false) {
  if (!studioConnectionReady(config, origin)) return null;
  const tabKey = "brisk-studio-google-tab";
  const previousTabId = tabStorage.getItem(tabKey);
  const tabId = previousTabId && /^[0-9a-f-]{36}$/.test(previousTabId) ? previousTabId : crypto.randomUUID();
  tabStorage.setItem(tabKey, tabId);
  const storageKey = crossTabStorage || retainSession ? studioSignInKey : `brisk-studio-google-${tabId}`;
  const memory = new Map<string, string>();
  const retainedStorage = retainSession ? crossTabStorage : undefined;
  const verifierKey = `${storageKey}-code-verifier`;
  const isVerifier = (key: string) => key === verifierKey || key.startsWith(`${verifierKey}:`)
    || key === `${storageKey}-flows-code-verifier`;
  const verifierStorage = crossTabStorage ?? tabStorage;
  function readVerifier(key: string) {
    const entry = verifierStorage.getItem(key);
    if (!crossTabStorage || !entry) return entry;
    const separator = entry.indexOf(":");
    if (separator > 0 && Number(entry.slice(0, separator)) > Date.now()) return entry.slice(separator + 1);
    verifierStorage.removeItem(key);
    return null;
  }
  return createStudioClient(config, origin, { storageKey, storage: {
    getItem: (key) => isVerifier(key) ? readVerifier(key)
      : retainedStorage && key === storageKey ? retainedStorage.getItem(studioBrowserSessionKey) || null : memory.get(key) ?? null,
    setItem: (key, value) => {
      if (isVerifier(key)) verifierStorage.setItem(key, crossTabStorage ? `${Date.now() + verifierLifetimeMs}:${value}` : value);
      else if (retainedStorage && key === storageKey) {
        const session = JSON.parse(value);
        delete session.provider_token;
        delete session.provider_refresh_token;
        retainedStorage.setItem(studioBrowserSessionKey, JSON.stringify(session));
      }
      else memory.set(key, value);
    },
    removeItem: (key) => {
      if (isVerifier(key)) verifierStorage.removeItem(key);
      else if (retainedStorage && key === storageKey) retainedStorage.setItem(studioBrowserSessionKey, "");
      else memory.delete(key);
    },
  } });
}

export async function requestStudioEmailSignIn(client: TestSdkClient, config: TestConnectionConfig, origin: string, workEmail: string, invitation = false) {
  const email = workEmail.trim().toLowerCase();
  if (!studioConnectionReady(config, origin) || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) {
    throw new Error("Enter a valid work email to continue.");
  }
  const { error } = await withTestRequestDeadline(() => client.auth.signInWithOtp({ email, options: {
    shouldCreateUser: invitation, emailRedirectTo: new URL("/studio-onboard", origin).href,
  } }));
  if (!error || error.code === "otp_disabled" || error.code === "user_not_found" || error.code === "signup_disabled") return;
  if (error.code === "over_email_send_rate_limit") throw new Error("Wait a minute before requesting another sign-in link.");
  throw new Error("A sign-in link couldn’t be requested. Try again or continue with Google.");
}

export async function googleStudioSignInUrl(client: TestSdkClient, config: TestConnectionConfig, origin: string) {
  if (!studioConnectionReady(config, origin)) throw new Error("Sign-in is unavailable.");
  const { data, error } = await client.auth.signInWithOAuth({ provider: "google", options: {
    redirectTo: new URL("/studio-onboard", origin).href,
    skipBrowserRedirect: true,
    queryParams: { prompt: "select_account" },
  } });
  if (error || !data.url) throw new Error("Google sign-in could not start.");
  const destination = new URL(data.url);
  if (destination.origin !== config.url || destination.pathname !== "/auth/v1/authorize"
    || destination.searchParams.get("code_challenge_method")?.toLowerCase() !== "s256") {
    throw new Error("Google sign-in could not start securely.");
  }
  // Ask the SDK for the URL, then navigate using the provider's browser redirect.
  destination.searchParams.delete("skip_http_redirect");
  return destination.href;
}

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export async function finishGoogleStudioSignIn(client: TestSdkClient, code: string, flowId: string | null, options: StudioEntryOptions = {}) {
  const exchanged = await client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
  if (exchanged.error || !exchanged.data.session || !exchanged.data.user) throw new Error("Google sign-in failed.");
  return openStudioSignIn(client, exchanged.data.user.id, options);
}

export async function resumeStudioSignIn(client: TestSdkClient, options: StudioEntryOptions = {}) {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return data.session ? openStudioSignIn(client, data.session.user.id, options) : null;
}

async function openStudioSignIn(client: TestSdkClient, userId: string, {
  signupEnabled, fullFlowEnabled, ownerNameEnabled, invitations, production,
}: StudioEntryOptions): Promise<StudioSignInDestination> {
  if (invitations && fullFlowEnabled) {
    const actor = await withTestRequestDeadline(() => client.auth.getUser());
    if (actor.error || actor.data.user?.id !== userId) throw new Error("Sign in again to open your invitations.");
    return "invited-projects";
  }
  let setup: StudioOnboardingState | null = null;
  let setupDenied: StudioOnboardingAccessDenied | undefined;
  if (signupEnabled && fullFlowEnabled) {
    try {
      setup = await requestStudioOnboarding(client);
    } catch (error) {
      // Legacy test workspace members may be outside the onboarding enrolment.
      if (!(error instanceof StudioOnboardingAccessDenied)) throw error;
      setupDenied = error;
    }
    // This read authenticates the session and checks active Studio Admin access.
    // Completing setup also requires a confirmed owner name.
    if (setup?.finished && setup.profile) return { firstStudio: setup.studio, needsOwnerName: false, setup };
  }

  const { access, email } = await verifyStudioSignIn(client, userId, !production);
  if (typeof access === "object") {
    if (!fullFlowEnabled) return "unavailable";
    const member = await requestMemberWorkSetup(client);
    if (!member) return production ? "unavailable" : "references";
    const role = access.studios.find(s => s.studio_id === member.studio.studioId)?.access_level;
    if (!role) throw new Error("Studio access changed. Sign in again.");
    return {firstStudio:member.studio, setup:member, needsOwnerName:false, memberEntry:role === "studio_staff", email};
  }
  if (fullFlowEnabled && (access === "unavailable" || (setupDenied && access === "setup"))) {
    const work = await readInvitedWork(client);
    if (work.invitations.length || work.projects.length) return "invited-projects";
  }
  if (!signupEnabled || access === "workspace") return access;
  if (setupDenied) throw setupDenied;
  const firstStudio = fullFlowEnabled ? setup?.studio ?? null : await requestFirstStudio(client);
  if (!firstStudio && access !== "setup") return access;
  const needsOwnerName = Boolean(ownerNameEnabled && !(await requestStudioOwnerName(client)));
  return { firstStudio, needsOwnerName, setup, email };
}

async function verifyStudioSignIn(client: TestSdkClient, userId: string, allowTestWorkspace: boolean) {
  const verified = await withTestRequestDeadline(() => client.auth.getUser());
  if (verified.error || verified.data.user?.id !== userId) throw new Error("The Google session could not be verified.");

  const access = await withTestRequestDeadline(signal => client.schema("brisk_test_api").rpc("read_session_access")
    .retry(false).abortSignal(signal));
  const data = object(access.data);
  if (access.error || data?.user_id !== verified.data.user.id || !Array.isArray(data.studio_memberships)
    || !Array.isArray(data.client_memberships)) throw new Error("Studio access could not be verified.");
  const email = verified.data.user.email;
  if (allowTestWorkspace && data.studio_memberships.some(value => {
    const member = object(value);
    return member?.studio_id === testStudioId && (member.access_level === "studio_admin" || member.access_level === "studio_staff");
  })) return { access: "workspace" as const, email };
  const studios = data.studio_memberships.map(object).filter((m): m is Record<string, unknown> =>
    m !== null && (m.access_level === "studio_admin" || m.access_level === "studio_staff"));
  if (studios.length) return { access: { studios }, email };
  const isNewAccount = data.studio_memberships.length === 0 && data.client_memberships.length === 0;
  return { access: isNewAccount ? "setup" as const : "unavailable" as const, email };
}
