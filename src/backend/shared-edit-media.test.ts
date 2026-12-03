// @vitest-environment node
import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { sharedEditMediaHandler } from "./shared-edit-media";
import { stageModelContext } from "./ask-brisk-stage";
import type { TestSessionPort } from "./test-session";

const origin = "https://brisk.fixture.test";
const supabase = "https://ujfxeoyfpobxvvhdxqnu.supabase.co";
const studio = "1377cd38-3aed-439d-84dd-bad06066d8b1";
const actor = "f4018902-d9b2-4e06-82e7-b1a3f3cb7fdd";
const version = "be572579-ab3c-42eb-bc07-51282cd0aa64";
const clientProject = "c0cea46d-f118-4b97-8f8b-6e8bf6834565";
const project = "fixture-film";
const endpoint = "/api/studio/edit-media";
const privateKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const uploadId = "fixture-upload";
const regionalUploadHost = "direct-uploads-oci-us-phoenix-1-vop1.mux.com";
const assetId = "fixture-asset";
const playbackId = "fixture-playback";
const readyAsset = {
  id: assetId, passthrough: version, duration: 8.25, status: "ready",
  playback_ids: [{ id: playbackId, policy: "signed" }], static_renditions: { files: [{ name: "highest.mp4", status: "ready" }] },
};
function request(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  return new Request(origin + endpoint, {
    method: "POST", body: JSON.stringify({ version, ...body }),
    headers: { "Content-Type": "application/json", Origin: origin, Authorization: "Bearer authorised.fixture", ...headers },
  });
}

function harness(options: { allowed?: boolean; asset?: object; reservation?: boolean; signedIn?: boolean; uploadUrl?: string } = {}) {
  const port: TestSessionPort = {
    getUser: vi.fn(async () => options.signedIn === false ? null : ({ id: actor })), onIdentityChange: () => () => {},
    rpc: vi.fn(async command => ({
      data: command === "begin_work_edit_upload" ? (options.reservation ?? true)
        : command === "work_edit_upload_status" ? { version, uploadId, ready: false }
        : options.allowed === false ? null : { actor, version, playbackId },
      error: null,
    })),
  };
  const provider = vi.fn<typeof fetch>(async input => {
    const url = new URL(String(input));
    if (url.href === supabase + "/rest/v1/rpc/record_work_edit_upload") return Response.json(true);
    if (url.pathname === "/video/v1/uploads") return Response.json({ data: {
      id: uploadId, url: options.uploadUrl ?? "https://storage.googleapis.com/fixture-upload",
    } }, { status: 201 });
    if (url.pathname === "/video/v1/uploads/" + uploadId) return Response.json({ data: { id: uploadId, status: "asset_created", asset_id: assetId } });
    if (url.pathname === "/video/v1/assets/" + assetId) return Response.json({ data: options.asset ?? readyAsset });
    throw new Error("Unexpected provider route");
  });
  const handle = sharedEditMediaHandler({
    deploymentMode: "public-synthetic-test", publicTestOrigin: origin, enabled: "true", url: supabase,
    publishableKey: "sb_publishable_fixture",
  }, { enabled: true, muxAuth: "synthetic-basic", serviceKey: "synthetic-service",
    signingKeyId: "fixture-key", signingPrivateKey: privateKey }, () => port, provider);
  return { handle, provider, port };
}

