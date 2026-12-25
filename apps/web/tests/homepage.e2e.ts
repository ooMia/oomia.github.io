import type { Page } from "@playwright/test";

import { expect, test } from "@playwright/test";
import { readdir } from "node:fs/promises";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");
const activitySelector = 'section[aria-labelledby="profile-activity"]';
const articlesSelector = 'section[aria-labelledby="recent-articles"]';
const gravatarUrl = "https://gravatar.com/oomia6.card";
const gravatarFixture = `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <style>html,body{margin:0;width:351px;height:436px}body{position:relative;background:#e3eafc}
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
    const recent = page.getByRole("heading", { name: "글", exact: true });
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
    await page.locator(activitySelector).scrollIntoViewIfNeeded();
    // Statistics are part of the built page, never remote badge images.
    await expect(page.locator(`${activitySelector} img`)).toHaveCount(0);
    for (const [name, href] of [
      ["GitHub", "https://github.com/ooMia"],
      ["solved.ac", "https://solved.ac/profile/hs1891179"],
    ] as const)
      await expect(
        page.locator(activitySelector).getByRole("link", { name, exact: true })
      ).toHaveAttribute("href", href);
    await noOverflow(page);
    await page.getByRole("button", { name: "Toggle Theme" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await noOverflow(page);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect(errors).toEqual([]);
  }
);

test("Gravatar official card defers its document and images until nearby", async ({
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
  expect(reserved!.y).toBeGreaterThan(844 + 3000);
  expect(requests).toEqual([]);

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
  await expect.poll(async () => (await frame.boundingBox())!.width).toBe(351);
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
      .getByRole("link", { name: "Gravatar profile", exact: true });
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
  expect(new Set(entries.map((entry) => entry.href)).size).toBe(
    builtArticles.length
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
      .getByRole("link", { name: "Switch to English", exact: true })
      .press("Enter");
    await expect.poll(() => new URL(page.url()).pathname).toBe(`${base}/en/`);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator(".home-language-notice")).toContainText(
      /English translations/i
    );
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
