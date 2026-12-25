import { describe, expect, it } from "vite-plus/test";

import type { Category } from "../content/taxonomy-values";

import { adjacentArticles, articleVisual, groupByYear } from "./articles";

describe("article presentation", () => {
  it("keeps visual choices stable when listing order changes", () => {
    expect(
      articleVisual({ id: "tech/java/map", title: "SortedMap", tags: ["JAVA"] })
        .kind
    ).toBe("flow");
    expect(
      articleVisual({ id: "new/article", title: "A `note`", tags: [] }).label
    ).toBe("A note");
  });

  it("groups by Seoul calendar year without reordering", () => {
    const article = (id: string, date?: string) => ({
      id,
      publishedAt: date ? new Date(date) : undefined,
    });
    expect(
      groupByYear([
        article("a", "2025-12-31T15:00:00Z"),
        article("b", "2025-12-31T14:59:59Z"),
        article("c", "2025-01-01T00:00:00Z"),
        article("d"),
      ]).map(({ year, articles }) => [year, articles.map(({ id }) => id)])
    ).toEqual([
      ["2026", ["a"]],
      ["2025", ["b", "c"]],
      [null, ["d"]],
    ]);
  });

  it("finds neighbors only within the same category", () => {
    const article = (id: string, category: Category) => ({ id, category });
    const listing = [
      article("new", "Java & Engineering"),
      article("infra", "Systems & Infra"),
      article("middle", "Java & Engineering"),
      article("old", "Java & Engineering"),
    ];
    const ids = (id: string) => {
      const { older, newer } = adjacentArticles(listing, id);
      return [older?.id, newer?.id];
    };
    expect(ids("new")).toEqual(["middle", undefined]);
    expect(ids("middle")).toEqual(["old", "new"]);
    expect(ids("old")).toEqual([undefined, "middle"]);
    expect(ids("infra")).toEqual([undefined, undefined]);
    expect(ids("missing")).toEqual([undefined, undefined]);
  });
});
