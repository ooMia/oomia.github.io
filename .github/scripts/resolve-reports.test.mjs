import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  ReportIntegrityError,
  ReportUnavailableError,
  compareSemver,
  resolveReports,
  runResolveCli,
  safeArchivePath,
  selectArchiveEntry,
  stubReportHtml,
} from "./resolve-reports.mjs";

const REVISION = "a".repeat(40);
const digest = (value) => createHash("sha256").update(value).digest("hex");

function report(overrides = {}) {
  return {
    slug: "2026",
    title: "2026 연말 보고서",
    sourceRepo: "ooMia/canvas-core-mcp",
    archiveId: "christmas-edition",
    channel: "latest",
    ...overrides,
  };
}

function config(overrides = {}) {
  return { schemaVersion: 1, reports: [report(overrides)] };
}

function publishWork({
  id = "christmas-edition",
  version,
  tier = "work",
  html = `<!doctype html><p>${version}</p>`,
  mutateManifest,
  mutateItem,
  extraFiles = {},
} = {}) {
  const blobBytes = Buffer.from(html, "utf8");
  const blobSha = digest(blobBytes);
  const manifest = {
    id,
    version,
    tier,
    title: "Report",
    artifacts: [
      {
        name: "index.html",
        blob: {
          sha256: blobSha,
          byteSize: blobBytes.byteLength,
          extension: "html",
        },
      },
    ],
  };
  mutateManifest?.(manifest);
  const manifestBytes = Buffer.from(JSON.stringify(manifest), "utf8");
  const manifestPath = `works/${id}@${version}/manifest.json`;
  const item = {
    id,
    version,
    tier,
    title: "Report",
    tags: [],
    dependencies: [],
    path: manifestPath,
    sha256: digest(manifestBytes),
  };
  mutateItem?.(item, manifest, blobBytes, blobSha);
  const blobPath = `blobs/${blobSha.slice(0, 2)}/${blobSha}.html`;
  return {
    item,
    blobBytes,
    files: {
      [`archive/${manifestPath}`]: manifestBytes,
      [`archive/${blobPath}`]: blobBytes,
      ...extraFiles,
    },
  };
}

function remote({ index, files = {}, revision = REVISION, fail = null, status = null } = {}) {
  const everything = {
    "archive/index.json": Buffer.from(JSON.stringify(index), "utf8"),
    ...files,
  };
  const calls = [];
  const fetcher = async (url, init = {}) => {
    const text = String(url);
    calls.push({ url: text, init });
    if (fail && text.includes(fail)) throw new Error("network down");
    if (status && text.includes(status.match))
      return new Response("blocked", { status: status.code });
    if (text.endsWith("/git/ref/heads/main"))
      return Response.json({ object: { sha: revision } });
    const match = /\/contents\/(.+?)\?ref=([a-f0-9]{40})$/.exec(text);
    if (!match) return new Response("not found", { status: 404 });
    const path = match[1].split("/").map(decodeURIComponent).join("/");
    const body = everything[path];
    if (!body) return new Response("missing", { status: 404 });
    return new Response(body, { status: 200 });
  };
  return { fetcher, calls };
}

async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), "resolve-reports-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("semver comparison orders numeric cores and prereleases", () => {
  assert.equal(compareSemver("1.0.1", "1.0.0"), 1);
  assert.equal(compareSemver("1.10.0", "1.2.0"), 1);
  assert.equal(compareSemver("1.2.0", "1.2.0"), 0);
  assert.equal(compareSemver("1.0.0", "1.0.0-rc.1"), 1);
  assert.equal(compareSemver("1.0.0-alpha", "1.0.0-beta"), -1);
  assert.equal(compareSemver("1.0.0-2", "1.0.0-10"), -1);
  assert.equal(compareSemver("1.0.0-1", "1.0.0-alpha"), -1);
});

