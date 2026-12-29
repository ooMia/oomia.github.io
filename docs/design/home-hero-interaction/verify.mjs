// prototype.html을 실제 Chromium에서 검사한다. 저장소 최상위에서 실행한다.
//   node docs/design/home-hero-interaction/verify.mjs [스크린샷을 둘 폴더]
// Chromium은 `vp exec --filter web -- playwright install chromium`으로 받는다.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(
  new URL("../../../apps/web/package.json", import.meta.url)
);
const { chromium } = require("@playwright/test");
const target = new URL("./prototype.html", import.meta.url).href;

const SIZES = [
  { width: 320, height: 720 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 900 },
  { width: 1440, height: 1000 },
];

/** 화면에 보이는 것만 읽는다. 문자열로 넘겨 페이지 안에서 실행한다. */
const inspect = `(() => {
  const box = (selector) => {
    const r = document.querySelector(selector).getBoundingClientRect();
    return { selector, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  };
  const shown = (node) => getComputedStyle(node).visibility === "visible" && getComputedStyle(node).display !== "none";
  const paper = getComputedStyle(document.body).backgroundColor;
  return {
    overflow: document.documentElement.scrollWidth - innerWidth,
    boxes: ["h1", ".map", ".tags", ".reader", ".note", ".links"].map(box),
    cards: [...document.querySelectorAll(".cards li")].filter(shown).length,
    segments: [...document.querySelectorAll(".line")].filter(shown).reduce((sum, line) => sum + line.children.length, 0),
    drawn: [...document.querySelectorAll(".line")].filter(shown).flatMap((line) => [...line.children]).every((line) => parseFloat(getComputedStyle(line).strokeDashoffset) === 0),
    clipped: [...document.querySelectorAll(".cards li")].filter((card) => shown(card) && card.scrollHeight > card.parentElement.clientHeight).length,
    lit: [...document.querySelectorAll(".stars a")].filter((star) => getComputedStyle(star.firstElementChild).fill === getComputedStyle(document.querySelector("h1 em")).color).length,
    paper,
  };
})()`;

function overlaps(boxes) {
  const pairs = [];
  boxes.forEach((a, i) =>
    boxes.slice(i + 1).forEach((b) => {
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 1 && y > 1) pairs.push(`${a.selector} × ${b.selector}`);
    })
  );
  return pairs;
}

