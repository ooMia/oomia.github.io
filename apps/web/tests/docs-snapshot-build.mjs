import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const originalWeb = fileURLToPath(new URL("../", import.meta.url));
const originalSite = dirname(dirname(originalWeb));
const root = realpathSync(mkdtempSync(join(tmpdir(), "site-docs-snapshot-")));
const web = join(root, "apps/web");
const docs = join(web, "data/articles");
const git = (cwd, ...args) =>
  execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
const commit = (cwd, message) => {
  git(cwd, "add", ".");
  git(
    cwd,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.com",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-m",
    message
  );
  return git(cwd, "rev-parse", "HEAD");
};
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
// Resource URLs must remain absolute at the selected base on nested routes;
// a successful build alone cannot detect browser-relative asset 404s.
function verifyBuiltAssets(basePath) {
  for (const page of [
    "index.html",
    "en/index.html",
    "articles/latest/index.html",
  ]) {
    const html = readFileSync(join(web, "dist", page), "utf8");
    const resources = [...html.matchAll(/<(script|link)\b[^>]*>/g)].flatMap(
      ([tag, name]) => {
        const attributes = Object.fromEntries(
          [...tag.matchAll(/\b(src|href|rel)=(['"])(.*?)\2/g)].map(
            ([, attribute, , value]) => [attribute, value]
          )
        );
        if (name === "script") return attributes.src ? [attributes.src] : [];
        return /(?:^|\s)(?:stylesheet|modulepreload)(?:\s|$)/.test(
          attributes.rel ?? ""
        )
          ? [attributes.href]
          : [];
      }
    );
    assert.ok(resources.length > 0, `${page}: expected built CSS/JS resources`);
    for (const resource of resources) {
      assert.ok(
        resource?.startsWith(basePath),
        `${page}: non-absolute base asset ${resource}`
      );
      const path = decodeURIComponent(
        new URL(resource, "https://oomia.github.io").pathname.slice(
          basePath.length
        )
      );
      assert.ok(
        statSync(join(web, "dist", path)).isFile(),
        `${page}: missing built asset ${resource}`
      );
    }
  }
}
try {
  mkdirSync(web, { recursive: true });
  for (const path of [
    "src",
    "public",
    "astro.config.mts",
    "tsconfig.json",
    "package.json",
  ])
    cpSync(join(originalWeb, path), join(web, path), { recursive: true });
  mkdirSync(join(web, "node_modules"));
  for (const entry of readdirSync(join(originalWeb, "node_modules"))) {
    if (![".cache", ".astro", ".vite"].includes(entry))
      symlinkSync(
        join(originalWeb, "node_modules", entry),
        join(web, "node_modules", entry),
        "junction"
      );
  }
  // The unrelated homepage provider reads a local synthetic cache in this offline fixture.
  mkdirSync(join(web, "node_modules/.cache/gravatar"), { recursive: true });
  writeFileSync(
    join(web, "node_modules/.cache/gravatar/oomia6.json"),
    JSON.stringify({
      src: "https://gravatar.com/oomia6.card",
      width: 351,
      height: 436,
    })
  );
  symlinkSync(
    join(originalSite, "node_modules"),
    join(root, "node_modules"),
    "junction"
  );
  mkdirSync(join(docs, "content/articles"), { recursive: true });
  mkdirSync(join(docs, "derived"), { recursive: true });
  git(root, "init");
  git(docs, "init");
  writeFileSync(
    join(docs, "content/articles/old.md"),
    "---\ntitle: Old\ndescription: Old\nauthor: ooMia\ncategory: Dev Log & Workflow\ntags: [ASTRO]\n---\nOld pinned content.\n"
  );
  const stale = commit(docs, "Old Docs pin");
  git(
    root,
    "update-index",
    "--add",
    "--cacheinfo",
    "160000," + stale + ",apps/web/data/articles"
  );
  const mdx = [
    "---",
    "title: Latest snapshot",
    "description: Fresh canonical content",
    "author: ooMia",
    "category: Dev Log & Workflow",
    "tags: [astro]",
    "---",
    "",
    "# Latest Docs canonical content",
    "",
    "[Successful authored label](https://example.com/success)",
    "",
    "[Unavailable **authored fallback**](https://example.com/unavailable)",
    "",
  ].join("\n");
  const md = [
    "---",
    "title: Native Markdown",
    "description: Native grammar",
    "author: ooMia",
    "category: Dev Log & Workflow",
    "tags: [astro]",
    "---",
    "",
    "[Native authored label](https://example.com/success)",
    "",
  ].join("\n");
  writeFileSync(join(docs, "content/articles/latest.mdx"), mdx);
  writeFileSync(join(docs, "content/articles/native.md"), md);
  const metadata = JSON.stringify([
    {
      url: "https://example.com/success",
      title: "Prepared metadata title",
      presentation: {
        locale: "ko-KR",
        summaryLines: ["첫 번째 의미", "두 번째 의미", "세 번째 의미"],
      },
    },
  ]);
  writeFileSync(join(docs, "derived/external-links.json"), metadata);
  // A provider failure has no successful semantic record and therefore uses the authored link.
  writeFileSync(
    join(docs, "derived/external-links-unavailable.json"),
    JSON.stringify([
      {
        url: "https://example.com/unavailable",
        state: "unavailable",
        failure: "provider-failure",
        stage: "source",
      },
    ])
  );
  commit(docs, "Latest canonical content and partial successful metadata");
  const canonicalTree = git(docs, "rev-parse", "HEAD:content");
  writeFileSync(
    join(docs, "derived/site-consumption.json"),
    JSON.stringify({
      schemaVersion: 1,
      canonicalTree,
      engine: { revision: "a".repeat(40), runId: "1" },
      externalLinks: { candidates: 2, successful: 1, unavailable: 1 },
      artifacts: [
        "derived/external-links-unavailable.json",
        "derived/external-links.json",
      ].map((path) => ({ path, sha256: hash(readFileSync(join(docs, path))) })),
    })
  );
  const latest = commit(docs, "Prepared latest Docs snapshot");
  // Config and Astro schema honor external values over local file defaults.
  writeFileSync(
    join(web, ".env"),
    "SITE_URL=https://ignored.example.test\nBASE_PATH=/ignored\nDOCS_CHECKOUT_MODE=pinned\n"
  );
  // Production does not follow this ref after resolving its SHA.
  git(docs, "update-ref", "refs/remotes/origin/main", stale);
  const astroPackageUrl = import.meta.resolve("astro/package.json");
  const astroPackage = JSON.parse(
    readFileSync(new URL(astroPackageUrl), "utf8")
  );
  const cli = fileURLToPath(new URL(astroPackage.bin.astro, astroPackageUrl));
  const preload = fileURLToPath(
    new URL("./link-card/no-network.mjs", import.meta.url)
  );
  const buildOptions = {
    cwd: web,
    env: {
      ...process.env,
      SITE_URL: "https://oomia.github.io",
      BASE_PATH: "/",
      DOCS_CHECKOUT_MODE: "resolved",
      DOCS_CHECKOUT_REVISION: latest,
      ASTRO_TELEMETRY_DISABLED: "1",
      NODE_OPTIONS: (process.env.NODE_OPTIONS ?? "") + " --import=" + preload,
    },
    encoding: "utf8",
  };
  const forged = spawnSync(process.execPath, [cli, "build", "--root", web], {
    ...buildOptions,
    env: { ...buildOptions.env, DOCS_REVISION: "f".repeat(40) },
  });
  assert.notEqual(forged.status, 0);
  assert.match(forged.stderr + forged.stdout, /DOCS_REVISION is build-derived/);
  const result = spawnSync(
    process.execPath,
    [cli, "build", "--root", web],
    buildOptions
  );
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const rich = readFileSync(
    join(web, "dist/articles/latest/index.html"),
    "utf8"
  );
  assert.ok(rich.includes("https://oomia.github.io/articles/latest/"));
  assert.ok(!rich.includes("ignored.example.test"));
  assert.ok(rich.includes("Latest Docs canonical content"));
  assert.match(
    rich,
    /<a[^>]*class="[^"]*link-card[^"]*"[^>]*href="https:\/\/example.com\/success"|<a[^>]*href="https:\/\/example.com\/success"[^>]*class="[^"]*link-card/
  );
  assert.ok(rich.includes("Prepared metadata title"));
  for (const line of ["첫 번째 의미", "두 번째 의미", "세 번째 의미"])
    assert.ok(rich.includes(line));
  assert.match(
    rich,
    /<a href="https:\/\/example.com\/unavailable">Unavailable <strong>authored fallback<\/strong><\/a>/
  );
  const native = readFileSync(
    join(web, "dist/articles/native/index.html"),
    "utf8"
  );
  assert.match(
    native,
    /<a href="https:\/\/example.com\/success">Native authored label<\/a>/
  );
  assert.ok(!native.includes('class="link-card'));
  for (const html of [
    rich,
    native,
    readFileSync(join(web, "dist/articles/old/index.html"), "utf8"),
  ])
    assert.ok(
      html.includes('name="oomia:docs-revision" content="' + latest + '"'),
      html.match(/name="oomia:docs-revision" content="[^"]*"/)?.[0]
    );
  assert.equal(
    readFileSync(join(docs, "content/articles/latest.mdx"), "utf8"),
    mdx
  );
  assert.equal(
    readFileSync(join(docs, "content/articles/native.md"), "utf8"),
    md
  );
  assert.ok(git(root, "ls-files", "--stage").includes(stale));
  assert.notEqual(latest, stale);
  verifyBuiltAssets("/");
  const nestedBase = "/nested/site/";
  const nested = spawnSync(process.execPath, [cli, "build", "--root", web], {
    ...buildOptions,
    env: { ...buildOptions.env, BASE_PATH: nestedBase },
  });
  assert.equal(nested.status, 0, nested.stderr + nested.stdout);
  verifyBuiltAssets(nestedBase);

  // Contract v2: the same pages build from a schemaVersion 2 attestation without
  // Engine provenance, and every hard gate still stops the production build.
  const contract = (name) =>
    JSON.parse(
      readFileSync(
        new URL(`./docs-contract/${name}.json`, import.meta.url),
        "utf8"
      )
    );
  const writeDerived = (path, value) =>
    writeFileSync(join(docs, "derived", path), JSON.stringify(value));
  const recordsV2 = [
    ...JSON.parse(metadata).map((record) => ({
      ...record,
      extraction: { extractor: "readray", via: "mcp" },
    })),
    ...contract("records.v1"),
    ...contract("records.v2"),
  ];
  const unavailableV2 = [
    {
      url: "https://example.com/unavailable",
      state: "unavailable",
      failure: "rate-limited",
      stage: "source",
      extraction: { extractor: "direct-html", via: "direct" },
    },
    ...contract("unavailable.v1"),
    ...contract("unavailable.v2"),
  ];
  const attestV2 = (paths = []) => ({
    schemaVersion: 2,
    canonicalTree: git(docs, "rev-parse", "HEAD:content"),
    externalLinks: {
      candidates: recordsV2.length + unavailableV2.length,
      successful: recordsV2.length,
      unavailable: unavailableV2.length,
    },
    artifacts: [
      ...paths,
      "derived/external-links-unavailable.json",
      "derived/external-links.json",
    ].map((path) => ({ path, sha256: hash(readFileSync(join(docs, path))) })),
  });
  const buildRevision = (revision) =>
    spawnSync(process.execPath, [cli, "build", "--root", web], {
      ...buildOptions,
      env: { ...buildOptions.env, DOCS_CHECKOUT_REVISION: revision },
    });
  writeDerived("external-links.json", recordsV2);
  writeDerived("external-links-unavailable.json", unavailableV2);
  writeDerived("site-consumption.json", attestV2());
  const preparedV2 = commit(docs, "Prepared contract v2 Docs snapshot");
  const v2 = buildRevision(preparedV2);
  assert.equal(v2.status, 0, v2.stderr + v2.stdout);
  verifyBuiltAssets("/");
  const richV2 = readFileSync(
    join(web, "dist/articles/latest/index.html"),
    "utf8"
  );
  assert.ok(richV2.includes('content="' + preparedV2 + '"'));
  assert.ok(richV2.includes("Prepared metadata title"));
  for (const line of ["첫 번째 의미", "두 번째 의미", "세 번째 의미"])
    assert.ok(richV2.includes(line));
  assert.match(
    richV2,
    /<a href="https:\/\/example.com\/unavailable">Unavailable <strong>authored fallback<\/strong><\/a>/
  );
  for (const internal of ["extraction", "readray", "direct-html"])
    assert.ok(!richV2.includes(internal), `${internal} reached the page`);

  const refusedV2 = [];
  const refuse = (code, tamper) => {
    git(docs, "checkout", "--quiet", "--detach", preparedV2);
    tamper();
    const revision = commit(docs, `Tampered: ${code}`);
    const refused = buildRevision(revision);
    assert.notEqual(refused.status, 0, `${code}: tampered snapshot was built`);
    assert.ok(
      (refused.stderr + refused.stdout).includes(`[${code}]`),
      `${code}: ${refused.stderr + refused.stdout}`
    );
    refusedV2.push(code);
  };
  refuse("artifact-bytes-mismatch", () =>
    writeDerived("external-links.json", recordsV2.slice(1))
  );
  refuse("canonical-tree-mismatch", () =>
    writeFileSync(join(docs, "content/articles/latest.mdx"), mdx + "Changed\n")
  );
  refuse("candidate-coverage-invalid", () => {
    const value = attestV2();
    value.externalLinks.unavailable -= 1;
    writeDerived("site-consumption.json", value);
  });
  refuse("artifact-unattested", () => {
    const value = attestV2();
    value.artifacts.pop();
    writeDerived("site-consumption.json", value);
  });
  refuse("preview-source-mismatch", () => {
    const png = Buffer.alloc(33);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(png);
    png.writeUInt32BE(1200, 16);
    png.writeUInt32BE(630, 20);
    const imagePath = `derived/article-previews/${hash(png)}.png`;
    mkdirSync(join(docs, "derived/article-previews"));
    writeFileSync(join(docs, imagePath), png);
    writeDerived("article-previews.json", {
      schemaVersion: 1,
      records: [
        {
          sourcePath: "content/articles/latest.mdx",
          sourceSha256: hash("another revision of the article"),
          imagePath,
          sha256: hash(png),
          bytes: png.length,
          width: 1200,
          height: 630,
          mediaType: "image/png",
        },
      ],
    });
    writeDerived(
      "site-consumption.json",
      attestV2(["derived/article-previews.json", imagePath])
    );
  });
  console.log(
    JSON.stringify(
      {
        result: "PASS",
        staleGitlink: stale,
        resolvedDocsRevision: latest,
        latestCanonicalContent: true,
        linkCardWithPreparedMetadata: true,
        candidateUnavailableAuthoredFallback: true,
        nativeMarkdown: true,
        allArticleRevisionMarkers: true,
        canonicalSourcePreserved: true,
        buildNetwork: "blocked",
        absoluteBuiltAssets: ["/", nestedBase],
        attestationVersions: [1, 2],
        refusedV2,
      },
      null,
      2
    )
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
