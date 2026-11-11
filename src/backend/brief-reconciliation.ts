import type { BriefDraft } from "@/data/brief";

/** Only used after a person reviews the latest snapshot and explicitly chooses
 * their edits. Untouched fields follow the latest version; overlapping changes
 * retain the person's local value. No save or automatic base advancement. */
export function reconcileBrief(base: BriefDraft, local: BriefDraft, latest: BriefDraft): BriefDraft {
  const result = structuredClone(latest);
  if (local.logline !== base.logline) result.logline = local.logline;
  for (const key of Object.keys(local.fields) as Array<keyof BriefDraft["fields"]>) {
    if (JSON.stringify(local.fields[key]) !== JSON.stringify(base.fields[key])) {
      result.fields[key] = structuredClone(local.fields[key]);
    }
  }
  return result;
}
