// @vitest-environment node
import { expect, it, vi } from "vitest";
import { readBriefWebSources } from "./brief-web-sources";
import { readPublicWebsite } from "./public-website";

it("extracts article text and reports a login page as unreadable", async () => {
  const readable = "https://example.test/story";
  const gated = "https://example.test/private";
  const content = "The fictional programme gives local surf lifesavers practical training and helps volunteers learn the new equipment safely.";
  const read = vi.fn<typeof readPublicWebsite>().mockImplementation(async url => ({
    url, type: "text/html", body: Buffer.from(url.href === readable
      ? `<html><body><nav><p>Menu copy</p></nav><article><h1>Volunteer training</h1><p>${content}</p></article></body></html>`
      : `<html><body><main><h1>Sign in</h1><p>${content}</p><input type="password"></main></body></html>`),
  }));
  expect(await readBriefWebSources([readable, gated], new AbortController().signal, read)).toEqual([
    { href: readable, title: "Volunteer training", text: `Volunteer training ${content}` },
    { href: gated, text: null },
  ]);
});
