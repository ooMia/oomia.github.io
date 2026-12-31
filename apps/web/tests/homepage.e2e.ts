import type { Page } from "@playwright/test";

import { expect, test } from "@playwright/test";
import { readdir, readFile } from "node:fs/promises";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");
const activitySelector = 'section[aria-labelledby="profile-activity"]';
const articlesSelector = 'section[aria-labelledby="recent-articles"]';
const gravatarUrl = "https://gravatar.com/oomia6.card";
const gravatarFixture = `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <style>html,body{margin:0;width:336px;height:402px}body{position:relative;background:#e3eafc}
  a{position:absolute;right:15px;bottom:15px}img{width:80px;height:80px}</style></head>
  <body><img alt="" src="https://gravatar.com/card-fixture.svg"><a href="https://gravatar.com/oomia6">View profile</a></body></html>`;

async function noOverflow(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
}

// Deterministic layout stress; this fixture does not establish provider availability.
async function mockGravatar(page: Page) {
  await page.route(gravatarUrl, (route) =>
    route.fulfill({ contentType: "text/html", body: gravatarFixture })
  );
  await page.route("https://gravatar.com/card-fixture.svg", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"/>',
    })
  );
}

test(
  "editorial homepage keeps discovery primary, contacts and shared theme",
  { tag: "@compat" },
  async ({ page }) => {
    await mockGravatar(page);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/`);
    await expect(page.locator("#homepage h1")).toHaveText(
      /Ideas into\s*systems\./
    );
    await expect(page.locator(".home-profile-intro")).toHaveText(
      "구조를 고민하고, 작게 실험하며, 오래 쓸 수 있는 소프트웨어를 만듭니다."
    );
    await expect(page).toHaveTitle("ooMia — 개발 기록과 실험");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      /ooMia/
    );
    const recent = page.getByRole("heading", { name: "기록", exact: true });
    await expect(recent).toBeVisible();
    expect(
      await recent.evaluate((el) =>
        Boolean(
          el.compareDocumentPosition(
            document.getElementById("profile-activity")!
          ) & Node.DOCUMENT_POSITION_FOLLOWING
        )
      )
    ).toBe(true);
    const contacts = page.getByRole("navigation", { name: "연락처" });
    for (const [name, href] of [
      ["GitHub", "https://github.com/ooMia"],
      ["LinkedIn", "https://www.linkedin.com/in/김현학/"],
      ["이메일 보내기", "mailto:dev@oomia.click"],
    ] as const) {
      const link = contacts.getByRole("link", { name, exact: true });
      await expect(link).toHaveAttribute("href", href!);
      await link.focus();
      await expect(link).toBeFocused();
    }
    await expect(page.locator(".home-report")).toHaveAttribute(
      "href",
      `${base}/reports/2026/`
    );
    const surfaces = () =>
      page.locator(".home-profile, .gravatar-surface").evaluateAll((items) =>
        items.map((el) => {
          const css = getComputedStyle(el);
          return [css.backgroundColor, css.borderTopColor, css.borderTopWidth];
        })
      );
    const light = await surfaces();
    expect(light).toHaveLength(2);
    expect(light[0]).toEqual(light[1]);
    expect(light[0]![2]).toBe("1px");
    await page.locator(activitySelector).scrollIntoViewIfNeeded();
    // Statistics are part of the built page, never remote badge images.
    await expect(page.locator(`${activitySelector} img`)).toHaveCount(0);
    const activity = page.locator(activitySelector);
    await expect(activity.locator("[data-activity]")).toHaveCount(1);
    await expect(
      activity.getByRole("link", { name: "GitHub", exact: true })
    ).toHaveAttribute("href", "https://github.com/ooMia");
    await noOverflow(page);
    await page.getByRole("button", { name: "밝기 전환" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    const dark = await surfaces();
    expect(dark[0]).toEqual(dark[1]);
    expect(dark[0]![0]).not.toBe(light[0]![0]);
    expect(dark[0]![1]).not.toBe(light[0]![1]);
    await noOverflow(page);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect(errors).toEqual([]);
  }
);

test("the hero links the portfolio within the first screen", async ({
  page,
}) => {
  await mockGravatar(page);
  await page.goto(`${base}/`);
  const link = page.getByRole("link", {
    name: "포트폴리오: 문제 해결 사례와 결과",
  });
  await expect(link).toHaveAttribute("href", `${base}/portfolio/`);
  await expect(link).toBeInViewport({ ratio: 1 });
  await noOverflow(page);
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`${base}/portfolio/$`));
  await expect(page).toHaveTitle(/포트폴리오/);
});

test("cards use an eyebrow, grouped years and consolidated tags", async ({
  page,
}) => {
  await mockGravatar(page);
  await page.goto(`${base}/`);
  // No reverse list numbers remain.
  await expect(page.locator(".home-story-number")).toHaveCount(0);
  await expect(page.locator("[data-article-group]")).not.toHaveCount(0);
  for (const group of await page.locator("[data-article-group]").all()) {
    await expect(group.locator("h3")).not.toBeEmpty();
    expect(await group.locator("[data-article-card]").count()).toBeGreaterThan(
      0
    );
  }
  // Eyebrow (date · reading time) precedes the title, then the description.
  const order = await page
    .locator(".article-card-copy")
    .first()
    .evaluate((copy) => {
      const eyebrow = copy.querySelector(".article-card-meta");
      const title = copy.querySelector(".article-card-title");
      const description = copy.querySelector(".article-card-description");
      const tags = copy.querySelector(".article-tags");
      const follows = (a: Element | null, b: Element | null) =>
        Boolean(
          a &&
          b &&
          a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
        );
      return {
        eyebrowHasTime: Boolean(eyebrow?.querySelector("time")),
        eyebrowHasReading: /\d+\s*분 읽기/.test(eyebrow?.textContent ?? ""),
        eyebrowBeforeTitle: follows(eyebrow, title),
        titleBeforeDescription: follows(title, description),
        descriptionBeforeTags: follows(description, tags),
      };
    });
  expect(order).toEqual({
    eyebrowHasTime: true,
    eyebrowHasReading: true,
    eyebrowBeforeTitle: true,
    titleBeforeDescription: true,
    descriptionBeforeTags: true,
  });
  // The filter offers exactly the tags on the published cards, including singletons.
  const tags = new Set<string>();
  for (const card of await page.locator("[data-article-card]").all()) {
    await expect(card.locator(".article-card-category")).toHaveText(
      (await card.getAttribute("data-category"))!
    );
    const badges = card.locator('.article-tags a[href*="?tags="]');
    expect(await badges.count()).toBeLessThanOrEqual(3);
    const labels = await badges.allTextContents();
    expect(labels).toEqual(
      (await card.getAttribute("data-tags"))!
        .split(",")
        .filter(Boolean)
        .map((tag) => "#" + tag)
    );
    for (const label of labels) tags.add(label.slice(1));
  }
  const available = await page
    .locator("[data-filter-tag]")
    .evaluateAll((items) =>
      items.map((el) => el.getAttribute("data-filter-tag"))
    );
  expect(available).toHaveLength(tags.size);
  expect(new Set(available)).toEqual(tags);
});

test("category and tag filters preserve the URL, year groups and empty reset", async ({
  page,
}) => {
  await mockGravatar(page);
  await page.goto(`${base}/`);
  const tabs = page.getByRole("group", { name: "카테고리", exact: true });
  const java = tabs.getByRole("button", { name: /^Java & Engineering/ });
  await java.click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("category"))
    .toBe("java-engineering");
  await expect(java).toHaveAttribute("aria-pressed", "true");
  const groups = page.locator("[data-article-group]:visible");
  expect(await groups.count()).toBeGreaterThan(0);
  for (const group of await groups.all()) {
    const cards = group.locator("[data-article-card]:visible");
    expect(await cards.count()).toBeGreaterThan(0);
    for (const card of await cards.all())
      await expect(card).toHaveAttribute("data-category", "Java & Engineering");
  }
  // Choose a published tag absent from this category, without baking in tag counts.
  const absent = await page.evaluate(() => {
    const used = new Set(
      [
        ...document.querySelectorAll("[data-article-card]:not([hidden])"),
      ].flatMap((card) => card.getAttribute("data-tags")!.split(","))
    );
    return [...document.querySelectorAll("[data-filter-tag]")]
      .map((tag) => tag.getAttribute("data-filter-tag")!)
      .find((tag) => !used.has(tag));
  });
  expect(absent).toBeTruthy();
  const narrow = page.locator("[data-filter-tags-toggle]");
  if (await narrow.isVisible()) await narrow.click();
  await page.locator(`[data-filter-tag="${absent}"]`).press("Enter");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("tags"))
    .toBe(absent);
  const empty = page.locator("[data-filter-empty]");
  await expect(empty).toBeVisible();
  await expect(empty).toContainText(
    `Java & Engineering + #${absent} 조건에 맞는 글이 없습니다`
  );
  await expect(groups).toHaveCount(0);
  await page.getByRole("button", { name: "필터 초기화" }).click();
  await expect.poll(() => new URL(page.url()).search).toBe("");
  await expect(empty).toBeHidden();
  await expect(groups.first()).toBeVisible();
  await java.click();
  await page.reload();
  await expect(java).toHaveAttribute("aria-pressed", "true");
  await page.goto(`${base}/?tag=java#recent-articles`);
  await expect(page.locator('[data-filter-tag="JAVA"]')).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await noOverflow(page);
});

