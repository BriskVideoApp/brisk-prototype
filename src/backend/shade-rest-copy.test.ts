// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createShadeProjectWorkspace, type ShadeBindingStore, type ShadeProjectBinding } from "./shade-project-workspace";
import { newVideoWorkingFolders } from "@/data/shade-folder-templates";
import { createShadeRestCopy, type InspectShadeFolder, type ShadeCopyAttempts,
  type ShadeCopyPin } from "./shade-rest-copy";
import { testRequestTimeoutMs } from "./test-request-deadline";
import { createShadePathExists, createShadeRestInspection, type ReadShadeDirectory } from "./shade-rest-read";

const projectId = "eee04cc3-a07f-4404-8cc0-55b3528c5050";
const studioId = "fixture-studio";
const parent = { workspaceId: "fixture-shade", driveId: "isolated-drive", folderId: "pilot-parent" };
const template = { ...parent, folderId: "fixture-new-video" };
const folder = { ...parent, folderId: "confirmed-copy" };
const pin = { projectId, template, parent, folderName: "One synthetic video",
  sourcePath: "isolated-drive/Templates/New_Video", parentPath: "isolated-drive/ChopChop Videos",
  destinationPath: "isolated-drive/ChopChop Videos/One synthetic video", expectedPaths: newVideoWorkingFolders };

it("can check one existing path without provisioning, listing folders or needing a New_Video template", async () => {
  const driveId = "19b4c2cf-8288-4432-9a0c-c89a1ef0c6ee";
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(true));
  const exists = createShadePathExists({ driveId, path: `/${driveId}/1. ACTIVE PROJECTS`,
    readAuthorisation: () => "fixture-read-key", fetcher });
  await expect(exists(new AbortController().signal)).resolves.toBe(true);
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(
    "https://api.shade.inc/files/exists?drive_id=19b4c2cf-8288-4432-9a0c-c89a1ef0c6ee&path=%2F19b4c2cf-8288-4432-9a0c-c89a1ef0c6ee%2F1.+ACTIVE+PROJECTS",
    expect.objectContaining({ method: "GET", headers: { Authorization: "fixture-read-key" }, redirect: "error" }),
  );
});

function fixture() {
  const snapshots = new Map<string, NonNullable<Awaited<ReturnType<InspectShadeFolder>>>>([
    [pin.sourcePath, { folder: template, parent: null, paths: newVideoWorkingFolders }],
    [pin.parentPath, { folder: parent, parent: null, paths: [] }],
  ]);
  function publishDestination(paths: readonly string[] = newVideoWorkingFolders) {
    snapshots.set(pin.destinationPath, { folder, parent, paths });
  }
  const readFetch = vi.fn<typeof fetch>(async input => {
    const url = new URL(String(input));
    if (url.origin !== "https://api.shade.inc" || url.pathname !== "/files/exists"
      || url.searchParams.get("drive_id") !== parent.driveId) throw new Error("Unexpected Shade read");
    return Response.json(snapshots.has(url.searchParams.get("path") ?? ""));
  });
  const readDirectory = vi.fn<ReadShadeDirectory>(async input => {
    const snapshot = snapshots.get(input.path);
    return snapshot ? { path: input.path, folder: snapshot.folder, parent: snapshot.parent,
      completePaths: snapshot.paths } : null;
  });
  const inspectFolder = vi.fn(createShadeRestInspection({ pin, readDirectory, fetcher: readFetch,
    readAuthorisation: () => "fixture-key" }));
  const fetcher = vi.fn<typeof fetch>(async () => {
    publishDestination();
    return new Response(null, { status: 202 });
  });
  const reservations = new Map<string, string>();
  const attempts: ShadeCopyAttempts = {
    async find(id) { return reservations.get(id) ?? null; },
    async claimOnce(id, fingerprint) {
      const current = reservations.get(id);
      if (current !== undefined && current !== fingerprint) throw new Error("Conflicting attempt");
      if (current !== undefined) return false;
      reservations.set(id, fingerprint);
      return true;
    },
  };
  let saved: ShadeProjectBinding | null = null;
  const bindings: ShadeBindingStore = {
    async find() { return saved; },
    async bindOnce(binding) { return saved ??= binding; },
  };
  function transport(config: ShadeCopyPin = pin) {
    return createShadeRestCopy({ pin: config, inspectFolder, attempts, fetcher, readAuthorisation: () => "fixture-key" });
  }
  function service(config: ShadeCopyPin = pin) {
    return createShadeProjectWorkspace({ pilot: { ...config, studioId }, bindings,
      access: {
        async studioAdmin() { return { actorId: "fixture-admin", studioId }; },
        async projectAccess(id) { return { actorId: "fixture-admin", studioId, projectId: id, role: "studio_admin" }; },
      },
      provider: { copyVideoTemplate: transport(config), async listAdminFolders() { return { folders: [], nextCursor: null }; } },
    });
  }
  return { service, transport, inspectFolder, readDirectory, readFetch, fetcher, attempts, bindings, publishDestination };
}

