import { parse } from "next/dist/compiled/node-html-parser/index.js";
import { readPublicWebsite, WebsiteResponseError } from "./public-website";

const supportedTypes = ["text/html", "application/xhtml+xml", "text/plain"];
// Bound the HTML download, which can be much larger than the text the model sees.
const articleByteLimit = 10 * 1024 * 1024;

function clean(text: string) {
  return text.replace(/[\s\u0000-\u001f]+/gu, " ").trim();
}

export function extractBriefArticle(body: string, type: string, url: URL) {
  if (type === "text/plain") {
    const text = body.trim();
    return text ? { title: url.hostname, text } : null;
  }
  const page = parse(body, { lowerCaseTagName: true });
  if (page.querySelector('input[type="password"]')
    || /\/(?:login|log-in|signin|sign-in)(?:\/|$)/iu.test(url.pathname)) return null;

  const main = page.querySelector("article") ?? page.querySelector("main")
    ?? page.querySelector('[role="main"]') ?? page.querySelector("body");
  if (!main) return null;
  for (const element of main.querySelectorAll("script,style,template,nav,form")) element.remove();
  const text = main.structuredText.trim();
  if (!text) return null;

  const title = clean(main.querySelector("h1")?.text ?? page.querySelector("title")?.text ?? "");
  return { title: title || url.hostname, text };
}

export async function readBriefWebSources(links: readonly string[], parent: AbortSignal,
  read = readPublicWebsite) {
  const signal = AbortSignal.any([parent, AbortSignal.timeout(6_000)]);
  return Promise.all(links.map(async href => {
    try {
      const { body, type, url } = await read(new URL(href), signal, articleByteLimit,
        candidate => supportedTypes.includes(candidate), supportedTypes.join(", "));
      const article = extractBriefArticle(body.toString("utf8"), type, url);
      // Keep the user-supplied link in the source receipt. Redirect locations can contain credentials.
      if (article) return { href, ...article };
      console.info("Brief page unavailable", { reason: "no_readable_text" });
      return { href, text: null };
    } catch (error) {
      console.info("Brief page unavailable", {
        reason: error instanceof WebsiteResponseError ? error.reason : signal.aborted ? "timeout_or_cancelled" : "request_failed",
        status: error instanceof WebsiteResponseError ? error.status : undefined,
      });
      return { href, text: null };
    }
  }));
}

export type BriefWebSource = Awaited<ReturnType<typeof readBriefWebSources>>[number];
