// @vitest-environment node
import { expect, it, vi } from "vitest";
import { extractBriefArticle, readBriefWebSources } from "./brief-web-sources";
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
    { href: readable, title: "Volunteer training", text: `Volunteer training\n${content}` },
    { href: gated, text: null },
  ]);
});

it("keeps the entire article in order, including captions and details after the former cutoff", () => {
  const opening = "Volunteer training includes practice at the beach. ".repeat(70).trim();
  const tail = "Bookings for the second intake close on 15 June.";
  const html = `<article><h1>Volunteer training</h1><p>${opening}</p>`
    + "<figure><figcaption>Volunteers use the new equipment on weekends.</figcaption></figure>"
    + `<div>${tail}</div><nav>Site navigation</nav></article>`;
  const url = new URL("https://example.test/training");
  expect(extractBriefArticle(html, "text/html", url)?.text).toBe([
    "Volunteer training", opening, "Volunteers use the new equipment on weekends.", tail,
  ].join("\n"));
  expect(extractBriefArticle(`${opening}\n\n${tail}`, "text/plain", url)?.text).toBe(`${opening}\n\n${tail}`);
});
