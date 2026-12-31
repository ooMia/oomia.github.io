import { expect, test } from "@playwright/test";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");
const article = "articles/tech/log/publishing-platform-1/";

test("every width shows the same destinations in one place without overflow", async ({
  page,
}) => {
  for (const [path, names, current] of [
    ["/", ["기록", "포트폴리오", "소개"], "page"],
    [`/${article}`, ["기록", "포트폴리오", "소개"], "true"],
    ["/reports/2026/", ["기록", "포트폴리오", "소개"], null],
    ["/en/", ["Notes", "Portfolio", "About"], "page"],
    [`/en/${article}`, ["Notes", "Portfolio", "About"], "true"],
  ] as const) {
    await page.goto(`${base}${path}`);
    const links = page.locator(".site-destinations a");
    await expect(links).toHaveText([...names]);
    if (current)
      await expect(links.first()).toHaveAttribute("aria-current", current);
    await expect(page.locator(".site-destinations [aria-current]")).toHaveCount(
      current ? 1 : 0
    );
    for (const width of [320, 390, 541, 700, 701, 801, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const layout = await page.locator(".site-nav").evaluate((nav) => {
        const box = nav.getBoundingClientRect();
        const items = [...nav.querySelectorAll("a, button, select")].map(
          (item) => item.getBoundingClientRect()
        );
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          height: box.height,
          contained: items.every(
            ({ left, right, width }) =>
              width > 0 && left >= box.left - 13 && right <= box.right + 1
          ),
          overlaps: items.some((a, index) =>
            items
              .slice(index + 1)
              .some(
                (b) =>
                  a.left < b.right - 1 &&
                  b.left < a.right - 1 &&
                  a.top < b.bottom - 1 &&
                  b.top < a.bottom - 1
              )
          ),
        };
      });
      expect(layout, `${path} at ${width}px`).toMatchObject({
        overflow: 0,
        contained: true,
        overlaps: false,
      });
      expect(layout.height).toBeLessThanOrEqual(width > 700 ? 85 : 120);
    }
  }
});

test("the header keeps its height while web fonts are missing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto(`${base}/`);
  const nav = page.locator(".site-nav");
  const height = () =>
    nav.evaluate((node) => node.getBoundingClientRect().height);
  const settled = await height();
  await page.evaluate(() =>
    document.documentElement.style.setProperty(
      "--font-noto",
      '"DejaVu Sans", Verdana, sans-serif'
    )
  );
  expect(await height()).toBe(settled);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  ).toBe(0);
});

test("About leads from an Article to the Profile", async ({ page }) => {
  await page.goto(`${base}/${article}`);
  await page.getByRole("link", { name: "소개", exact: true }).click();
  await expect(page.locator("#profile-title")).toBeInViewport();
});
