// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { testStudioId } from "./connected-test-workflow";
import { createGoogleStudioClient, finishGoogleStudioSignIn, googleStudioSignInUrl, hasStoredStudioSession,
  requestStudioEmailSignIn, resumeStudioSignIn, signOutStudioClient } from "./google-studio-sign-in";
import { resolveBriskTestOrigin } from "./google-studio-preview-config";

const origin = "https://preview.example.test";
const config = { enabled: "true", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_fixture",
  deploymentMode: "public-synthetic-test", publicTestOrigin: origin };
const user = { id: "50000000-0000-0000-0000-000000000001" };

function makeTab() {
  const entries = new Map<string, string>();
  const storage: Storage = {
    get length() { return entries.size; },
    key: (index) => [...entries.keys()][index] ?? null,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value); },
    removeItem: (key) => { entries.delete(key); },
    clear: () => { entries.clear(); },
  };
  return { storage, entries };
}

afterEach(() => vi.unstubAllGlobals());

it("binds the separate Google preview to its generated Vercel hostname", () => {
  const env = { BRISK_TEST_GOOGLE_SIGN_IN: "enabled", VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: "codex/backend-foundation", BRISK_TEST_PUBLIC_ORIGIN: "google-preview-deployment",
    VERCEL_URL: "brisk-prototype-fixture123-brisk1.vercel.app" };
  expect(resolveBriskTestOrigin(env)).toBe("https://brisk-prototype-fixture123-brisk1.vercel.app");
  expect(resolveBriskTestOrigin({ ...env, VERCEL_ENV: "production" })).toBeUndefined();
  expect(resolveBriskTestOrigin({ ...env, VERCEL_GIT_COMMIT_REF: "main" })).toBeUndefined();
  expect(resolveBriskTestOrigin({ ...env, VERCEL_URL: "brisk-prototype.vercel.app" })).toBeUndefined();
  expect(resolveBriskTestOrigin({ ...env, BRISK_TEST_PUBLIC_ORIGIN: origin })).toBe(origin);
});

it("starts a PKCE browser redirect only on the approved preview origin", async () => {
  const { storage, entries } = makeTab();
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect(createGoogleStudioClient(config, "https://other.example.test", storage)).toBeNull();
  expect(entries.size).toBe(0);
  const client = createGoogleStudioClient(config, origin, storage)!;
  try {
    const url = new URL(await googleStudioSignInUrl(client, config, origin));
    expect(url.origin + url.pathname).toBe(`${config.url}/auth/v1/authorize`);
    expect(url.searchParams.get("redirect_to")).toBe(`${origin}/studio-onboard`);
    expect(url.searchParams.get("provider")).toBe("google");
    expect(url.searchParams.get("code_challenge_method")).toBe("s256");
    expect(url.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    expect(url.searchParams.has("skip_http_redirect")).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  } finally { await client.auth.dispose(); }
});

it("requests an email link for an existing account and completes it from another tab", async () => {
  const browser = makeTab();
  const fetcher = vi.fn(async (target: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(target));
    if (url.pathname === "/auth/v1/otp") {
      expect(url.searchParams.get("redirect_to")).toBe(`${origin}/studio-onboard`);
      expect(JSON.parse(String(init?.body))).toMatchObject({
        email: "operator@example.test", create_user: false, code_challenge_method: "s256",
      });
      return Response.json({});
    }
    if (url.pathname === "/auth/v1/token") {
      expect(JSON.parse(String(init?.body)).code_verifier).toMatch(/^[\w.-]{43,128}$/);
      return Response.json({ access_token: "fixture-access-token", refresh_token: "fixture-refresh-token",
        expires_in: 3600, token_type: "bearer", user });
    }
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/rest/v1/rpc/read_session_access") return Response.json({
      user_id: user.id, studio_memberships: [], client_memberships: [],
    });
    throw new Error("Unexpected sign-in request");
  });
  vi.stubGlobal("fetch", fetcher);
  const requesting = createGoogleStudioClient(config, origin, makeTab().storage, browser.storage)!;
  try {
    await requestStudioEmailSignIn(requesting, config, origin, " Operator@example.test ");
  } finally { await requesting.auth.dispose(); }
  const receiving = createGoogleStudioClient(config, origin, makeTab().storage, browser.storage)!;
  try {
    await expect(finishGoogleStudioSignIn(receiving, "fixture-email-code", null)).resolves.toBe("setup");
    expect([...browser.entries.values()].join(" ")).not.toMatch(/fixture-(access|refresh)-token/);
  } finally { await receiving.auth.dispose(); }
});

