import type { APIRoute } from "astro";

import { createHash } from "node:crypto";

import { publicSiteUrl } from "@/lib/content/article-social";
import edition from "@/reports/2026/christmas-edition.html?raw";

// canvas-core-mcp • christmas-edition@1.0.0/files/index.html, before base projection.
const sha256 =
  "416565c416bcf2809192cbeb88ea34938dd96191cc0155e8c8e49faf0aad96fa";
if (createHash("sha256").update(edition).digest("hex") !== sha256)
  throw new Error("The annual report differs from its reviewed Canvas export");

// The immutable export is a separate, noindex document. Adjust only navigation
// for nonproduction bases; the CSP-protected script and style stay byte-exact.
export const GET: APIRoute = ({ site }) => {
  const base = import.meta.env.BASE_URL;
  const html = edition
    .replaceAll(
      'href="https://oomia.github.io/',
      `href="${publicSiteUrl("/", site!.href, base)}`
    )
    .replace('href="/rss.xml"', `href="${base}rss.xml"`);
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
};