test("latest channel selects the newest semver work entry and verifies every digest", async (t) => {
  const older = publishWork({ version: "1.0.0" });
  const middle = publishWork({ version: "1.0.1" });
  const newest = publishWork({ version: "1.10.0" });
  const component = publishWork({ id: "christmas-edition", version: "9.0.0", tier: "component" });
  const index = {
    schemaVersion: 1,
    items: [older.item, middle.item, newest.item, component.item],
  };
  const { fetcher, calls } = remote({
    index,
    files: { ...older.files, ...middle.files, ...newest.files, ...component.files },
  });
  const outDir = join(await tempDir(t), "reports");
  const logs = [];
  const state = await resolveReports({
    config: config(),
    outDir,
    token: "read-token",
    fetcher,
    log: (line) => logs.push(line),
  });
  assert.equal(state.canvas_revision, REVISION);
  assert.equal(state.resolved_reports.length, 1);
  assert.equal(state.resolved_reports[0].mode, "resolved");
  assert.equal(state.resolved_reports[0].version, "1.10.0");
  assert.equal(state.resolved_reports[0].sourceRevision, REVISION);
  assert.equal(state.resolved_reports[0].sha256, digest(newest.blobBytes));
  assert.equal(
    await readFile(join(outDir, "2026", "index.html"), "utf8"),
    "<!doctype html><p>1.10.0</p>"
  );
  assert.deepEqual(
    JSON.parse(await readFile(join(outDir, "resolved.json"), "utf8")),
    state
  );
  assert.match(logs[0], /Resolved 2026: christmas-edition@1\.10\.0/);
  assert.ok(calls.every((call) => call.init.headers.Authorization === "Bearer read-token"));
  assert.match(calls[0].url, /^https:\/\/api\.github\.com\/repos\/ooMia\/canvas-core-mcp\/git\/ref\/heads\/main$/);
});

test("the committed registry resolves every declared artifact from one archive", async (t) => {
  const registry = JSON.parse(
    await readFile(
      new URL("../../apps/web/src/config/reports.json", import.meta.url),
      "utf8"
    )
  );
  assert.deepEqual(
    registry.reports.map(({ slug, archiveId }) => [slug, archiveId]),
    [
      ["2026", "christmas-edition"],
      ["portfolio", "portfolio"],
      ["timeline", "timeline"],
    ]
  );
  const works = [
    publishWork({ version: "1.0.3" }),
    publishWork({ id: "portfolio", version: "1.0.0" }),
    publishWork({
      id: "portfolio",
      version: "1.0.1",
      html: "<!doctype html><p>portfolio</p>",
    }),
    publishWork({ id: "timeline", version: "1.0.0" }),
  ];
  const { fetcher } = remote({
    index: { schemaVersion: 1, items: works.map(({ item }) => item) },
    files: Object.assign({}, ...works.map(({ files }) => files)),
  });
  const outDir = join(await tempDir(t), "reports");
  const state = await resolveReports({
    config: registry,
    outDir,
    token: "token",
    required: true,
    fetcher,
    log: () => {},
  });
  assert.deepEqual(
    state.resolved_reports.map(({ slug, version, mode }) => [slug, version, mode]),
    [
      ["2026", "1.0.3", "resolved"],
      ["portfolio", "1.0.1", "resolved"],
      ["timeline", "1.0.0", "resolved"],
    ]
  );
  assert.equal(
    await readFile(join(outDir, "2026", "index.html"), "utf8"),
    "<!doctype html><p>1.0.3</p>"
  );
  assert.equal(
    await readFile(join(outDir, "portfolio", "index.html"), "utf8"),
    "<!doctype html><p>portfolio</p>"
  );
});

test("pinVersion pins an exact release even when a newer version exists", async (t) => {
  const older = publishWork({ version: "1.0.0" });
  const newest = publishWork({ version: "1.10.0" });
  const index = { schemaVersion: 1, items: [older.item, newest.item] };
  const { fetcher } = remote({ index, files: { ...older.files, ...newest.files } });
  const outDir = join(await tempDir(t), "reports");
  const state = await resolveReports({
    config: config({ pinVersion: "1.0.0" }),
    outDir,
    token: "token",
    fetcher,
  });
  assert.equal(state.resolved_reports[0].version, "1.0.0");
  assert.equal(
    await readFile(join(outDir, "2026", "index.html"), "utf8"),
    "<!doctype html><p>1.0.0</p>"
  );
  await assert.rejects(
    resolveReports({
      config: config({ pinVersion: "2.0.0" }),
      outDir,
      token: "token",
      fetcher,
    }),
    /Pinned version not found/
  );
});

