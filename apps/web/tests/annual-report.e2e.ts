import { expect, test } from "@playwright/test";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");
const report = `${base}/reports/2026/`;
const edition = `${report}edition/`;
const site = "https://oomia.github.io";

test("the static report follows the Site theme and only accepts the sandbox height", async ({
  page,
  baseURL,
}) => {
  // Keep the production origin check intact. Replay our own build locally.
  await page.route(site + "/**", async (route) => {
    const { pathname, search } = new URL(route.request().url());
    const response = await route.fetch({
      url: new URL(pathname + search, baseURL).href,
    });
    await route.fulfill({ response });
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(site + report);
  const iframe = page.locator("iframe[data-annual-report]");
  await expect(iframe).toHaveAttribute("sandbox", "allow-scripts");
  await expect(iframe).toHaveAttribute("src", edition);
  await expect(
    page.getByRole("link", { name: "전체 화면으로 열기 ↗" })
  ).toHaveAttribute("href", edition);
  const frame = iframe.contentFrame();
  await expect(frame.locator(".ledger tbody a")).toHaveCount(10);
  await expect(frame.locator("#theme")).toBeHidden();
  const expectFit = async () => {
    await expect
      .poll(async () => {
        const content = await frame
          .locator(".edition")
          .evaluate((el) => Math.ceil(el.getBoundingClientRect().height));
        return Number(await iframe.getAttribute("height")) - content;
      })
      .toBe(0);
    for (const root of [page.locator("html"), frame.locator("html")])
      expect(
        await root.evaluate((el) => el.scrollWidth - el.clientWidth)
      ).toBeLessThanOrEqual(0);
  };
  await expectFit();
  await frame.getByRole("button", { name: "배포일", exact: true }).click();
  await frame.locator(".credits summary").click();
  await expectFit();
  const toggle = page.getByRole("button", { name: "Toggle Theme" });
  await toggle.click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(frame.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(frame.locator("html")).toHaveClass(/dark/);
  await toggle.click();
  await expect(frame.locator("html")).toHaveClass(/light/);
  await expectFit();

  const original = await iframe.getAttribute("height");
  const heights = await iframe.evaluate((el: HTMLIFrameElement) => {
    const observed: string[] = [];
    const send = (
      data: unknown,
      origin = "null",
      source = el.contentWindow
    ) => {
      window.dispatchEvent(
        new MessageEvent("message", { data, origin, source })
      );
      observed.push(el.height);
    };
    const valid = { type: "oomia:height", height: 400 };
    send(valid, "null", window);
    send(valid, window.location.origin);
    send({ ...valid, height: "400" });
    send({ ...valid, height: Infinity });
    send({ ...valid, theme: "dark" });
    send({ ...valid, type: "invalid" });
    send({ ...valid, height: -1 });
    send({ ...valid, height: 10000 });
    return observed;
  });
  expect(heights).toEqual([...Array(6).fill(original), "320", "8192"]);
  expect(errors).toEqual([]);
});

test.describe("static fallback", () => {
  test.use({ javaScriptEnabled: false });
  test("summary and full-page link survive an unavailable frame", async ({
    page,
  }) => {
    await page.route("**" + edition, (route) => route.abort());
    await page.goto(report);
    await expect(
      page.getByRole("heading", { name: "2026 연말 보고서" })
    ).toBeVisible();
    await expect(page.locator("#report-summary")).toContainText("에세이 10편");
    const full = page.getByRole("link", { name: "전체 화면으로 열기 ↗" });
    await expect(full).toBeVisible();
    await expect(full).toHaveAttribute("href", edition);
    await expect(full).toHaveAttribute("rel", "noopener noreferrer");
    await expect(page.getByRole("link", { name: /RSS/ })).toHaveAttribute(
      "href",
      base + "/rss.xml"
    );
  });
});
