import type { APIRoute } from "astro";

import { publicSiteUrl } from "@/lib/content/article-social";
import { readReportHtml } from "@/lib/reports/resolved-reports";

// The Canvas export is resolved at build time from ooMia/canvas-core-mcp
// archive/index.json by .github/scripts/resolve-reports.mjs (see
// apps/web/src/config/reports.json). The reader verifies the recorded SHA-256
// and byte count; a local or pull-request build without an artifact renders the
// honest stub instead. The export is a separate, noindex document, so adjust
// only navigation for nonproduction bases; its CSP-protected script and style
// stay byte-exact.
export const GET: APIRoute = ({ site }) => {
  const base = import.meta.env.BASE_URL;
  const { html: edition } = readReportHtml("2026");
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
