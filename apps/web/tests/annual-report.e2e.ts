import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");
const report = `${base}/reports/2026/`;
const edition = `${report}edition/`;
const site = "https://oomia.github.io";

// The resolver writes this build-time provenance file. A local or pull-request
// build without a Canvas credential legitimately shows the honest stub.
function reportMode(): "resolved" | "stub" {
  const path = fileURLToPath(
    new URL("../data/reports/resolved.json", import.meta.url)
  );
  if (!existsSync(path)) return "stub";
  const state = JSON.parse(readFileSync(path, "utf8")) as {
    resolved_reports?: { slug?: string; mode?: string }[];
  };
  return state.resolved_reports?.find((entry) => entry?.slug === "2026")
    ?.mode === "resolved"
    ? "resolved"
    : "stub";
}
const mode = reportMode();

test("the embedded report follows the Site theme and only accepts the sandbox height", async ({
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
  // Links in the report open their own tab. GitHub refuses to be framed.
  await expect(iframe).toHaveAttribute(
    "sandbox",
    "allow-scripts allow-popups allow-popups-to-escape-sandbox"
  );
  await expect(iframe).toHaveAttribute("src", edition);
  await expect(
    page.getByRole("link", { name: "전체 화면으로 열기 ↗" })
  ).toHaveAttribute("href", edition);
  const frame = iframe.contentFrame();

  if (mode === "resolved") {
    await expect(page.locator('[data-report-mode="stub"]')).toHaveCount(0);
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
    const toggle = page.getByRole("button", { name: "밝기 전환" });
    await toggle.click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(frame.locator("html")).toHaveClass(/dark/);
    await page.reload();
    await expect(frame.locator("html")).toHaveClass(/dark/);
    await toggle.click();
    await expect(frame.locator("html")).toHaveClass(/light/);
    await expectFit();
    const source = frame.locator('a[href^="https://github.com/"]').first();
    const href = await source.getAttribute("href");
    await page
      .context()
      .route("https://github.com/**", (route) =>
        route.fulfill({ contentType: "text/html", body: "<!doctype html>" })
      );
    const popup = page.waitForEvent("popup");
    await source.click();
    const tab = await popup;
    await expect(tab).toHaveURL(href!);
    await tab.close();
  } else {
    await expect(page.locator('[data-report-mode="stub"]')).toBeVisible();
    await expect(frame.locator("[data-report-stub]")).toBeVisible();
    await expect(frame.getByRole("heading", { level: 1 })).toContainText(
      "2026 연말 보고서"
    );
    await expect(frame.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex"
    );
    await expect(
      frame.locator('link[rel="alternate"][type="application/rss+xml"]')
    ).toHaveAttribute("href", `${site}${base}/rss.xml`);
    const toggle = page.getByRole("button", { name: "밝기 전환" });
    await toggle.click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await toggle.click();
    await expect(page.locator("html")).toHaveClass(/light/);
  }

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
