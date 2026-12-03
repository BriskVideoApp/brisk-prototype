const muxUploadHosts = new Set([
  "storage.googleapis.com",
  "uploads.mux.com",
  "direct-uploads-oci-us-phoenix-1-vop1.mux.com",
]);

export function readMuxUploadAddress(value: unknown): URL | undefined {
  if (typeof value !== "string" || !URL.canParse(value)) return;
  const address = new URL(value);
  if (address.protocol !== "https:" || !muxUploadHosts.has(address.hostname)
    || address.username || address.password || address.port) return;
  return address;
}
