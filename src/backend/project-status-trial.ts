/** Fixed synthetic evaluation sources. Not the state of the hosted dogs project.
 * No editor, chat, URL, caller prompt or live media enters this payload. */
export const projectStatusTrial = Object.freeze({
  id: "synthetic-status-v1",
  question: "Where is this project up to, and what should I do next?",
  instructions: "Answer the fixed question using only the supplied synthetic records. Explicitly label this a synthetic scenario, not the hosted project's current state. Cite source IDs on important claims and next actions. Approval, saving, handoff, Studio QC and video release are separate. Approval of v1 does not approve v2; saving does not transfer responsibility. Give the first unresolved action, then the next action. Do not invent missing deadlines or Client feedback, assume a cut matches a Brief, or imply access to chat, other projects or media. If evidence is unavailable, say so. Be concise. Take no actions.",
  input: JSON.stringify({
    question: "Where is this project up to, and what should I do next?",
    mode: "immutable synthetic evaluation fixture, not live project state",
    project: { id: "synthetic-status-dogs", name: "Synthetic dogs" },
    sources: [
      { id: "brief-v1", revision: 1, logline: "Dogs playing at the beach", savedAt: null },
      { id: "approval-v1", brief: "brief-v1", state: "approved", recordedAt: null },
      { id: "brief-v2", revision: 2, logline: "Dogs playing at the beach at sunset", latestSaved: true, approved: false, handedOff: false, savedAt: null },
      { id: "handoff-v1", brief: "brief-v1", recipient: "Client", latestRecordedResponsibility: "Client", recordedAt: null },
      { id: "deliverable-v2", brief: "brief-v2", name: "Main Video", durationSeconds: 30, platform: "Website", format: "Landscape", captions: "None", deadline: null },
      { id: "cut-v1", version: 1, durationSeconds: 30, status: "in_review", reviewAudience: "Studio QC", releasedToClient: false, uploadedAt: "2026-11-20T08:00:00Z", basisBrief: "unknown", sourceKind: "simulated cut record; no media inspected" },
    ],
    unavailable: ["Client feedback was not read", "No deadline in supplied records; other deadlines unknown", "Brief save and approval timestamps unavailable", "Private chat and other projects not read"],
  }),
});
