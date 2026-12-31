import { expect, test, type Page } from "@playwright/test";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");
const article = `${base}/articles/tech/log/publishing-platform-1/`;

/** Move along a straight line at a constant speed, as a hand does; one jump would hide a gap. */
async function glide(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  speed: number
) {
  const duration = (Math.hypot(to.x - from.x, to.y - from.y) / speed) * 1000;
  const start = performance.now();
  for (;;) {
    const progress = Math.min((performance.now() - start) / duration, 1);
    await page.mouse.move(
      from.x + (to.x - from.x) * progress,
      from.y + (to.y - from.y) * progress
    );
    if (progress === 1) return;
  }
}

test("a moving pointer reaches the summary of a distant inline link", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "The panel is desktop only");
  await page.goto(article);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  const link = page.locator('.article-body a[href="https://payloadcms.com/"]');
  const panel = page.locator(".link-sidebar");
  await link.evaluate((element) =>
    element.scrollIntoView({ block: "center", behavior: "instant" })
  );
  const box = (await link.boundingBox())!;
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  for (const speed of [500, 1000, 2500]) {
    await page.mouse.move(2, 2);
    await expect(panel).toHaveCount(0);
    await page.mouse.move(start.x, start.y);
    await expect(panel).toBeVisible();
    const target = (await panel.boundingBox())!;
    expect(target.x - box.x - box.width).toBeGreaterThan(400);
    await glide(page, start, { x: target.x + 30, y: start.y }, speed);
    await page.waitForTimeout(300);
    await expect(panel.locator("h2")).toContainText("Payload");
  }

  await page.mouse.move(2, 2);
  await expect(panel).toHaveCount(0);
  await page.mouse.move(start.x, start.y);
  await expect(panel).toBeVisible();
  await glide(page, start, { x: 20, y: start.y }, 500);
  await expect(panel).toHaveCount(0, { timeout: 100 });
});
