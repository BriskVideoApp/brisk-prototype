export const maxStudioNameLength = 100;

export type FirstStudio = { studioId: string; name: string };

export function validStudioName(value: unknown) {
  if (typeof value !== "string" || /[\u0000-\u001f\u007f-\u009f]/u.test(value)) return null;
  const name = value.trim();
  return name && [...name].length <= maxStudioNameLength ? name : null;
}

export function parseFirstStudio(value: unknown): FirstStudio | null {
  if (value === null) return null;
  if (!value || typeof value !== "object" || !("studio_id" in value) || !("name" in value)
    || typeof value.studio_id !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value.studio_id)
    || typeof value.name !== "string" || !value.name.trim()) throw new Error("Invalid Studio receipt.");
  return { studioId: value.studio_id, name: value.name };
}
