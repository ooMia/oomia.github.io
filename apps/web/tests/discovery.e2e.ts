import type { Page } from "@playwright/test";

import { expect, test } from "@playwright/test";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");
const cards = (page: Page) => page.locator("[data-article-card]:visible");
const category = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "카테고리" })
    .getByRole("button", { name: new RegExp(`^${name}`) });
const tag = (page: Page, name: string) =>
  page.locator(`[data-filter-tag="${name}"]`);
/** Narrow screens keep unselected tags behind one button. */
async function expandTags(page: Page) {
  const toggle = page.locator("[data-filter-tags-toggle]");
  if (await toggle.isVisible()) await toggle.click();
}
const search = (page: Page) => page.getByRole("dialog", { name: "글 검색" });
/** Docs changes independently, so expectations come from the built listing. */
const listing = (page: Page) =>
  page.locator("[data-article-card]").evaluateAll((nodes) =>
    nodes.map((node) => ({
      category: node.getAttribute("data-category")!,
      tags: node.getAttribute("data-tags")!.split(",").filter(Boolean),
      title: node.querySelector(".article-card-title")!.textContent!.trim(),
      href: node.querySelector(".article-card-title a")!.getAttribute("href")!,
    }))
  );
const tagPairs = (tags: Iterable<string>) => {
  const all = [...new Set(tags)];
  return all.flatMap((a) => all.filter((b) => b !== a).map((b) => [a, b]));
};

test("articles are grouped into descending year archives", async ({ page }) => {
  await page.goto(`${base}/`);
  const headings = await page
    .locator("[data-article-group] h3")
    .allTextContents();
  expect(headings.length).toBeGreaterThan(0);
  const years = headings.map((text) => {
    expect(text.trim()).toMatch(/^\d{4} ARCHIVE$/);
    return Number.parseInt(text, 10);
  });
  expect(years).toEqual([...years].sort((a, b) => b - a));
  const mismatched = await page
    .locator("[data-article-group]")
    .evaluateAll((groups) =>
      groups.flatMap((group) => {
        const year = group.querySelector("h3")!.textContent!.trim().slice(0, 4);
        return [...group.querySelectorAll("time")]
          .map((time) => time.textContent!.trim())
          .filter((date) => !date.startsWith(year));
      })
    );
  expect(mismatched).toEqual([]);
});

test(
  "category and tags combine with AND, and the URL reproduces them",
  { tag: "@compat" },
  async ({ page }) => {
    await page.goto(`${base}/`);
    const total = await cards(page).count();
    const articles = await listing(page);
    const count = (name: string, ...tags: string[]) =>
      articles.filter(
        (article) =>
          article.category === name &&
          tags.every((value) => article.tags.includes(value))
      ).length;
    const [name, first, second] = articles
      .flatMap((article) =>
        tagPairs(article.tags).map(([a, b]) => [article.category, a!, b!])
      )
      .find(([name, a, b]) => count(name!, a!, b!) < count(name!, a!)) as [
      string,
      string,
      string,
    ];
    await category(page, name).click();
    await expandTags(page);
    await tag(page, first).click();
    const oneTag = await cards(page).count();
    expect(oneTag).toBeLessThan(total);
    await tag(page, second).click();
    const both = await cards(page).count();
    expect(both).toBeGreaterThan(0);
    expect(both).toBeLessThan(oneTag);
    for (const card of await cards(page).all()) {
      await expect(card).toHaveAttribute("data-category", name);
      const tags = (await card.getAttribute("data-tags"))!.split(",");
      expect(tags).toEqual(expect.arrayContaining([first, second]));
    }
    const params = new URL(page.url()).searchParams;
    expect(params.get("category")).toBeTruthy();
    expect(params.get("tags")!.split(",").sort()).toEqual(
      [first, second].sort()
    );
    await expect(page.locator("[data-filter-count]")).toHaveText(
      `${both}개의 글`
    );

    await page.reload();
    await expect(cards(page)).toHaveCount(both);
    await expect(tag(page, second)).toHaveAttribute("aria-pressed", "true");

    await tag(page, second).click();
    await tag(page, first).click();
    await category(page, "전체").click();
    await expect(cards(page)).toHaveCount(total);
    expect(new URL(page.url()).search).toBe("");
  }
);

