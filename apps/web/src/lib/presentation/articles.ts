import { withBasePath } from "../utils";
export interface ArticleVisualModel {
  kind: "flow" | "type" | "geometry" | "image";
  label: string;
  keyword: string;
  src?: string;
  alt?: string;
}
export type CategoryId = "java" | "notes" | "troubleshoot";
export interface CategoryDefinition {
  id: CategoryId;
  label: string;
  labelEn: string;
}
/** Three editorial categories; every Article belongs to exactly one. */
export const CATEGORIES: readonly CategoryDefinition[] = [
  { id: "java", label: "Java · 테스트", labelEn: "Java & Testing" },
  { id: "notes", label: "개발 기록", labelEn: "Dev logs" },
  { id: "troubleshoot", label: "트러블슈팅", labelEn: "Troubleshooting" },
];
export interface HomeStory {
  id: string;
  title: string;
  description: string;
  url: string;
  publishedAt?: string;
  readingMinutes: number;
  tags: string[];
  category: CategoryId;
  visual: ArticleVisualModel;
  language?: "ko" | "en";
}
export interface TagIndex {
  order: string[];
  counts: Record<string, number>;
}
export function normalizeTag(tag: string) {
  return tag.normalize("NFKC").trim().toUpperCase();
}
/**
 * Reversible Site-owned presentation consolidation of authored tags. Authored
 * tags and social metadata stay untouched; `null` hides meta-only tags. Unknown
 * tags remain themselves so a new Docs Article needs no Site change.
 */
const tagAliases: Readonly<Record<string, string | null>> = {
  UTIL: "JAVA",
  MAP: "JAVA",
  SORTEDMAP: "JAVA",
  SEQUENCEMAP: "JAVA",
  REGEX: "JAVA",
  CLASS: "JAVA",
  DOTALL: "JAVA",
  ANNOTATION: "JUNIT",
  TEST: "JUNIT",
  ENCODING: "JUNIT",
  GRADLE: "JUNIT",
  PODMAN: "DOCKER",
  WINDOWS: "TROUBLESHOOT",
  SHELL: "TROUBLESHOOT",
  WSL: "TROUBLESHOOT",
  SHORTCUT: null,
  LOG: null,
  DOCUMENTATION: null,
  "PUBLISHING-PLATFORM": "PUBLISHING",
  OBSIDIAN: "PUBLISHING",
  AUTOMATION: "PUBLISHING",
  MDX: "ASTRO",
  MOBILE: "NETWORK",
  APN: "NETWORK",
  TETHERING: "NETWORK",
  SSTP: "NETWORK",
};
export const MAX_TAGS_PER_ARTICLE = 3;
/** Authored tag → canonical presentation tag, or null when it is meta-only. */
export function canonicalTag(tag: string): string | null {
  const normalized = normalizeTag(tag);
  if (!normalized) return null;
  const alias = tagAliases[normalized];
  return alias === undefined ? normalized : alias;
}
function canonicalTags(tags: readonly string[]) {
  return [
    ...new Set(
      tags.map(canonicalTag).filter((tag): tag is string => Boolean(tag))
    ),
  ];
}
export function buildTagIndex(
  articles: readonly { id: string; tags: readonly string[] }[]
): TagIndex {
  const membership = new Map<string, Set<string>>();
  for (const article of articles) {
    for (const tag of canonicalTags(article.tags)) {
      const ids = membership.get(tag) ?? new Set<string>();
      ids.add(article.id);
      membership.set(tag, ids);
    }
  }
  const counts = Object.fromEntries(
    [...membership].map(([tag, ids]) => [tag, ids.size])
  );
  return {
    counts,
    order: Object.keys(counts).sort(
      (a, b) => counts[b]! - counts[a]! || a.localeCompare(b, "en")
    ),
  };
}
export function sortedTags(tags: readonly string[], index: TagIndex) {
  return canonicalTags(tags).sort(
    (a, b) =>
      (index.counts[b] ?? 0) - (index.counts[a] ?? 0) ||
      a.localeCompare(b, "en")
  );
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
  const keyword = article.tags.map(normalizeTag).find(Boolean) ?? "FIELD NOTES";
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
