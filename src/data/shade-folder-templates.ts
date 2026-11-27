export const shadeActiveProjectsFolder = "1. ACTIVE PROJECTS";

export const newClientWorkingFolders = ["0. BRAND LIBRARY", shadeActiveProjectsFolder] as const;

export const newVideoWorkingFolders = [
  "01_project_file", "02_media", "03_exports", "04_archived_project", "05_internal_media",
] as const;

export const shadeFolderPreviewEnabled = process.env.NEXT_PUBLIC_BRISK_SHADE_FOLDER_PREVIEW === "true";
