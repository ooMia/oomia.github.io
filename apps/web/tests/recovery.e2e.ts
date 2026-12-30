import { expect, test } from "@playwright/test";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");

for (const path of ["/", "/reports/2026/", "/404.html"]) {
  test(`the first Tab reaches a working skip link on ${path}`, async ({
    page,
  }) => {
    await page.goto(`${base}${path}`);
    await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "본문으로 이동" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();
  });
}

test("a missing page explains itself and leads back to the Site", async ({
  page,
}) => {
  await page.goto(`${base}/404.html`);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex"
  );
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(
    "페이지를 찾을 수 없습니다"
  );
  await expect(main.getByRole("link", { name: "포트폴리오" })).toHaveAttribute(
    "href",
    `${base}/portfolio/`
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  ).toBeLessThanOrEqual(0);
  await main.getByRole("button", { name: "글 검색" }).click();
  await expect(page.getByRole("dialog").getByRole("combobox")).toBeFocused();
  await page.keyboard.press("Escape");
  await main.getByRole("link", { name: "전체 글 보기" }).click();
  await expect(page.locator("#recent-articles")).toBeInViewport();
});

test("an empty search can be cleared or left for the full list", async ({
  page,
}) => {
  await page.goto(`${base}/`);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.getByRole("button", { name: "글 검색" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox");
  const clear = dialog.getByRole("button", { name: "검색어 지우기" });
  await expect(dialog.getByRole("option").first()).toBeVisible();
  await expect(clear).toBeHidden();
  await input.fill("존재하지않는검색어");
  await clear.click();
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
  await expect(dialog.getByRole("option").first()).toBeVisible();
  await input.fill("존재하지않는검색어");
  await dialog.getByRole("link", { name: "전체 글 보기" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#recent-articles")).toBeInViewport();
});
