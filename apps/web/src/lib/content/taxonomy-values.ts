// Dependency-free on purpose: the browser filter and the Node migration script
// both read these values, so there is one definition of the taxonomy.
export const CATEGORIES = [
  "Systems & Infra",
  "Java & Engineering",
  "Dev Log & Workflow",
] as const;

export const TAGS = [
  "JAVA",
  "JUNIT",
  "TDD",
  "REGEX",
  "TROUBLESHOOT",
  "INTELLIJ",
  "ASTRO",
  "CONTAINER",
  "WSL",
  "PRECOURSE",
  "AUTOMATION",
  "AGENT",
] as const;

export type Category = (typeof CATEGORIES)[number];
export type Tag = (typeof TAGS)[number];

/** Stable, readable `?category=` values. */
export const CATEGORY_SLUGS: Readonly<Record<Category, string>> = {
  "Systems & Infra": "systems-infra",
  "Java & Engineering": "java-engineering",
  "Dev Log & Workflow": "dev-log-workflow",
};

export function normalizeTag(tag: string) {
  return tag.normalize("NFKC").trim().toUpperCase();
}
