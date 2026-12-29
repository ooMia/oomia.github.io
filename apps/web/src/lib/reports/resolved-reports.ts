import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type ReportMode = "resolved" | "stub";

export interface ResolvedReportMeta {
  slug: string;
  title?: string | null;
  sourceRepo?: string | null;
  sourceRevision?: string | null;
  archiveId?: string | null;
  channel?: string | null;
  version?: string | null;
  manifestPath?: string | null;
  manifestSha256?: string | null;
  artifactName?: string | null;
  sha256?: string | null;
  byteSize?: number | null;
  extension?: string | null;
  mode?: string | null;
  reason?: string | null;
}

export interface ResolvedReportsState {
  schemaVersion: number;
  canvas_revision: string | null;
  resolved_reports: ResolvedReportMeta[];
}

export interface ReportState {
  mode: ReportMode;
  meta: ResolvedReportMeta | null;
  canvasRevision: string | null;
}

export interface ReportDocument extends ReportState {
  html: string;
}

interface RegistryReport {
  slug: string;
  title?: string;
  sourceRepo?: string;
  archiveId?: string;
  channel?: string;
}

interface Registry {
  schemaVersion?: number;
  reports?: RegistryReport[];
}

const slugPattern = /^[a-z0-9][a-z0-9-]*$/;
const sha256Pattern = /^[a-f0-9]{64}$/;

function firstExisting(paths: string[]): string | null {
  return paths.find((path) => existsSync(path)) ?? null;
}

/**
 * `.github/scripts/resolve-reports.mjs` writes verified artifacts here at
 * build time (gitignored). Astro executes pages from a bundled SSR chunk, so
 * prefer the package/root working directory and keep the source-relative path
 * as a fallback for direct module tests.
 */
function resolveReportsDataDir(): string {
  const cwd = process.cwd();
  return (
    firstExisting([
      join(cwd, "data", "reports"),
      join(cwd, "apps", "web", "data", "reports"),
      fileURLToPath(new URL("../../../data/reports/", import.meta.url)),
    ]) ?? join(cwd, "data", "reports")
  );
}

export const defaultReportsDataDir = resolveReportsDataDir();

function registryPath(): string | null {
  const cwd = process.cwd();
  return firstExisting([
    join(cwd, "src", "config", "reports.json"),
    join(cwd, "apps", "web", "src", "config", "reports.json"),
    fileURLToPath(new URL("../../config/reports.json", import.meta.url)),
  ]);
}

