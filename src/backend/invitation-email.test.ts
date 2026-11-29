// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { invitationEmailHandler } from "./invitation-email";

const origin = "https://brisk.example.com";
const studio = "14bb26ee-86c7-4c5f-a358-e0883a529b88";
const id = "44fa9c13-a782-4b74-840e-ea58441bf6a0";
const email = "reviewer@example.com";
const config = { enabled: "true", deploymentMode: "public-synthetic-test", publicTestOrigin: origin,
  url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_fixture" };
const from = "Brisk <updates@example.com>";
function request(senderOrigin = origin) {
  return new Request(`${origin}/api/studio/invitations/email`, {
    method: "POST",
    headers: { origin: senderOrigin, Authorization: "Bearer verified.fixture", "Content-Type": "application/json" },
    body: JSON.stringify({ studio, email }),
  });
}

function setup(data: unknown, valid = true) {
  const deliver = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ id: "resend-receipt" }));
  const port = { getUser: async () => valid ? { id } : null, rpc: vi.fn(async () => ({ data, error: null })),
    onIdentityChange: () => () => {} };
  return { port, deliver, send: invitationEmailHandler(config, { apiKey: "fixture", from }, () => port, deliver) };
}

describe("Resend invitation delivery", () => {
  it("sends the verified invitation using a stable retry key and a Brisk sign-in link", async () => {
    const { send, deliver, port } = setup({ id, email });
    expect((await send(request())).status).toBe(202);
    expect((await send(request())).status).toBe(202);
    expect(port.rpc).toHaveBeenCalledWith("read_invitation_delivery", { p_studio: studio, p_email: email }, expect.any(AbortSignal));
    for (const [endpoint, init] of deliver.mock.calls) {
      expect(endpoint).toBe("https://api.resend.com/emails");
      expect(new Headers(init?.headers).get("Idempotency-Key")).toBe(`brisk-invitation/${id}`);
      expect(JSON.parse(init?.body as string)).toMatchObject({
        from, to: [email], text: expect.stringContaining(`${origin}/studio-onboard?view=invitations`),
      });
    }
  });
  it.each([
    { data: null, valid: true, status: 404 },
    { data: { id, email: "elsewhere@example.com" }, valid: true, status: 404 },
    { data: { id, email }, valid: false, status: 401 },
  ])("rejects an invalid invitation or session before sending ($status)", async ({ data, valid, status }) => {
    const { send, deliver } = setup(data, valid);
    expect((await send(request())).status).toBe(status);
    expect(deliver).not.toHaveBeenCalled();
  });
  it("rejects requests from elsewhere before contacting either service", async () => {
    const { send, deliver, port } = setup({ id, email });
    expect((await send(request("https://elsewhere.example.com"))).status).toBe(403);
    expect(port.rpc).not.toHaveBeenCalled();
    expect(deliver).not.toHaveBeenCalled();
  });
});
