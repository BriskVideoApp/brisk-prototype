import type { ScriptComment, ScriptVersion } from "./script";

export type ScriptVersionMeta = {
  isMaster: boolean;
  latestAction?: VersionLatestAction;
};

export type VersionRoleLabel = "Studio" | "Customer";

export type VersionLatestAction =
  | {
      kind: "edited";
      time: string;
    }
  | {
      kind: "shared";
      target: VersionRoleLabel;
      date: string;
    }
  | {
      kind: "viewed";
      actor: VersionRoleLabel;
      date: string;
    }
  | {
      kind: "commented";
      actor: VersionRoleLabel;
      count: number;
      date: string;
    }
  | {
      kind: "silent";
      date: string;
    };

export type SharedScriptDocument = {
  started: boolean;
  versions: ScriptVersion[];
  versionMetaById: Record<string, ScriptVersionMeta>;
  comments: ScriptComment[];
};

export type SharedScriptSnapshot = {
  revision: number;
  savedAt: string | null;
  document: SharedScriptDocument | null;
};

export type ReleasedScript = {
  id: string;
  label: string;
  releasedAt: string;
  rows: { id: string; words: string; visuals: string; durationSeconds: number }[];
};

export function isSharedScriptDocument(value: unknown): value is SharedScriptDocument {
  if (!value || typeof value !== "object") return false;
  const doc = value as Partial<SharedScriptDocument>;
  return typeof doc.started === "boolean" && !!doc.versionMetaById && typeof doc.versionMetaById === "object"
    && Array.isArray(doc.versions) && doc.versions.length > 0
    && doc.versions.every(v => v && typeof v.id === "string" && typeof v.label === "string" && Array.isArray(v.rows)
      && v.rows.every(row => row && typeof row.id === "string" && typeof row.words === "string"
        && typeof row.visuals === "string" && Array.isArray(row.media)))
    && Array.isArray(doc.comments) && doc.comments.every(c => c && !!c.anchor && Array.isArray(c.replies));
}

export function fingerprintScript(document: SharedScriptDocument | null) {
  return JSON.stringify(document, (_key, value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const object = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(object).sort().map(key => [key, object[key]]));
  });
}


export function getNextScriptVersionLabel(versions: ScriptVersion[]) {
  const highest = versions.reduce((number, version) => {
    const label = Number.parseInt(version.label.replace(/^v/iu, ""), 10);
    return Number.isNaN(label) ? number : Math.max(number, label);
  }, 0);
  return `v${highest + 1}`;
}
