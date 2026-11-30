import { GoogleStudioOnboard } from "@/components/studio-onboard/GoogleStudioOnboard";
import { askBriskBriefDraftEnabled } from "@/backend/ask-brisk-draft-api";
import { StudioOnboardScreen } from "@/components/studio-onboard/StudioOnboardScreen";
import { productionStudioConnection } from "@/backend/production-studio-config";
import { fullStudioOnboardingEnabled, googleStudioPreviewEnabled, googleStudioSignupEnabled,
  studioPreviewConnection, studioEmailSignInEnabled, studioOwnerNameEnabled } from "@/backend/google-studio-preview-config";

export default function StudioOnboardRoute() {
  const production = productionStudioConnection();
  if (production) return <GoogleStudioOnboard signupEnabled ownerNameEnabled fullFlowEnabled
    retainStudioSession config={production} />;
  if (googleStudioPreviewEnabled()) {
    return <GoogleStudioOnboard signupEnabled={googleStudioSignupEnabled()} ownerNameEnabled={studioOwnerNameEnabled()}
      fullFlowEnabled={fullStudioOnboardingEnabled()} emailSignInEnabled={studioEmailSignInEnabled()}
      retainStudioSession={fullStudioOnboardingEnabled() && askBriskBriefDraftEnabled()} config={studioPreviewConnection()} />;
  }
  return <StudioOnboardScreen />;
}
