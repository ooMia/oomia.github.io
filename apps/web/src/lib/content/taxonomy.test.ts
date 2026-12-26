import { describe, expect, test } from "vite-plus/test";

import { categorySchema, tagsSchema } from "./taxonomy";
import { CATEGORIES, CATEGORY_SLUGS } from "./taxonomy-values";

describe("Article taxonomy", () => {
  test("normalizes authored tag case before validating the closed set", () => {
    expect(tagsSchema.parse(["java", " JUnit "])).toEqual(["JAVA", "JUNIT"]);
    expect(tagsSchema.parse(["agent"])).toEqual(["AGENT"]);
    expect(tagsSchema.safeParse(["kotlin"]).success).toBe(false);
  });

  test("requires one to three unique tags", () => {
    expect(tagsSchema.safeParse([]).success).toBe(false);
    expect(tagsSchema.safeParse(["java", "tdd", "wsl"]).success).toBe(true);
    expect(tagsSchema.safeParse(["java", "tdd", "wsl", "regex"]).success).toBe(
      false
    );
    expect(tagsSchema.safeParse(["java", "JAVA"]).success).toBe(false);
  });

  test("accepts only the three categories, each with a distinct slug", () => {
    expect(categorySchema.safeParse("Java & Engineering").success).toBe(true);
    expect(categorySchema.safeParse("java & engineering").success).toBe(false);
    expect(new Set(Object.values(CATEGORY_SLUGS)).size).toBe(CATEGORIES.length);
  });
});
