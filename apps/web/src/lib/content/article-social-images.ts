import { createHash } from "node:crypto";

import type { ArticleMetadata } from "./article-metadata";
import type { ArticlePreview } from "./article-previews";
import type { ArticleSocialImage } from "./article-social";

import { renderShareImage, SHARE_IMAGE_SIZE } from "../og/render";
import { seasonForDate } from "../presentation/season";
import { previewForArticle, readArticlePreviews } from "./article-previews";
import { plainText } from "./plain-text";

interface SocialImageAsset {
  sha256: string;
  bytes: Uint8Array;
  image: ArticleSocialImage;
}

function imageAsset(bytes: Uint8Array): SocialImageAsset {
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    sha256,
    bytes,
    image: {
      path: `/social-previews/${sha256}.png`,
      ...SHARE_IMAGE_SIZE,
      mediaType: "image/png",
    },
  };
}

const koreanDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  dateStyle: "short",
});

/** Site draws the title when Docs supplies no validated preview of its own. */
export async function readArticleSocialImages(
  articles: readonly {
    metadata: ArticleMetadata;
    entry: { filePath?: string };
  }[],
  previews: readonly ArticlePreview[] = readArticlePreviews()
) {
  const images = new Map<string, SocialImageAsset>();
  for (const { metadata, entry } of articles) {
    const preview = previewForArticle(entry.filePath, previews);
    // The publication date keeps the image, and so its cached address, stable.
    const [year, month, day] = metadata.publishedAt
      ? koreanDate.format(metadata.publishedAt).split("-").map(Number)
      : [];
    images.set(
      metadata.id,
      imageAsset(
        preview?.bytes ??
          (await renderShareImage({
            title: plainText(metadata.title),
            eyebrow: metadata.category,
            footer: year ? `${year}. ${month}. ${day}.` : "",
            season: year
              ? seasonForDate(new Date(year, month! - 1, day))
              : "winter",
          }))
      )
    );
  }
  return images;
}