it("provisions the five-folder pilot through Shade's documented same-drive request and verified folder ID", async () => {
  const f = fixture();
  const service = f.service();
  await expect(service.provisionPilotFolder(projectId)).resolves.toEqual(folder);
  expect(f.fetcher).toHaveBeenCalledExactlyOnceWith("https://api.shade.inc/files/copy", expect.objectContaining({
    method: "POST", headers: { Authorization: "fixture-key", "Content-Type": "application/json" }, redirect: "error",
    body: JSON.stringify({ drive_id: "isolated-drive", source: pin.sourcePath, destination: pin.destinationPath }),
  }));
  expect(f.inspectFolder).toHaveBeenLastCalledWith({ driveId: parent.driveId, path: pin.destinationPath,
    includeContents: true }, expect.any(AbortSignal));
  expect(f.readFetch.mock.calls.map(([url]) => new URL(String(url)).searchParams.get("path")))
    .toEqual([pin.sourcePath, pin.parentPath, pin.destinationPath, pin.destinationPath]);
  expect(f.readFetch.mock.calls.every(([, options]) => options?.method === "GET"
    && new Headers(options.headers).get("Authorization") === "fixture-key" && options.redirect === "error")).toBe(true);
  expect(await f.service().readProjectFolder(projectId)).toEqual(folder);
});

it("rejects another drive, a sibling destination and an already occupied destination before dispatch", async () => {
  const f = fixture();
  expect(() => f.transport({ ...pin, template: { ...template, driveId: "other-drive" } })).toThrow("same-drive");
  expect(() => f.transport({ ...pin, destinationPath: "isolated-drive/Other/One synthetic video" })).toThrow("destination");
  await expect(f.transport()({ template, parent, folderName: "Different name",
    operationKey: `brisk-shade-project:${projectId}` })).rejects.toThrow("pilot scope");
  f.publishDestination();
  await expect(f.service().provisionPilotFolder(projectId)).rejects.toThrow("approved for copy");
  expect(f.fetcher).not.toHaveBeenCalled();
  expect(await f.attempts.find(projectId)).toBeNull();
});