async function open(browser, options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const problems = [];
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type()))
      problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("request", (request) => {
    if (!/^(file|data):/.test(request.url())) problems.push(request.url());
  });
  await page.addInitScript(() => {
    globalThis.shifts = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        globalThis.shifts.push(entry.value);
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((list) => {
      globalThis.largest = list.getEntries().at(-1)?.element?.tagName;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  });
  await page.goto(target);
  return { context, page, problems };
}

const selected = (page) =>
  page.locator(".cards a[tabindex='0']").getAttribute("href");

/** 모든 태그를 차례로 고르며 글 수, 선, 켜진 점이 단추의 숫자와 맞는지 본다. */
async function everyTag(page) {
  const labels = page.locator(".tags label");
  for (let i = 0; i < (await labels.count()); i++) {
    const count = Number(await labels.nth(i).locator("small").textContent());
    await labels.nth(i).click();
    await page.waitForTimeout(1100);
    const state = await page.evaluate(inspect);
    const name = await labels.nth(i).textContent();
    assert.equal(state.cards, count, `${name}: 글 수`);
    assert.equal(state.lit, count, `${name}: 켜진 점`);
    assert.equal(state.segments, count - 1, `${name}: 선`);
    assert.equal(state.drawn, true, `${name}: 선이 끝까지 그려짐`);
    assert.equal(state.clipped, 0, `${name}: 잘린 글`);
    assert.ok(state.overflow <= 0, `${name}: 가로 넘침`);
  }
}

export async function verify(output) {
  if (output) await mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const report = { browser: browser.version(), views: [] };
  try {
    const views = SIZES.flatMap((viewport) =>
      ["light", "dark"].map(async (colorScheme) => {
        const { context, page, problems } = await open(browser, {
          viewport,
          colorScheme,
        });
        const before = await page.evaluate(inspect);
        const name = `${viewport.width}-${colorScheme}`;
        if (output)
          await page.screenshot({ path: join(output, `${name}.png`) });
        assert.ok(before.overflow <= 0, `${name}: 가로 넘침`);
        assert.deepEqual(overlaps(before.boxes), [], `${name}: 겹침`);
        await everyTag(page);
        const shift = await page.evaluate(() =>
          globalThis.shifts.reduce((sum, value) => sum + value, 0)
        );
        assert.ok(shift < 0.001, `${name}: 화면 밀림 ${shift}`);
        assert.equal(await page.evaluate(() => globalThis.largest), "H1", name);
        assert.deepEqual(problems, [], name);
        await context.close();
        return { name, shift, paper: before.paper };
      })
    );
    report.views = await Promise.all(views);

    // 키보드만으로 태그를 바꾸고, 다음 글로 옮기고, 링크에 닿는다.
    {
      const { context, page } = await open(browser, { viewport: SIZES[4] });
      // 링크 두 개를 지나면 태그다.
      for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
      const tag = () => page.locator(".tags :checked").inputValue();
      const first = await tag();
      await page.keyboard.press("ArrowLeft");
      assert.notEqual(await tag(), first, "화살표로 태그 변경");
      const start = await selected(page);
      await page.keyboard.press("Tab");
      while (
        (await page.evaluate(() => document.activeElement?.className)) !==
        "step needs-js"
      )
        await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      const next = await selected(page);
      assert.notEqual(next, start, "Enter로 다음 글");
      await page.waitForTimeout(800);
      await page.locator(".cards a[tabindex='0']").focus();
      assert.equal(
        await page.evaluate(() => document.activeElement?.getAttribute("href")),
        next
      );
      const seen = await page.evaluate(() => {
        const card = document.activeElement.getBoundingClientRect();
        const list = document.querySelector(".cards").getBoundingClientRect();
        return card.left >= list.left && card.right <= list.right;
      });
      assert.equal(seen, true, "고른 글이 목록 안에 보임");
      // 같은 글이 두 태그에 있으면 태그를 바꿔도 그 글에 머문다.
      await page.locator("[value='agent']").check({ force: true });
      const shared = await selected(page);
      await page.locator("[value='automation']").check({ force: true });
      const tags = await page
        .locator(`.cards a[href='${shared}']`)
        .locator("..")
        .getAttribute("data-t");
      if (tags?.split(" ").includes("automation"))
        assert.equal(await selected(page), shared, "겹치는 글 유지");
      await context.close();
    }

    // 손가락과 마우스로 점 근처를 누르면 같은 글이 골라지고 페이지는 그대로다.
    for (const touch of [true, false]) {
      const { context, page } = await open(browser, {
        viewport: SIZES[1],
        hasTouch: touch,
        isMobile: touch,
      });
      const last = page.locator(".stars [data-t~='automation']").last();
      const box = await last.boundingBox();
      const point = [box.x + box.width / 2 + 5, box.y + box.height / 2 + 5];
      if (touch) await page.touchscreen.tap(...point);
      else await page.mouse.click(...point);
      await page.waitForTimeout(900);
      assert.equal(await selected(page), await last.getAttribute("href"));
      assert.equal(page.url(), target);
      assert.match(await page.locator("output").textContent(), /12번째/);
      // 목록을 직접 넘기면 표시도 따라온다.
      await page.locator(".cards").evaluate((list) => {
        list.scrollTo({ left: 0, behavior: "instant" });
      });
      await page.waitForTimeout(500);
      assert.match(await page.locator("output").textContent(), /1번째/);
      await context.close();
    }

    // 동작 줄이기: 선과 색이 바로 바뀐다. 기본 설정에서도 반복 움직임은 없다.
    for (const reducedMotion of ["reduce", "no-preference"]) {
      const { context, page } = await open(browser, {
        viewport: SIZES[1],
        reducedMotion,
      });
      const running = () =>
        page.evaluate(() => document.getAnimations().length);
      assert.equal(await running(), 0, "불러온 직후");
      await page.locator(".tags label").nth(1).click();
      await page.waitForTimeout(50);
      if (reducedMotion === "reduce") assert.equal(await running(), 0);
      else assert.ok((await running()) > 0, "태그를 바꾸면 한 번 움직임");
      await page.waitForTimeout(1500);
      assert.equal(await running(), 0, "움직임이 끝남");
      await context.close();
    }

    // 스크립트를 끈 상태에서도 태그 선택과 글 링크가 남는다.
    {
      const { context, page, problems } = await open(browser, {
        viewport: SIZES[1],
        javaScriptEnabled: false,
      });
      const labels = page.locator(".tags label");
      for (let i = 0; i < (await labels.count()); i++) {
        await labels.nth(i).click();
        const count = Number(
          await labels.nth(i).locator("small").textContent()
        );
        assert.equal(await page.locator(".cards li:visible").count(), count);
      }
      assert.deepEqual(problems, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log(JSON.stringify(await verify(process.argv[2]), null, 2));
