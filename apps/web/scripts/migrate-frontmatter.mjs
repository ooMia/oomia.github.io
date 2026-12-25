/**
 * Convert Article frontmatter to the closed category/tag taxonomy.
 *
 *   node scripts/migrate-frontmatter.mjs --dry-run
 *   node scripts/migrate-frontmatter.mjs [--root <content/articles directory>]
 *
 * Docs owns the canonical files: run this against a Docs checkout and commit
 * the result there. Only the category/tags lines change. Every file is planned
 * before the first write, so an unmapped tag never leaves a partial migration.
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import {
  CATEGORIES,
  normalizeTag,
  TAGS,
} from "../src/lib/content/taxonomy-values.ts";

const DEFAULT_ROOT = fileURLToPath(
  new URL("../data/articles/content/articles", import.meta.url)
);

/** Legacy identity → taxonomy tag. `null` drops a tag nothing replaces. */
const TAG_MAP = {
  UTIL: "JAVA",
  MAP: "JAVA",
  SORTEDMAP: "JAVA",
  SEQUENCEMAP: "JAVA",
  CLASS: "JAVA",
  DOTALL: "REGEX",
  ENCODING: "REGEX",
  ANNOTATION: "JUNIT",
  TEST: "JUNIT",
  SHORTCUT: "INTELLIJ",
  MDX: "ASTRO",
  DOCKER: "CONTAINER",
  PODMAN: "CONTAINER",
  SHELL: "WSL",
  WINDOWS: "WSL",
  "WOOWA-PRECOURSE": "PRECOURSE",
  "PUBLISHING-PLATFORM": null,
  OBSIDIAN: null,
  DOCUMENTATION: null,
  LOG: null,
  MACOS: null,
  VSCODE: null,
  GRADLE: null,
  MOBILE: null,
  APN: null,
  TETHERING: null,
  SSTP: null,
};

const DIRECTORY_CATEGORY = {
  "tech/java/": "Java & Engineering",
  "tech/troubleshoot/": "Systems & Infra",
  "tech/log/": "Dev Log & Workflow",
};

/** Editorial choices the directory and tag rules cannot infer. */
const OVERRIDES = {
  "tech/log/share-mobile-date-without-tethering": {
    category: "Systems & Infra",
    tags: ["TROUBLESHOOT"],
  },
  "tech/log/woowa-precourse-parameterized-test": {
    category: "Java & Engineering",
  },
  "tech/log/woowa-precourse-utility": { category: "Java & Engineering" },
  "tech/troubleshoot/intellij-spring-container": {
    tags: ["TROUBLESHOOT", "INTELLIJ", "CONTAINER"],
  },
  "tech/troubleshoot/vscode-junit-test-discovery": {
    category: "Java & Engineering",
  },
};

const isTag = (tag) => TAGS.includes(tag);

