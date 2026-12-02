// @vitest-environment node
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { editReviewLinkHandler } from "./edit-review-link";
import type { TestSessionPort } from "./test-session";

const origin = "https://brisk.fixture.test";
const token = "ab".repeat(32);
const id = randomUUID();
const privateKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey
  .export({ type: "pkcs8", format: "pem" }).toString();

function request(data: object, headers: Record<string, string> = {}) {
  return new Request(origin + "/api/studio/edit-review-link", { method: "POST", body: JSON.stringify(data),
    headers: { Origin: origin, "Content-Type": "application/json", ...headers } });
}

function harness(enabled = true) {
  const provider = vi.fn<typeof fetch>();
  const rpc = vi.fn<TestSessionPort["rpc"]>();
  const makePort = vi.fn(() => ({
    getUser: async () => null, rpc, onIdentityChange: () => () => {},
  }));
  const handle = editReviewLinkHandler({
    enabled: "true", deploymentMode: "public-synthetic-test", publicTestOrigin: origin,
    url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_fixture",
  }, { enabled, serviceKey: "server-fixture-key", signingKeyId: "fixture-key", signingPrivateKey: privateKey }, makePort, provider);
  return { handle, provider, rpc, makePort };
}

describe("Edit guest review endpoint", () => {
  it("signs a cut for a link holder without asking them to sign in", async () => {
    const { handle, provider, makePort } = harness();
    provider.mockResolvedValueOnce(Response.json({
      title: "Cut.mp4", number: 2, duration: 12, playbackId: "fixture-playback", comments: [], projectId: "private",
    }));
    const response = await handle(request({ action: "read", token }));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toMatchObject({ title: "Cut.mp4", number: 2,
      url: expect.stringContaining("https://stream.mux.com/fixture-playback/highest.mp4?token=") });
    expect(makePort).not.toHaveBeenCalled();
    expect(provider).toHaveBeenCalledWith(expect.stringContaining("/rpc/read_edit_review_link"),
      expect.objectContaining({ body: JSON.stringify({ p_token: token }) }));
  });

  it("passes only the entered name and comment to the server RPC", async () => {
    const { handle, provider } = harness();
    expect((await handle(request({ action: "comment", token, id, body: "A note" }))).status).toBe(422);
    expect(provider).not.toHaveBeenCalled();
    provider.mockResolvedValueOnce(Response.json({ comments: [{ id, name: "Mina", body: "A note", seconds: 2 }] }));
    expect((await handle(request({ action: "comment", token, id, name: " Mina ", body: " A note ", seconds: 2 }))).status).toBe(200);
    expect(provider).toHaveBeenCalledWith(expect.stringContaining("/rpc/add_edit_review_link_comment"),
      expect.objectContaining({ body: JSON.stringify({ p_token: token, p_name: "Mina", p_body: "A note", p_note: id, p_seconds: 2 }) }));
  });

  it("requires member authentication for management and rejects disabled, revoked and cross-origin requests", async () => {
    const { handle, provider, rpc } = harness();
    const create = { action: "create", studio: randomUUID(), project: "film", version: id };
    expect((await handle(request(create))).status).toBe(401);
    rpc.mockResolvedValueOnce({ data: token, error: null });
    expect((await handle(request(create, { Authorization: "Bearer fixture-user" }))).status).toBe(200);
    expect(provider).not.toHaveBeenCalled();
    expect((await handle(request({ action: "read", token }, { Origin: "https://another.fixture.test" }))).status).toBe(403);
    expect(provider).not.toHaveBeenCalled();
    provider.mockResolvedValueOnce(Response.json({ code: "42501" }, { status: 403 }));
    expect((await handle(request({ action: "read", token }))).status).toBe(404);
    expect((await harness(false).handle(request({ action: "read", token }))).status).toBe(503);
  });
});
