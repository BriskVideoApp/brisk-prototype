export const studioWorkspaceParameter = "studio";
export const studioDashboardPath = "/active-videos";

export function studioWorkspaceHref(studioId: string) {
  return `${studioDashboardPath}?${studioWorkspaceParameter}=${encodeURIComponent(studioId)}`;
}

export function studioWorkspaceId(value: string) {
  return /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value) ? value.toLowerCase() : null;
}