it("restores the preview session in a new tab and clears it on sign-out", async () => {
  const tab = makeTab();
  const browser = makeTab();
  const fetcher = vi.fn(async (target: RequestInfo | URL) => {
    switch (new URL(String(target)).pathname) {
      case "/auth/v1/token":
        return Response.json({ access_token: "fixture-access", refresh_token: "fixture-refresh",
          provider_token: "google-access", provider_refresh_token: "google-refresh", expires_in: 3600, token_type: "bearer", user });
      case "/auth/v1/user":
        return Response.json(user);
      case "/rest/v1/rpc/read_session_access":
        return Response.json({ user_id: user.id, client_memberships: [],
          studio_memberships: [{ studio_id: testStudioId, access_level: "studio_admin" }] });
      case "/auth/v1/logout":
        return new Response(null, { status: 204 });
      default:
        throw new Error("Unexpected preview session request");
    }
  });
  vi.stubGlobal("fetch", fetcher);
  const signingIn = createGoogleStudioClient(config, origin, tab.storage, browser.storage, true)!;
  try {
    await googleStudioSignInUrl(signingIn, config, origin);
    await expect(finishGoogleStudioSignIn(signingIn, "fixture-code", null)).resolves.toBe("workspace");
  } finally {
    await signingIn.auth.dispose();
  }
  expect(hasStoredStudioSession(makeTab().storage, browser.storage)).toBe(true);
  expect([...browser.entries.values()].join(" ")).not.toMatch(/google-(access|refresh)/);
  expect([...tab.entries.values()].join(" ")).not.toMatch(/fixture-(access|refresh)/);

  fetcher.mockClear();
  const restored = createGoogleStudioClient(config, origin, makeTab().storage, browser.storage, true)!;
  try {
    await expect(resumeStudioSignIn(restored)).resolves.toBe("workspace");
    expect(fetcher.mock.calls.map(([target]) => new URL(String(target)).pathname))
      .toEqual(["/auth/v1/user", "/rest/v1/rpc/read_session_access"]);
    await signOutStudioClient(restored, browser.storage);
    tab.storage.setItem("brisk-studio-sign-in", "old-tab-value");
    expect(hasStoredStudioSession(tab.storage, browser.storage)).toBe(false);
  } finally {
    await restored.auth.dispose();
  }
});

it.each([
  { stage: "finished", expected: "studio", paths: ["/auth/v1/token", "/api/test/studio-onboarding/flow"] },
  { stage: "new", expected: "name", paths: ["/auth/v1/token", "/api/test/studio-onboarding/flow",
    "/auth/v1/user", "/rest/v1/rpc/read_session_access", "/api/test/studio-onboarding/owner-name"] },
  { stage: "teammate", expected: "references", paths: ["/auth/v1/token", "/api/test/studio-onboarding/flow",
    "/auth/v1/user", "/rest/v1/rpc/read_session_access", "/rest/v1/rpc/read_member_studio_work_setup"] },
  { stage: "legacy", expected: "workspace", paths: ["/auth/v1/token", "/api/test/studio-onboarding/flow",
    "/auth/v1/user", "/rest/v1/rpc/read_session_access"] },
])("opens the $stage Studio sign-in destination with the required access checks", async ({ stage, expected, paths }) => {
  const studio = { studioId: testStudioId, name: "Fixture Studio" };
  const setup = { studio, finished: true, profile: { description: "Fixture profile" }, firstClient: null };
  const email = "verified-owner@studio.example";
  const fetcher = vi.fn(async (target: RequestInfo | URL, init?: RequestInit) => {
    switch (new URL(String(target), origin).pathname) {
      case "/auth/v1/token":
        return Response.json({ access_token: "fixture-access", refresh_token: "fixture-refresh",
          expires_in: 3600, token_type: "bearer", user });
      case "/api/test/studio-onboarding/flow":
        expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer fixture-access");
        return stage === "legacy" || stage === "teammate" ? Response.json({}, { status: 403 })
          : Response.json({ data: stage === "finished" ? setup : null });
      case "/auth/v1/user":
        return Response.json({ ...user, email });
      case "/rest/v1/rpc/read_session_access":
        return Response.json({ user_id: user.id, client_memberships: [],
          studio_memberships: stage === "teammate" ? [{ studio_id: "90000000-0000-0000-0000-000000000001", access_level: "studio_staff" }] : stage === "legacy" ? [{ studio_id: testStudioId, access_level: "studio_admin" }] : [] });
      case "/rest/v1/rpc/read_member_studio_work_setup":
        return Response.json(null);
      case "/api/test/studio-onboarding/owner-name":
        return Response.json({ data: { confirmed: false } });
      default:
        throw new Error("Unexpected preview sign-in request");
    }
  });
  vi.stubGlobal("fetch", fetcher);
  const client = createGoogleStudioClient(config, origin, makeTab().storage)!;
  try {
    await googleStudioSignInUrl(client, config, origin);
    const options = { signupEnabled: true, fullFlowEnabled: true, ownerNameEnabled: true };
    const result = await finishGoogleStudioSignIn(client, "fixture-code", null, options);
    if (expected === "workspace" || expected === "references") expect(result).toBe(expected);
    else if (expected === "name") expect(result).toEqual({ firstStudio: null, needsOwnerName: true, setup: null, email });
    else expect(result).toEqual({ firstStudio: studio, needsOwnerName: false, setup });
    expect(fetcher.mock.calls.map(([target]) => new URL(String(target), origin).pathname)).toEqual(paths);
  } finally {
    await client.auth.dispose();
  }
});

