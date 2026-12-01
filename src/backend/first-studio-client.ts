import { parseFirstStudio } from "./first-studio";
import { parseStudioOnboardingState, parseStudioWebsiteSuggestion, studioOnboardingFinish, studioOnboardingSave,
  studioOnboardingWebsite, type StudioOnboardingState } from "./studio-onboarding";
import type { TestSdkClient } from "./test-session";
import { productionStudioOrigin } from "./production-studio-config";
import { withTestRequestDeadline } from "./test-request-deadline";

export class StudioOnboardingAccessDenied extends Error {}

async function requestOnboarding(client: TestSdkClient, path: "" | "/owner-name" | "/flow", payload?: object) {
  const isOwnerName = path === "/owner-name";
  const unconfirmed = isOwnerName ? "Your name could not be confirmed. Try again." : "Studio setup could not be confirmed. Try again.";
  return withTestRequestDeadline(async signal => {
    const session = await client.auth.getSession();
    const token = session.data.session?.access_token;
    if (session.error || !token) throw new Error("Sign in again to continue.");
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (payload !== undefined) headers["Content-Type"] = "application/json";
    const endpoint = typeof window !== "undefined" && window.location.origin === productionStudioOrigin
      ? "/api/studio/onboarding" : "/api/test/studio-onboarding";
    const response = await fetch(`${endpoint}${path}`, {
      method: payload === undefined ? "GET" : "POST", headers, signal,
      body: payload === undefined ? undefined : JSON.stringify(payload),
      credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store",
    });
    if (response.status === 401) throw new Error("Sign in again to continue.");
    if (response.status === 403) throw new StudioOnboardingAccessDenied("This account can’t open Studio setup. Sign in with an enrolled account.");
    if (response.status === 422) throw new Error(path === "/flow" ? "Check your Studio or Client details and try again."
      : isOwnerName ? "Enter a name of up to 100 characters." : "Enter a Studio name of up to 100 characters.");
    if (response.status === 409 && path === "/flow") throw new Error("Studio setup was saved in another session. Sign in again to reload it.");
    if (response.status === 409 && isOwnerName) throw new Error("Your name was already saved. Sign in again to continue.");
    if (!response.ok) throw new Error(unconfirmed);
    const result: unknown = await response.json();
    if (!result || typeof result !== "object" || !("data" in result)) throw new Error(unconfirmed);
    return result.data;
  });
}

export async function requestFirstStudio(client: TestSdkClient, name?: string) {
  const data = await requestOnboarding(client, "", name === undefined ? undefined : { name });
  if (data === null && name === undefined) return null;
  if (!data || typeof data !== "object" || !("studioId" in data) || !("name" in data)) throw new Error("The Studio could not be confirmed. Try again.");
  return parseFirstStudio({ studio_id: data.studioId, name: data.name });
}

export async function requestStudioOwnerName(client: TestSdkClient, name?: string) {
  const data = await requestOnboarding(client, "/owner-name", name === undefined ? undefined : { name });
  if (!data || typeof data !== "object" || !("confirmed" in data) || typeof data.confirmed !== "boolean"
    || (name !== undefined && !data.confirmed)) throw new Error("Your name could not be confirmed. Try again.");
  return data.confirmed;
}

export async function requestStudioOnboarding(client: TestSdkClient, update?: {
  action: typeof studioOnboardingSave | typeof studioOnboardingFinish;
  input: object;
}): Promise<StudioOnboardingState | null> {
  const data = await requestOnboarding(client, "/flow", update);
  if (data === null && !update) return null;
  // The shared authenticated route parses the RPC result before sending it.
  if (!data || typeof data !== "object" || !("studio" in data) || !("finished" in data)) {
    throw new Error("Studio setup could not be confirmed. Try again.");
  }
  return data as StudioOnboardingState;
}

export async function requestStudioWebsiteSuggestion(client: TestSdkClient, website: string) {
  const data = await requestOnboarding(client, "/flow", { action: studioOnboardingWebsite, input: { website } });
  return parseStudioWebsiteSuggestion(data);
}

export async function requestMemberWorkSetup(client: TestSdkClient, studioId?: string) {
  const result = await withTestRequestDeadline(signal => client.schema("brisk_test_api")
    .rpc("read_member_studio_work_setup", studioId ? { p_studio: studioId } : {}).retry(false).abortSignal(signal));
  if (result.error) throw new Error("The shared Studio could not be opened. Try again.");
  return result.data ? parseStudioOnboardingState(result.data) : null;
}
