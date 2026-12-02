import { formatVoiceoverSummary, parseReferenceVideos, type BriefFieldId, type BriefFields, type ChatMessage } from "./brief";

type ScriptBriefContext = {
  fields: BriefFields;
  excludedFieldIds?: BriefFieldId[];
  messages?: ChatMessage[];
  logline?: string;
};

export function scriptBriefContext({ fields, excludedFieldIds = [], messages = [], logline }: ScriptBriefContext) {
  const references = new Map<string, { label: string; kind: string; contentsAvailable: false }>();
  const sourceNotes = new Set<string>();
  function addReference(label: string, source: string, kind: string) {
    if (references.has(source) || references.size >= 8) return;
    // A source name identifies an attachment. Its URL, bytes and contents aren't model input.
    let name = label;
    if (/^https?:\/\//i.test(source)) {
      try {
        const url = new URL(source);
        name = label.includes(url.hostname) || /^https?:/i.test(label) ? url.hostname : label;
      } catch { /* Keep the supplied display name for a malformed link. */ }
    }
    references.set(source, { label: name.slice(0, 180), kind, contentsAvailable: false });
  }
  if (!excludedFieldIds.includes("referenceVideos")) {
    for (const message of messages) {
      if (message.scope || message.role !== "client" || !message.attachments?.length) continue;
      for (const attachment of message.attachments) addReference(attachment.label, attachment.source, attachment.kind);
      const note = message.body.trim();
      if (note && note !== "Attached sources for the brief." && sourceNotes.size < 4) sourceNotes.add(note.slice(0, 800));
    }
    for (const video of parseReferenceVideos(fields.referenceVideos.value)) addReference(video.title, video.source, "reference_video");
  }
  return JSON.stringify({
    logline: logline || undefined,
    references: [...references.values()],
    userNotesWithAttachments: [...sourceNotes],
    fields: Object.values(fields).filter(field => field.value && field.id !== "referenceVideos" && !excludedFieldIds.includes(field.id))
      .map(({ id, label, value, source }) => ({ label, value: id === "voiceover" ? formatVoiceoverSummary(value) : value, source })),
  });
}