it("reconciles a timed-out POST read-only across fresh service instances and never sends a second copy", async () => {
  vi.useFakeTimers();
  try {
    const f = fixture();
    let writeSignal: AbortSignal | null | undefined;
    f.fetcher.mockImplementationOnce((_url, request) => {
      writeSignal = request?.signal;
      return new Promise<Response>(() => {});
    });
    const first = expect(f.service().provisionPilotFolder(projectId)).rejects.toThrow("unconfirmed");
    await vi.advanceTimersByTimeAsync(testRequestTimeoutMs + 1);
    await first;
    expect(writeSignal?.aborted).toBe(true);
    expect(await f.attempts.find(projectId)).toMatch(/^[0-9a-f]{64}$/);
    expect(await f.bindings.find(projectId)).toBeNull();
    f.publishDestination(newVideoWorkingFolders.filter(path => path !== "05_internal_media"));
    await expect(f.service().provisionPilotFolder(projectId)).rejects.toThrow("unconfirmed");
    f.publishDestination([...newVideoWorkingFolders, "Read Me.rtf"]);
    await expect(f.service().provisionPilotFolder(projectId)).rejects.toThrow("unconfirmed");
    await expect(f.service({ ...pin, folderName: "Different name",
      destinationPath: `${pin.parentPath}/Different name` }).provisionPilotFolder(projectId)).rejects.toThrow("scope changed");
    f.publishDestination();
    await expect(f.service().provisionPilotFolder(projectId)).resolves.toEqual(folder);
    expect(f.fetcher).toHaveBeenCalledTimes(1);
    expect(f.inspectFolder.mock.calls.slice(-2).every(([input]) => input.path === pin.destinationPath)).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it("allows only one POST when two independent provisioning calls start before the copy exists", async () => {
  const f = fixture();
  const results = await Promise.allSettled([f.service().provisionPilotFolder(projectId), f.service().provisionPilotFolder(projectId)]);
  expect(results).toContainEqual({ status: "fulfilled", value: folder });
  expect(f.fetcher).toHaveBeenCalledTimes(1);
  await expect(f.service().provisionPilotFolder(projectId)).resolves.toEqual(folder);
});

it("refuses to copy when the existence response is unauthorised or lacks a bare boolean", async () => {
  const f = fixture();
  f.readFetch.mockResolvedValueOnce(new Response(null, { status: 403 }));
  await expect(f.service().provisionPilotFolder(projectId)).rejects.toThrow("could not be verified");
  f.readFetch.mockResolvedValueOnce(Response.json({ exists: true }));
  await expect(f.service().provisionPilotFolder(projectId)).rejects.toThrow("could not be verified");
  expect(f.fetcher).not.toHaveBeenCalled();
  expect(await f.attempts.find(projectId)).toBeNull();
});

it("requires stable folder identity and a complete directory manifest before dispatch", async () => {
  const f = fixture();
  f.readDirectory.mockResolvedValueOnce(null);
  await expect(f.service().provisionPilotFolder(projectId)).rejects.toThrow("could not be verified");
  f.readDirectory.mockResolvedValueOnce({ path: pin.sourcePath, folder: template, parent: null });
  await expect(f.service().provisionPilotFolder(projectId)).rejects.toThrow("could not be verified");
  expect(f.fetcher).not.toHaveBeenCalled();
  expect(await f.attempts.find(projectId)).toBeNull();
});

it("keeps a copy unresolved when Shade's destination has a different parent ID", async () => {
  const f = fixture();
  const original = f.readDirectory.getMockImplementation()!;
  f.readDirectory.mockImplementation((input, signal) => input.path === pin.destinationPath
    ? Promise.resolve({ path: pin.destinationPath, folder, parent: { ...parent, folderId: "different-parent" },
      completePaths: newVideoWorkingFolders }) : original(input, signal));
  await expect(f.service().provisionPilotFolder(projectId)).rejects.toThrow("could not be verified");
  await expect(f.service().provisionPilotFolder(projectId)).rejects.toThrow("could not be verified");
  expect(await f.bindings.find(projectId)).toBeNull();
  expect(f.fetcher).toHaveBeenCalledTimes(1);
});

it("refuses an existing path outside the pinned drive or the three approved locations without a request", async () => {
  const f = fixture();
  await expect(f.inspectFolder({ driveId: "different-drive", path: pin.sourcePath, includeContents: false },
    new AbortController().signal)).rejects.toThrow("approved pilot scope");
  await expect(f.inspectFolder({ driveId: parent.driveId, path: "isolated-drive/Other", includeContents: false },
    new AbortController().signal)).rejects.toThrow("approved pilot scope");
  expect(f.readFetch).not.toHaveBeenCalled();
});
