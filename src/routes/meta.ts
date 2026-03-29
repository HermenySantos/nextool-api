import { Hono } from "hono";
import { ok, fail } from "../utils/response";
import { requireUrl } from "../utils/validation";

const meta = new Hono();

meta.get("/extract", async (c) => {
  const url = requireUrl(c.req.query("url"), "url");

  try {
    const resp = await fetch(url, {
      headers: {
        "User-Agent": "NexToolBot/1.0 (+https://nextool.dev)",
        Accept: "text/html",
      },
      redirect: "follow",
    });

    if (!resp.ok) {
      return fail(c, "FETCH_ERROR", `Failed to fetch URL: HTTP ${resp.status}`, 422);
    }

    const contentType = resp.headers.get("content-type") || "";
    if (!contentType.includes("text/html") && !contentType.includes("text/xhtml")) {
      return fail(c, "NOT_HTML", "URL does not return HTML content", 422);
    }

    const html = await resp.text();
    const result = extractMeta(html, url);

    return ok(c, result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return fail(c, "FETCH_ERROR", `Could not fetch URL: ${msg}`, 422);
  }
});

meta.get("/", (c) =>
  ok(c, {
    description: "Website Meta Scraper",
    endpoints: ["GET /meta/extract?url=<url>"],
    returns: "title, description, Open Graph tags, Twitter cards, favicon, canonical URL",
  }),
);

interface MetaResult {
  url: string;
  title: string | null;
  description: string | null;
  canonical: string | null;
  favicon: string | null;
  og: Record<string, string>;
  twitter: Record<string, string>;
  meta: Record<string, string>;
}

function extractMeta(html: string, baseUrl: string): MetaResult {
  const result: MetaResult = {
    url: baseUrl,
    title: null,
    description: null,
    canonical: null,
    favicon: null,
    og: {},
    twitter: {},
    meta: {},
  };

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) result.title = decodeEntities(titleMatch[1]!.trim());

  const metaRegex = /<meta\s+([^>]*?)\/?>/gi;
  let match: RegExpExecArray | null;

  while ((match = metaRegex.exec(html)) !== null) {
    const attrs = parseAttributes(match[1]!);
    const name = attrs.name || attrs.property || "";
    const content = attrs.content || "";

    if (!content) continue;

    if (name.startsWith("og:")) {
      result.og[name.slice(3)] = content;
    } else if (name.startsWith("twitter:")) {
      result.twitter[name.slice(8)] = content;
    } else if (name === "description") {
      result.description = content;
    } else if (name) {
      result.meta[name] = content;
    }
  }

  if (!result.title && result.og["title"]) result.title = result.og["title"];
  if (!result.description && result.og["description"])
    result.description = result.og["description"];

  const canonMatch = html.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i);
  if (canonMatch) result.canonical = canonMatch[1]!;

  const faviconMatch = html.match(
    /<link[^>]*rel=["'](?:shortcut )?icon["'][^>]*href=["']([^"']+)["']/i,
  );
  if (faviconMatch) {
    result.favicon = resolveUrl(faviconMatch[1]!, baseUrl);
  } else {
    result.favicon = new URL("/favicon.ico", baseUrl).href;
  }

  return result;
}

function parseAttributes(str: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /(\w[\w-]*)=["']([^"']*?)["']/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(str)) !== null) {
    attrs[m[1]!.toLowerCase()] = decodeEntities(m[2]!);
  }
  return attrs;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex as string, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec) =>
      String.fromCharCode(parseInt(dec as string, 10)),
    );
}

function resolveUrl(href: string, base: string): string {
  try {
    return new URL(href, base).href;
  } catch {
    return href;
  }
}

export default meta;
