import { withBasePath } from "../utils";

export interface TimelinePdf {
  src: string;
  title: string;
  /** First page as an image; with it the PDF is downloaded only when opened. */
  cover?: string | undefined;
  pages?: number | undefined;
}
export interface TimelineEntry {
  title: string;
  start: string;
  end?: string | undefined;
  summary: string;
  links?: { label: string; href: string }[] | undefined;
  images?: { src: string; alt: string }[] | undefined;
  pdfs?: TimelinePdf[] | undefined;
}
export interface TimelineRecord {
  /** Folder name under Docs `content/timeline/`. */
  id: string;
  data: TimelineEntry;
}
export interface ImageSize {
  width: number;
  height: number;
}

const contentTypes: Record<string, string> = {
  jpg: "image/jpeg",
  mjs: "text/javascript; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  pdf: "application/pdf",
  png: "image/png",
  ttf: "font/ttf",
  txt: "text/plain; charset=utf-8",
  wasm: "application/wasm",
  webp: "image/webp",
};
export function contentTypeOf(path: string) {
  return (
    contentTypes[path.slice(path.lastIndexOf(".") + 1)] ??
    "application/octet-stream"
  );
}

/** Every image and PDF the entries name, relative to `content/timeline/` and to `/timeline/` alike. */
export function timelineFiles(records: readonly TimelineRecord[]) {
  return records.flatMap(({ id, data }) =>
    [
      ...(data.images ?? []).map(({ src }) => src),
      ...(data.pdfs ?? []).flatMap(({ src, cover }) =>
        cover ? [src, cover] : [src]
      ),
    ].map((file) => `${id}/${file}`)
  );
}

/** The JSON contract that the Canvas `timeline` page reads. */
export async function timelineData(
  records: readonly TimelineRecord[],
  sizeOf: (path: string) => Promise<ImageSize>,
  base: string,
  /** Site paths that no listing may lead to, such as draft Articles. */
  unlisted: ReadonlySet<string> = new Set()
) {
  return {
    schemaVersion: 1,
    base: withBasePath("/timeline/", base),
    entries: await Promise.all(
      records.map(async ({ id, data }) => ({
        ...data,
        id,
        links: (data.links ?? [])
          .filter(({ href }) => !unlisted.has(href))
          .map(({ label, href }) => ({
            label,
            href: href.startsWith("/") ? withBasePath(href, base) : href,
          })),
        images: await Promise.all(
          (data.images ?? []).map(async ({ src, alt }) => ({
            src: `${id}/${src}`,
            alt,
            ...(await sizeOf(`${id}/${src}`)),
          }))
        ),
        pdfs: (data.pdfs ?? []).map(({ src, cover, ...rest }) => ({
          ...rest,
          src: `${id}/${src}`,
          ...(cover ? { cover: `${id}/${cover}` } : {}),
        })),
      }))
    ),
  };
}

const slot =
  /(<script type="application\/json" id="timeline-data">)[^<]*(?=<\/script>)/;

/** Put the Docs entries into the verified Canvas page without touching its code. */
export function embedTimeline(html: string, data: unknown) {
  if (!slot.test(html))
    throw new Error("The timeline page has no timeline-data slot");
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  return html.replace(slot, (_, open: string) => open + json);
}