test("Gravatar official card keeps its lazy iframe contract and reserved geometry", async ({
  page,
}) => {
  await mockGravatar(page);
  // Native lazy loading is allowed to start within the browser's preload
  // margin. At this narrow viewport the real homepage places Activity well
  // below that margin; a short desktop layout may legitimately load earlier.
  await page.setViewportSize({ width: 320, height: 844 });
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith("https://gravatar.com/"))
      requests.push(request.url());
  });
  await page.goto(`${base}/`);
  await page.waitForLoadState("networkidle");

  const frame = page.getByTitle("gravatar card");
  await expect(frame).toHaveAttribute("src", gravatarUrl);
  await expect(frame).toHaveAttribute("loading", "lazy");
  await expect(frame).not.toHaveAttribute("srcdoc");
  const reserved = await frame.locator("..").boundingBox();
  expect(reserved!.height).toBeGreaterThan(0);

  await frame.scrollIntoViewIfNeeded();
  const profile = page
    .frameLocator('iframe[title="gravatar card"]')
    .getByRole("link", { name: "View profile" });
  await expect(profile).toBeVisible();
  expect(requests).toContain(gravatarUrl);
  expect(requests).toContain("https://gravatar.com/card-fixture.svg");
  const loaded = await frame.locator("..").boundingBox();
  expect(loaded!.height).toBeCloseTo(reserved!.height, 1);
  await noOverflow(page);

  await page.setViewportSize({ width: 1440, height: 1000 });
  // The card uses the deliberate 336×402 viewport (not oEmbed's 351×436).
  await expect.poll(async () => (await frame.boundingBox())!.width).toBe(336);
  await page.setViewportSize({ width: 320, height: 844 });
  await frame.scrollIntoViewIfNeeded();
  await expect
    .poll(async () => (await frame.boundingBox())!.width)
    .toBeLessThanOrEqual(320);
  const frameBox = await frame.boundingBox();
  const linkBox = await profile.boundingBox();
  expect(linkBox!.x).toBeGreaterThanOrEqual(frameBox!.x);
  expect(linkBox!.x + linkBox!.width).toBeLessThanOrEqual(
    frameBox!.x + frameBox!.width + 1
  );
  expect(linkBox!.y + linkBox!.height).toBeLessThanOrEqual(
    frameBox!.y + frameBox!.height + 1
  );
  const geometry = await frame.evaluate((element) => ({
    width: Number((element as HTMLIFrameElement).width),
    height: Number((element as HTMLIFrameElement).height),
  }));
  expect(frameBox!.height / frameBox!.width).toBeCloseTo(
    geometry.height / geometry.width,
    2
  );
  await noOverflow(page);
});

