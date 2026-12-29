import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  projectReportLinks,
  readReportHtml,
  readReportState,
} from "./resolved-reports";

const dirs: string[] = [];
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "resolved-reports-web-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("resolved report reader", () => {
  it("falls back to the honest stub when no resolver output exists", () => {
    const dir = tempDir();
    const state = readReportState("2026", dir);
    expect(state).toEqual({ mode: "stub", meta: null, canvasRevision: null });
    const document = readReportHtml("2026", dir);
    expect(document.mode).toBe("stub");
    expect(document.html).toContain("안내용 스텁");
    expect(document.html).toContain('content="noindex"');
    expect(document.html).toContain('href="https://oomia.github.io/rss.xml"');
    expect(document.html).toContain('<a href="/rss.xml">RSS</a>');
  });

  it("reads a verified resolved artifact and its provenance", () => {
    const dir = tempDir();
    const html = "<!doctype html><p>verified report</p>";
    const bytes = Buffer.from(html, "utf8");
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    mkdirSync(join(dir, "2026"), { recursive: true });
    writeFileSync(join(dir, "2026", "index.html"), bytes);
    writeFileSync(
      join(dir, "resolved.json"),
      JSON.stringify({
        schemaVersion: 1,
        canvas_revision: "a".repeat(40),
        resolved_reports: [
          {
            slug: "2026",
            archiveId: "christmas-edition",
            version: "1.0.1",
            sha256,
            byteSize: bytes.byteLength,
            mode: "resolved",
          },
        ],
      })
    );
    const document = readReportHtml("2026", dir);
    expect(document.mode).toBe("resolved");
    expect(document.html).toBe(html);
    expect(document.canvasRevision).toBe("a".repeat(40));
    expect(document.meta?.version).toBe("1.0.1");
  });

  it("fails closed when resolved bytes differ from their recorded digest", () => {
    const dir = tempDir();
    mkdirSync(join(dir, "2026"), { recursive: true });
    writeFileSync(join(dir, "2026", "index.html"), "tampered");
    writeFileSync(
      join(dir, "resolved.json"),
      JSON.stringify({
        schemaVersion: 1,
        canvas_revision: "a".repeat(40),
        resolved_reports: [
          {
            slug: "2026",
            version: "1.0.1",
            sha256: "b".repeat(64),
            byteSize: 8,
            mode: "resolved",
          },
        ],
      })
    );
    expect(() => readReportHtml("2026", dir)).toThrow(/does not match sha256/);
  });

  it("uses the written stub fixture when the resolver recorded stub mode", () => {
    const dir = tempDir();
    mkdirSync(join(dir, "2026"), { recursive: true });
    writeFileSync(
      join(dir, "2026", "index.html"),
      "<!doctype html><main data-report-stub>written stub</main>"
    );
    writeFileSync(
      join(dir, "resolved.json"),
      JSON.stringify({
        schemaVersion: 1,
        canvas_revision: null,
        resolved_reports: [
          { slug: "2026", mode: "stub", reason: "missing-token" },
        ],
      })
    );
    const document = readReportHtml("2026", dir);
    expect(document.mode).toBe("stub");
    expect(document.html).toContain("written stub");
  });

  it("refuses to publish a stub inside the production Publish Site workflow", () => {
    const dir = tempDir();
    expect(() =>
      readReportState("2026", dir, {
        GITHUB_ACTIONS: "true",
        GITHUB_WORKFLOW: "Publish Site",
      })
    ).toThrow(/requires a resolved report/);
    expect(
      readReportState("2026", dir, {
        GITHUB_ACTIONS: "true",
        GITHUB_WORKFLOW: "Site CI",
      }).mode
    ).toBe("stub");
  });

  it("rejects slugs that could escape the data directory", () => {
    expect(() => readReportState("../escape", tempDir())).toThrow(
      /Invalid report slug/
    );
  });
});

describe("report link projection", () => {
  const html =
    '<a href="https://oomia.github.io/articles/a/">글</a><a href="/rss.xml">RSS</a><a href="https://github.com/ooMia">GitHub</a>';

  it("keeps the verified bytes on the public origin", () => {
    expect(projectReportLinks(html, "https://oomia.github.io/", "/")).toBe(
      html
    );
  });

  it("moves only Site links under another deployment base", () => {
    expect(
      projectReportLinks(html, "http://localhost:4321/preview/", "/preview/")
    ).toBe(
      '<a href="http://localhost:4321/preview/articles/a/">글</a><a href="/preview/rss.xml">RSS</a><a href="https://github.com/ooMia">GitHub</a>'
    );
  });
});
