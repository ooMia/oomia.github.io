import { expect, test } from "@playwright/test";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");

test("mobile tags stay collapsed while chosen tags remain visible", async ({
  page,
}, info) => {
  await page.goto(`${base}/`);
  const toggle = page.getByRole("button", { name: "태그로 좁히기" });
  const tags = page.locator("[data-filter-tag]:visible");
  if (info.project.name === "desktop") {
    await expect(toggle).toBeHidden();
    await expect(tags).toHaveCount(
      await page.locator("[data-filter-tag]").count()
    );
    return;
  }
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(tags).toHaveCount(0);
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const java = page.locator('[data-filter-tag="JAVA"]');
  await java.click();
  await toggle.click();
  await expect(tags).toHaveCount(1);
  await expect(java).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(tags).toHaveCount(1);
  await java.press("Enter");
  await expect(tags).toHaveCount(0);
  await expect(toggle).toBeFocused();
  expect(new URL(page.url()).search).toBe("");
});

test("interface text is at least 12px and code colors reach 4.5:1", async ({
  page,
}) => {
  for (const path of [
    "/",
    "/en/",
    "/articles/tech/log/publishing-platform-1/",
    "/en/articles/tech/log/woowa-precourse-parameterized-test/",
    "/reports/2026/",
  ]) {
    await page.goto(`${base}${path}`);
    await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
    const found = await page.evaluate(() => {
      const small = new Set<string>();
      const faint = new Set<string>();
      const luminance = (color: string) => {
        const [r, g, b] = color
          .match(/[\d.]+/g)!
          .map((value) => Number(value) / 255)
          .map((value) =>
            value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
          );
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const walk = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT
      );
      while (walk.nextNode()) {
        const element = walk.currentNode.parentElement!;
        const text = walk.currentNode.textContent!.trim();
        if (!text || element.closest("script, style, option")) continue;
        const style = getComputedStyle(element);
        const code = element.closest(".astro-code");
        if (code) {
          const pair = [
            luminance(style.color),
            luminance(getComputedStyle(code).backgroundColor),
          ].sort((a, b) => a - b);
          if ((pair[1]! + 0.05) / (pair[0]! + 0.05) < 4.5)
            faint.add(`${style.color} ${text}`);
        } else if (
          !element.closest("[data-reading-body]") &&
          Number.parseFloat(style.fontSize) < 12
        )
          small.add(`${element.className || element.tagName} ${text}`);
      }
      return { small: [...small], faint: [...faint] };
    });
    expect(found, path).toEqual({ small: [], faint: [] });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth
      )
    ).toBeLessThanOrEqual(0);
  }
});
