// Run in apps/web against the offline static build served at SITE_ORIGIN.
// The test blocks navigation only after observing native anchor activation.
const { chromium } = require(process.cwd() + "/node_modules/@playwright/test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const origin = new URL(process.env.SITE_ORIGIN).origin;
const route = "/articles/tech/log/publishing-platform-1/";
const results = [];
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL,
  });
  try {
    for (const mobile of [false, true])
      for (const colorScheme of ["light", "dark"]) {
        const width = mobile ? 390 : 1440;
        const context = await browser.newContext({
          viewport: { width, height: mobile ? 844 : 1000 },
          colorScheme,
          hasTouch: mobile,
          isMobile: mobile,
          serviceWorkers: "block",
        });
        const result = {
          width,
          colorScheme,
          externalRequests: 0,
          localRequests: 0,
          activations: 0,
        };
        await context.route("**/*", (r) => {
          if (new URL(r.request().url()).origin === origin) {
            result.localRequests++;
            return r.continue();
          }
          result.externalRequests++;
          return r.abort();
        });
        const page = await context.newPage();
        page.setDefaultTimeout(4000);
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await page.goto(origin + route, { waitUntil: "networkidle" });
        await page.evaluate(() => document.fonts.ready);
        assert(
          await page.evaluate(
            (mode) => document.documentElement.classList.contains(mode),
            colorScheme
          )
        );
        await page.evaluate(() => {
          window.actions = [];
          window.addEventListener("click", (event) => {
            const link = event.target.closest("a");
            if (link) {
              window.actions.push([link.href, event.defaultPrevented]);
              event.preventDefault();
            }
          });
        });
        const panel = page.locator(".link-sidebar");
        const card = page.locator(".article-body a.link-card").first();
        const inline = page
          .locator('.article-body a[href="https://payloadcms.com/"]')
          .first();
        for (const [name, link] of [
          ["card", card],
          ["inline", inline],
        ]) {
          await link.evaluate((el) =>
            el.scrollIntoView({ block: "center", behavior: "instant" })
          );
          const href = await link.evaluate((el) => el.href);
          if (!mobile) {
            await link.hover();
            await panel.waitFor();
            assert.equal(
              await panel.locator(":scope > a").getAttribute("href"),
              href
            );
            assert.match(await panel.innerText(), /생성된 요약/);
            assert.match(
              await panel.locator("time").innerText(),
              /^\d{4}-\d\d-\d\d$/
            );
            assert.equal(await panel.locator("script,img,iframe").count(), 0);
            assert.equal(
              await panel
                .locator("h2")
                .evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
              true
            );
            await page.waitForTimeout(200);
          }
          if (!mobile || name === "card")
            await page.screenshot({
              path:
                __dirname +
                "/" +
                width +
                "-" +
                colorScheme +
                "-" +
                name +
                ".png",
            });
          if (mobile) {
            await link.tap();
            assert.equal(await panel.count(), 0);
          } else {
            await panel.hover();
            await page.waitForTimeout(220);
            assert.equal(await panel.count(), 1);
            await page.mouse.move(2, 2);
            await page.waitForTimeout(220);
            assert.equal(await panel.count(), 0);
            await link.focus();
            await panel.waitFor();
            await page.keyboard.press("Tab");
            assert(
              await panel.evaluate((el) => el.contains(document.activeElement))
            );
            await page.keyboard.press("Escape");
            assert.equal(await panel.count(), 0);
            assert(await link.evaluate((el) => el === document.activeElement));
            await page.keyboard.press("Enter");
            await link.click();
          }
          const actions = await page.evaluate(() => window.actions.splice(0));
          assert.deepEqual(actions, Array(mobile ? 1 : 2).fill([href, false]));
          result.activations += actions.length;
        }
        if (!mobile) {
          await panel.waitFor();
          await page.setViewportSize({ width: 390, height: 844 });
          await panel.waitFor({ state: "detached" });
        }
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          )
        );
        assert.deepEqual(errors, []);
        assert.equal(result.externalRequests, 0);
        results.push(result);
        console.log(result);
        await context.close();
      }
    fs.writeFileSync(
      __dirname + "/requests.json",
      JSON.stringify({ route, chromium: browser.version(), results }, null, 2)
    );
  } finally {
    await browser.close();
  }
})();
