import { expect, test } from "vite-plus/test";
import { readFileSync, writeSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { verify } from "./verify.mjs";
const require2 = createRequire(
  new URL("../../../apps/web/package.json", import.meta.url)
);
const { chromium } = require2("@playwright/test");
const notice = (title, value) => writeSync(1, `
::notice title=${title}::${JSON.stringify(value)}
`);
const median = (v) => v.sort((a, b) => a - b)[v.length >> 1];
test("prototype", { timeout: 3e5 }, async () => {
  const report = await verify();
  notice("prototype", report);
  expect(report.views).toHaveLength(10);
});
async function load(browser, url, mobile) {
  const context = await browser.newContext(
    mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 1e3 } }
  );
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  let bytes = 0;
  let requests = 0;
  cdp.on("Network.loadingFinished", (e) => {
    bytes += e.encodedDataLength;
    requests++;
  });
  if (mobile) {
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1638.4 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }
  await page.addInitScript(() => {
    const g = globalThis;
    g.cls = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) g.cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => {
      const e = l.getEntries().at(-1);
      g.lcp = [Math.round(e.startTime), e.element?.tagName, e.element?.className, Math.round(e.size)];
    }).observe({ type: "largest-contentful-paint", buffered: true });
  });
  await page.goto(url, { waitUntil: "load", timeout: 6e4 });
  await page.waitForTimeout(3e3);
  const out = await page.evaluate(() => {
    const g = globalThis;
    return { lcp: g.lcp, cls: g.cls, fcp: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0), height: document.documentElement.scrollHeight };
  });
  await context.close();
  return { ...out, bytes, requests };
}
test("measure", { timeout: 6e5 }, async () => {
  const html = readFileSync(new URL("./prototype.html", import.meta.url), "utf8");
  const without = html.replace(/<section class="sky"[\s\S]*?<\/section>/, "").replace(/\/\* ── 여기부터가[\s\S]*?새로 들어가는 부분 끝 ── \*\//, "").replace(/<script>[\s\S]*?<\/script>/, "");
  const server = createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-encoding": "gzip" });
    res.end(gzipSync(req.url === "/with" ? html : without, { level: 6 }));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const browser = await chromium.launch();
  try {
    const rows = {};
    for (let i = 0; i < 9; i++)
      for (const name of i % 2 ? ["with", "without"] : ["without", "with"])
        (rows[name] ??= []).push(await load(browser, `http://127.0.0.1:${port}/${name}`, true));
    notice("delta", Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, { lcp: median(v.map((x) => x.lcp[0])), lcps: v.map((x) => x.lcp[0]), element: v[0].lcp[1], fcp: median(v.map((x) => x.fcp)), cls: Math.max(...v.map((x) => x.cls)), bytes: v[0].bytes }])));
    for (const path of ["/", "/portfolio/", "/articles/tech/java/map/", "/articles/tech/log/mcp-web-stack-and-one-gateway/"])
      for (const mobile of [true, false]) {
        const v = [];
        for (let i = 0; i < 5; i++) v.push(await load(browser, `https://oomia.github.io${path}`, mobile));
        notice(`live ${path} ${mobile ? "390" : "1440"}`, { lcp: median(v.map((x) => x.lcp[0])), lcps: v.map((x) => x.lcp[0]), element: [...new Set(v.map((x) => `${x.lcp[1]}.${x.lcp[2]}`))], fcp: median(v.map((x) => x.fcp)), cls: median(v.map((x) => x.cls)), clsMax: Math.max(...v.map((x) => x.cls)), bytes: median(v.map((x) => x.bytes)), requests: median(v.map((x) => x.requests)), height: v[0].height });
      }
  } finally {
    await browser.close();
    server.close();
  }
});
