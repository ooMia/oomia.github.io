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
