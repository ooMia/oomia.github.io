import { fromHtml } from "hast-util-from-html";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";

// Discovery files are read by crawlers and feed readers, not by the pages that
// verify-built-site.mjs follows, so a lost base path here breaks silently.
const output = fileURLToPath(new URL("../dist/", import.meta.url));
const origin = new URL(process.env.SITE_URL ?? "http://localhost:4321").origin;
const base = (process.env.BASE_PATH ?? "").replace(/^\/+|\/+$/g, "");
const root = `${origin}/${base ? `${base}/` : ""}`;

/** Strict UTF-8: a replacement character must fail instead of being published. */
const read = (file) =>
  new TextDecoder("utf-8", { fatal: true }).decode(
    readFileSync(join(output, file))
  );

function decodeText(text, file) {
  assert.doesNotMatch(
    text,
    /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/i,
    `${file}: unescaped ampersand`
  );
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (_, entity) =>
    entity[0] === "#"
      ? String.fromCodePoint(Number(entity.slice(1).replace(/^x/i, "0x")))
      : named[entity]
  );
}

/** Minimal well-formedness parser for the generated, DTD-free XML files. */
function parseXml(file) {
  const source = read(file);
  const token =
    /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[(?<cdata>[\s\S]*?)\]\]>|<(?<close>\/?)(?<name>[\w:.-]+)(?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*(?<empty>\/?)>|(?<text>[^<]+)/y;
  const document = { name: "#document", children: [], text: "" };
  const stack = [document];
  while (token.lastIndex < source.length) {
    const position = token.lastIndex;
    const match = token.exec(source);
    assert.ok(match, `${file}: malformed XML at character ${position}`);
    const { cdata, close, name, empty, text } = match.groups;
    const parent = stack.at(-1);
    if (cdata !== undefined) parent.text += cdata;
    else if (text !== undefined) parent.text += decodeText(text, file);
    else if (close)
      assert.equal(stack.pop().name, name, `${file}: mismatched </${name}>`);
    else if (name) {
      const node = { name, children: [], text: "" };
      parent.children.push(node);
      if (!empty) stack.push(node);
    }
  }
  assert.equal(stack.length, 1, `${file}: unclosed <${stack.at(-1).name}>`);
  assert.equal(document.children.length, 1, `${file}: expected one root`);
  return document.children[0];
}
const childrenOf = (node, name) =>
  node.children.filter((child) => child.name === name);
const textOf = (node, name) => {
  const [child, ...rest] = childrenOf(node, name);
  assert.ok(child && rest.length === 0, `Expected one <${name}>`);
  return child.text.trim();
};

/** Read what each page itself declares: canonical, indexability and feed links. */
function readPage(file) {
  const found = { anchors: [], links: [], robots: "", image: undefined };
  const visit = (node) => {
    if (node.tagName === "link") found.links.push(node.properties);
    if (node.tagName === "a") found.anchors.push(node.properties.href);
    if (node.tagName === "meta" && node.properties.name === "robots")
      found.robots = node.properties.content;
    if (node.tagName === "meta" && node.properties.property === "og:image")
      found.image = node.properties.content;
    node.children?.forEach(visit);
  };
  visit(fromHtml(read(file)));
  const canonical = found.links.filter(({ rel }) => rel?.includes("canonical"));
  assert.ok(canonical.length <= 1, `${file}: multiple canonical links`);
  return {
    route: file.replaceAll(sep, "/").replace(/index\.html$/, ""),
    canonical: canonical[0]?.href,
    indexable: !/\bnoindex\b/.test(found.robots),
    image: found.image,
    feeds: found.links.filter(({ type }) => type === "application/rss+xml"),
    anchors: found.anchors,
  };
}
const pages = readdirSync(output, { recursive: true })
  .map(String)
  .filter((file) => file.endsWith(".html"))
  .map(readPage);
const originals = pages.filter(({ route }) => route.startsWith("articles/"));
assert.ok(originals.length > 0, "Original Articles must exist");
for (const { route, canonical } of originals)
  assert.equal(canonical, `${root}${route}`, `${route}: canonical URL`);
const canonicalArticles = originals
  .filter(({ indexable }) => indexable)
  .map(({ canonical }) => canonical);
// A draft stays at its own URL; every listing the Site generates leaves it out.
const drafts = originals.filter(({ indexable }) => !indexable);
for (const file of [
  "index.html",
  "en/index.html",
  "timeline/index.html",
  "api/search.json",
  "en/api/search.json",
  "llms.txt",
  "rss.xml",
]) {
  const listing = read(file);
  for (const { route } of drafts)
    assert.ok(!listing.includes(`/${route}`), `${file}: lists draft ${route}`);
}
const sorted = (values) => [...values].sort((a, b) => a.localeCompare(b, "en"));

