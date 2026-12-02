"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { usePrototypeViewer } from "@/components/prototype-state/usePrototypeViewer";
import { deleteLocalVoiceover, loadLocalVoiceover, saveLocalVoiceover } from "./local-voiceover-files";
import {
  createMediaAssetViews,
  correctFormerLoomSeedName,
  initialMediaAssets,
  initialMediaAssetVersions,
  initialMediaComments,
  initialMediaWorkspaceStorage,
  mediaManagedShadeRoots,
  mediaFolders,
  mediaSampleAudioUrl,
  mediaSampleVideoUrl,
  mediaStorageOptions,
  type MediaAsset,
  type MediaAssetComment,
  type MediaAssetVersion,
  type MediaAssetView,
  type MediaFolder,
  type MediaKind,
  type MediaStorageProvider,
  type MediaWorkspaceStorageSetting,
} from "@/data/media";

export type MediaUploadInput = {
  name: string;
  kind: MediaKind;
  sizeBytes: number;
  durationSeconds?: number;
  thumbnailUrl?: string;
  playbackUrl?: string;
  storageLocationId?: string;
  providerFileId?: string;
  sourceLocationLabel?: string;
  simulateFailure?: boolean;
};
type MediaLibraryContextValue = {
  assets: MediaAsset[];
  assetViews: MediaAssetView[];
  versions: MediaAssetVersion[];
  comments: MediaAssetComment[];
  folders: MediaFolder[];
  workspaceStorage: MediaWorkspaceStorageSetting;
  setWorkspaceStorageProvider: (provider: MediaStorageProvider) => void;
  createFolder: (projectId: string, parentId: string | null) => MediaFolder | null;
  renameFolder: (id: string, name: string) => void;
  deleteFolder: (id: string) => boolean;
  moveFolder: (id: string, parentId: string | null) => boolean;
  renameAsset: (id: string, name: string) => void;
  addAssets: (projectId: string, folderId: string | null, files: MediaUploadInput[]) => string[];
  addVoiceover: (projectId: string, taskId: string, name: string, audio: Blob) => Promise<string>;
  retryAssets: (ids: string[]) => void;
  moveAssets: (ids: string[], folderId: string | null) => void;
  archiveAssets: (ids: string[]) => void;
  restoreAssets: (ids: string[]) => void;
  deleteAssets: (ids: string[]) => void;
  addComment: (assetId: string, authorName: string, audience: MediaAssetComment["audience"], body: string) => void;
};

const MediaLibraryContext = createContext<MediaLibraryContextValue | null>(null);
const mediaLibraryStorageKey = "brisk-media-library-v1";

type StoredMediaLibrary = {
  assets: MediaAsset[];
  versions: MediaAssetVersion[];
  comments: MediaAssetComment[];
  folders: MediaFolder[];
  workspaceStorage: MediaWorkspaceStorageSetting;
};

