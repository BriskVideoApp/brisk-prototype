import { lookup } from "node:dns/promises";
import { get as getHttp, type IncomingMessage } from "node:http";
import { get as getHttps } from "node:https";
import { BlockList, isIP } from "node:net";
import { pipeline } from "node:stream/promises";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

export class WebsiteResponseError extends Error {
  constructor(
    readonly reason: "http_status" | "content_type" | "encoding" | "too_large",
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

const decoders = { br: createBrotliDecompress, gzip: createGunzip, deflate: createInflate };

const privateAddresses = new BlockList();
for (const [address, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) privateAddresses.addSubnet(address, bits, "ipv4");
for (const [address, bits] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20],
] as const) privateAddresses.addSubnet(address, bits, "ipv6");
const globalIPv6 = new BlockList();
globalIPv6.addSubnet("2000::", 3, "ipv6");

function publicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !privateAddresses.check(address, "ipv4");
  return family === 6 && globalIPv6.check(address, "ipv6") && !privateAddresses.check(address, "ipv6");
}

function allowedWebsite(url: URL) {
  // URL normalises alternative IP spellings and default ports.
  const host = url.hostname.replace(/\.$/u, "");
  return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
    && !url.port && host.includes(".") && !isIP(host)
    && !/\.(?:localhost|local|internal|test|invalid|example|onion)$/iu.test(host);
}

async function lookupWebsite(hostname: string, signal: AbortSignal) {
  signal.throwIfAborted();
  let onAbort: () => void = () => {};
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([lookup(hostname, { all: true }), aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

function readResponse(response: IncomingMessage, limit: number, accept: (type: string) => boolean) {
  const type = response.headers["content-type"]?.split(";")[0].trim().toLowerCase() ?? "";
  const declared = Number(response.headers["content-length"]);
  const encoding = response.headers["content-encoding"]?.trim().toLowerCase() || "identity";
  const decoder = decoders[encoding as keyof typeof decoders];
  const failure = response.statusCode !== 200
    ? new WebsiteResponseError("http_status", "Unsupported website response", response.statusCode)
    : !accept(type) ? new WebsiteResponseError("content_type", "Unsupported website content type")
    : encoding !== "identity" && !Object.hasOwn(decoders, encoding)
      ? new WebsiteResponseError("encoding", "Unsupported website compression")
      : declared > limit ? new WebsiteResponseError("too_large", "Website response is too large") : null;
  if (failure) {
    response.destroy();
    throw failure;
  }
  return { type, decoder };
}

async function readBody(stream: AsyncIterable<Buffer>, limit: number) {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of stream) {
    length += chunk.length;
    if (length > limit) throw new WebsiteResponseError("too_large", "Website response is too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

/** Fetch only public web resources, pinning the checked DNS answer to the socket at each hop. */
export async function readPublicWebsite(url: URL, signal: AbortSignal, limit: number,
  accept: (type: string) => boolean, acceptHeader: string) {
  let current = new URL(url);
  for (let hop = 0; hop <= 4; hop++) {
    signal.throwIfAborted();
    if (!allowedWebsite(current)) throw new Error("Unsupported website address");
    const addresses = await lookupWebsite(current.hostname, signal);
    if (!addresses.length || addresses.some(({ address }) => !publicAddress(address))) {
      throw new Error("Website does not resolve to a public address");
    }
    signal.throwIfAborted();
    const destination = addresses.find(({ family }) => family === 4) ?? addresses[0];
    const get = current.protocol === "https:" ? getHttps : getHttp;
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      get(current, {
        agent: false, family: destination.family, signal,
        lookup: (_hostname, _options, callback) => callback(null, destination.address, destination.family),
        headers: { Accept: acceptHeader, "Accept-Encoding": "br, gzip, deflate", "User-Agent": "Brisk Website Reader" },
      }, resolve).once("error", reject);
    });
    if ([301, 302, 303, 307, 308].includes(response.statusCode ?? 0) && response.headers.location) {
      response.destroy();
      current = new URL(response.headers.location, current);
      continue;
    }
    const { type, decoder } = readResponse(response, limit, accept);
    const body = decoder
      ? await pipeline(response, decoder(), stream => readBody(stream, limit))
      : await readBody(response, limit);
    current.hash = "";
    return { url: current, type, body };
  }
  throw new Error("Website redirected too many times");
}
