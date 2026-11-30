// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { studioConnectionReady, testConnectionReady } from "./connected-test-workflow";
import { createFirstStudioApi } from "./first-studio-api";
import { createGoogleStudioClient, googleStudioSignInUrl } from "./google-studio-sign-in";
import { productionStudioConnection, productionStudioDatabase, productionStudioOrigin } from "./production-studio-config";

const env = {
  VERCEL_ENV: "production",
  BRISK_PRODUCTION_ENABLED: "true",
  BRISK_PRODUCTION_ORIGIN: productionStudioOrigin,
  NEXT_PUBLIC_SUPABASE_URL: productionStudioDatabase,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
};

function storage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: key => values.get(key) ?? null,
    key: index => [...values.keys()][index] ?? null,
    removeItem: key => { values.delete(key); },
    setItem: (key, value) => { values.set(key, value); },
  };
}

describe("production Studio entry", () => {
  it("requires the explicit production switch, live hostname and live publishable connection", () => {
    expect(productionStudioConnection({ ...env, VERCEL_ENV: "preview" })).toBeUndefined();
    expect(productionStudioConnection({ ...env, BRISK_PRODUCTION_ENABLED: undefined })).toBeUndefined();
    const config = productionStudioConnection(env)!;
    expect(studioConnectionReady(config, productionStudioOrigin)).toBe(true);
    expect(testConnectionReady(config, productionStudioOrigin)).toBe(false);
    expect(studioConnectionReady(config, "https://brisk-app-blue.vercel.app")).toBe(false);
    expect(studioConnectionReady({ ...config, url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co" }, productionStudioOrigin)).toBe(false);
    expect(studioConnectionReady({ ...config, publishableKey: "sb_secret_fixture" }, productionStudioOrigin)).toBe(false);
  });

  it("starts Google PKCE against the production Supabase project and returns to Brisk", async () => {
    const config = productionStudioConnection(env)!;
    const client = createGoogleStudioClient(config, productionStudioOrigin, storage())!;
    try {
      const url = new URL(await googleStudioSignInUrl(client, config, productionStudioOrigin));
      expect(url.origin).toBe(productionStudioDatabase);
      expect(url.searchParams.get("redirect_to")).toBe(`${productionStudioOrigin}/studio-onboard`);
      expect(url.searchParams.get("code_challenge_method")).toBe("s256");
    } finally {
      await client.auth.dispose();
    }
  });

  it("opens the same authenticated onboarding commands only on the canonical hostname", async () => {
    const config = productionStudioConnection(env)!;
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    const port = vi.fn(() => ({
      rpc, getUser: async () => ({ id: "owner" }), onIdentityChange: () => () => {},
    }));
    const api = createFirstStudioApi(config, true, port, true, true);
    const path = "/api/studio/onboarding/flow";
    const headers = { Authorization: "Bearer fixture-session" };
    expect((await api.setup(new Request("https://brisk-app-blue.vercel.app" + path, { headers }))).status).toBe(503);
    expect((await api.setup(new Request(productionStudioOrigin + path))).status).toBe(401);
    expect(port).not.toHaveBeenCalled();
    const reply = await api.setup(new Request(productionStudioOrigin + path, { headers }));
    expect(reply.status).toBe(200);
    expect(await reply.json()).toEqual({ data: null });
    expect(rpc).toHaveBeenCalledWith("read_studio_onboarding", {}, expect.any(AbortSignal));
  });
});
