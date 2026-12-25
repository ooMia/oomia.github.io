import type { Tag } from "@/lib/content/taxonomy-values";
import type { SiteLocale } from "@/lib/presentation/locale";

import "./article-tags.css";

/** The schema limits an Article to three tags, so every badge always fits. */
export function ArticleTags({
  tags,
  category,
  homeUrl,
  locale = "ko",
}: {
  tags: readonly Tag[];
  homeUrl: string;
  locale?: SiteLocale;
}) {
  return (
    <ul className="article-tags" aria-label={locale === "en" ? "Tags" : "태그"}>
      {tags.map((tag) => (
        <li key={tag}>
          <a
            href={`${homeUrl}?tags=${tag}#recent-articles`}
            aria-label={
              locale === "en"
                ? `Browse articles tagged ${tag}`
                : `${tag} 태그 글 모아보기`
            }
          >
            #{tag}
          </a>
        </li>
      ))}
    </ul>
  );
}
