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
  }} />;
}
