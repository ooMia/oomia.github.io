import type { ArticleMetadata } from "./article-metadata";

export interface ArticleOrderKey {
  readonly id: string;
  readonly publishedAt?: Date | undefined;
}

export function isArticleVisible(
  draft: boolean | undefined,
  filterDraft: boolean
) {
  return !filterDraft || draft !== true;
}

/** Drafts stay readable at their own URL, but no Site listing leads to them. */
export function isArticleListed(metadata: Pick<ArticleMetadata, "draft">) {
  return !metadata.draft;
}

export function compareArticleOrder(a: ArticleOrderKey, b: ArticleOrderKey) {
  const aDate = a.publishedAt?.getTime();
  const bDate = b.publishedAt?.getTime();

  if (aDate !== undefined && bDate === undefined) return -1;
  if (aDate === undefined && bDate !== undefined) return 1;

  if (aDate !== undefined && bDate !== undefined && aDate !== bDate) {
    return bDate - aDate;
  }

  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

export function compareArticleMetadata(a: ArticleMetadata, b: ArticleMetadata) {
  return compareArticleOrder(a, b);
}
