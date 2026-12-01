// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { readPublicWebsite } from "./public-website";
import { importStudioWebsite } from "./studio-website-import";

vi.mock("./public-website", () => ({ readPublicWebsite: vi.fn() }));
const read = vi.mocked(readPublicWebsite);
const homepage = "https://www.studio.example.com/about";
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="8"><rect width="12" height="8" fill="purple"/></svg>';

beforeEach(() => read.mockReset());

it("returns the source page, metadata and a saved-format logo from a labelled image", async () => {
  read.mockResolvedValueOnce({
    url: new URL(homepage), type: "text/html", body: Buffer.from(`<!doctype html>
    <title>Sample Studio | Home</title><meta name="description" content="Films for local artists &amp; community organisations.">
    <main><img alt="Client Logo" src="/client.png"></main>
    <footer><img alt="Sample Studio logo" src="https://cdn.example.com/studio.svg"></footer>`),
  }).mockResolvedValueOnce({ url: new URL("https://cdn.example.com/studio.svg"), type: "image/svg+xml", body: Buffer.from(svg) });
  const result = await importStudioWebsite("https://studio.example.com");
  expect(result).toEqual({ name: "Sample Studio", description: "Films for local artists & community organisations.",
    sourceUrl: homepage, logo: expect.stringMatching(/^data:image\/webp;base64,/u) });
  expect(read.mock.calls[1]?.[0].href).toBe("https://cdn.example.com/studio.svg");
});

it("uses the declared organisation logo and keeps the blurb when that image is unavailable", async () => {
  read.mockResolvedValueOnce({ url: new URL(homepage), type: "text/html", body: Buffer.from(`
    <script type="application/ld+json">{"@graph":[{"@type":"Organization","name":"Sample Studio",
    "description":"We make short films with local organisations.","logo":{"url":"/logo.svg"}}]}</script>
    <img src="/product.jpg" alt="An image of our work">`) })
    .mockRejectedValueOnce(new Error("missing image"));
  await expect(importStudioWebsite(homepage)).resolves.toEqual({
    name: "Sample Studio", description: "We make short films with local organisations.", sourceUrl: homepage, logo: null,
  });
  expect(read.mock.calls[1]?.[0].href).toBe("https://www.studio.example.com/logo.svg");
});

it("provides no invented description or image for a page without Studio information", async () => {
  read.mockResolvedValueOnce({ url: new URL(homepage), type: "text/html", body: Buffer.from(
    '<title>Sample Studio</title><meta property="og:image" content="/poster.png"><img src="/customer.png" alt="Customer logo">',
  ) });
  await expect(importStudioWebsite(homepage)).resolves.toEqual({
    name: "Sample Studio", description: "", sourceUrl: homepage, logo: null,
  });
  expect(read).toHaveBeenCalledTimes(1);
});

it("tries the www page after the bare address fails and cites the page it actually read", async () => {
  read.mockRejectedValueOnce(new Error("The bare address is unavailable"))
    .mockResolvedValueOnce({ url: new URL(homepage), type: "text/html", body: Buffer.from(
      '<title>Sample Studio</title><meta name="description" content="We make short films with local organisations.">',
    ) });
  await expect(importStudioWebsite("https://studio.example.com/about")).resolves.toEqual({
    name: "Sample Studio", description: "We make short films with local organisations.", sourceUrl: homepage, logo: null,
  });
  expect(read.mock.calls.map(([url]) => url.href)).toEqual(["https://studio.example.com/about", homepage]);
});