describe("shared private review media", () => {
  it("reserves a cut before returning a direct upload URL and requests signed MP4", async () => {
    const { handle, port, provider } = harness();
    const result = await handle(request({ action: "start", studio, project, name: "Fixture cut.mp4", bytes: 900 }));
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ url: "https://storage.googleapis.com/fixture-upload" });
    expect(port.rpc).toHaveBeenCalledWith("begin_work_edit_upload", {
      p_studio: studio, p_project: project, p_id: version, p_name: "Fixture cut.mp4", p_bytes: 900,
    }, expect.any(AbortSignal));
    expect(JSON.parse(String(provider.mock.calls[0][1]?.body))).toMatchObject({
      cors_origin: origin, new_asset_settings: { passthrough: version, playback_policies: ["signed"], static_renditions: [{ resolution: "highest" }] },
    });
    expect(JSON.parse(String(provider.mock.calls[1][1]?.body))).toEqual({ p_id: version, p_actor: actor, p_upload: uploadId });
  });

  it("registers a Mux 201 response using the verified regional upload host", async () => {
    const url = `https://${regionalUploadHost}/fixture-upload?signature=fixture`;
    const { handle, provider } = harness({ uploadUrl: url });
    const response = await handle(request({ action: "start", studio, project, name: "Fixture cut.mp4", bytes: 900 }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url });
    expect(JSON.parse(String(provider.mock.calls[1][1]?.body))).toEqual({ p_id: version, p_actor: actor, p_upload: uploadId });
  });

  it.each([
    `https://${regionalUploadHost}.example.test/fixture`,
    "https://direct-uploads-unverified.mux.com/fixture",
    `http://${regionalUploadHost}/fixture`,
    `https://user:pass@${regionalUploadHost}/fixture`,
    `https://${regionalUploadHost}:8443/fixture`,
  ])("rejects an untrusted Mux upload URL (%s)", async uploadUrl => {
    const { handle, provider } = harness({ uploadUrl });
    const response = await handle(request({ action: "start", studio, project, name: "Fixture cut.mp4", bytes: 900 }));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ code: "INVALID_UPLOAD" });
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it("does not create another Mux upload for a repeated reservation or a client", async () => {
    const { handle, provider } = harness({ reservation: false });
    expect((await handle(request({ action: "start", studio, project, name: "Fixture cut.mp4", bytes: 900 }))).status).toBe(409);
    expect((await handle(request({ action: "start", clientProject, name: "Fixture cut.mp4", bytes: 900 }))).status).toBe(422);
    expect(provider).not.toHaveBeenCalled();
  });

  it("registers only the asset Mux reports for this upload and version", async () => {
    const { handle, provider } = harness();
    expect((await handle(request({ action: "finish", studio, project, assetId: "arbitrary-browser-asset" }))).status).toBe(200);
    expect(JSON.parse(String(provider.mock.calls.at(-1)?.[1]?.body))).toEqual({
      p_actor: actor, p_id: version, p_upload: uploadId, p_asset: assetId, p_playback: playbackId, p_duration: 8.25,
    });
  });

  it.each([
    { asset: { ...readyAsset, passthrough: clientProject }, status: 422 },
    { asset: { ...readyAsset, playback_ids: [{ id: playbackId, policy: "public" }] }, status: 422 },
    { asset: { ...readyAsset, static_renditions: { files: [{ name: "highest.mp4", status: "preparing" }] } }, status: 202 },
  ])("does not bind a mismatched, public or unready asset", async ({ asset, status }) => {
    const { handle, provider } = harness({ asset });
    expect((await handle(request({ action: "finish", studio, project }))).status).toBe(status);
    expect(provider.mock.calls).toHaveLength(2);
  });

  it("signs only for the matched caller and version, without contacting Mux", async () => {
    const { handle, port, provider } = harness();
    const response = await handle(request({ action: "playback", clientProject }));
    expect(response.status).toBe(200);
    const url = new URL((await response.json()).url);
    expect(url.href).toContain("https://stream.mux.com/fixture-playback/highest.mp4?token=");
    const payload = JSON.parse(Buffer.from(url.searchParams.get("token")!.split(".")[1], "base64url").toString());
    expect(payload).toMatchObject({ aud: "v", sub: playbackId, kid: "fixture-key" });
    expect(payload.exp - payload.iat).toBe(600);
    expect(port.rpc).toHaveBeenCalledWith("check_work_edit_playback",
      { p_client_project: clientProject, p_version: version }, expect.any(AbortSignal));
    expect(provider).not.toHaveBeenCalled();
  });

  it("denies unauthenticated and unreleased playback and cross-origin posts", async () => {
    const unsigned = harness({ signedIn: false });
    expect((await unsigned.handle(request({ action: "playback", clientProject }))).status).toBe(401);
    const denied = harness({ allowed: false });
    expect((await denied.handle(request({ action: "playback", clientProject }))).status).toBe(403);
    expect((await denied.handle(request({ action: "playback", clientProject }, { Origin: "https://another.fixture.test" }))).status).toBe(403);
    expect(denied.provider).not.toHaveBeenCalled();
  });
});

it("Ask Brisk reads the selected saved cut with only External comments and rejects stale revisions", async () => {
  const rpc = vi.fn(async () => ({ error: null, data: { revision: 4,
    versions: [{ id: version, label: "v1", fileName: "Published cut.mp4", durationSeconds: 8 }],
    comments: [{ versionLabel: "v1", visibility: "external", body: "Client feedback" },
      { versionLabel: "v1", visibility: "internal", body: "Private producer note" },
      { versionLabel: "v2", visibility: "external", body: "Later cut feedback" }],
  } }));
  const port = { rpc, getUser: async () => ({ id: actor }), onIdentityChange: () => () => {} };
  const context = { stage: "edit", workspaceId: studio, projectId: project, projectName: "Film", prompt: "Summarise feedback",
    studioGuidance: "", history: [], records: [], sharedEditVersion: version, sharedEditRevision: 4 };
  const signal = new AbortController().signal;
  const result = await stageModelContext(context, "gpt-6.2-sol", port, actor, signal);
  expect(rpc).toHaveBeenCalledWith("read_work_edit", { p_studio: studio, p_project: project }, signal);
  expect(JSON.stringify(result)).toContain("Client feedback");
  expect(JSON.stringify(result)).not.toMatch(/Private producer note|Later cut feedback/);
  await expect(stageModelContext({ ...context, sharedEditRevision: 3 }, "gpt-6.2-sol", port, actor, signal))
    .rejects.toMatchObject({ status: 409, code: "EDIT_CHANGED" });
});
