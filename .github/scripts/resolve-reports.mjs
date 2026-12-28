import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Resolve declared report artifacts from a Canvas archive at build time.
 *
 * The Site repository never stores a report HTML copy or a hand-maintained
 * digest. `apps/web/src/config/reports.json` declares which archive work a
 * slug consumes; this script resolves that work against one immutable source
 * revision, verifies every producer-owned digest and byte count, then writes
 * the verified bytes to the gitignored `apps/web/data/reports/` directory.
 */

const API = "https://api.github.com";
const SHA256 = /^[a-f0-9]{64}$/;
const GIT_SHA = /^[a-f0-9]{40}$/;
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const BRANCH_SEGMENT = /^[A-Za-z0-9._-]+$/;
const EXTENSION = /^[a-z0-9]{1,10}$/;
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

/** A credential, network or upstream availability problem may fall back to stub outside production. */
export class ReportUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = "ReportUnavailableError";
  }
}

/** Producer data that contradicts its own declared contract always fails closed. */
export class ReportIntegrityError extends Error {
  constructor(message) {
    super(message);
    this.name = "ReportIntegrityError";
  }
}

export function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function parseSemver(value) {
  if (typeof value !== "string") return null;
  const match = SEMVER.exec(value);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split(".") : [],
  };
}

/** Semver 2.0.0 precedence: numeric core, then release over prerelease. */
export function compareSemver(left, right) {
  const a = typeof left === "string" ? parseSemver(left) : left;
  const b = typeof right === "string" ? parseSemver(right) : right;
  if (!a || !b) throw new ReportIntegrityError("Invalid semantic version");
  for (const part of ["major", "minor", "patch"])
    if (a[part] !== b[part]) return a[part] < b[part] ? -1 : 1;
  if (!a.prerelease.length && !b.prerelease.length) return 0;
  if (!a.prerelease.length) return 1;
  if (!b.prerelease.length) return -1;
  const length = Math.max(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < length; index++) {
    const x = a.prerelease[index];
    const y = b.prerelease[index];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const xNumeric = /^\d+$/.test(x);
    const yNumeric = /^\d+$/.test(y);
    if (xNumeric && yNumeric) return Number(x) < Number(y) ? -1 : 1;
    if (xNumeric) return -1;
    if (yNumeric) return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

/** Archive paths stay inside `archive/`: no absolute paths, traversal or backslashes. */
export function safeArchivePath(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 512)
    throw new ReportIntegrityError("Archive path must be a non-empty string");
  if (
    value.includes("\0") ||
    value.includes("\\") ||
    value.startsWith("/") ||
    /^[A-Za-z]:/.test(value)
  )
    throw new ReportIntegrityError(`Unsafe archive path: ${value}`);
  const segments = value.split("/");
  if (segments.some((part) => part === "" || part === "." || part === ".."))
    throw new ReportIntegrityError(`Unsafe archive path: ${value}`);
  if (segments[0] !== "archive")
    throw new ReportIntegrityError(`Archive path must start with archive/: ${value}`);
  return value;
}

function validateBranch(branch) {
  if (typeof branch !== "string" || branch.length === 0 || branch.length > 200)
    throw new ReportIntegrityError("Invalid source branch");
  const segments = branch.split("/");
  if (
    segments.some(
      (part) => !BRANCH_SEGMENT.test(part) || part === "." || part === ".."
    )
  )
    throw new ReportIntegrityError(`Invalid source branch: ${branch}`);
  return branch;
}

export function validateReportDeclaration(report) {
  if (!report || typeof report !== "object")
    throw new ReportIntegrityError("Report declaration must be an object");
  if (!SLUG.test(report.slug ?? ""))
    throw new ReportIntegrityError(`Invalid report slug: ${report.slug}`);
  if (!REPO.test(report.sourceRepo ?? ""))
    throw new ReportIntegrityError(
      `Invalid sourceRepo for report ${report.slug}: ${report.sourceRepo}`
    );
  if (!SLUG.test(report.archiveId ?? ""))
    throw new ReportIntegrityError(
      `Invalid archiveId for report ${report.slug}: ${report.archiveId}`
    );
  const channel = report.channel ?? "latest";
  if (channel !== "latest")
    throw new ReportIntegrityError(`Unsupported report channel: ${channel}`);
  if (report.pinVersion !== undefined && report.pinVersion !== null) {
    if (typeof report.pinVersion !== "string" || !parseSemver(report.pinVersion))
      throw new ReportIntegrityError(
        `Invalid pinVersion for report ${report.slug}: ${report.pinVersion}`
      );
  }
  if (report.sourceBranch !== undefined)
    validateBranch(report.sourceBranch);
  return report;
}

function validateIndexEntry(entry) {
  if (!entry || typeof entry !== "object")
    throw new ReportIntegrityError("Archive index entry must be an object");
  if (!parseSemver(entry.version))
    throw new ReportIntegrityError(`Invalid archive version: ${entry.version}`);
  if (!SHA256.test(entry.sha256 ?? ""))
    throw new ReportIntegrityError(
      `Invalid archive sha256 for ${entry.id}@${entry.version}`
    );
  safeArchivePath(`archive/${entry.path}`);
  return entry;
}

export function selectArchiveEntry(index, report) {
  if (
    !index ||
    index.schemaVersion !== 1 ||
    !Array.isArray(index.items) ||
    index.items.some((item) => !item || typeof item !== "object")
  )
    throw new ReportIntegrityError("Unsupported archive/index.json schema");
  const matches = index.items.filter(
    (item) => item.id === report.archiveId
  );
  if (matches.length === 0)
    throw new ReportIntegrityError(
      `archive/index.json has no entry for ${report.archiveId}`
    );
  // Published report works are tier "work"; fall back to any tier only when
  // the archive does not use the work tier for this id.
  const works = matches.filter((item) => item.tier === "work");
  const candidates = works.length > 0 ? works : matches;
  for (const candidate of candidates) validateIndexEntry(candidate);
  if (report.pinVersion !== undefined && report.pinVersion !== null) {
    const pinned = candidates.find((item) => item.version === report.pinVersion);
    if (!pinned)
      throw new ReportIntegrityError(
        `Pinned version not found: ${report.archiveId}@${report.pinVersion}`
      );
    return pinned;
  }
  let latest = candidates[0];
  for (const candidate of candidates.slice(1))
    if (compareSemver(candidate.version, latest.version) > 0)
      latest = candidate;
  return latest;
}

export function verifyArtifactBytes(
  bytes,
  { sha256, byteSize, context = "artifact" } = {}
) {
  if (!SHA256.test(sha256 ?? ""))
    throw new ReportIntegrityError(`${context}: invalid sha256`);
  const actual = sha256Hex(bytes);
  if (actual !== sha256)
    throw new ReportIntegrityError(
      `${context}: sha256 mismatch (expected ${sha256}, got ${actual})`
    );
  if (byteSize !== undefined && byteSize !== null) {
    if (!Number.isInteger(byteSize) || byteSize < 0)
      throw new ReportIntegrityError(`${context}: invalid byteSize`);
    if (bytes.byteLength !== byteSize)
      throw new ReportIntegrityError(
        `${context}: byteSize mismatch (expected ${byteSize}, got ${bytes.byteLength})`
      );
  }
  return actual;
}

function decodeUtf8(bytes, context) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ReportIntegrityError(`${context}: invalid UTF-8`);
  }
}

