import { expect, test } from "@playwright/test";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");

for (const locale of ["ko", "en"] as const) {
  test(`${locale} Home keeps prose fonts off its loading path and prioritizes its cover`, async ({
    page,
  }) => {
    await page.goto(`${base}/${locale === "en" ? "en/" : ""}`);
    await page.evaluate(() => document.fonts.ready);
    const families = await page.evaluate(() =>
      [...document.fonts].map((font) => font.family.replaceAll(/["']/g, ""))
    );
    expect(families.some((name) => name.startsWith("Workshop Display"))).toBe(
      true
    );
    expect(families.some((name) => /Gowun|Literata|Geist/.test(name))).toBe(
      false
    );
    const preloads = page.locator('link[rel="preload"][as="font"]');
    expect(await preloads.count()).toBeGreaterThan(0);
    for (const preload of await preloads.all()) {
      const href = await preload.getAttribute("href");
      expect(new URL(href!, page.url()).origin).toBe(
        new URL(page.url()).origin
      );
      await expect(preload).toHaveAttribute("crossorigin");
    }

    const cover = page.locator(".home-featured .home-cover img");
    await expect(cover).toHaveAttribute("loading", "eager");
    await expect(cover).toHaveAttribute("fetchpriority", "high");
    await expect(cover).toHaveAttribute("width", "400");
    await expect(cover).toHaveAttribute("height", "260");
    for (const image of await page
      .locator(".home-story .home-cover img")
      .all()) {
      await expect(image).toHaveAttribute("loading", "lazy");
      await expect(image).not.toHaveAttribute("fetchpriority", "high");
    }

    const articleUrl = await page
      .locator(".home-featured .home-cover")
      .getAttribute("href");
    await page.goto(articleUrl!);
    await page.evaluate(() => document.fonts.ready);
    const articleFamilies = await page.evaluate(() =>
      [...document.fonts].map((font) => font.family.replaceAll(/["']/g, ""))
    );
    expect(
      articleFamilies.some((name) => name.startsWith("Gowun Batang"))
    ).toBe(true);
    expect(
      articleFamilies.some((name) => name.startsWith("Literata Variable"))
    ).toBe(true);
    expect(
      articleFamilies.some((name) => name.startsWith("Workshop Display"))
    ).toBe(false);
    const decoration = page.locator(".article-hero-art img");
    await expect(decoration).toHaveAttribute("loading", "lazy");
  });

  test(`${locale} tag and framework links describe their different destinations`, async ({
    page,
  }) => {
    await page.goto(`${base}/${locale === "en" ? "en/" : ""}`);
    const categoryLinks = page.locator(
      ".tag-collection .tag-category a:visible"
    );
    expect(await categoryLinks.count()).toBeGreaterThan(0);
    for (const link of await categoryLinks.all()) {
      const label = (await link.textContent())!.trim();
      await expect(link).toHaveAccessibleName(
        locale === "en"
          ? `Browse the ${label} category`
          : `${label} 카테고리 글 모아보기`
      );
    }
    const tagLinks = page.locator(
      ".tag-collection .tag:not(.tag-category) a:visible"
    );
    expect(await tagLinks.count()).toBeGreaterThan(0);
    for (const link of await tagLinks.all()) {
      const tag = (await link.textContent())!.replace(/^#/, "").trim();
      await expect(link).toHaveAccessibleName(
        locale === "en"
          ? `Browse articles tagged ${tag}`
          : `${tag} 태그 글 모아보기`
      );
    }
    for (const [name, href] of [
      ["Astro", "https://astro.build/"],
      ["Fumadocs", "https://fumadocs.dev/"],
    ] as const) {
      await expect(
        page.getByRole("link", {
          name:
            locale === "en"
              ? `${name} official website`
              : `${name} 공식 사이트`,
          exact: true,
        })
      ).toHaveAttribute("href", href);
    }
  });
}

test("tag rows stay compact without folding or an overflow menu", async ({
  page,
}) => {
  await page.goto(`${base}/`);
  await page.evaluate(() => document.fonts.ready);
  const collections = page.locator(".tag-collection");
  expect(await collections.count()).toBeGreaterThan(0);
  for (const collection of await collections.all()) {
    await expect(collection.locator(".tag-overflow")).toHaveCount(0);
    await expect(collection.locator(".tag-more")).toHaveCount(0);
    await expect(collection.locator(".tag-category")).toHaveCount(1);
    const tagCount = await collection
      .locator(".tag:not(.tag-category)")
      .count();
    expect(tagCount).toBeLessThanOrEqual(3);
    expect(await collection.locator(".tags a:visible").count()).toBe(
      tagCount + 1
    );
  }
  const picker = page.locator(".home-tag-pane button").filter({
    hasText: /^#/,
  });
  const optionCount = await picker.count();
  expect(optionCount).toBeGreaterThanOrEqual(8);
  expect(optionCount).toBeLessThanOrEqual(14);
});
