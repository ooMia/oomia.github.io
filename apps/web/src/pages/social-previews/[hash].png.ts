import type { APIRoute } from "astro";

import { readArticlePreviews } from "@/lib/content/article-previews";
import { readArticleSocialImages } from "@/lib/content/article-social-images";
import { getArticleRecords } from "@/lib/content/articles";
import { renderPageShareImage, sharePages } from "@/lib/og/pages";

export async function getStaticPaths() {
  const previews = readArticlePreviews();
  const images = await readArticleSocialImages(
    await getArticleRecords(),
    previews
  );
  const pages = await Promise.all(
    sharePages.map(async (page) => ({
      sha256: page as string,
      bytes: await renderPageShareImage(page),
    }))
  );
  return [
    ...pages,
    ...new Map(
      [...previews, ...images.values()].map((image) => [image.sha256, image])
    ).values(),
  ].map((preview) => ({
    params: { hash: preview.sha256 },
    props: { bytes: preview.bytes },
  }));
}
export const GET: APIRoute = ({ props }) =>
  new Response(props["bytes"], { headers: { "Content-Type": "image/png" } });