test("a manifest digest mismatch fails closed instead of trusting the payload", async (t) => {
  const work = publishWork({
    version: "1.0.1",
    mutateItem: (item) => {
      item.sha256 = "0".repeat(64);
    },
  });
  const index = { schemaVersion: 1, items: [work.item] };
  const { fetcher } = remote({ index, files: work.files });
  const outDir = join(await tempDir(t), "reports");
  await assert.rejects(
    resolveReports({ config: config(), outDir, token: "token", fetcher }),
    (error) =>
      error instanceof ReportIntegrityError && /sha256 mismatch/.test(error.message)
  );
});

test("artifact sha256 and byteSize mismatches are refused", async (t) => {
  const bytes = Buffer.from("<!doctype html><p>tampered</p>", "utf8");
  const realSha = digest(bytes);
  const wrongSha = "0".repeat(64);
  const wrongShaWork = publishWork({
    version: "1.0.0",
    html: bytes.toString("utf8"),
    mutateManifest: (manifest) => {
      manifest.artifacts[0].blob.sha256 = wrongSha;
    },
  });
  // Serve the original bytes at the path the tampered manifest points to.
  const wrongShaFiles = {
    ...wrongShaWork.files,
    [`archive/blobs/${wrongSha.slice(0, 2)}/${wrongSha}.html`]: bytes,
  };
  const wrongSizeWork = publishWork({
    version: "1.0.0",
    html: bytes.toString("utf8"),
    mutateManifest: (manifest) => {
      manifest.artifacts[0].blob.byteSize = bytes.byteLength + 1;
    },
  });
  for (const [work, files, pattern] of [
    [wrongShaWork, wrongShaFiles, /sha256 mismatch/],
    [wrongSizeWork, wrongSizeWork.files, /byteSize mismatch/],
  ]) {
    const index = { schemaVersion: 1, items: [work.item] };
    const { fetcher } = remote({ index, files });
    const outDir = join(await tempDir(t), "reports");
    await assert.rejects(
      resolveReports({ config: config(), outDir, token: "token", fetcher }),
      (error) => error instanceof ReportIntegrityError && pattern.test(error.message)
    );
  }
  assert.equal(realSha, digest(bytes));
});

test("archive paths, slugs and artifact extensions cannot escape their namespace", async (t) => {
  assert.throws(() => safeArchivePath("archive/../outside.json"), /Unsafe archive path/);
  assert.throws(() => safeArchivePath("/archive/index.json"), /Unsafe archive path/);
  assert.throws(() => safeArchivePath("archive\\index.json"), /Unsafe archive path/);
  assert.throws(() => safeArchivePath("other/index.json"), /must start with archive/);

  const escapingPath = publishWork({ version: "1.0.0" });
  escapingPath.item.path = "../outside/manifest.json";
  const escapingIndex = { schemaVersion: 1, items: [escapingPath.item] };
  const escapingRemote = remote({ index: escapingIndex, files: escapingPath.files });
  const outDir = join(await tempDir(t), "reports");
  await assert.rejects(
    resolveReports({
      config: config(),
      outDir,
      token: "token",
      fetcher: escapingRemote.fetcher,
    }),
    /Unsafe archive path/
  );

  await assert.rejects(
    resolveReports({
      config: config({ slug: "../escape" }),
      outDir,
      token: "token",
      fetcher: escapingRemote.fetcher,
    }),
    /Invalid report slug/
  );

  const badExtension = publishWork({
    version: "1.0.0",
    mutateManifest: (manifest) => {
      manifest.artifacts[0].blob.extension = "../html";
    },
  });
  const extensionIndex = { schemaVersion: 1, items: [badExtension.item] };
  const extensionRemote = remote({ index: extensionIndex, files: badExtension.files });
  await assert.rejects(
    resolveReports({
      config: config(),
      outDir,
      token: "token",
      fetcher: extensionRemote.fetcher,
    }),
    /unsafe artifact extension/
  );

  assert.throws(
    () => selectArchiveEntry({ schemaVersion: 2, items: [] }, report()),
    /Unsupported archive/
  );
  assert.throws(
    () => selectArchiveEntry({ schemaVersion: 1, items: [] }, report()),
    /no entry for christmas-edition/
  );
});

