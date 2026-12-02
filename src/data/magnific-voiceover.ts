export const maxVoiceoverCharacters = 4000;

export const magnificVoices = {
  baxter: { name: "Baxter", label: "Male · Calm Australian", id: "jSuBIjxMKhqIfb0wCK1F" },
  talia: { name: "Talia", label: "Female · Warm and soft", id: "OZ0L6eISlOejga3XjDFt" },
} as const;

export type MagnificVoice = keyof typeof magnificVoices;
