import { describe, expect, it } from "vite-plus/test";

import { embedTimeline, timelineData, timelineFiles } from "./timeline";

const records = [
  {
    id: "talk",
    data: {
      title: "발표 </script><b>",
      start: "2026-12",
      summary: "설명",
      links: [
        { label: "글", href: "/articles/a/" },
        { label: "밖", href: "https://example.com/" },
      ],
      images: [{ src: "a.png", alt: "그림" }],
      pdfs: [
        { src: "b.pdf", title: "문서" },
        { src: "c.pdf", title: "표지", cover: "c.webp", pages: 3 },
      ],
    },
  },
];
const page =
  '<script type="application/json" id="timeline-data">{"entries":[]}</script><script>run()</script>';

describe("timeline", () => {
  it("lists the files to publish", () => {
    expect(timelineFiles(records)).toEqual([
      "talk/a.png",
      "talk/b.pdf",
      "talk/c.pdf",
      "talk/c.webp",
    ]);
  });

  it("resolves files, sizes and Site links under the base path", async () => {
    const data = await timelineData(
      records,
      async () => ({ width: 2, height: 1 }),
      "/preview/"
    );
    expect(data.base).toBe("/preview/timeline/");
    expect(data.entries[0]).toMatchObject({
      id: "talk",
      links: [
        { href: "/preview/articles/a/" },
        { href: "https://example.com/" },
      ],
      images: [{ src: "talk/a.png", width: 2, height: 1 }],
      pdfs: [
        { src: "talk/b.pdf", title: "문서" },
        { src: "talk/c.pdf", cover: "talk/c.webp", pages: 3 },
      ],
    });
  });

  it("drops links to pages that no listing may lead to", async () => {
    const data = await timelineData(
      records,
      async () => ({ width: 2, height: 1 }),
      "/preview/",
      new Set(["/articles/a/"])
    );
    expect(data.entries[0]!.links).toEqual([
      { label: "밖", href: "https://example.com/" },
    ]);
  });

  it("embeds text that looks like markup without closing the slot", async () => {
    const data = await timelineData(
      records,
      async () => ({ width: 2, height: 1 }),
      "/"
    );
    const html = embedTimeline(page, data);
    expect(html.match(/<\/script>/g)).toHaveLength(2);
    expect(JSON.parse(/">(.*?)<\/script>/.exec(html)![1]!)).toEqual(data);
    expect(() => embedTimeline("<p></p>", data)).toThrow("timeline-data");
  });
});