test("missing token falls back to an honest stub when reports are not required", async (t) => {
  const outDir = join(await tempDir(t), "reports");
  const { fetcher, calls } = remote({ index: { schemaVersion: 1, items: [] } });
  const state = await resolveReports({
    config: config(),
    outDir,
    token: "",
    required: false,
    fetcher,
  });
  assert.equal(state.canvas_revision, null);
  assert.equal(state.resolved_reports[0].mode, "stub");
  assert.equal(state.resolved_reports[0].reason, "missing-token");
  assert.equal(calls.length, 0, "stub must not call the network without a token");
  const html = await readFile(join(outDir, "2026", "index.html"), "utf8");
  assert.match(html, /안내용 스텁/);
  assert.match(html, /rel="alternate" type="application\/rss\+xml" href="https:\/\/oomia\.github\.io\/rss\.xml"/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /<a href="\/rss\.xml">RSS<\/a>/);
  assert.equal(stubReportHtml(report()), html);
  assert.deepEqual(JSON.parse(await readFile(join(outDir, "resolved.json"), "utf8")), state);
});

test("unavailable upstream falls back to stub locally but fails when reports are required", async (t) => {
  const work = publishWork({ version: "1.0.1" });
  const index = { schemaVersion: 1, items: [work.item] };
  const outDir = join(await tempDir(t), "reports");

  const network = remote({ index, files: work.files, fail: "/git/ref/" });
  const stubState = await resolveReports({
    config: config(),
    outDir,
    token: "token",
    fetcher: network.fetcher,
  });
  assert.equal(stubState.resolved_reports[0].mode, "stub");
  assert.match(stubState.resolved_reports[0].reason, /network down/);

  const missing = remote({ index, files: work.files, status: { match: "/git/ref/", code: 404 } });
  const missingState = await resolveReports({
    config: config(),
    outDir,
    token: "token",
    fetcher: missing.fetcher,
  });
  assert.equal(missingState.resolved_reports[0].mode, "stub");
  assert.match(missingState.resolved_reports[0].reason, /HTTP 404/);

  await assert.rejects(
    resolveReports({
      config: config(),
      outDir,
      token: "token",
      required: true,
      fetcher: missing.fetcher,
    }),
    (error) => error instanceof ReportUnavailableError && /HTTP 404/.test(error.message)
  );
  await assert.rejects(
    resolveReports({ config: config(), outDir, token: "", required: true, fetcher: missing.fetcher }),
    /Missing read credential/
  );
});

test("CLI writes resolved.json and the step summary, and exits non-zero on integrity failure", async (t) => {
  const cwd = await tempDir(t);
  await mkdir(join(cwd, "apps/web/src/config"), { recursive: true });
  await writeFile(
    join(cwd, "apps/web/src/config/reports.json"),
    JSON.stringify(config())
  );
  const work = publishWork({ version: "1.0.1" });
  const goodRemote = remote({
    index: { schemaVersion: 1, items: [work.item] },
    files: work.files,
  });
  const summary = join(cwd, "summary.md");
  await writeFile(summary, "");
  const out = [];
  const code = await runResolveCli({
    cwd,
    env: { REPORTS_READ_TOKEN: "token", GITHUB_STEP_SUMMARY: summary },
    fetcher: goodRemote.fetcher,
    stdout: (line) => out.push(line),
    stderr: (line) => out.push(line),
  });
  assert.equal(code, 0);
  const resolved = JSON.parse(
    await readFile(join(cwd, "apps/web/data/reports/resolved.json"), "utf8")
  );
  assert.equal(resolved.canvas_revision, REVISION);
  assert.equal(resolved.resolved_reports[0].version, "1.0.1");
  assert.match(await readFile(summary, "utf8"), /Canvas revision: `a{40}`/);

  const broken = publishWork({
    version: "1.0.1",
    mutateItem: (item) => {
      item.sha256 = "f".repeat(64);
    },
  });
  const brokenRemote = remote({
    index: { schemaVersion: 1, items: [broken.item] },
    files: broken.files,
  });
  const errors = [];
  const brokenCode = await runResolveCli({
    cwd,
    env: { REPORTS_READ_TOKEN: "token", REPORTS_REQUIRED: "1" },
    fetcher: brokenRemote.fetcher,
    stdout: () => {},
    stderr: (line) => errors.push(line),
  });
  assert.equal(brokenCode, 1);
  assert.match(errors[0], /sha256 mismatch/);
});
