import { describe, expect, it } from "vite-plus/test";

import { mapArticleMetadata } from "./article-metadata";
import { articleSocial } from "./article-social";

const image = {
  path: `/social-previews/${"b".repeat(64)}.png`,
  width: 1200,
  height: 630,
  mediaType: "image/png",
} as const;

describe("article social projection", () => {
  const article = mapArticleMetadata("tech/log/example", {
    title: "Article",
    description: "</script><script>source</script>",
    author: "oomia",
    category: "Dev Log & Workflow",
    tags: ["ASTRO"],
  });
  it("projects one synopsis with canonical configured URLs and no fabricated optional values", () => {
    const social = articleSocial(
      article,
      "https://example.com",
      "/blog/",
      "a".repeat(40),
      image
    );
    expect(social.url).toBe(
      "https://example.com/blog/articles/tech/log/example/"
    );
    expect(social.description).toBe(article.description);
    expect(social.published).toBeUndefined();
    const json = JSON.parse(social.jsonLd);
    expect(json.description).toBe(article.description);
    expect(json.articleSection).toBe("Dev Log & Workflow");
    expect(json.datePublished).toBeUndefined();
    expect(json.image).toBeUndefined();
    expect(social.jsonLd).not.toContain("</script>");
  });
  it("shows inline Markdown as plain text and keeps the image out of structured data", () => {
    const social = articleSocial(
      { ...article, title: "class `Pattern`", description: "**굵은** 설명" },
      "https://example.com",
      "/",
      "a".repeat(40),
      image
    );
    expect(social.title).toBe("class Pattern");
    expect(social.description).toBe("굵은 설명");
    expect(social.image).toBe(image);
    expect(JSON.parse(social.jsonLd)).toMatchObject({
      headline: "class Pattern",
      description: "굵은 설명",
    });
    expect(JSON.parse(social.jsonLd).image).toBeUndefined();
  });
});
