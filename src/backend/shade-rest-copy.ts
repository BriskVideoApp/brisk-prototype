import { createHash } from "node:crypto";
import { newVideoWorkingFolders } from "@/data/shade-folder-templates";
import type { ShadeFolder, ShadeFolderProvider } from "./shade-project-workspace";
import { withTestRequestDeadline } from "./test-request-deadline";

export type ShadeCopyPin = Readonly<{
  projectId: string;
  template: ShadeFolder;
  parent: ShadeFolder;
  folderName: string;
  sourcePath: string;
  parentPath: string;
  destinationPath: string;
  expectedPaths: readonly string[];
}>;

export type ShadeCopyAttempts = {
  find(projectId: string): Promise<string | null>;
  // Persist before dispatch. Return false for the same existing fingerprint and reject a mismatch.
  claimOnce(projectId: string, fingerprint: string): Promise<boolean>;
};

type FolderInspection = { folder: ShadeFolder; parent: ShadeFolder | null; paths: readonly string[] };

// Translate the provider's read responses into a verified snapshot. Return null only for a
// confirmed missing path. A permissions failure or incomplete listing must reject.
export type InspectShadeFolder = (input: { driveId: string; path: string; includeContents: boolean },
  signal: AbortSignal) => Promise<FolderInspection | null>;

function sameFolder(a: ShadeFolder, b: ShadeFolder) {
  return a.workspaceId === b.workspaceId && a.driveId === b.driveId && a.folderId === b.folderId;
}

function safePath(path: string) {
  return !/[\\\u0000-\u001f\u007f]/u.test(path) && path.replace(/^\//u, "").split("/")
    .every(part => part && part !== "." && part !== ".." && part === part.trim());
}

export function createShadeRestCopy({ pin, inspectFolder, attempts, readAuthorisation, fetcher = fetch }: {
  pin: ShadeCopyPin;
  inspectFolder: InspectShadeFolder;
  attempts: ShadeCopyAttempts;
  readAuthorisation: () => string;
  fetcher?: typeof fetch;
}): ShadeFolderProvider["copyVideoTemplate"] {
  if (typeof window !== "undefined") throw new Error("Shade transport is server-only.");
  const { projectId, folderName, sourcePath, parentPath, destinationPath } = pin;
  const template = { ...pin.template };
  const parent = { ...pin.parent };
  const driveId = parent.driveId;
  const expectedPaths = new Set(pin.expectedPaths);
  if (!driveId || template.driveId !== driveId || template.workspaceId !== parent.workspaceId
    || ![sourcePath, parentPath, destinationPath, folderName].every(safePath) || folderName.includes("/")
    || destinationPath !== `${parentPath}/${folderName}` || sourcePath === destinationPath
    || parentPath === sourcePath || parentPath.startsWith(`${sourcePath}/`) || sourcePath.startsWith(`${destinationPath}/`)
    || sameFolder(template, parent) || expectedPaths.size !== pin.expectedPaths.length
    || !pin.expectedPaths.every(path => !path.startsWith("/") && safePath(path))
    || !newVideoWorkingFolders.every(path => expectedPaths.has(path))) {
    throw new Error("Shade copy requires the verified video template and an exact same-drive destination.");
  }
  const fingerprint = createHash("sha256").update(JSON.stringify([
    projectId, template.workspaceId, driveId, template.folderId, parent.folderId,
    sourcePath, parentPath, destinationPath, [...expectedPaths].sort(),
  ])).digest("hex");

  async function inspect(path: string, includeContents: boolean) {
    try {
      return await withTestRequestDeadline(signal => inspectFolder({ driveId, path, includeContents }, signal));
    } catch {
      throw new Error("Shade folder could not be verified.");
    }
  }

  function matchesTemplate(paths: readonly string[]) {
    const unique = new Set(paths);
    return paths.length === expectedPaths.size && unique.size === expectedPaths.size
      && paths.every(path => expectedPaths.has(path));
  }

  async function reconcile() {
    const result = await inspect(destinationPath, true);
    if (!result || !result.parent || !sameFolder(result.parent, parent)
      || result.folder.workspaceId !== parent.workspaceId || result.folder.driveId !== driveId
      || !result.folder.folderId || sameFolder(result.folder, parent) || sameFolder(result.folder, template)
      || !matchesTemplate(result.paths)) throw new Error("Shade copy is unconfirmed at the approved destination.");
    return { template, parent, folder: result.folder };
  }

  return async input => {
    if (input.operationKey !== `brisk-shade-project:${projectId}` || input.folderName !== folderName
      || !sameFolder(input.template, template) || !sameFolder(input.parent, parent)) {
      throw new Error("Shade copy is outside the approved pilot scope.");
    }

    const previous = await attempts.find(projectId);
    if (previous !== null) {
      if (previous !== fingerprint) throw new Error("Shade copy scope changed after the original attempt.");
      return reconcile();
    }

    const [source, targetParent, existing] = await Promise.all([
      inspect(sourcePath, true), inspect(parentPath, false), inspect(destinationPath, false),
    ]);
    if (!source || !sameFolder(source.folder, template) || !matchesTemplate(source.paths)
      || !targetParent || !sameFolder(targetParent.folder, parent) || existing !== null) {
      throw new Error("Shade source, destination parent or destination could not be approved for copy.");
    }

    let authorisation: string;
    try {
      authorisation = readAuthorisation();
    } catch {
      throw new Error("Shade server authorisation is unavailable.");
    }
    if (!authorisation || /\s/u.test(authorisation)) throw new Error("Shade server authorisation is unavailable.");
    if (!await attempts.claimOnce(projectId, fingerprint)) return reconcile();

    try {
      await withTestRequestDeadline(signal => fetcher("https://api.shade.inc/files/copy", {
        method: "POST", headers: { Authorization: authorisation, "Content-Type": "application/json" },
        redirect: "error", cache: "no-store", signal,
        body: JSON.stringify({ drive_id: driveId, source: sourcePath, destination: destinationPath }),
      }));
    } catch {
      // The provider may have completed the write. Keep the claim and inspect the same destination.
    }
    return reconcile();
  };
}
