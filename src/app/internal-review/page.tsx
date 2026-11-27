import { internalPilotEnvironment } from "@/backend/internal-review-pilot";
import { InternalReviewScreen } from "@/components/internal-review/InternalReviewScreen";

export const dynamic = "force-dynamic";

export default function InternalReviewPage() {
  return <InternalReviewScreen config={internalPilotEnvironment()} />;
}