test("legacy tag links and unknown filter values stay usable", async ({
  page,
}) => {
  await page.goto(`${base}/?tag=%20java%20#recent-articles`);
  await expect(tag(page, "JAVA")).toHaveAttribute("aria-pressed", "true");
  const filtered = await cards(page).count();
  await page.goto(`${base}/?category=nope&tags=nope`);
  expect(await cards(page).count()).toBeGreaterThan(filtered);
});

test("an empty combination explains itself and offers a way out", async ({
  page,
}) => {
  await page.goto(`${base}/`);
  const articles = await listing(page);
  const [first, second] = tagPairs(articles.flatMap(({ tags }) => tags)).find(
    (pair) => !articles.some(({ tags }) => pair.every((x) => tags.includes(x!)))
  ) as [string, string];
  await page.goto(`${base}/?tags=${first},${second}`);
  await expect(cards(page)).toHaveCount(0);
  await expect(page.locator("[data-article-group]:visible")).toHaveCount(0);
  const empty = page.locator("[data-filter-empty]");
  await expect(empty).toContainText("조건에 맞는 글이 없습니다");
  for (const value of [first, second])
    await expect(empty).toContainText(`#${value}`);
  const relax = empty.getByRole("button", {
    name: new RegExp(`^#${second} 빼기 \\(\\d+\\)$`),
  });
  const promised = Number((await relax.textContent())!.match(/\((\d+)\)/)![1]);
  await relax.click();
  await expect(cards(page)).toHaveCount(promised);
  await expect(empty).toBeHidden();
  await expect(page.locator("#recent-articles")).toBeFocused();
});

test("cards keep the compact layout and prose styling stays in articles", async ({
  page,
}) => {
  await page.goto(`${base}/`);
  await expect(page.locator(".prose")).toHaveCount(0);
  // Only an article's own picture earns the space beside its title.
  const pictures = await page.locator(".article-card-icon img").count();
  expect(pictures).toBeGreaterThan(0);
  await expect(page.locator(".article-card-icon")).toHaveCount(pictures);
  for (const card of await cards(page).all()) {
    const icon = card.locator(".article-card-icon");
    const width = (await card.boundingBox())!.width;
    const copy = (await card.locator(".article-card-copy").boundingBox())!;
    if (await icon.count()) {
      const box = (await icon.boundingBox())!;
      expect([box.width, box.height]).toEqual([64, 64]);
    } else expect(copy.width).toBeCloseTo(width, 0);
    expect(await card.locator(".article-tags a").count()).toBeLessThanOrEqual(
      3
    );
    const lines = await card
      .locator(".article-card-description")
      .evaluate(
        (el) =>
          el.clientHeight / Number.parseFloat(getComputedStyle(el).lineHeight)
      );
    expect(lines).toBeLessThanOrEqual(2.1);
  }
  await page.locator(".article-card-title a").first().click();
  await expect(page.locator(".prose")).toHaveCount(1);
  expect(
    await page
      .locator(".prose")
      .evaluate((el) => [
        el.closest("[data-reading-body]") !== null,
        el.querySelector("header, .post-navigation, .article-tags") === null,
        getComputedStyle(el).wordBreak,
      ])
  ).toEqual([true, true, "keep-all"]);
});

test("listing remains complete without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(`${base}/`);
    expect(await cards(page).count()).toBeGreaterThan(0);
    await expect(page.locator(".filter-controls")).toBeHidden();
  } finally {
    await context.close();
  }
});

