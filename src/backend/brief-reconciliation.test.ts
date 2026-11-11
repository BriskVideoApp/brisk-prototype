import { expect, it } from "vitest";
import { createInitialBriefFields } from "@/data/brief";
import { reconcileBrief } from "./brief-reconciliation";
it("preserves edits, adopts remote changes to untouched fields, never mutates either snapshot", () => {
  const base = { logline: "base", fields: createInitialBriefFields() };
  const local = structuredClone(base); local.logline = "my unsaved text"; local.fields.deliverables.value = "my versions";
  const remote = structuredClone(base); remote.logline = "their text"; remote.fields.deliverables.value = "their versions"; remote.fields.purpose.value = "their new purpose";
  const result = reconcileBrief(base,local,remote);
  expect(result.logline).toBe("my unsaved text"); expect(result.fields.deliverables.value).toBe("my versions");
  expect(result.fields.purpose.value).toBe("their new purpose");
  expect(remote.logline).toBe("their text"); expect(local.fields.purpose.value).toBe(""); expect(base.logline).toBe("base");
});