export function MediaLibraryProvider({ children }: { children: React.ReactNode }) {
  const viewer = usePrototypeViewer();
  const [assets, setAssets] = useState<MediaAsset[]>(initialMediaAssets);
  const [versions, setVersions] = useState<MediaAssetVersion[]>(initialMediaAssetVersions);
  const [comments, setComments] = useState<MediaAssetComment[]>(initialMediaComments);
  const [folders, setFolders] = useState<MediaFolder[]>(mediaFolders);
  const [workspaceStorage, setWorkspaceStorage] = useState<MediaWorkspaceStorageSetting>(initialMediaWorkspaceStorage);
  const [hasLoadedStoredLibrary, setHasLoadedStoredLibrary] = useState(false);
  const [voiceoverUrls, setVoiceoverUrls] = useState<Record<string, string>>({});
  const voiceoverScope = viewer?.role === "Studio Staff" ? JSON.stringify([viewer.workspaceId, viewer.id]) : "";
  const visibleAssets = useMemo(() => assets.filter(asset => !asset.voiceoverScope || asset.voiceoverScope === voiceoverScope), [assets, voiceoverScope]);
  const voiceoverIds = visibleAssets.filter(asset => asset.voiceoverScope).map(asset => asset.id).join(",");
  useEffect(() => {
    if (!voiceoverIds) { setVoiceoverUrls({}); return; }
    let active = true;
    const urls: Record<string, string> = {};
    void Promise.all(voiceoverIds.split(",").map(async id => {
      const file = await loadLocalVoiceover(id).catch(() => undefined);
      if (active && file) urls[id] = URL.createObjectURL(file);
    })).then(() => { if (active) setVoiceoverUrls(urls); });
    return () => { active = false; Object.values(urls).forEach(url => URL.revokeObjectURL(url)); };
  }, [voiceoverIds]);
  const visibleVersions = useMemo(() => {
    const visible = new Map(visibleAssets.map(asset => [asset.id, asset]));
    return versions.flatMap(version => {
      const asset = visible.get(version.assetId);
      if (!asset) return [];
      return [asset.voiceoverScope ? { ...version, playbackUrl: voiceoverUrls[asset.id], originalAvailable: Boolean(voiceoverUrls[asset.id]) } : version];
    });
  }, [versions, visibleAssets, voiceoverUrls]);
  const visibleComments = useMemo(() => comments.filter(comment =>
    !assets.some(asset => asset.id === comment.assetId && asset.voiceoverScope && asset.voiceoverScope !== voiceoverScope)),
  [assets, comments, voiceoverScope]);
  const assetViews = useMemo(() => createMediaAssetViews(visibleAssets, visibleVersions, visibleComments), [visibleAssets, visibleComments, visibleVersions]);

  useEffect(() => {
    try {
      const serialized = window.localStorage.getItem(mediaLibraryStorageKey);
      if (serialized) {
        const parsed: unknown = JSON.parse(serialized);
        if (isStoredMediaLibrary(parsed)) {
          setAssets(parsed.assets.map((storedAsset) => {
            const asset = correctFormerLoomSeedName(storedAsset);
            return asset.status === "uploading" || asset.status === "stored" || asset.status === "preparing"
              ? { ...asset, status: "ready", processingProgress: 100, processingError: undefined }
              : asset;
          }));
          setVersions(parsed.versions.map((version) => ({
            ...version,
            originalAvailable: version.playbackUrl?.startsWith("blob:") ? false : version.originalAvailable,
            playbackUrl: version.playbackUrl?.startsWith("blob:") ? undefined : version.playbackUrl,
            thumbnailUrl: version.thumbnailUrl?.startsWith("blob:") ? undefined : version.thumbnailUrl,
          })));
          setComments(parsed.comments);
          setFolders(parsed.folders);
          setWorkspaceStorage(parsed.workspaceStorage);
        }
      }
    } catch {
      // Ignore stale or unavailable browser storage and keep the in-memory prototype data.
    }
    setHasLoadedStoredLibrary(true);
  }, []);

  useEffect(() => {
    if (!hasLoadedStoredLibrary) return;
    const storedLibrary: StoredMediaLibrary = {
      assets,
      versions: versions.map((version) => ({
        ...version,
        originalAvailable: version.playbackUrl?.startsWith("blob:") ? false : version.originalAvailable,
        playbackUrl: version.playbackUrl?.startsWith("blob:") ? undefined : version.playbackUrl,
        thumbnailUrl: version.thumbnailUrl?.startsWith("blob:") ? undefined : version.thumbnailUrl,
      })),
      comments,
      folders,
      workspaceStorage,
    };
    try {
      window.localStorage.setItem(mediaLibraryStorageKey, JSON.stringify(storedLibrary));
    } catch {
      // Browser storage can be full or disabled; media remains available until the page closes.
    }
  }, [assets, comments, folders, hasLoadedStoredLibrary, versions, workspaceStorage]);

  const value = useMemo<MediaLibraryContextValue>(() => ({
    assets: visibleAssets,
    assetViews,
    versions: visibleVersions,
    comments: visibleComments,
    folders,
    workspaceStorage,
    setWorkspaceStorageProvider(provider) { setWorkspaceStorage((current) => ({ ...current, provider })); },
    createFolder(projectId, parentId) {
      if (parentId && folders.some((folder) => folder.id === parentId && folder.parentId !== null)) return null;
      const folder = { id: `folder-${Date.now()}`, projectId, parentId, name: "New folder" };
      setFolders((current) => [...current, folder]);
      return folder;
    },
    renameFolder(id, name) { setFolders((current) => current.map((folder) => folder.id === id ? { ...folder, name: name.trim() || folder.name } : folder)); },
    deleteFolder(id) {
      const isEmpty = !assets.some((asset) => asset.folderId === id && !asset.archivedAt) && !folders.some((folder) => folder.parentId === id);
      if (!isEmpty) return false;
      setFolders((current) => current.filter((folder) => folder.id !== id));
      return true;
    },
    moveFolder(id, parentId) {
      const folder = folders.find((candidate) => candidate.id === id);
      const parent = folders.find((candidate) => candidate.id === parentId);
      if (!folder || parentId === id || (parentId && folders.some((candidate) => candidate.parentId === id)) || (parentId && (!parent || parent.projectId !== folder.projectId || parent.parentId !== null))) return false;
      setFolders((current) => current.map((candidate) => candidate.id === id ? { ...candidate, parentId } : candidate));
      return true;
    },
    renameAsset(id, name) { setAssets((current) => current.map((asset) => asset.id === id ? { ...asset, name: name.trim() || asset.name } : asset)); },
    addAssets(projectId, folderId, files) {
      const stamp = Date.now();
      const configuredStorage = mediaStorageOptions.find((option) => option.provider === workspaceStorage.provider) ?? mediaStorageOptions[2];
      const newAssets: MediaAsset[] = files.map((file, index) => {
        const id = `upload-${stamp}-${index}`;
        return { id, projectId, folderId, name: file.name, kind: file.kind, collection: "media", status: "uploading", processingProgress: 12, currentVersionId: `${id}-v1`, transcriptStatus: "none" };
      });
      const newVersions: MediaAssetVersion[] = files.map((file, index) => {
        const assetId = `upload-${stamp}-${index}`;
        const storageLocationId = file.storageLocationId ?? configuredStorage.locationId;
        const identity = createUploadIdentity(storageLocationId, projectId, assetId);
        const isPlayable = file.kind === "video" || file.kind === "audio";
        return {
          id: `${assetId}-v1`,
          assetId,
          number: 1,
          uploadedAt: new Date().toISOString(),
          uploadedById: viewer?.chatUserId ?? "user-tom",
          sizeBytes: file.sizeBytes,
          durationSeconds: file.durationSeconds,
          thumbnailUrl: file.thumbnailUrl,
          playbackUrl: file.playbackUrl ?? (file.kind === "video" ? mediaSampleVideoUrl : file.kind === "audio" ? mediaSampleAudioUrl : undefined),
          muxPlaybackId: isPlayable ? `mux-playback-${assetId}` : undefined,
          storageLocationId,
          providerFileId: file.providerFileId ?? identity.providerFileId,
          sourceLocationLabel: file.sourceLocationLabel ?? identity.sourceLocationLabel,
          originalAvailable: true,
        };
      });
      const ids = newAssets.map((asset) => asset.id);
      setAssets((current) => [...newAssets, ...current]);
      setVersions((current) => [...newVersions, ...current]);
      scheduleProcessing(ids, files.map((file) => Boolean(file.simulateFailure)), setAssets);
      return ids;
    },
    async addVoiceover(projectId, taskId, name, audio) {
      if (!voiceoverScope || !hasLoadedStoredLibrary) throw new Error("Open the Studio workspace before saving a voiceover.");
      const id = `voiceover-${taskId}`;
      await saveLocalVoiceover(id, audio);
      const version: MediaAssetVersion = {
        id: id + "-v1", assetId: id, number: 1, uploadedAt: new Date().toISOString(),
        uploadedById: viewer?.chatUserId ?? "user-tom", sizeBytes: audio.size, storageLocationId: "local-voiceover",
        providerFileId: taskId, sourceLocationLabel: "This browser", originalAvailable: true,
      };
      const asset: MediaAsset = { id, projectId, folderId: null, name, kind: "audio", collection: "media", status: "ready",
        currentVersionId: version.id, transcriptStatus: "none", voiceoverScope };
      setAssets(current => current.some(existing => existing.id === id) ? current : [asset, ...current]);
      setVersions(current => current.some(existing => existing.id === version.id) ? current : [version, ...current]);
      return id;
    },
    retryAssets(ids) {
      const selected = new Set(ids);
      setAssets((current) => current.map((asset) => selected.has(asset.id) ? { ...asset, status: "stored", processingProgress: 48, processingError: undefined } : asset));
      window.setTimeout(() => setAssets((current) => current.map((asset) => selected.has(asset.id) ? { ...asset, status: "preparing", processingProgress: 76 } : asset)), 700);
      window.setTimeout(() => setAssets((current) => current.map((asset) => selected.has(asset.id) ? { ...asset, status: "ready", processingProgress: 100 } : asset)), 1700);
    },
    moveAssets(ids, folderId) { const selected = new Set(ids); setAssets((current) => current.map((asset) => selected.has(asset.id) ? { ...asset, folderId } : asset)); },
    archiveAssets(ids) { const selected = new Set(ids); setAssets((current) => current.map((asset) => selected.has(asset.id) ? { ...asset, archivedFolderId: asset.folderId, folderId: null, archivedAt: new Date().toISOString() } : asset)); },
    restoreAssets(ids) { const selected = new Set(ids); const folderIds = new Set(folders.map((folder) => folder.id)); setAssets((current) => current.map((asset) => selected.has(asset.id) ? { ...asset, folderId: asset.archivedFolderId && folderIds.has(asset.archivedFolderId) ? asset.archivedFolderId : null, archivedFolderId: undefined, archivedAt: undefined } : asset)); },
    deleteAssets(ids) {
      const selected = new Set(ids);
      visibleAssets.filter(asset => asset.voiceoverScope && selected.has(asset.id))
        .forEach(asset => { void deleteLocalVoiceover(asset.id).catch(() => {}); });
      setAssets(current => current.filter(asset => !selected.has(asset.id)));
      setVersions(current => current.filter(version => !selected.has(version.assetId)));
      setComments(current => current.filter(comment => !selected.has(comment.assetId)));
    },
    addComment(assetId, authorName, audience, body) { if (!body.trim()) return; setComments((current) => [...current, { id: `media-comment-${Date.now()}`, assetId, authorName, audience, body: body.trim(), createdAt: new Date().toISOString() }]); },
  }), [assetViews, assets, folders, hasLoadedStoredLibrary, viewer?.chatUserId, visibleAssets, visibleComments, visibleVersions, voiceoverScope, workspaceStorage]);

  return <MediaLibraryContext.Provider value={value}>{children}</MediaLibraryContext.Provider>;
}

