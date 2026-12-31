import type { APIRoute } from "astro";

import { getCollection } from "astro:content";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

import { contentTypeOf, timelineFiles } from "@/lib/timeline/timeline";

const pdfjs = dirname(
  createRequire(import.meta.url).resolve("pdfjs-dist/package.json")
);
/** The PDF.js files a browser may ask for; readers fetch them only when a PDF comes near. */
function pdfjsFiles() {
  const folder = (name: string, pattern: RegExp) =>
    readdirSync(join(pdfjs, name))
      .filter((file) => pattern.test(file))
      .map((file) => [`${name}/${file}`, join(pdfjs, name, file)]);
  return [
    ["pdf.min.mjs", join(pdfjs, "build/pdf.min.mjs")],
    ["pdf.worker.min.mjs", join(pdfjs, "build/pdf.worker.min.mjs")],
    ["LICENSE.txt", join(pdfjs, "LICENSE")],
    ...folder("cmaps", /\.bcmap$|^LICENSE/),
    ...folder("standard_fonts", /\.(?:pfb|ttf)$|^LICENSE/),
    ...folder("wasm", /^(?:jbig2|openjpeg|qcms|LICENSE)/),
  ] as [string, string][];
}

export async function getStaticPaths() {
  const docs = resolve("data/articles/content/timeline");
  return [
    ...timelineFiles(await getCollection("timeline")).map((path) => [
      path,
      join(docs, path),
    ]),
    ...pdfjsFiles().map(([path, source]) => [`pdfjs/${path}`, source]),
  ].map(([file, source]) => ({ params: { file }, props: { source } }));
}
export const GET: APIRoute = ({ params, props }) =>
  new Response(readFileSync(props["source"]), {
    headers: { "Content-Type": contentTypeOf(params["file"]!) },
  });
