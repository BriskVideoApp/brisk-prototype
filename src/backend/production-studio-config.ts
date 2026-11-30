import type { TestConnectionConfig } from "./connected-test-workflow";

export const productionStudioOrigin = "https://my.briskapp.io";
export const productionStudioDatabase = "https://rfwavxyxgxcezfhsznjq.supabase.co";

type DeploymentEnvironment = Readonly<Record<string, string | undefined>>;

export function productionStudioConnection(env: DeploymentEnvironment = process.env): TestConnectionConfig | undefined {
  if (env.VERCEL_ENV !== "production" || env.BRISK_PRODUCTION_ENABLED !== "true") return undefined;
  return {
    enabled: "true",
    deploymentMode: "production",
    publicTestOrigin: env.BRISK_PRODUCTION_ORIGIN,
    url: env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}

export function productionStudioReady(config: TestConnectionConfig, origin: string) {
  return config.enabled === "true" && config.deploymentMode === "production"
    && origin === productionStudioOrigin && config.publicTestOrigin === productionStudioOrigin
    && config.url === productionStudioDatabase
    && /^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey ?? "");
}