function isStoredMediaLibrary(value: unknown): value is StoredMediaLibrary {
  if (typeof value !== "object" || value === null) return false;
  const library = value as Partial<StoredMediaLibrary>;
  return Array.isArray(library.assets)
    && Array.isArray(library.versions)
    && Array.isArray(library.comments)
    && Array.isArray(library.folders)
    && typeof library.workspaceStorage === "object"
    && library.workspaceStorage !== null;
}

function scheduleProcessing(ids: string[], failures: boolean[], setAssets: React.Dispatch<React.SetStateAction<MediaAsset[]>>) {
  const selected = new Set(ids);
  window.setTimeout(() => setAssets((current) => current.map((asset) => selected.has(asset.id) ? { ...asset, status: "stored", processingProgress: 45 } : asset)), 700);
  window.setTimeout(() => setAssets((current) => current.map((asset) => selected.has(asset.id) ? { ...asset, status: "preparing", processingProgress: 72 } : asset)), 1500);
  window.setTimeout(() => setAssets((current) => current.map((asset) => {
    const index = ids.indexOf(asset.id);
    if (index < 0) return asset;
    return failures[index]
      ? { ...asset, status: "failed", processingProgress: 72, processingError: "Playback preparation failed" }
      : { ...asset, status: "ready", processingProgress: 100, processingError: undefined };
  })), 2800);
}

function createUploadIdentity(storageLocationId: string, projectId: string, assetId: string) {
  if (storageLocationId === "drive-main") return { providerFileId: `gdrive-file-${assetId}`, sourceLocationLabel: `My Drive / Brisk uploads / ${projectId}` };
  if (storageLocationId === "dropbox-main") return { providerFileId: `dbid:${assetId}`, sourceLocationLabel: `Dropbox / Brisk uploads / ${projectId}` };
  if (storageLocationId === "remote-studio-main") {
    const root = mediaManagedShadeRoots.find((candidate) => candidate.projectId === projectId);
    return { providerFileId: `shade-asset-${assetId}`, sourceLocationLabel: `${root?.displayLabel ?? projectId} / Managed project root` };
  }
  return { providerFileId: `r2-object-${assetId}`, sourceLocationLabel: `Brisk Storage / ${projectId}` };
}

export function useMediaLibrary() {
  const context = useContext(MediaLibraryContext);
  if (!context) throw new Error("useMediaLibrary must be used within MediaLibraryProvider");
  return context;
}