function readJsonFile<T>(path: string): T | null {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(
      readFileSync(path)
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  return JSON.parse(text) as T;
}

function declaredReport(slug: string): RegistryReport | null {
  const path = registryPath();
  if (!path) throw new Error("Missing reports registry");
  const registry = readJsonFile<Registry>(path);
  if (registry?.schemaVersion !== 1 || !Array.isArray(registry.reports))
    throw new Error("Unsupported reports registry schema");
  return registry.reports.find((report) => report.slug === slug) ?? null;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Honest fixture shown only when no verified Canvas artifact was injected. */
export function stubReportHtml({
  title = "보고서",
  archiveId = "archive",
  sourceRepo = "source",
}: {
  title?: string | null;
  archiveId?: string | null;
  sourceRepo?: string | null;
}): string {
  const safeTitle = escapeHtml(title ?? "보고서");
  const safeArchive = escapeHtml(archiveId ?? "archive");
  const safeRepo = escapeHtml(sourceRepo ?? "source");
  return `<!doctype html>
<html lang="ko" class="report-stub light">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<link rel="alternate" type="application/rss+xml" href="https://oomia.github.io/rss.xml" title="ooMia">
<title>${safeTitle} · 안내용 스텁 · ooMia</title>
<style>
  html { background: #f4f0e5; color: #18362e; }
  body { margin: 0; font: 15px/1.8 Georgia, "Noto Serif CJK KR", serif; }
  main { max-width: 720px; margin: 0 auto; padding: 48px 24px; }
  .micro { font: 600 11px/1.4 ui-monospace, monospace; letter-spacing: 0.12em; text-transform: uppercase; color: #9c3824; }
  h1 { margin: 12px 0 16px; font-size: 30px; letter-spacing: -0.03em; }
  p { margin: 0 0 14px; word-break: keep-all; }
  code { font-family: ui-monospace, monospace; font-size: 0.9em; }
  a { color: inherit; }
</style>
</head>
<body>
<main class="edition" data-report-stub>
  <p class="micro">Stub · unresolved build</p>
  <h1>${safeTitle}</h1>
  <p>이 문서는 <code>${safeRepo}</code>의 <code>${safeArchive}</code> 아카이브를 해석하지 못한 로컬·검증 빌드용 안내용 스텁입니다. 실제 보고서 내용이 아닙니다.</p>
  <p>운영 배포 빌드는 <code>archive/index.json</code>에서 최신 버전을 자동으로 선택하고 SHA-256과 바이트 크기를 검증해 실제 보고서를 주입합니다.</p>
  <p><a href="/rss.xml">RSS</a></p>
</main>
</body>
</html>
`;
}

export function readReportState(
  slug: string,
  dataDir = defaultReportsDataDir,
  env: Readonly<Record<string, string | undefined>> = process.env
): ReportState {
  if (!slugPattern.test(slug))
    throw new Error(`Invalid report slug: ${slug}`);
  const state = readJsonFile<ResolvedReportsState>(
    join(dataDir, "resolved.json")
  );
  const meta =
    state?.resolved_reports?.find((entry) => entry?.slug === slug) ?? null;
  const result: ReportState = {
    mode: meta?.mode === "resolved" ? "resolved" : "stub",
    meta,
    canvasRevision:
      typeof state?.canvas_revision === "string"
        ? state.canvas_revision
        : null,
  };
  // The production workflow must never publish the stub silently. Until the
  // workflow patch in docs/report-auto-sync-workflow-patch.md is applied,
  // fail loudly instead of deploying placeholder content.
  if (
    result.mode === "stub" &&
    env["GITHUB_ACTIONS"] === "true" &&
    env["GITHUB_WORKFLOW"] === "Publish Site"
  )
    throw new Error(
      `Production "Publish Site" build requires a resolved report for "${slug}"; apply docs/report-auto-sync-workflow-patch.md so deploy.yaml runs resolve-reports.mjs with REPORTS_REQUIRED=1`
    );
  return result;
}

/**
 * Read the build-time resolved report. A resolved entry must still match its
 * recorded digest; a missing, stub or unverified entry never pretends to be
 * the real Canvas export.
 */
export function readReportHtml(
  slug: string,
  dataDir = defaultReportsDataDir
): ReportDocument {
  const state = readReportState(slug, dataDir);
  if (state.mode === "resolved") {
    const meta = state.meta!;
    if (!meta.version || !sha256Pattern.test(meta.sha256 ?? ""))
      throw new Error(
        `Resolved report ${slug} is missing its verified version or sha256`
      );
    const bytes = readFileSync(join(dataDir, slug, "index.html"));
    const actual = createHash("sha256").update(bytes).digest("hex");
    if (actual !== meta.sha256)
      throw new Error(
        `Resolved report ${slug} does not match sha256 ${meta.sha256} (got ${actual})`
      );
    if (typeof meta.byteSize === "number" && bytes.byteLength !== meta.byteSize)
      throw new Error(
        `Resolved report ${slug} does not match byteSize ${meta.byteSize} (got ${bytes.byteLength})`
      );
    return {
      ...state,
      html: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    };
  }
  const declared = declaredReport(slug);
  const meta = state.meta;
  let written: string | null = null;
  try {
    const candidate = new TextDecoder("utf-8", { fatal: true }).decode(
      readFileSync(join(dataDir, slug, "index.html"))
    );
    if (candidate.includes("data-report-stub")) written = candidate;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return {
    ...state,
    html:
      written ??
      stubReportHtml({
        title: declared?.title ?? meta?.title ?? "보고서",
        archiveId: declared?.archiveId ?? meta?.archiveId ?? null,
        sourceRepo: declared?.sourceRepo ?? meta?.sourceRepo ?? null,
      }),
  };
}

/**
 * Point an artifact's links at the deployment that serves it. On the public
 * origin with a root base this returns the verified bytes unchanged.
 */
export function projectReportLinks(
  html: string,
  siteRoot: string,
  base: string
) {
  return html
    .replaceAll('href="https://oomia.github.io/', `href="${siteRoot}`)
    .replace('href="/rss.xml"', `href="${base}rss.xml"`);
}