it.each([
  { memberships: [], verifiedIdentity: user.id, expected: "setup" },
  { memberships: [{ studio_id: testStudioId, access_level: "studio_staff" }], verifiedIdentity: user.id, expected: "workspace" },
  { memberships: [{ studio_id: testStudioId, access_level: "studio_freelancer" }], verifiedIdentity: user.id, expected: "unavailable" },
  { memberships: [], verifiedIdentity: "different-user", expected: "rejected" },
])("verifies the OAuth identity and returns $expected from live Studio access", async ({ memberships, verifiedIdentity, expected }) => {
  const { storage, entries } = makeTab();
  const fetcher = vi.fn(async (target: RequestInfo | URL) => {
    const url = new URL(String(target));
    if (url.pathname === "/auth/v1/token") return Response.json({ access_token: "fixture-access-token",
      refresh_token: "fixture-refresh-token", expires_in: 3600, token_type: "bearer", user });
    if (url.pathname === "/auth/v1/user") return Response.json({ id: verifiedIdentity });
    if (url.pathname === "/rest/v1/rpc/read_session_access") return Response.json({ user_id: user.id,
      studio_memberships: memberships, client_memberships: [] });
    throw new Error("Unexpected network call in the sign-in fixture");
  });
  vi.stubGlobal("fetch", fetcher);
  const startingClient = createGoogleStudioClient(config, origin, storage)!;
  await googleStudioSignInUrl(startingClient, config, origin);
  await startingClient.auth.dispose();
  const returningClient = createGoogleStudioClient(config, origin, storage)!;
  try {
    const signIn = finishGoogleStudioSignIn(returningClient, "fixture-code", null);
    if (expected === "rejected") await expect(signIn).rejects.toThrow("Google session could not be verified");
    else await expect(signIn).resolves.toBe(expected);
    expect([...entries.values()].join(" ")).not.toContain("fixture-access-token");
    expect([...entries.values()].join(" ")).not.toContain("fixture-refresh-token");
    if (expected === "rejected") expect(fetcher.mock.calls.map(([target]) => new URL(String(target)).pathname))
      .toEqual(["/auth/v1/token", "/auth/v1/user"]);
    await expect(finishGoogleStudioSignIn(returningClient, "fixture-code", null)).rejects.toThrow("Google sign-in failed");
  } finally { await returningClient.auth.dispose(); }
});

it("opens project invitations from a verified session without requiring Studio onboarding", async () => {
  const client = createGoogleStudioClient(config, origin, makeTab().storage)!;
  const paths: string[] = [];
  vi.stubGlobal("fetch", async (target: RequestInfo | URL) => {
    const path = new URL(String(target), origin).pathname;
    paths.push(path);
    if (path === "/auth/v1/token") return Response.json({ access_token: "fixture-access",
      refresh_token: "fixture-refresh", expires_in: 3600, token_type: "bearer", user });
    if (path === "/auth/v1/user") return Response.json(user);
    throw new Error("Unexpected invitation sign-in request");
  });
  try {
    await googleStudioSignInUrl(client, config, origin);
    await expect(finishGoogleStudioSignIn(client, "fixture-code", null, { fullFlowEnabled: true, invitations: true }))
      .resolves.toBe("invited-projects");
    expect(paths).toEqual(["/auth/v1/token","/auth/v1/user"]);
  } finally { await client.auth.dispose(); }
});
