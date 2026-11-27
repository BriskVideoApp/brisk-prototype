// @vitest-environment node
import { randomUUID } from "node:crypto";
import { link, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createShadeProjectWorkspace, type ShadeBindingStore, type ShadeFolderProvider,
  type ShadeProjectBinding, type ShadeWorkspaceAccess } from "./shade-project-workspace";

const studioId = "shade-fixture-studio";
const projectId = "eee04cc3-a07f-4404-8cc0-55b3528c5050";
const otherProject = "d31eaa64-c2e8-4002-bd9c-8d16ee1bb415";
const template = { workspaceId: "shade-fixture", driveId: "resources", folderId: "template-new-video" };
const parent = { workspaceId: "shade-fixture", driveId: "internal", folderId: "chopchop-videos" };
const folder = { ...parent, folderId: "new-video-copy" };
const pilot = { studioId, projectId, folderName: "Synthetic video", template, parent };
const templateEntries = [
  "01_project_file", "01_project_file/chopchop_edit_template_2025.prproj",
  "01_project_file/Additional Projects", "01_project_file/Adobe Premiere Pro Auto-Save",
  "01_project_file/Motion Graphics Template Media", "02_media", "03_exports",
  "04_archived_project", "05_internal_media", "Read Me.rtf",
] as const;

let directory: string;
beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), "brisk-shade-fixture-")); });
afterEach(async () => { await rm(directory, { force: true, recursive: true }); });

function fixtureBindings(): ShadeBindingStore {
  async function find(id: string): Promise<ShadeProjectBinding | null> {
    try {
      return JSON.parse(await readFile(join(directory, id), "utf8")) as ShadeProjectBinding;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return null;
    }
  }
  return { find, async bindOnce(binding) {
    const pending = join(directory, randomUUID());
    await writeFile(pending, JSON.stringify(binding), { flag: "wx" });
    try {
      await link(pending, join(directory, binding.projectId));
      return binding;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const existing = await find(binding.projectId);
      if (!existing) throw error;
      return existing;
    } finally {
      await rm(pending);
    }
  } };
}

function fixtureAccess(role: "studio_admin" | "assigned_editor" | null): ShadeWorkspaceAccess {
  const actor = { actorId: `fixture-${role}`, studioId };
  return {
    async studioAdmin(studio) { return studio === studioId && role === "studio_admin" ? actor : null; },
    async projectAccess(id) {
      return role && (id === projectId || (role === "studio_admin" && id === otherProject))
        ? { ...actor, projectId: id, role } : null;
    },
  };
}

function fixtureProvider() {
  const copies = new Map<string, readonly string[]>();
  const list = vi.fn<ShadeFolderProvider["listAdminFolders"]>(async (_admin, cursor) => cursor === "page-2"
    ? { folders: [{ ...template, name: "Resources" }], nextCursor: null }
    : { folders: [{ ...parent, name: "ChopChop Videos" },
      { ...parent, driveId: "fixture-client", folderId: "client-work", name: "Synthetic client" }], nextCursor: "page-2" });
  const copy = vi.fn<ShadeFolderProvider["copyVideoTemplate"]>(async input => {
    if (!copies.has(input.operationKey)) copies.set(input.operationKey, [...templateEntries]);
    return { template: input.template, parent: input.parent, folder };
  });
  return { provider: { listAdminFolders: list, copyVideoTemplate: copy }, list, copy, copies };
}

it("lets an authorised Admin page through their provider folders and keeps the listing closed to editors", async () => {
  const { provider, list } = fixtureProvider();
  const admin = createShadeProjectWorkspace({ access: fixtureAccess("studio_admin"), bindings: fixtureBindings(), provider });
  const page = await admin.listAdminFolders(studioId);
  expect(page.folders.map(item => item.driveId)).toEqual(["internal", "fixture-client"]);
  expect((await admin.listAdminFolders(studioId, page.nextCursor!)).folders[0].driveId).toBe("resources");
  expect(list).toHaveBeenLastCalledWith({ studioId, actorId: "fixture-studio_admin" }, "page-2");
  const editor = createShadeProjectWorkspace({ access: fixtureAccess("assigned_editor"), bindings: fixtureBindings(), provider });
  await expect(editor.listAdminFolders(studioId)).rejects.toThrow("Admin");
  await expect(admin.listAdminFolders("another-studio")).rejects.toThrow("Admin");
  expect(list).toHaveBeenCalledTimes(2);
});

