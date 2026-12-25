import type { CategoryId } from "@/lib/presentation/articles";
import type { SiteLocale } from "@/lib/presentation/locale";

import { categoryLabel } from "@/lib/presentation/articles";

/**
 * One compact row: the Article's category followed by at most three canonical
 * tags. Few enough to stay on a single line without folding or a menu.
 */
export function ArticleTags({
  tags,
  category,
  homeUrl,
  locale = "ko",
}: {
  tags: readonly string[];
  category?: CategoryId | undefined;
  homeUrl: string;
  locale?: SiteLocale;
}) {
  if (!tags.length && !category) return null;
  const tagHref = (tag: string) =>
    `${homeUrl}?tag=${encodeURIComponent(tag)}#recent-articles`;
  const categoryHref = (id: CategoryId) =>
    `${homeUrl}?category=${encodeURIComponent(id)}#recent-articles`;
  const tagName = (tag: string) =>
    locale === "en"
      ? `Browse articles tagged ${tag}`
      : `${tag} 태그 글 모아보기`;
  return (
    <div className="tag-collection">
      <ul className="tags" aria-label={locale === "en" ? "Tags" : "태그"}>
        {category && (
          <li className="tag tag-category">
            <a
              href={categoryHref(category)}
              aria-label={
                locale === "en"
                  ? `Browse the ${categoryLabel(category, locale)} category`
                  : `${categoryLabel(category, locale)} 카테고리 글 모아보기`
              }
            >
              {categoryLabel(category, locale)}
            </a>
          </li>
        )}
        {tags.map((tag) => (
          <li className="tag" key={tag}>
            <a href={tagHref(tag)} aria-label={tagName(tag)}>
              #{tag}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
