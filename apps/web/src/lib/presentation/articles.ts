import type { Category, Tag } from "../content/taxonomy-values";
import type { SiteLocale } from "./locale";

import { withBasePath } from "../utils";

export interface ArticleVisualModel {
  kind: "flow" | "type" | "geometry" | "image";
  label: string;
  keyword: string;
  src?: string;
  alt?: string;
}
export interface ArticleStory {
  id: string;
  title: string;
  description: string;
  url: string;
  publishedAt?: Date | undefined;
  readingMinutes: number;
  category: Category;
  tags: readonly Tag[];
  visual: ArticleVisualModel;
  language: SiteLocale;
}

/** Group an already ordered listing; undated articles stay last under `null`. */
export function groupByYear<T extends { publishedAt?: Date | undefined }>(
  articles: readonly T[]
) {
  const year = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    timeZone: "Asia/Seoul",
  });
  const groups = new Map<string | null, T[]>();
  for (const article of articles) {
    const key = article.publishedAt ? year.format(article.publishedAt) : null;
    groups.set(key, [...(groups.get(key) ?? []), article]);
  }
  return [...groups].map(([year, articles]) => ({ year, articles }));
}

/** Neighbors within one category of a newest-first listing. */
export function adjacentArticles<T extends { id: string; category: Category }>(
  articles: readonly T[],
  id: string
): { older: T | undefined; newer: T | undefined } {
  const category = articles.find((article) => article.id === id)?.category;
  const siblings = articles.filter((article) => article.category === category);
  const index = siblings.findIndex((article) => article.id === id);
  return { older: siblings[index + 1], newer: siblings[index - 1] };
}
/** Ordered per-Article tags: canonical, most-used first, at most three. */
export function presentationTags(tags: readonly string[], index: TagIndex) {
  return sortedTags(tags, index).slice(0, MAX_TAGS_PER_ARTICLE);
}
/** Stable per-Article category; new IDs fall back to their canonical tags. */
const articleCategories: Readonly<Record<string, CategoryId>> = {
  "tech/java/map": "java",
  "tech/java/pattern": "java",
  "tech/java/parameterized-test": "java",
  "tech/log/woowa-precourse-parameterized-test": "java",
  "tech/log/woowa-precourse-utility": "java",
  "tech/log/publishing-platform-1": "notes",
  "tech/log/woowa-precourse-init-project": "notes",
  "tech/log/tdd-dev-flow": "notes",
  "tech/troubleshoot/intellij-spring-container": "troubleshoot",
  "tech/troubleshoot/vscode-invalid-wsl-distribution": "troubleshoot",
  "tech/troubleshoot/vscode-junit-test-discovery": "troubleshoot",
  "tech/log/share-mobile-date-without-tethering": "troubleshoot",
};
export function articleCategory(article: {
  id: string;
  tags: readonly string[];
}): CategoryId {
  const configured = articleCategories[article.id];
  if (configured) return configured;
  const tags = new Set(canonicalTags(article.tags));
  if (tags.has("TROUBLESHOOT")) return "troubleshoot";
  if (tags.has("WOOWA-PRECOURSE") || tags.has("PUBLISHING")) return "notes";
  if (tags.has("JAVA") || tags.has("JUNIT")) return "java";
  return "notes";
}
export function categoryLabel(
  category: CategoryId,
  locale: "ko" | "en" = "ko"
) {
  const definition = CATEGORIES.find((item) => item.id === category);
  return locale === "en"
    ? (definition?.labelEn ?? category)
    : (definition?.label ?? category);
}
// Reversible Site-owned cover choices, keyed by stable source identity, never list index.
const choices: Record<string, "flow" | "type" | "geometry"> = {
  "tech/log/publishing-platform-1": "flow",
  "tech/java/map": "flow",
  "tech/troubleshoot/intellij-spring-container": "type",
  "tech/log/share-mobile-date-without-tethering": "geometry",
  "tech/log/woowa-precourse-init-project": "geometry",
  "tech/log/woowa-precourse-utility": "type",
  "tech/log/woowa-precourse-parameterized-test": "flow",
  "tech/java/parameterized-test": "type",
  "tech/java/pattern": "type",
  "tech/log/tdd-dev-flow": "flow",
  "tech/troubleshoot/vscode-invalid-wsl-distribution": "geometry",
  "tech/troubleshoot/vscode-junit-test-discovery": "type",
};
export function articleVisual(
  article: { id: string; title: string; tags: readonly string[] },
  cover?: string,
  basePath = import.meta.env.BASE_URL
): ArticleVisualModel {
  const keyword = article.tags[0] ?? "FIELD NOTES";
  if (cover)
    return {
      kind: "image",
      src: cover,
      alt: "",
      label: article.title,
      keyword,
    };
  return {
    kind: choices[article.id] ?? "type",
    ...(choices[article.id]
      ? {
          src: withBasePath(
            `/images/article-covers/${article.id.replaceAll("/", "-")}.svg`,
            basePath
          ),
        }
      : {}),
    label: article.title.replaceAll("`", ""),
    keyword,
  };
}