const sitemapUrl = `${root}sitemap-index.xml`;
assert.deepEqual(
  read("robots.txt").split("\n").filter(Boolean),
  ["User-agent: *", "Allow: /", `Sitemap: ${sitemapUrl}`],
  "robots.txt must allow all crawlers and link the deployed sitemap"
);

const index = parseXml("sitemap-index.xml");
assert.equal(index.name, "sitemapindex");
const sitemapPages = childrenOf(index, "sitemap").flatMap((entry) => {
  const loc = textOf(entry, "loc");
  assert.ok(loc.startsWith(root), `Sitemap outside deployment base: ${loc}`);
  const sitemap = parseXml(loc.slice(root.length));
  assert.equal(sitemap.name, "urlset");
  return childrenOf(sitemap, "url").map((url) => textOf(url, "loc"));
});
assert.deepEqual(
  sorted(sitemapPages),
  sorted(
    pages
      .filter(({ indexable }) => indexable)
      .map(({ route, canonical }) => canonical ?? `${root}${route}`)
  ),
  "Sitemap must list every indexable page once, at its canonical URL"
);

const llms = read("llms.txt");
assert.match(
  llms,
  /^# \S.*\n\n> \S.*\n/,
  "llms.txt must open with a title and summary"
);
const [siteSection, articleSection] = llms.split("\n## Articles\n");
assert.ok(articleSection, "llms.txt must have an Articles section");
const listLinks = (section) =>
  section
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) => {
      const link = /^- \[(?:\\.|[^\\[\]])+\]\((\S+)\): \S/.exec(line);
      assert.ok(link, `llms.txt: invalid link entry: ${line}`);
      return link[1];
    });
for (const link of listLinks(siteSection)) {
  assert.ok(link.startsWith(root), `llms.txt: URL outside base: ${link}`);
  assert.ok(
    existsSync(join(output, link.slice(root.length) || "index.html")),
    `llms.txt: missing target: ${link}`
  );
}
const llmsArticles = listLinks(articleSection);
assert.deepEqual(
  sorted(llmsArticles),
  sorted(canonicalArticles),
  "llms.txt must list each canonical original once"
);

const rss = parseXml("rss.xml");
assert.equal(rss.name, "rss");
const [channel] = childrenOf(rss, "channel");
assert.equal(textOf(channel, "link"), root, "Feed must link the deployed Site");
for (const name of ["title", "description"])
  assert.ok(textOf(channel, name), `Feed is missing its ${name}`);
const feedArticles = childrenOf(channel, "item").map((item) => {
  const link = textOf(item, "link");
  for (const name of ["title", "description"])
    assert.ok(textOf(item, name), `Feed item is missing its ${name}: ${link}`);
  assert.equal(textOf(item, "guid"), link, `Feed item identity: ${link}`);
  if (childrenOf(item, "pubDate").length > 0)
    assert.ok(
      Number.isFinite(Date.parse(textOf(item, "pubDate"))),
      `Feed item date: ${link}`
    );
  assert.equal(
    childrenOf(item, "content:encoded").length,
    0,
    `Feed items carry summaries only: ${link}`
  );
  return link;
});
assert.deepEqual(
  feedArticles,
  llmsArticles,
  "Feed must list the same canonical originals in the Site's order"
);
const feedUrl = `${root}rss.xml`;
// Complete documents from the archive, outside the Site layout that owns
// the feed links.
const standaloneRoutes = new Set(["portfolio/", "timeline/"]);
for (const { route, feeds, anchors, canonical, image, indexable } of pages) {
  if (standaloneRoutes.has(route)) continue;
  if (indexable) {
    assert.equal(canonical, `${root}${route}`, `/${route}: canonical URL`);
    assert.ok(image, `/${route}: a shared link needs its image`);
  }
  assert.deepEqual(
    feeds.map(({ href }) => href),
    [feedUrl],
    `/${route}: head must advertise the one feed`
  );
  assert.ok(
    anchors.includes(new URL(feedUrl).pathname),
    `/${route}: footer must link the feed`
  );
}
console.log(
  `Discovery verified under ${root}: ${sitemapPages.length} sitemap URLs, ${llmsArticles.length} llms.txt Articles, ${feedArticles.length} feed items, ${drafts.length} unlisted drafts`
);
