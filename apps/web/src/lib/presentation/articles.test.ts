import { describe, expect, it } from "vite-plus/test";

import {
  articleCategory,
  articleVisual,
  buildTagIndex,
  canonicalTag,
  categoryLabel,
  presentationTags,
  sortedTags,
} from "./articles";

describe("article presentation identity", () => {
  it("consolidates authored tags into canonical presentation tags", () => {
    const index = buildTagIndex([
      { id: "a", tags: [" java ", "ＪＡＶＡ", "Map", "util", "Log"] },
      { id: "a", tags: ["JAVA"] },
      { id: "b", tags: ["java", "map", "junit", "annotation"] },
      { id: "c", tags: ["other"] },
    ]);
    expect(index.counts).toEqual({ JAVA: 2, JUNIT: 1, OTHER: 1 });
    expect(index.order).toEqual(["JAVA", "JUNIT", "OTHER"]);
    expect(canonicalTag(" util ")).toBe("JAVA");
    expect(canonicalTag("Log")).toBeNull();
    expect(canonicalTag("unknown-tag")).toBe("UNKNOWN-TAG");
    expect(sortedTags(["other", "map", "ＪＡＶＡ", "JAVA"], index)).toEqual([
      "JAVA",
      "OTHER",
    ]);
  });

  it("caps each Article at three canonical tags in global order", () => {
    const index = buildTagIndex([
      { id: "a", tags: ["java", "junit", "docker", "macos"] },
      { id: "b", tags: ["java", "junit"] },
      { id: "c", tags: ["java"] },
    ]);
    expect(
      presentationTags(["macos", "docker", "junit", "java"], index)
    ).toEqual(["JAVA", "JUNIT", "DOCKER"]);
  });

  it("assigns one of three categories by stable Article identity", () => {
    expect(articleCategory({ id: "tech/java/map", tags: ["java"] })).toBe(
      "java"
    );
    expect(
      articleCategory({
        id: "tech/log/publishing-platform-1",
        tags: ["astro"],
      })
    ).toBe("notes");
    expect(
      articleCategory({
        id: "tech/troubleshoot/vscode-invalid-wsl-distribution",
        tags: ["wsl"],
      })
    ).toBe("troubleshoot");
    expect(articleCategory({ id: "new/article", tags: ["wsl"] })).toBe(
      "troubleshoot"
    );
    expect(categoryLabel("java", "ko")).toBe("Java · 테스트");
    expect(categoryLabel("java", "en")).toBe("Java & Testing");
  });

  it("keeps visual choices stable when listing order changes", () => {
    expect(
      articleVisual({ id: "tech/java/map", title: "SortedMap", tags: ["java"] })
        .kind
    ).toBe("flow");
    expect(
      articleVisual({ id: "new/article", title: "A `note`", tags: [] }).label
    ).toBe("A note");
  });
});
