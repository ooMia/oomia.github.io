import { expect, test } from "@playwright/test";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");
const article = "/articles/tech/log/publishing-platform-1/";

for (const [locale, prefix, notes, browse, contents, theme] of [
  ["Korean", "", "기록", "기록 보기", "목차", "밝기 전환"],
  [
    "English",
    "/en",
    "Notes",
    "Browse the notes",
    "On this page",
    "Switch light or dark",
  ],
] as const)
  test(`${locale} pages use one name for the list and localized controls`, async ({
    page,
  }) => {
    await page.goto(`${base}${prefix}/`);
    await expect(page.locator("#recent-articles")).toHaveText(notes);
    await page.getByRole("link", { name: browse, exact: true }).click();
    await expect(page.locator("#recent-articles")).toBeInViewport();
    await expect(page.getByRole("button", { name: theme })).toBeVisible();
    await page.goto(`${base}${prefix}${article}`);
    await expect(page.locator(".article-back-link")).toHaveText(notes);
    await expect(page.locator(".article-rail-title")).toHaveText(contents);
    await expect(page.locator(".article-compact-toc summary")).toContainText(
      contents
    );
  });

test("spoken control names contain the text on screen", async ({ page }) => {
  await page.goto(`${base}${article}`);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  for (const selector of [".site-search", ".site-locale"]) {
    const control = page.locator(selector);
    const shown = await control.evaluate((node) => {
      const copy = node.cloneNode(true) as HTMLElement;
      copy.querySelectorAll("[aria-hidden]").forEach((part) => part.remove());
      return copy.textContent.trim();
    });
    expect(await control.getAttribute("aria-label")).toContain(shown);
  }
  await expect(page.locator(".site-search")).toHaveAttribute(
    "aria-keyshortcuts",
    "Control+K Meta+K"
  );
  await page.goto(`${base}/articles/tech/log/tdd-dev-flow/`);
  // Regions are landmarks: two tables with one name cannot be told apart.
  const names = await page
    .locator("[data-native-table]")
    .evaluateAll((tables) => tables.map((table) => table.ariaLabel));
  expect(names.length).toBeGreaterThan(1);
  expect(new Set(names).size).toBe(names.length);
});
