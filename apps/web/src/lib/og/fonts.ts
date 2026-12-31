import type { Font } from "satori";

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const root = dirname(
  createRequire(import.meta.url).resolve(
    "@fontsource/noto-sans-kr/package.json"
  )
);
const parseRanges = (value: string) =>
  value.split(",").map((range) => {
    const [from, to] = range.slice(2).split("-");
    return [Number.parseInt(from!, 16), Number.parseInt(to ?? from!, 16)];
  }) as [number, number][];

/** Latin first, so shared punctuation uses one design. */
const subsets = Object.entries(
  JSON.parse(readFileSync(join(root, "unicode.json"), "utf8")) as Record<
    string,
    string
  >
)
  .map(([name, ranges]) => ({
    name: name.replace(/[[\]]/g, ""),
    ranges: parseRanges(ranges),
  }))
  .sort((a, b) => Number(b.name === "latin") - Number(a.name === "latin"));

function subsetOf(character: string) {
  const code = character.codePointAt(0)!;
  return subsets.find(({ ranges }) =>
    ranges.some(([from, to]) => code >= from && code <= to)
  )?.name;
}

/** An emoji in a title must not stop a release or print an empty box. */
export function supportedText(text: string) {
  return Array.from(text).filter(subsetOf).join("").replace(/\s+/g, " ").trim();
}

const fonts = new Map<string, Font>();

/** Only the pinned package files that the text needs, without any network. */
export function fontsFor(text: string): Font[] {
  const names = new Set(Array.from(text).flatMap((x) => subsetOf(x) ?? []));
  return [...names].flatMap((subset) =>
    ([400, 700] as const).map((weight) => {
      const file = `noto-sans-kr-${subset}-${weight}-normal.woff`;
      let font = fonts.get(file);
      if (!font) {
        font = {
          name: `noto-${subset}`,
          data: readFileSync(join(root, "files", file)),
          weight,
          style: "normal",
        };
        fonts.set(file, font);
      }
      return font;
    })
  );
}
