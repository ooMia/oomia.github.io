import {
  CATEGORIES,
  CATEGORY_SLUGS,
  normalizeTag,
  type Category,
  type Tag,
  TAGS,
} from "../content/taxonomy-values";

export interface ArticleFilter {
  readonly category: Category | null;
  readonly tags: readonly Tag[];
}
export interface FilterableArticle {
  readonly category: Category;
  readonly tags: readonly Tag[];
}

export const EMPTY_FILTER: ArticleFilter = { category: null, tags: [] };

/** Unknown values are ignored so an outdated link still shows articles. */
export function parseFilter(params: URLSearchParams): ArticleFilter {
  const slug = params.get("category");
  // `?tag=` is the previous single-tag link format.
  const requested = [params.get("tags"), params.get("tag")]
    .flatMap((value) => value?.split(",") ?? [])
    .map(normalizeTag);
  return {
    category:
      CATEGORIES.find((category) => CATEGORY_SLUGS[category] === slug) ?? null,
    tags: TAGS.filter((tag) => requested.includes(tag)),
  };
}

/** Return the query string for a filter, keeping unrelated parameters. */
export function filterSearch(current: URLSearchParams, filter: ArticleFilter) {
  const params = new URLSearchParams(current);
  for (const name of ["category", "tags", "tag"]) params.delete(name);
  if (filter.category) params.set("category", CATEGORY_SLUGS[filter.category]);
  if (filter.tags.length) params.set("tags", filter.tags.join(","));
  const search = params.toString().replaceAll("%2C", ",");
  return search ? `?${search}` : "";
}

export function matchesFilter(
  article: FilterableArticle,
  { category, tags }: ArticleFilter
) {
  return (
    (!category || article.category === category) &&
    tags.every((tag) => article.tags.includes(tag))
  );
}

export function toggleTag(filter: ArticleFilter, tag: Tag): ArticleFilter {
  return {
    ...filter,
    tags: filter.tags.includes(tag)
      ? filter.tags.filter((selected) => selected !== tag)
      : [...filter.tags, tag],
  };
}

/** Single conditions whose removal would bring results back. */
export function relaxations(
  articles: readonly FilterableArticle[],
  filter: ArticleFilter
) {
  return [
    ...(filter.category
      ? [{ label: filter.category, filter: { ...filter, category: null } }]
      : []),
    ...filter.tags.map((tag) => ({
      label: `#${tag}`,
      filter: toggleTag(filter, tag),
    })),
  ]
    .map((option) => ({
      ...option,
      count: articles.filter((article) => matchesFilter(article, option.filter))
        .length,
    }))
    .filter(({ count }) => count > 0);
}
