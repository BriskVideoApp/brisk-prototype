import { testConnectionReady, type TestConnectionConfig } from "./connected-test-workflow";
import { createScopedBearerSessionPort, HttpError, readTestJsonBody } from "./http-test-api";
import { withTestRequestDeadline } from "./test-request-deadline";

const lookupCommand = "read_invitation_delivery";
const emailPattern = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const idPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export function invitationEmailHandler(config: TestConnectionConfig, options: { apiKey?: string; from?: string },
  makePort = createScopedBearerSessionPort, deliver: typeof fetch = fetch) {
  return async function send(request: Request) {
    const headers = { "Cache-Control": "private, no-store", "Vary": "Authorization, Origin" };
    try {
      const url = new URL(request.url);
      const { apiKey, from } = options;
      if (!apiKey || !from || !testConnectionReady(config, url.origin)) throw new HttpError(503, "EMAIL_UNAVAILABLE");
      if (request.headers.get("origin") !== url.origin || request.headers.get("sec-fetch-site") === "cross-site")
        throw new HttpError(403, "ORIGIN_DENIED");
      const token = /^Bearer ([A-Za-z0-9._~-]{1,8192})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
      if (!token) throw new HttpError(401, "AUTH_REQUIRED");
      const port = makePort(config.url!, config.publishableKey!, token, name => name === lookupCommand);
      if (!await withTestRequestDeadline(() => port.getUser())) throw new HttpError(401, "AUTH_REQUIRED");
      const body: unknown = await readTestJsonBody(request, 1024);
      if (!body || typeof body !== "object" || !("studio" in body) || !("email" in body)
        || typeof body.studio !== "string" || !idPattern.test(body.studio) || typeof body.email !== "string"
        || body.email.length > 254 || !emailPattern.test(body.email)) throw new HttpError(400, "INVALID_REQUEST");
      const receipt = await withTestRequestDeadline(signal => port.rpc(lookupCommand,
        { p_studio: body.studio, p_email: body.email }, signal));
      if (receipt.error) throw new HttpError(503, "EMAIL_UNAVAILABLE");
      const invite = receipt.data as { id?: unknown; email?: unknown } | null;
      if (typeof invite?.id !== "string" || !idPattern.test(invite.id) || invite.email !== body.email.toLowerCase())
        throw new HttpError(404, "INVITATION_UNAVAILABLE");
      const link = new URL("/studio-onboard?view=invitations", url.origin).href;
      const sent = await withTestRequestDeadline(signal => deliver("https://api.resend.com/emails", {
        method: "POST", redirect: "error", cache: "no-store", signal,
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json",
          "Idempotency-Key": `brisk-invitation/${invite.id}` },
        body: JSON.stringify({
          from, to: [invite.email], subject: "You’re invited to Brisk",
          text: `You’ve been invited to Brisk. Sign in using this email address to accept your invitation.\n\n${link}\n`,
        }),
      }));
      if (!sent.ok) throw new HttpError(502, "DELIVERY_UNCONFIRMED");
      return Response.json({ accepted: true }, { status: 202, headers });
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 503;
      return Response.json({ accepted: false }, { status, headers });
    }
  };
}