it("copies the complete video template once and reopens its stable binding in a fresh editor session", async () => {
  const { provider, copy, copies } = fixtureProvider();
  const worker = (role: "studio_admin" | "assigned_editor") => createShadeProjectWorkspace({
    access: fixtureAccess(role), bindings: fixtureBindings(), provider, pilot,
  });
  expect(await Promise.all([worker("studio_admin").provisionPilotFolder(projectId),
    worker("studio_admin").provisionPilotFolder(projectId)])).toEqual([folder, folder]);
  const operationKey = `brisk-shade-project:${projectId}`;
  expect(copy).toHaveBeenCalledWith({ template, parent, folderName: "Synthetic video", operationKey });
  expect([...copies]).toEqual([[operationKey, templateEntries]]);
  expect(await worker("assigned_editor").readProjectFolder(projectId)).toEqual(folder);
  await expect(worker("assigned_editor").readProjectFolder(otherProject)).rejects.toThrow("access required");
  const calls = copy.mock.calls.length;
  expect(await worker("studio_admin").provisionPilotFolder(projectId)).toEqual(folder);
  expect(copy).toHaveBeenCalledTimes(calls);
});

it("reconciles the same operation after an uncertain copy response, without creating another folder", async () => {
  const { provider, copy, copies } = fixtureProvider();
  const fakeCopy = copy.getMockImplementation()!;
  copy.mockImplementationOnce(async input => {
    await fakeCopy(input);
    throw new Error("Fixture response interrupted");
  });
  const bindings = fixtureBindings();
  const service = createShadeProjectWorkspace({ access: fixtureAccess("studio_admin"), bindings, provider, pilot });
  await expect(service.provisionPilotFolder(projectId)).rejects.toThrow("response interrupted");
  expect(await bindings.find(projectId)).toBeNull();
  await expect(service.provisionPilotFolder(projectId)).resolves.toEqual(folder);
  expect(copies.size).toBe(1);
  expect(copy.mock.calls[0]).toEqual(copy.mock.calls[1]);
});

it("blocks editor writes, other Admin projects and workspaces with provisioning disabled", async () => {
  const { provider, copy } = fixtureProvider();
  const bindings = fixtureBindings();
  const editor = createShadeProjectWorkspace({ access: fixtureAccess("assigned_editor"), bindings, provider, pilot });
  const admin = createShadeProjectWorkspace({ access: fixtureAccess("studio_admin"), bindings, provider, pilot });
  const disabled = createShadeProjectWorkspace({ access: fixtureAccess("studio_admin"), bindings, provider });
  await expect(editor.provisionPilotFolder(projectId)).rejects.toThrow("approved pilot project");
  await expect(admin.provisionPilotFolder(otherProject)).rejects.toThrow("approved pilot project");
  await expect(disabled.provisionPilotFolder(projectId)).rejects.toThrow("approved pilot project");
  expect(copy).not.toHaveBeenCalled();
});

it("keeps a mismatched provider folder out of the binding store", async () => {
  const { provider, copy } = fixtureProvider();
  const bindings = fixtureBindings();
  copy.mockResolvedValueOnce({ template, parent, folder: { ...folder, driveId: "fixture-client" } });
  const service = createShadeProjectWorkspace({ access: fixtureAccess("studio_admin"), bindings, provider, pilot });
  await expect(service.provisionPilotFolder(projectId)).rejects.toThrow("outside the approved pilot location");
  expect(await bindings.find(projectId)).toBeNull();
});

it("rejects an editor session after its assignment is removed", async () => {
  const { provider } = fixtureProvider();
  const bindings = fixtureBindings();
  const admin = createShadeProjectWorkspace({ access: fixtureAccess("studio_admin"), bindings, provider, pilot });
  await admin.provisionPilotFolder(projectId);
  const session = fixtureAccess("assigned_editor");
  const editor = createShadeProjectWorkspace({ access: session, bindings, provider });
  await expect(editor.readProjectFolder(projectId)).resolves.toEqual(folder);
  vi.spyOn(session, "projectAccess").mockResolvedValue(null);
  await expect(editor.readProjectFolder(projectId)).rejects.toThrow("access required");
});