test("Gravatar profile remains reachable without site JavaScript", async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 844 },
  });
  try {
    const page = await context.newPage();
    await mockGravatar(page);
    await page.goto(`${base}/`);
    const profile = page
      .locator(activitySelector)
      .getByRole("link", { name: "Gravatar 프로필", exact: true });
    await expect(profile).toHaveAttribute(
      "href",
      "https://gravatar.com/oomia6"
    );
    await profile.scrollIntoViewIfNeeded();
    await expect(profile).toBeVisible();
    await expect(page.getByTitle("gravatar card")).toHaveAttribute(
      "src",
      gravatarUrl
    );
    await noOverflow(page);
  } finally {
    await context.close();
  }
});

test("email keyboard activation", async ({ page }) => {
  await mockGravatar(page);
  await page.goto(`${base}/`);
  const contacts = page.getByRole("navigation", { name: "연락처" });
  // Verify activation without leaving the test or opening the OS mail client.
  await contacts.evaluate((el) =>
    el.addEventListener("click", (event) => {
      event.preventDefault();
      const target =
        event.target instanceof Element ? event.target.closest("a") : null;
      el.setAttribute("data-activated", target?.getAttribute("href") ?? "");
    })
  );
  await contacts
    .getByRole("link", { name: "이메일 보내기", exact: true })
    .press("Enter");
  await expect(contacts).toHaveAttribute(
    "data-activated",
    "mailto:dev@oomia.click"
  );
});

