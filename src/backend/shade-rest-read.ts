import type { ShadeFolder } from "./shade-project-workspace";
import type { InspectShadeFolder, ShadeCopyPin } from "./shade-rest-copy";

type InspectionRequest = Parameters<InspectShadeFolder>[0];
type DirectoryEvidence = {
  path: string;
  folder: ShadeFolder;
  parent: ShadeFolder | null;
  // A folder listing must include empty directories when it claims completeness.
  completePaths?: readonly string[];
};

export type ReadShadeDirectory = (request: InspectionRequest, signal: AbortSignal) => Promise<DirectoryEvidence | null>;

export function createShadePathExists({ driveId, path, readAuthorisation, fetcher = fetch }: {
  driveId: string;
  path: string;
  readAuthorisation: () => string;
  fetcher?: typeof fetch;
}) {
  if (typeof window !== "undefined") throw new Error("Shade transport is server-only.");
  if (!driveId || driveId !== driveId.trim() || !path || path !== path.trim()
    || /[\u0000-\u001f\u007f]/u.test(driveId + path)) {
    throw new Error("Shade existence check requires an approved API drive ID and exact path.");
  }
  const url = new URL("https://api.shade.inc/files/exists");
  url.searchParams.set("drive_id", driveId);
  url.searchParams.set("path", path);

  return async (signal: AbortSignal): Promise<boolean> => {
    let exists: unknown;
    try {
      const authorisation = readAuthorisation();
      if (!authorisation || /\s/u.test(authorisation)) throw new Error();
      const response = await fetcher(url.href, { method: "GET", headers: { Authorization: authorisation },
        redirect: "error", cache: "no-store", signal });
      if (response.status !== 200) throw new Error();
      exists = await response.json();
    } catch {
      throw new Error("Shade path existence could not be verified.");
    }
    if (typeof exists !== "boolean") throw new Error("Shade path existence response is invalid.");
    return exists;
  };
}

function validFolder(folder: ShadeFolder | null, workspaceId: string, driveId: string): folder is ShadeFolder {
  return !!folder && folder.workspaceId === workspaceId && folder.driveId === driveId
    && typeof folder.folderId === "string" && Boolean(folder.folderId.trim());
}

export function createShadeRestInspection({ pin, readAuthorisation, readDirectory, fetcher = fetch }: {
  pin: Pick<ShadeCopyPin, "parent" | "template" | "sourcePath" | "parentPath" | "destinationPath">;
  readAuthorisation: () => string;
  readDirectory?: ReadShadeDirectory;
  fetcher?: typeof fetch;
}): InspectShadeFolder {
  if (typeof window !== "undefined") throw new Error("Shade transport is server-only.");
  const { workspaceId, driveId, folderId: parentId } = pin.parent;
  const { sourcePath, parentPath, destinationPath } = pin;
  const templateId = pin.template.folderId;
  const expectedIds = new Map([[sourcePath, templateId], [parentPath, parentId]]);
  if (!validFolder(pin.parent, workspaceId, driveId) || !validFolder(pin.template, workspaceId, driveId)
    || !workspaceId || !driveId || !sourcePath || !parentPath || !destinationPath
    || sourcePath === parentPath || sourcePath === destinationPath || parentPath === destinationPath) {
    throw new Error("Shade folder inspection requires an exact same-drive scope.");
  }
  const existsByPath = new Map([sourcePath, parentPath, destinationPath].map(path => [path,
    createShadePathExists({ driveId, path, readAuthorisation, fetcher }),
  ] as const));

  return async (request, signal) => {
    const { path } = request;
    const pathExists = existsByPath.get(path);
    if (request.driveId !== driveId || !pathExists) {
      throw new Error("Shade folder inspection is outside the approved pilot scope.");
    }
    if (!await pathExists(signal)) return null;

    let evidence: DirectoryEvidence | null | undefined;
    try {
      evidence = await readDirectory?.(request, signal);
    } catch {
      throw new Error("Shade folder identity could not be verified.");
    }
    if (!evidence || evidence.path !== path || !validFolder(evidence.folder, workspaceId, driveId)) {
      throw new Error("Shade folder identity could not be verified.");
    }
    if (path === destinationPath) {
      if (!validFolder(evidence.parent, workspaceId, driveId) || evidence.parent.folderId !== parentId
        || evidence.folder.folderId === parentId || evidence.folder.folderId === templateId) {
        throw new Error("Shade destination parent does not match the approved folder.");
      }
    } else if (evidence.folder.folderId !== expectedIds.get(path)) {
      throw new Error("Shade source or parent folder identity changed.");
    }
    if (request.includeContents && !Array.isArray(evidence.completePaths)) {
      throw new Error("Shade folder manifest is incomplete.");
    }
    return { folder: evidence.folder, parent: evidence.parent, paths: evidence.completePaths ?? [] };
  };
}