function parseJson(bytes, context) {
  try {
    return JSON.parse(decodeUtf8(bytes, context));
  } catch (error) {
    if (error instanceof ReportIntegrityError) throw error;
    throw new ReportIntegrityError(`${context}: invalid JSON`);
  }
}

function headersFor(token, accept) {
  const headers = {
    Accept: accept,
    "User-Agent": "oomia-site-report-resolver",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function request(fetcher, url, { token, accept, context }) {
  let response;
  try {
    response = await fetcher(url, {
      headers: headersFor(token, accept),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new ReportUnavailableError(
      `${context}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  if (!response.ok) {
    const status = response.status;
    // A private repository without access returns 404; credentials, rate
    // limits and upstream outages are availability, not producer integrity.
    if (status === 401 || status === 403 || status === 404 || status === 429 || status >= 500)
      throw new ReportUnavailableError(`${context}: HTTP ${status}`);
    throw new ReportIntegrityError(`${context}: HTTP ${status}`);
  }
  return response;
}

async function fetchArchiveBytes({ repo, path, revision, token, fetcher, context }) {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  const url = `${API}/repos/${repo}/contents/${encoded}?ref=${revision}`;
  const response = await request(fetcher, url, {
    token,
    accept: "application/vnd.github.raw+json",
    context,
  });
  try {
    return new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    throw new ReportUnavailableError(
      `${context}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

export async function resolveReport(
  report,
  { token, fetcher = fetch, branch = "main" } = {}
) {
  validateReportDeclaration(report);
  if (!token)
    throw new ReportUnavailableError(
      `Missing read credential for ${report.sourceRepo}`
    );
  const sourceBranch = validateBranch(report.sourceBranch ?? branch);
  const refUrl = `${API}/repos/${report.sourceRepo}/git/ref/heads/${sourceBranch
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
  const refResponse = await request(fetcher, refUrl, {
    token,
    accept: "application/vnd.github+json",
    context: `${report.sourceRepo} ${sourceBranch} ref`,
  });
  let refPayload;
  try {
    refPayload = await refResponse.json();
  } catch {
    throw new ReportIntegrityError(`${report.sourceRepo} ref: invalid JSON`);
  }
  const revision = refPayload?.object?.sha;
  if (!GIT_SHA.test(revision ?? ""))
    throw new ReportIntegrityError(
      `Invalid ${report.sourceRepo} ${sourceBranch} revision`
    );

  const indexBytes = await fetchArchiveBytes({
    repo: report.sourceRepo,
    path: "archive/index.json",
    revision,
    token,
    fetcher,
    context: `${report.sourceRepo}@${revision} archive/index.json`,
  });
  const index = parseJson(indexBytes, "archive/index.json");
  const entry = selectArchiveEntry(index, report);

  const manifestPath = safeArchivePath(`archive/${entry.path}`);
  const manifestBytes = await fetchArchiveBytes({
    repo: report.sourceRepo,
    path: manifestPath,
    revision,
    token,
    fetcher,
    context: `${report.sourceRepo}@${revision} ${manifestPath}`,
  });
  verifyArtifactBytes(manifestBytes, {
    sha256: entry.sha256,
    context: `${report.sourceRepo}@${revision} ${manifestPath}`,
  });
  const manifest = parseJson(manifestBytes, manifestPath);
  if (manifest.id !== report.archiveId || manifest.version !== entry.version)
    throw new ReportIntegrityError(
      `${manifestPath}: manifest identity ${manifest.id}@${manifest.version} does not match ${report.archiveId}@${entry.version}`
    );
  if (!Array.isArray(manifest.artifacts))
    throw new ReportIntegrityError(`${manifestPath}: missing artifacts list`);
  const artifact = manifest.artifacts.find(
    (candidate) => candidate && candidate.name === "index.html"
  );
  const blob = artifact?.blob;
  if (!blob || typeof blob !== "object")
    throw new ReportIntegrityError(
      `${manifestPath}: no index.html artifact blob`
    );
  if (!SHA256.test(blob.sha256 ?? ""))
    throw new ReportIntegrityError(`${manifestPath}: invalid artifact sha256`);
  const extension = blob.extension ?? "html";
  if (typeof extension !== "string" || !EXTENSION.test(extension))
    throw new ReportIntegrityError(
      `${manifestPath}: unsafe artifact extension: ${extension}`
    );
  const blobPath = safeArchivePath(
    `archive/blobs/${blob.sha256.slice(0, 2)}/${blob.sha256}.${extension}`
  );
  const blobBytes = await fetchArchiveBytes({
    repo: report.sourceRepo,
    path: blobPath,
    revision,
    token,
    fetcher,
    context: `${report.sourceRepo}@${revision} ${blobPath}`,
  });
  verifyArtifactBytes(blobBytes, {
    sha256: blob.sha256,
    byteSize: blob.byteSize,
    context: `${report.sourceRepo}@${revision} ${blobPath}`,
  });

  return {
    bytes: blobBytes,
    meta: {
      slug: report.slug,
      title: report.title ?? null,
      sourceRepo: report.sourceRepo,
      sourceRevision: revision,
      archiveId: report.archiveId,
      channel: report.channel ?? "latest",
      version: entry.version,
      manifestPath,
      manifestSha256: entry.sha256,
      artifactName: "index.html",
      sha256: blob.sha256,
      byteSize: blobBytes.byteLength,
      extension,
      mode: "resolved",
    },
  };
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Minimal honest fixture for local and pull-request builds without archive access. */
export function stubReportHtml(report) {
  const title = escapeHtml(report.title ?? "보고서");
  const archive = escapeHtml(report.archiveId ?? "archive");
  const repo = escapeHtml(report.sourceRepo ?? "source");
  return `<!doctype html>
<html lang="ko" class="report-stub light">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<link rel="alternate" type="application/rss+xml" href="https://oomia.github.io/rss.xml" title="ooMia">
<title>${title} · 안내용 스텁 · ooMia</title>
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
  <h1>${title}</h1>
  <p>이 문서는 <code>${repo}</code>의 <code>${archive}</code> 아카이브를 해석하지 못한 로컬·검증 빌드용 안내용 스텁입니다. 실제 보고서 내용이 아닙니다.</p>
  <p>운영 배포 빌드는 <code>archive/index.json</code>에서 최신 버전을 자동으로 선택하고 SHA-256과 바이트 크기를 검증해 실제 보고서를 주입합니다.</p>
  <p><a href="/rss.xml">RSS</a></p>
</main>
</body>
</html>
`;
}

export function stubReportMeta(report, reason) {
  return {
    slug: report.slug,
    title: report.title ?? null,
    sourceRepo: report.sourceRepo,
    sourceRevision: null,
    archiveId: report.archiveId,
    channel: report.channel ?? "latest",
    version: null,
    manifestPath: null,
    manifestSha256: null,
    artifactName: "index.html",
    sha256: null,
    byteSize: null,
    extension: "html",
    mode: "stub",
    reason: reason ?? "unresolved",
  };
}

export async function resolveReports({
  config,
  outDir,
  token = "",
  required = false,
  fetcher = fetch,
  branch = "main",
  log = (message) => console.log(message),
  encode = (text) => Buffer.from(text, "utf8"),
}) {
  if (
    !config ||
    config.schemaVersion !== 1 ||
    !Array.isArray(config.reports) ||
    config.reports.length === 0
  )
    throw new ReportIntegrityError("Unsupported reports registry schema");
  const slugs = new Set();
  for (const report of config.reports) {
    validateReportDeclaration(report);
    if (slugs.has(report.slug))
      throw new ReportIntegrityError(`Duplicate report slug: ${report.slug}`);
    slugs.add(report.slug);
  }

  const resolved = [];
  for (const report of config.reports) {
    let outcome;
    if (!token) {
      if (required)
        throw new ReportUnavailableError(
          `Missing read credential to resolve ${report.sourceRepo} for ${report.slug}`
        );
      outcome = {
        bytes: encode(stubReportHtml(report)),
        meta: stubReportMeta(report, "missing-token"),
      };
    } else {
      try {
        outcome = await resolveReport(report, { token, fetcher, branch });
      } catch (error) {
        if (!(error instanceof ReportUnavailableError) || required) throw error;
        outcome = {
          bytes: encode(stubReportHtml(report)),
          meta: stubReportMeta(
            report,
            error instanceof Error ? error.message : String(error)
          ),
        };
      }
    }
    const targetDir = join(outDir, report.slug);
    await mkdir(targetDir, { recursive: true });
    await writeFile(join(targetDir, "index.html"), outcome.bytes);
    resolved.push(outcome.meta);
    if (outcome.meta.mode === "resolved")
      log(
        `Resolved ${report.slug}: ${outcome.meta.archiveId}@${outcome.meta.version} sha256=${outcome.meta.sha256} bytes=${outcome.meta.byteSize} (${report.sourceRepo}@${outcome.meta.sourceRevision.slice(0, 12)})`
      );
    else
      log(
        `Stub ${report.slug}: ${report.archiveId} not resolved (${outcome.meta.reason})`
      );
  }
  const revisions = [
    ...new Set(
      resolved
        .filter((report) => report.mode === "resolved")
        .map((report) => report.sourceRevision)
    ),
  ];
  const state = {
    schemaVersion: 1,
    canvas_revision: revisions[0] ?? null,
    resolved_reports: resolved,
  };
  await mkdir(outDir, { recursive: true });
  await writeFile(
    join(outDir, "resolved.json"),
    `${JSON.stringify(state, null, 2)}\n`
  );
  return state;
}

export async function runResolveCli({
  env = process.env,
  cwd = process.cwd(),
  fetcher = fetch,
  stdout = (message) => console.log(message),
  stderr = (message) => console.error(message),
} = {}) {
  const configPath =
    env.REPORTS_CONFIG?.trim() || "apps/web/src/config/reports.json";
  const outDir =
    env.REPORTS_OUT_DIR?.trim() || "apps/web/data/reports";
  const required = ["1", "true", "yes"].includes(
    String(env.REPORTS_REQUIRED ?? "")
      .trim()
      .toLowerCase()
  );
  const token =
    env.REPORTS_READ_TOKEN ||
    env.PRIVATES_GITHUB_PAT ||
    env.GITHUB_TOKEN ||
    "";
  try {
    const config = parseJson(
      new Uint8Array(await readFile(join(cwd, configPath))),
      configPath
    );
    const state = await resolveReports({
      config,
      outDir: join(cwd, outDir),
      token,
      required,
      fetcher,
      log: stdout,
    });
    if (env.GITHUB_STEP_SUMMARY) {
      const lines = [
        "",
        "## Report artifacts",
        "",
        `- Canvas revision: \`${state.canvas_revision ?? "stub"}\``,
        ...state.resolved_reports.map((report) =>
          report.mode === "resolved"
            ? `- \`${report.slug}\`: \`${report.archiveId}@${report.version}\` sha256 \`${report.sha256}\` (${report.byteSize} bytes)`
            : `- \`${report.slug}\`: stub (${report.reason})`
        ),
        "",
      ];
      await appendFile(env.GITHUB_STEP_SUMMARY, lines.join("\n"));
    }
    return 0;
  } catch (error) {
    stderr(
      `Report resolution failed: ${error instanceof Error ? error.message : String(error)}`
    );
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = await runResolveCli();
