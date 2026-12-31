import { resolve } from "node:path";
import sharp from "sharp";
import { expect, it } from "vite-plus/test";

import { fontsFor, supportedText } from "../og/fonts";
import { mapArticleMetadata } from "./article-metadata";
import { readArticleSocialImages } from "./article-social-images";

const article = (title: string, date?: Date) => ({
  metadata: mapArticleMetadata("tech/java/map", {
    title,
    description: "Map notes",
    author: "oomia",
    category: "Java & Engineering",
    tags: ["JAVA"],
    date,
  }),
  entry: { filePath: resolve("data/articles", "content/articles/map.md") },
});
const imageOf = async (
  input: ReturnType<typeof article>,
  previews: Parameters<typeof readArticleSocialImages>[1] = []
) => (await readArticleSocialImages([input], previews)).get(input.metadata.id)!;

it("prefers validated Docs preview bytes to a drawn title", async () => {
  const preview = {
    sourcePath: "content/articles/map.md",
    sha256: "a".repeat(64),
    bytes: new Uint8Array([1, 2, 3]),
  };
  const selected = await imageOf(article("Map"), [preview]);
  expect(selected.bytes).toBe(preview.bytes);
  expect(selected.image).toMatchObject({ width: 1200, height: 630 });
});

it("draws each title once at the size that previews declare", async () => {
  const date = new Date("2025-12-29T00:00:00+09:00");
  const image = await imageOf(article("class `Pattern` 훑어보기", date));
  expect(await sharp(image.bytes).metadata()).toMatchObject({
    format: "png",
    width: image.image.width,
    height: image.image.height,
  });
  const plain = await imageOf(article("class Pattern 훑어보기", date));
  expect(plain.sha256).toBe(image.sha256);
  const other = await imageOf(article("SortedMap과 동등성", date));
  expect(other.sha256).not.toBe(image.sha256);
});

it("keeps long titles inside the margins", async () => {
  const { bytes } = await imageOf(
    article("서비스마다 다른 문을 하나로 모으면서 배운 것 ".repeat(6))
  );
  const { data, info } = await sharp(bytes)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixel = (x: number, y: number) =>
    data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3);
  for (let y = 0; y < info.height; y++)
    for (const x of [40, info.width - 40])
      expect(pixel(x, y)).toEqual(pixel(0, 0));
});

it("draws undated titles and leaves out characters without a glyph", async () => {
  expect(supportedText("배포 🚀 완료")).toBe("배포 완료");
  expect(fontsFor("가A").map(({ weight }) => weight)).toEqual([
    400, 700, 400, 700,
  ]);
  const image = await imageOf(article("배포 🚀 완료"));
  expect((await sharp(image.bytes).metadata()).format).toBe("png");
});
