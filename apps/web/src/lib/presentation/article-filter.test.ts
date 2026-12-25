import { describe, expect, it } from "vite-plus/test";

import {
  EMPTY_FILTER,
  type FilterableArticle,
  filterSearch,
  matchesFilter,
  parseFilter,
  relaxations,
  toggleTag,
} from "./article-filter";

const parse = (query: string) => parseFilter(new URLSearchParams(query));
const articles: FilterableArticle[] = [
  { category: "Java & Engineering", tags: ["JAVA", "REGEX"] },
  { category: "Java & Engineering", tags: ["JAVA", "JUNIT"] },
  { category: "Systems & Infra", tags: ["WSL", "TROUBLESHOOT"] },
];

describe("article filter", () => {
  it("round-trips a readable query and keeps unrelated parameters", () => {
    const filter = parse("utm=x&category=java-engineering&tags=junit,JAVA");
    expect(filter).toEqual({
      category: "Java & Engineering",
      tags: ["JAVA", "JUNIT"],
    });
    const search = filterSearch(new URLSearchParams("utm=x&tag=old"), filter);
    expect(search).toBe("?utm=x&category=java-engineering&tags=JAVA,JUNIT");
    expect(parse(search)).toEqual(filter);
    expect(filterSearch(new URLSearchParams(search), EMPTY_FILTER)).toBe(
      "?utm=x"
    );
  });

  it("ignores unknown values and accepts previously shared tag links", () => {
    expect(parse("category=nope&tags=KOTLIN,")).toEqual(EMPTY_FILTER);
    expect(parse("tag=%20java%20").tags).toEqual(["JAVA"]);
  });

  it("combines one category and every selected tag with AND", () => {
    const count = (query: string) =>
      articles.filter((article) => matchesFilter(article, parse(query))).length;
    expect(count("")).toBe(3);
    expect(count("tags=JAVA")).toBe(2);
    expect(count("tags=JAVA,JUNIT")).toBe(1);
    expect(count("category=systems-infra&tags=JAVA")).toBe(0);
  });

  it("toggles tags and suggests only conditions that restore results", () => {
    expect(toggleTag(toggleTag(EMPTY_FILTER, "JAVA"), "JAVA")).toEqual(
      EMPTY_FILTER
    );
    expect(
      relaxations(articles, parse("category=systems-infra&tags=JAVA")).map(
        ({ label, count }) => [label, count]
      )
    ).toEqual([
      ["Systems & Infra", 2],
      ["#JAVA", 1],
    ]);
    expect(relaxations(articles, parse("tags=JAVA,WSL,TDD"))).toEqual([]);
  });
});
