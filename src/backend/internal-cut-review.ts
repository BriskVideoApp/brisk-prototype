/** Pins for one synthetic Studio QC cut in the isolated workspace. */
export const internalCut = Object.freeze({
  projectId: "d31eaa64-c2e8-4002-bd9c-8d16ee1bb415",
  id: "9dced882-63c7-48c3-b10b-cab94dc2a471",
  durationMs: 8000,
});

export type InternalCutNote = { id: string; author: string; body: string; timeMs: number };
export type InternalCutDraft = { requestId: string; timeMs: number; body: string };
