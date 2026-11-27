/** Only project editors with a stock picker are valid return destinations. */
export function stockReturnPath(value: string | null) {
  if (!value || !/^\/projects\/[\w%-]+\/(?:script|stages\/storyboard)(?:[?#]|$)/.test(value)) return null;
  const url = new URL(value, "https://brisk.invalid");
  if (!/^\/projects\/[\w%-]+\/(?:script|stages\/storyboard)$/.test(url.pathname)) return null;
  return url.pathname + url.search + url.hash;
}

export function stockConnectionsHref(location: Location, rowId?: string, frameId?: string) {
  const url = new URL(location.href);
  if (rowId) {
    url.searchParams.set("searchRow", rowId);
    url.searchParams.set("picker", "stock");
  }
  if (frameId) url.searchParams.set("frame", frameId);
  const returnTo = stockReturnPath(url.pathname + url.search + url.hash);
  return "/settings/studio/connections" + (returnTo ? "?" + new URLSearchParams({ returnTo }) : "") + "#creative-resources";
}
