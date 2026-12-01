// An explicit entry file keeps Next's vendored parser external to Webpack.
import { parse } from "next/dist/compiled/node-html-parser/index.js";
import sharp from "sharp";
import { maxStudioNameLength } from "./first-studio";
import { readPublicWebsite } from "./public-website";
import { studioLogoMaxBytes, type StudioWebsiteSuggestion } from "./studio-onboarding";

const pageTypes = ["text/html", "application/xhtml+xml"];
const logoTypes = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml", "application/octet-stream"];
const primaryPageTimeoutMs = 7_000;
const websiteImportTimeoutMs = 12_000;

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function clean(value: unknown, length: number) {
  return typeof value === "string" ? value.replace(/[\s\u0000-\u001f]+/gu, " ").trim().slice(0, length).trim() : "";
}

function declaredOrganisation(scripts: ReturnType<typeof parse>[]) {
  for (const script of scripts) {
    try {
      const root: unknown = JSON.parse(script.rawText);
      const graph = object(root)?.["@graph"];
      const nodes = Array.isArray(root) ? root : Array.isArray(graph) ? graph : [root];
      for (const node of nodes) {
        const entry = object(node);
        const type = entry?.["@type"];
        const types = Array.isArray(type) ? type : [type];
        if (entry && types.some(value => typeof value === "string"
          && /(?:^|\/)(?:Organisation|Organization|Corporation|LocalBusiness|ProfessionalService)$/u.test(value))) return entry;
      }
    } catch {
      // A malformed declaration can coexist with useful page metadata.
    }
  }
  return null;
}

function readProfile(html: string, url: URL) {
  const page = parse(html, { lowerCaseTagName: true });
  const org = declaredOrganisation(page.querySelectorAll('script[type="application/ld+json"]'));
  const siteName = page.querySelector('meta[property="og:site_name"]')?.getAttribute("content");
  const title = page.querySelector("title")?.text.split(/\s+[|–—-]\s+/u)[0];
  const hostName = url.hostname.replace(/^www\./iu, "").split(".")[0];
  const name = clean(org?.name, maxStudioNameLength) || clean(siteName, maxStudioNameLength)
    || clean(title, maxStudioNameLength) || hostName.replace(/(^|[-_])[a-z]/gu, match => match.toUpperCase()).replace(/[-_]/gu, " ");
  const metadata = ["meta[name=description]", 'meta[property="og:description"]']
    .map(selector => page.querySelector(selector)?.getAttribute("content"));
  const description = [org?.description, ...metadata, page.querySelector("main p")?.text]
    .map(value => clean(value, 600)).find(value => value.length >= 24) ?? "";

  const logo = org?.logo;
  const declared = typeof logo === "string" ? logo : object(logo)?.contentUrl ?? object(logo)?.url;
  const itemLogo = page.querySelector("[itemprop=logo]");
  const brandNames = [name, hostName].map(value => value.toLowerCase().replace(/[^a-z\d]/gu, ""))
    .filter(value => value.length >= 3);
  const matchingImages = page.querySelectorAll("img[alt]").filter(image => {
    const alt = image.getAttribute("alt")?.toLowerCase() ?? "";
    const label = alt.replace(/[^a-z\d]/gu, "");
    return /\blogo\b/u.test(alt) && brandNames.some(brand => label.includes(brand));
  }).map(image => image.getAttribute("src"));
  const logoPaths = [declared, itemLogo?.getAttribute("src") ?? itemLogo?.getAttribute("content")
    ?? itemLogo?.getAttribute("href"), ...matchingImages];
  return { name, description, logoPaths: [...new Set(logoPaths.filter((value): value is string => Boolean(value) && typeof value === "string"))].slice(0, 3) };
}

async function readStudioPage(url: URL, deadline: AbortSignal) {
  const readPage = (candidate: URL, signal: AbortSignal) => readPublicWebsite(candidate, signal, 768 * 1024,
    type => pageTypes.includes(type), pageTypes.join(","));
  if (url.hostname.startsWith("www.")) return readPage(url, deadline);

  try {
    return await readPage(url, AbortSignal.any([deadline, AbortSignal.timeout(primaryPageTimeoutMs)]));
  } catch {
    deadline.throwIfAborted();
    const alternate = new URL(url);
    alternate.hostname = `www.${url.hostname}`;
    return readPage(alternate, deadline);
  }
}

export async function importStudioWebsite(website: string): Promise<StudioWebsiteSuggestion | null> {
  const deadline = AbortSignal.timeout(websiteImportTimeoutMs);
  try {
    const page = await readStudioPage(new URL(website), deadline);
    if (page.url.href.length > 2048) return null;
    const { name, description, logoPaths } = readProfile(page.body.toString("utf8"), page.url);
    for (const path of logoPaths) {
      try {
        const image = await readPublicWebsite(new URL(path, page.url), deadline, 512 * 1024,
          type => logoTypes.includes(type), "image/png,image/jpeg,image/gif,image/webp,image/svg+xml");
        const logo = await sharp(image.body, { limitInputPixels: 8_000_000 })
          .timeout({ seconds: 2 }).resize(512, 512, { fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
        if (logo.length <= studioLogoMaxBytes) {
          return { name, description, sourceUrl: page.url.href, logo: `data:image/webp;base64,${logo.toString("base64")}` };
        }
      } catch {
        if (deadline.aborted) break;
      }
    }
    return { name, description, sourceUrl: page.url.href, logo: null };
  } catch {
    return null;
  }
}
