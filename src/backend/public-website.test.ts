// @vitest-environment node
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";
import { beforeEach, expect, it, vi } from "vitest";
import { readPublicWebsite } from "./public-website";

const network = vi.hoisted(() => ({ lookup: vi.fn(), get: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: network.lookup }));
vi.mock("node:https", () => ({ get: network.get }));
vi.mock("node:http", () => ({ get: network.get }));

function response(statusCode: number, headers: Record<string, string>, body: string | Buffer = "") {
  return Object.assign(Readable.from([Buffer.from(body)]), { statusCode, headers });
}

function read(url = "https://studio.example.com") {
  return readPublicWebsite(new URL(url), new AbortController().signal, 32, type => type === "text/html", "text/html");
}

beforeEach(() => {
  network.lookup.mockReset();
  network.get.mockReset();
});

it("pins a checked public address and records the final page after a redirect", async () => {
  network.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  network.get
    .mockImplementationOnce((_url, _options, receive) => {
      receive(response(302, { location: "https://www.studio.example.com/about#header" }));
      return new EventEmitter();
    })
    .mockImplementationOnce((_url, options, receive) => {
      options.lookup("www.studio.example.com", {}, (error: unknown, address: string, family: number) => {
        expect(error).toBeNull();
        expect([address, family]).toEqual(["93.184.216.34", 4]);
      });
      receive(response(200, { "content-type": "text/html; charset=utf-8" }, "<p>Studio</p>"));
      return new EventEmitter();
    });
  const result = await read();
  expect(result.url.href).toBe("https://www.studio.example.com/about");
  expect(result.body.toString()).toBe("<p>Studio</p>");
  expect(network.lookup.mock.calls.map(([host]) => host)).toEqual(["studio.example.com", "www.studio.example.com"]);
});

it.each(["127.0.0.1", "169.254.169.254", "::ffff:127.0.0.1", "fd12::1"])("blocks private DNS results (%s)", async address => {
  network.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }, { address, family: 6 }]);
  await expect(read()).rejects.toThrow("public address");
  expect(network.get).not.toHaveBeenCalled();
});

it("rejects a redirect to a private host before making another request", async () => {
  network.lookup.mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }])
    .mockResolvedValueOnce([{ address: "10.0.0.1", family: 4 }]);
  network.get.mockImplementationOnce((_url, _options, receive) => {
    receive(response(302, { location: "http://other.example.com/admin" }));
    return new EventEmitter();
  });
  await expect(read()).rejects.toThrow("public address");
  expect(network.get).toHaveBeenCalledTimes(1);
});

it("rejects response bodies over the configured limit", async () => {
  network.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  network.get.mockImplementationOnce((_url, _options, receive) => {
    receive(response(200, { "content-type": "text/html" }, "a".repeat(33)));
    return new EventEmitter();
  });
  await expect(read()).rejects.toThrow("too large");
});

it.each([
  ["br", brotliCompressSync],
  ["gzip", gzipSync],
  ["deflate", deflateSync],
] as const)("reads a public page served with %s compression", async (encoding, compress) => {
  network.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  network.get.mockImplementationOnce((_url, options, receive) => {
    expect(options.headers["Accept-Encoding"]).toContain(encoding);
    receive(response(200, { "content-type": "text/html", "content-encoding": encoding }, compress("<p>Studio</p>")));
    return new EventEmitter();
  });
  expect((await read()).body.toString()).toBe("<p>Studio</p>");
});

it("applies the size limit after decompressing a page", async () => {
  network.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  network.get.mockImplementationOnce((_url, _options, receive) => {
    receive(response(200, { "content-type": "text/html", "content-encoding": "gzip" }, gzipSync("a".repeat(4096))));
    return new EventEmitter();
  });
  await expect(read()).rejects.toMatchObject({ reason: "too_large" });
});
