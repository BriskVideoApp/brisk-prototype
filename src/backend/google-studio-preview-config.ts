import type { TestConnectionConfig } from "./connected-test-workflow";

type PreviewEnvironment = Readonly<Record<string, string | undefined>>;

export function googleStudioPreviewEnabled(env: PreviewEnvironment = process.env) {
  return env.BRISK_TEST_GOOGLE_SIGN_IN === "enabled" && env.VERCEL_ENV === "preview"
    && env.VERCEL_GIT_COMMIT_REF === "codex/backend-foundation";
}

export function googleStudioSignupEnabled(env: PreviewEnvironment = process.env) {
  return googleStudioPreviewEnabled(env) && env.BRISK_TEST_GOOGLE_SIGNUP === "enabled";
}

export function studioOwnerNameEnabled(env: PreviewEnvironment = process.env) {
  return googleStudioSignupEnabled(env) && env.BRISK_TEST_STUDIO_OWNER_NAME === "enabled";
}

export function fullStudioOnboardingEnabled(env: PreviewEnvironment = process.env) {
  return studioOwnerNameEnabled(env) && env.BRISK_TEST_FULL_STUDIO_ONBOARDING === "enabled";
}

export function studioEmailSignInEnabled(env: PreviewEnvironment = process.env) {
  return fullStudioOnboardingEnabled(env) && env.BRISK_TEST_STUDIO_EMAIL_SIGN_IN === "enabled";
}

export function resolveBriskTestOrigin(env: PreviewEnvironment = process.env) {
  if (env.BRISK_TEST_PUBLIC_ORIGIN !== "google-preview-deployment") return env.BRISK_TEST_PUBLIC_ORIGIN;

  // Vercel assigns the protected preview hostname during creation. Bind to
  // that deployment's system value instead of accepting a request host.
  const hostname = env.VERCEL_URL;
  if (googleStudioPreviewEnabled(env) && hostname && /^brisk-prototype-[a-z0-9]+-brisk1\.vercel\.app$/.test(hostname)) {
    return `https://${hostname}`;
  }
  return undefined;
}
export function studioPreviewConnection(env: PreviewEnvironment = process.env): TestConnectionConfig {
  return {
    enabled: env.NEXT_PUBLIC_BRISK_TEST_ENABLED,
    url: env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    deploymentMode: env.BRISK_TEST_DEPLOYMENT_MODE,
    publicTestOrigin: resolveBriskTestOrigin(env),
  };
}
