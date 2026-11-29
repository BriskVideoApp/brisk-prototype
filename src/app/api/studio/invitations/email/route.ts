import { studioPreviewConnection } from "@/backend/google-studio-preview-config";
import { invitationEmailHandler } from "@/backend/invitation-email";

export const runtime = "nodejs";
export function POST(request: Request) {
  return invitationEmailHandler(studioPreviewConnection(), {
    apiKey: process.env.NEXT_PUBLIC_BRISK_INVITATION_EMAIL === "enabled" ? process.env.RESEND_API_KEY : undefined,
    from: process.env.BRISK_EMAIL_FROM,
  })(request);
}
