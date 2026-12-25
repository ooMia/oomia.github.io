import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import {
  migrateDirectory,
  migrateFrontmatter,
} from "./migrate-frontmatter.mjs";

const article = (tags: string, eol = "\n") =>
  ["---", 'title: "A: b"', tags, "draft: true", "---", "", "tags: body", ""]
    .join("\n")
    .replaceAll("\n", eol);

describe("migrateFrontmatter", () => {
  it("consolidates legacy tags and changes only category and tags", () => {
    const { source } = migrateFrontmatter(
      "tech/java/pattern",
      article("tags:\n  - java\n  - util\n  - DOTALL\n  - IntelliJ")
    );
    expect(source).toBe(
      article(
        "category: Java & Engineering\ntags:\n  - JAVA\n  - REGEX\n  - INTELLIJ"
      )
    );
  });

  it("is idempotent and preserves CRLF files", () => {
    const first = migrateFrontmatter(
      "tech/log/example",
      article("tags: [astro, 'mdx']", "\r\n")
    ).source;
    expect(first).toBe(
      article("category: Dev Log & Workflow\ntags:\n  - ASTRO", "\r\n")
    );
    expect(migrateFrontmatter("tech/log/example", first).source).toBe(first);
  });

  it("reports input it cannot classify instead of guessing", () => {
    const migrate = (id: string, tags: string) => () =>
      migrateFrontmatter(id, article(tags));
    expect(migrate("tech/java/x", "tags: [kotlin]")).toThrow(/KOTLIN/);
    expect(migrate("tech/java/x", "tags: [gradle]")).toThrow(/1-3 tags/);
    expect(migrate("tech/java/x", "tags: [java, tdd, wsl, regex]")).toThrow(
      /1-3 tags/
    );
    expect(migrate("essay/x", "tags: [java]")).toThrow(/category/);
    expect(migrate("tech/java/x", "category: Other\ntags: [java]")).toThrow(
      /category/
    );
  });
});

describe("migrateDirectory", () => {
  let root: string;
  const valid = article("tags: [java, util]");
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "migrate-frontmatter-"));
    mkdirSync(join(root, "tech/java"), { recursive: true });
    writeFileSync(join(root, "tech/java/Map.md"), valid);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const read = () => readFileSync(join(root, "tech/java/Map.md"), "utf8");

  it("writes only outside a dry run", async () => {
    const [plan] = await migrateDirectory(root, { dryRun: true });
    expect(plan).toMatchObject({ changed: true, tags: ["JAVA"] });
    expect(read()).toBe(valid);
    await migrateDirectory(root, { dryRun: false });
    expect(read()).toBe(plan!.source);
  });

  it("writes nothing when any Article fails", async () => {
    writeFileSync(join(root, "tech/java/z.md"), article("tags: [kotlin]"));
    await expect(migrateDirectory(root, { dryRun: false })).rejects.toThrow(
      /z\.md: unmapped tags: KOTLIN/
    );
    expect(read()).toBe(valid);
  });
});
