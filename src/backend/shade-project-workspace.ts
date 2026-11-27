export type ShadeFolder = Readonly<{
  workspaceId: string;
  driveId: string;
  folderId: string;
}>;

export type ShadeProjectBinding = Readonly<{
  projectId: string;
  studioId: string;
  folder: ShadeFolder;
  parent: ShadeFolder;
}>;

type StudioAdmin = { actorId: string; studioId: string };
type ProjectAccess = StudioAdmin & { projectId: string; role: "studio_admin" | "assigned_editor" };
type FolderPage = { folders: readonly (ShadeFolder & { name: string })[]; nextCursor: string | null };

export type ShadeWorkspaceAccess = {
  // Implementations derive the actor, role and assignment from the current server session.
  studioAdmin(studioId: string): Promise<StudioAdmin | null>;
  projectAccess(projectId: string): Promise<ProjectAccess | null>;
};

export type ShadeBindingStore = {
  find(projectId: string): Promise<ShadeProjectBinding | null>;
  // Atomically insert for this project, or return the already persisted binding.
  bindOnce(binding: ShadeProjectBinding): Promise<ShadeProjectBinding>;
};

export type ShadeFolderProvider = {
  // Resolve provider entitlements for this Admin. The pilot write credential is separate.
  listAdminFolders(admin: StudioAdmin, cursor?: string): Promise<FolderPage>;
  // The adapter must reconcile an uncertain copy using read-only requests.
  copyVideoTemplate(input: {
    template: ShadeFolder;
    parent: ShadeFolder;
    folderName: string;
    operationKey: string;
  }): Promise<{ template: ShadeFolder; parent: ShadeFolder; folder: ShadeFolder }>;
};

type Pilot = Readonly<{
  studioId: string;
  projectId: string;
  folderName: string;
  template: ShadeFolder;
  parent: ShadeFolder;
}>;

function copyFolder(folder: ShadeFolder): ShadeFolder {
  return { workspaceId: folder.workspaceId, driveId: folder.driveId, folderId: folder.folderId };
}

function sameFolder(a: ShadeFolder, b: ShadeFolder) {
  return a.workspaceId === b.workspaceId && a.driveId === b.driveId && a.folderId === b.folderId;
}

function inPilotDrive(folder: ShadeFolder, parent: ShadeFolder) {
  return folder.workspaceId === parent.workspaceId && folder.driveId === parent.driveId
    && Boolean(folder.folderId) && folder.folderId !== parent.folderId;
}

export function createShadeProjectWorkspace({ access, bindings, provider, pilot }: {
  access: ShadeWorkspaceAccess;
  bindings: ShadeBindingStore;
  provider: ShadeFolderProvider;
  pilot?: Pilot;
}) {
  if (typeof window !== "undefined") throw new Error("Shade workspace operations are server-only.");

  async function requireProject(projectId: string) {
    const scope = await access.projectAccess(projectId);
    if (!scope || scope.projectId !== projectId
      || (scope.role !== "studio_admin" && scope.role !== "assigned_editor")) {
      throw new Error("Shade project access required.");
    }
    return scope;
  }

  function projectBinding(binding: ShadeProjectBinding, scope: ProjectAccess): ShadeProjectBinding {
    if (binding.projectId !== scope.projectId || binding.studioId !== scope.studioId) {
      throw new Error("Shade project binding does not match its authorised project.");
    }
    return { projectId: scope.projectId, studioId: scope.studioId,
      folder: copyFolder(binding.folder), parent: copyFolder(binding.parent) };
  }

  return {
    async listAdminFolders(studioId: string, cursor?: string) {
      const admin = await access.studioAdmin(studioId);
      if (!admin || admin.studioId !== studioId) throw new Error("Studio Admin access required for Shade browsing.");
      const page = await provider.listAdminFolders(admin, cursor);
      return { folders: page.folders.map(folder => ({ ...copyFolder(folder), name: folder.name })),
        nextCursor: page.nextCursor };
    },

    async readProjectFolder(projectId: string): Promise<ShadeFolder | null> {
      const scope = await requireProject(projectId);
      const binding = await bindings.find(scope.projectId);
      return binding && projectBinding(binding, scope).folder;
    },

    async provisionPilotFolder(projectId: string): Promise<ShadeFolder> {
      const scope = await requireProject(projectId);
      if (scope.role !== "studio_admin" || !pilot || !pilot.folderName.trim()
        || pilot.projectId !== scope.projectId || pilot.studioId !== scope.studioId) {
        throw new Error("Shade provisioning is limited to the approved pilot project.");
      }
      const { template, parent, folderName } = pilot;

      function verifyPilotBinding(binding: ShadeProjectBinding) {
        const verified = projectBinding(binding, scope);
        if (!sameFolder(verified.parent, parent) || !inPilotDrive(verified.folder, parent)
          || sameFolder(verified.folder, template)) throw new Error("Shade folder is outside the approved pilot location.");
        return verified.folder;
      }

      const existing = await bindings.find(scope.projectId);
      if (existing) return verifyPilotBinding(existing);

      const copy = await provider.copyVideoTemplate({ template, parent, folderName,
        operationKey: `brisk-shade-project:${scope.projectId}` });
      if (!sameFolder(copy.template, template)) throw new Error("Shade copy did not use the approved video template.");
      const binding = { projectId: scope.projectId, studioId: scope.studioId, folder: copy.folder, parent: copy.parent };
      const folder = verifyPilotBinding(binding);

      const current = await requireProject(projectId);
      if (current.role !== "studio_admin" || current.actorId !== scope.actorId || current.studioId !== scope.studioId) {
        throw new Error("Shade provisioning access changed.");
      }
      const saved = verifyPilotBinding(await bindings.bindOnce({ ...binding, folder, parent: copyFolder(copy.parent) }));
      if (!sameFolder(saved, folder)) throw new Error("Shade project folder changed during provisioning.");
      return saved;
    },
  };
}