test(
  "search opens by shortcut and button, and is operable by keyboard",
  { tag: "@compat" },
  async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/api/search.json"))
        requests.push(request.url());
    });
    await page.goto(`${base}/`);
    await page.waitForLoadState("networkidle");
    // The index is a cost only for readers who search.
    expect(requests).toEqual([]);

    const opener = page.locator("[data-search-open]");
    await opener.click();
    await expect(search(page)).toBeVisible();
    const input = search(page).getByRole("combobox");
    await expect(input).toBeFocused();
    await input.fill("mcp");
    const options = search(page).getByRole("option");
    await expect(options.first()).toContainText(/mcp/i);
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
    await input.press("ArrowDown");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(input).toHaveAttribute(
      "aria-activedescendant",
      (await options.nth(1).getAttribute("id"))!
    );
    const href = await options.nth(1).getAttribute("href");
    await input.press("Enter");
    await expect.poll(() => new URL(page.url()).pathname).toBe(href);
    await page.waitForLoadState();

    await page.keyboard.press("Control+k");
    await expect(search(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(search(page)).toBeHidden();
    await opener.click();
    await page.mouse.click(5, 5);
    await expect(search(page)).toBeHidden();
    await expect(opener).toBeFocused();
  }
);

test("search tolerates Hangul input and reports misses and failures", async ({
  page,
}) => {
  await page.route("**/api/search.json", (route) => route.abort());
  await page.goto(`${base}/`);
  const word = (await listing(page))
    .flatMap(({ title }) => title.match(/[가-힣]{3,}/g) ?? [])
    .at(0)!;
  // With the Hangul IME on, the K key reports the letter it would compose.
  const shortcut = () =>
    page.evaluate(() =>
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ㅏ",
          code: "KeyK",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        })
      )
    );
  await shortcut();
  await expect(search(page)).toBeVisible();
  await expect(search(page).getByRole("status")).toContainText(
    "불러오지 못했습니다"
  );
  await page.keyboard.press("Escape");
  await page.unroute("**/api/search.json");

  await shortcut();
  const input = search(page).getByRole("combobox");
  await input.fill(word);
  await expect(search(page).getByRole("option").first()).toContainText(word);
  const before = page.url();
  // This Enter only commits the syllable being composed.
  await input.evaluate((el) =>
    el.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        isComposing: true,
        bubbles: true,
        cancelable: true,
      })
    )
  );
  await page.waitForTimeout(200);
  expect(page.url()).toBe(before);
  await input.fill("존재하지않는검색어");
  await expect(search(page).getByRole("status")).toHaveText(
    "검색 결과가 없습니다."
  );
});

test("previous and next links stay in the category, in date order", async ({
  page,
}) => {
  await page.goto(`${base}/`);
  const articles = await listing(page);
  const [name, series] = [
    ...Map.groupBy(articles, (article) => article.category),
  ]
    .map(([name, group]) => [name, group.map(({ href }) => href)] as const)
    .sort((a, b) => b[1].length - a[1].length)[0]!;
  expect(series.length).toBeGreaterThan(2);
  for (const [index, href] of series.entries()) {
    await page.goto(href);
    const navigation = page.locator(".post-navigation");
    await expect(navigation).toHaveAccessibleName(new RegExp(name));
    for (const [selector, target] of [
      ["a.newer", series[index - 1]],
      ["a.older", series[index + 1]],
    ] as const)
      if (target)
        await expect(navigation.locator(selector)).toHaveAttribute(
          "href",
          target
        );
      else await expect(navigation.locator(selector)).toHaveCount(0);
  }
});

test("header controls fit a 320px viewport on every page type", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of [
    "/",
    "/en/",
    "/articles/tech/log/woowa-precourse-utility/",
  ]) {
    await page.goto(`${base}${path}`);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(320);
    for (const control of [
      page.locator("[data-search-open]"),
      page.locator("[data-season-select]"),
      page.getByRole("button", { name: /밝기 전환|Switch light or dark/ }),
    ])
      await expect(control).toBeInViewport({ ratio: 1 });
  }
});
