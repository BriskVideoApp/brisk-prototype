import { ConnectedTestScreen } from "@/components/test-connection/ConnectedTestScreen";

export default function TestConnectionPage() {
  return <ConnectedTestScreen config={{
    enabled: process.env.NEXT_PUBLIC_BRISK_TEST_ENABLED,
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    // Explicit approval for this synthetic-only public test deployment.
    // Never derive the allowed origin from a caller-controlled Host header.
    deploymentMode: process.env.BRISK_TEST_DEPLOYMENT_MODE,
    publicTestOrigin: process.env.BRISK_TEST_PUBLIC_ORIGIN,
    liveBriefAi: process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "codex/backend-foundation"
      ? process.env.BRISK_TEST_LIVE_AI : undefined,
    liveBriefTrial: process.env.BRISK_TEST_LIVE_AI_CONTRACT === "luna-status-v1" ? "project-status" : "brief",
    simulatedAi: process.env.BRISK_TEST_SIMULATED_AI,
    durableFakeAi: process.env.BRISK_TEST_DURABLE_AI_FAKE,
    internalChat: process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "codex/backend-foundation"
      ? process.env.BRISK_TEST_INTERNAL_CHAT : undefined,
    internalReview: process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "codex/backend-foundation"
      ? process.env.BRISK_TEST_INTERNAL_REVIEW : undefined,
  }} />;
}