test("discovery metadata agrees with canonical article pages and ordering", async ({
  page,
}) => {
  await mockGravatar(page);
  await page.goto(`${base}/`);
  // This check opens every original once, including the large illustrated articles.
  test.slow();
  const entries = await page
    .locator("[data-article-card]")
    .evaluateAll((nodes) =>
      nodes.map((node) => ({
        href: node
          .querySelector(".article-card-title a")!
          .getAttribute("href")!,
        title: node.querySelector(".article-card-title")!.textContent!.trim(),
        description: node
          .querySelector(".article-card-description")!
          .textContent!.trim(),
        date: node.querySelector("time")?.getAttribute("datetime"),
        reading: Number(
          node.textContent!.match(/(\d+)\s*(?:min read|분 읽기)/)![1]
        ),
        category: node
          .querySelector(".article-card-category")!
          .textContent!.trim(),
        tags: [
          ...new Set(
            Array.from(
              node.querySelectorAll<HTMLAnchorElement>('a[href*="?tags="]')
            ).map((link) => new URL(link.href).searchParams.get("tags"))
          ),
        ],
      }))
    );
  expect(entries.length).toBeGreaterThan(0);
  const builtArticles = (
    await readdir("dist/articles", { recursive: true })
  ).filter((file) => file.endsWith("index.html"));
  const drafts = [];
  for (const file of builtArticles)
    if (
      /<meta name="robots" content="noindex/.test(
        await readFile(`dist/articles/${file}`, "utf8")
      )
    )
      drafts.push(file.replaceAll("\\", "/").replace(/index\.html$/, ""));
  expect(new Set(entries.map((entry) => entry.href)).size).toBe(
    builtArticles.length - drafts.length
  );
  expect(await page.locator(`${articlesSelector} [rel="author"]`).count()).toBe(
    0
  );
  await expect(page.locator(articlesSelector)).not.toContainText("Updated");
  const expected = [...entries].sort((a, b) => {
    if (a.date && b.date && a.date !== b.date)
      return Date.parse(b.date) - Date.parse(a.date);
    if (Boolean(a.date) !== Boolean(b.date)) return a.date ? -1 : 1;
    return a.href < b.href ? -1 : a.href > b.href ? 1 : 0;
  });
  expect(entries).toEqual(expected);
  for (const entry of entries) {
    await page.goto(entry.href);
    const header = page.locator("article header");
    await expect(header.locator("h1")).toHaveText(entry.title);
    await expect(header.locator(".article-description")).toHaveText(
      entry.description
    );
    expect(
      Number(
        (await header.textContent())!.match(/(\d+)\s*(?:min read|분 읽기)/)![1]
      )
    ).toBe(entry.reading);
    if (entry.date)
      await expect(header.locator("time").first()).toHaveAttribute(
        "datetime",
        entry.date
      );
    const tags = await header
      .locator('a[href*="?tags="]')
      .evaluateAll((links) => [
        ...new Set(
          links.map((link) =>
            new URL((link as HTMLAnchorElement).href).searchParams.get("tags")
          )
        ),
      ]);
    expect(tags).toEqual(entry.tags);
    await expect(header.locator(".article-eyebrow")).toHaveText(
      `FIELD NOTES / ${entry.category}`
    );
  }
  // A draft is reachable only at its own URL, and leads to no neighbor.
  for (const draft of drafts) {
    const url = `${base}/articles/${draft}`;
    expect(entries.map(({ href }) => href)).not.toContain(url);
    expect((await page.goto(url))!.status()).toBe(200);
    await expect(page.locator("article header h1")).not.toBeEmpty();
    await expect(page.locator(".post-navigation")).toHaveCount(0);
  }
});

test(
  "locale navigation opens the same article and returns to its original",
  { tag: "@compat" },
  async ({ page }) => {
    await mockGravatar(page);
    await page.goto(`${base}/`);
    const originalTitle = await page
      .locator(".article-card-title")
      .first()
      .textContent();
    const originalUrl = await page
      .locator(".article-card-title a")
      .first()
      .getAttribute("href");
    await page
      .getByRole("link", { name: "EN, Switch to English", exact: true })
      .press("Enter");
    await expect.poll(() => new URL(page.url()).pathname).toBe(`${base}/en/`);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator(".home-language-notice")).toContainText(
      /English translations/i
    );
    await expect(
      page.getByRole("link", { name: "Gravatar profile", exact: true })
    ).toHaveAttribute("href", "https://gravatar.com/oomia6");
    const title = page.locator(".article-card-title").first();
    const language = await title.getAttribute("lang");
    expect(["ko", "en"]).toContain(language);
    const localizedTitle = await title.textContent();
    const link = title.getByRole("link");
    await expect(link).toHaveAttribute(
      "href",
      originalUrl!.replace(`${base}/articles/`, `${base}/en/articles/`)
    );
    await link.click();
    await expect(page.locator("article header h1")).toHaveText(localizedTitle!);
    await expect(page.locator("[data-reading-body]")).toHaveAttribute(
      "lang",
      language!
    );
    await expect(page.locator(".article-translation-notice")).toContainText(
      /AI-translated|English translation is not available/
    );
    await page
      .getByRole("link", { name: "View original", exact: true })
      .click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(originalUrl);
    await expect(page.locator("html")).toHaveAttribute("lang", "ko-KR");
    await expect(page.locator("article header h1")).toHaveText(originalTitle!);
  }
);
