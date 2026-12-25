import type { Plugin } from "vite-plus";

import gowunUnicode from "@fontsource/gowun-batang/unicode.json";

const moduleId = "virtual:article-fonts.css";

/**
 * Fontsource's own faces for the Korean Article font, listed subset by subset
 * instead of weight by weight. Both weights repeat the same long Unicode
 * ranges, and gzip only removes a repeat that is close by, so this order makes
 * the render-blocking Article stylesheet smaller without dropping a glyph.
 * Only woff2 is referenced: every browser that reads this CSS supports it.
 */
export function articleFontFaces() {
  return Object.entries(gowunUnicode)
    .flatMap(([subset, range]) =>
      [400, 700].map(
        (weight) => `@font-face {
  font-family: "Gowun Batang";
  font-style: normal;
  font-display: swap;
  font-weight: ${weight};
  src: url("@fontsource/gowun-batang/files/gowun-batang-${subset.replace(/[[\]]/g, "")}-${weight}-normal.woff2") format("woff2");
  unicode-range: ${range};
}`
      )
    )
    .join("\n");
}

/** Serves the faces as ordinary route CSS, so they stay external and cacheable. */
export function articleFonts(): Plugin {
  return {
    name: "site-article-fonts",
    resolveId: (id) => (id === moduleId ? `\0${moduleId}` : undefined),
    load: (id) => (id === `\0${moduleId}` ? articleFontFaces() : undefined),
  };
}
