import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vite-plus/test";

import { articleFontFaces } from "./article-fonts";

const require = createRequire(import.meta.url);

/** Comparable descriptors, in cascade order, of the woff2 faces in a stylesheet. */
function faces(css: string) {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body]) => {
    const value = (name: string) =>
      new RegExp(`${name}:\\s*([^;]+);`).exec(body!)?.[1]!.replaceAll('"', "'");
    return {
      family: value("font-family"),
      style: value("font-style"),
      display: value("font-display"),
      weight: value("font-weight"),
      range: value("unicode-range"),
      file: /files\/([\w-]+\.woff2)/.exec(body!)?.[1],
    };
  });
}

describe("Article Korean font faces", () => {
  it("keeps every glyph range, weight and style that Fontsource supplies", () => {
    const actual = faces(articleFontFaces());
    for (const weight of ["400", "700"]) {
      const supplied = faces(
        readFileSync(
          require.resolve(`@fontsource/gowun-batang/${weight}.css`),
          "utf8"
        )
      );
      expect(supplied.length).toBeGreaterThan(0);
      expect(actual.filter((face) => face.weight === weight)).toEqual(supplied);
    }
    expect(new Set(actual.map(({ weight }) => weight)).size).toBe(2);
  });
});