function unquote(value) {
  const text = value.trim();
  const quoted = /^(["'])(.*)\1$/.exec(text);
  return quoted ? quoted[2] : text;
}

/** Locate a top-level `tags` value in block or single-line flow form. */
function readTags(lines) {
  const start = lines.findIndex((line) => /^tags\s*:/.test(line));
  if (start < 0) return { start, end: start, tags: [] };
  const inline = lines[start].replace(/^tags\s*:/, "").trim();
  if (inline) {
    const flow = /^\[(.*)\]$/.exec(inline);
    if (!flow) throw new Error(`unsupported tags syntax: ${lines[start]}`);
    const tags = flow[1].split(",").map(unquote).filter(Boolean);
    return { start, end: start + 1, tags };
  }
  let end = start + 1;
  const tags = [];
  for (; end < lines.length; end++) {
    const item = /^\s*-\s+(.+)$/.exec(lines[end]);
    if (!item) break;
    tags.push(unquote(item[1]));
  }
  return { start, end, tags };
}

function migrateTags(id, authored) {
  const normalized = [...new Set(authored.map(normalizeTag))];
  if (normalized.length && normalized.length <= 3 && normalized.every(isTag))
    return normalized;
  if (OVERRIDES[id]?.tags) return OVERRIDES[id].tags;
  const unknown = normalized.filter(
    (tag) => !isTag(tag) && !Object.hasOwn(TAG_MAP, tag)
  );
  if (unknown.length) throw new Error(`unmapped tags: ${unknown.join(", ")}`);
  const mapped = [
    ...new Set(
      normalized
        .map((tag) => (isTag(tag) ? tag : TAG_MAP[tag]))
        .filter((tag) => tag !== null)
    ),
  ];
  if (mapped.length < 1 || mapped.length > 3)
    throw new Error(
      `expected 1-3 tags, got ${mapped.length} (${mapped.join(", ")}); add an override`
    );
  return mapped;
}

/** @param {string} id Lowercase Article path without its extension. */
export function migrateFrontmatter(id, source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
  if (!match) throw new Error("missing frontmatter");
  const eol = match[0].includes("\r\n") ? "\r\n" : "\n";
  const lines = match[1].split(/\r?\n/);

  const current = readTags(lines);
  const tags = migrateTags(id, current.tags);
  const tagLines = ["tags:", ...tags.map((tag) => `  - ${tag}`)];
  if (current.start < 0) lines.push(...tagLines);
  else lines.splice(current.start, current.end - current.start, ...tagLines);

  const authored = lines.find((line) => /^category\s*:/.test(line));
  const category = authored
    ? unquote(authored.replace(/^category\s*:/, ""))
    : (OVERRIDES[id]?.category ??
      Object.entries(DIRECTORY_CATEGORY).find(([directory]) =>
        id.startsWith(directory)
      )?.[1]);
  if (!CATEGORIES.includes(category))
    throw new Error(`no valid category (${category ?? "none"})`);
  if (!authored)
    lines.splice(lines.indexOf("tags:"), 0, `category: ${category}`);

  const bodyStart = 3 + (source.startsWith("---\r\n") ? 2 : 1);
  return {
    before: current.tags,
    category,
    tags,
    // Only the bytes between the fences are rebuilt; the body is untouched.
    source:
      source.slice(0, bodyStart) +
      lines.join(eol) +
      source.slice(bodyStart + match[1].length),
  };
}

export async function migrateDirectory(root, { dryRun }) {
  const files = (await readdir(root, { recursive: true }))
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /\.mdx?$/.test(file))
    .sort();
  if (!files.length) throw new Error(`No Articles found under ${root}`);
  const plans = [];
  const failures = [];
  for (const file of files) {
    const source = await readFile(join(root, file), "utf8");
    try {
      const id = file.replace(/\.mdx?$/, "").toLowerCase();
      const result = migrateFrontmatter(id, source);
      plans.push({ file, ...result, changed: result.source !== source });
    } catch (error) {
      failures.push(`${file}: ${error.message}`);
    }
  }
  if (failures.length)
    throw new Error(`Nothing was written.\n  ${failures.join("\n  ")}`);
  if (!dryRun)
    for (const plan of plans)
      if (plan.changed) await writeFile(join(root, plan.file), plan.source);
  return plans;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: false },
      root: { type: "string", default: DEFAULT_ROOT },
    },
  });
  const dryRun = values["dry-run"];
  try {
    const plans = await migrateDirectory(resolve(values.root), { dryRun });
    for (const { file, before, category, tags, changed } of plans) {
      console.log(`${changed ? "~" : "="} ${file}`);
      if (changed)
        console.log(
          `    ${category} | ${before.join(", ") || "(none)"} -> ${tags.join(", ")}`
        );
    }
    const changed = plans.filter((plan) => plan.changed).length;
    console.log(
      `${dryRun ? "Dry run: would update" : "Updated"} ${changed} of ${plans.length} Articles.`
    );
  } catch (error) {
    console.error(`Migration failed: ${error.message}`);
    process.exitCode = 1;
  }
}
