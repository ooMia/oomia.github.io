import { expect, test } from "@playwright/test";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");

for (const locale of ["ko", "en"] as const) {
  test(`${locale} Home keeps prose fonts off its loading path and defers card images`, async ({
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

    const images = page.locator("[data-article-card] img");
    expect(await images.count()).toBeGreaterThan(0);
    for (const image of await images.all()) {
      await expect(image).toHaveAttribute("loading", "lazy");
      await expect(image).toHaveAttribute("width", "64");
      await expect(image).toHaveAttribute("height", "64");
    }

    const articleUrl = await page
      .locator("[data-article-card]:has(img) .article-card-title a")
      .first()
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
    const tagLinks = page.locator(".article-tags a:visible");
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
