import type { Page } from "@playwright/test";

import { expect, test } from "@playwright/test";

const base = (process.env["PRESENTATION_BASE"] ?? "").replace(/\/$/, "");
const seasons = ["spring", "summer", "autumn", "winter"] as const;

const season = (page: Page) => page.locator("html").getAttribute("data-season");
const paper = (page: Page) =>
  page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--paper")
  );

test(
  "season choice is applied, persisted before paint and shared by pages",
  { tag: "@compat" },
  async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 6, 10, 12));
    await page.goto(`${base}/`);
    expect(await season(page)).toBe("summer");
    const select = page.getByLabel("계절 테마");
    await expect(select).toHaveValue("auto");
    await expect(select.locator("option").first()).toHaveText("Auto · 여름");

    await select.selectOption("winter");
    await expect(page.locator("html")).toHaveAttribute("data-season", "winter");
    await expect(select).toHaveValue("winter");

    await page.addInitScript(() => {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntriesByName("first-paint"))
          (window as unknown as { painted: unknown }).painted = [
            entry.startTime,
            document.documentElement.dataset["season"],
          ];
      }).observe({ type: "paint", buffered: true });
      document.addEventListener("readystatechange", () => {
        // The body is parsed only after the blocking head script has run.
        if (document.readyState === "interactive")
          (window as unknown as { early?: string }).early =
            document.documentElement.dataset["season"]!;
      });
    });
    await page.locator(".article-card-title a").first().click();
    await expect(page.locator("article header h1")).toBeVisible();
    expect(
      await page.evaluate(() => (window as unknown as { early: string }).early)
    ).toBe("winter");
    await expect(page.getByLabel("계절 테마")).toHaveValue("winter");
    // Loading a page is not a season change, so nothing animates.
    await expect(page.locator("html")).not.toHaveAttribute("data-season-shift");

    await page.getByLabel("계절 테마").selectOption("auto");
    await expect(page.locator("html")).toHaveAttribute("data-season", "summer");
  }
);

test("invalid or blocked storage falls back to the local date", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 9, 1, 12));
  await page.addInitScript(() =>
    localStorage.setItem("oomia-season-mode", "monsoon")
  );
  await page.goto(`${base}/`);
  expect(await season(page)).toBe("autumn");

  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    Storage.prototype.getItem = blocked;
    Storage.prototype.setItem = blocked;
  });
  await page.goto(`${base}/articles/tech/log/woowa-precourse-utility/`);
  expect(await season(page)).toBe("autumn");
  await page.getByLabel("계절 테마").selectOption("spring");
  await expect(page.locator("html")).toHaveAttribute("data-season", "spring");
  await page.waitForTimeout(100);
  expect(await season(page)).toBe("spring");
  expect(errors.filter((message) => !/blocked/.test(message))).toEqual([]);
});

test("an open page crosses the season boundary at local midnight", async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 7, 31, 23, 58) });
  await page.goto(`${base}/`);
  expect(await season(page)).toBe("summer");
  await page.clock.runFor("03:00");
  await expect(page.locator("html")).toHaveAttribute("data-season", "autumn");
  await expect(
    page.getByLabel("계절 테마").locator("option").first()
  ).toHaveText("Auto · 가을");
});

test("a fixed season ignores the calendar and follows other tabs", async ({
  context,
}) => {
  const [first, second] = [await context.newPage(), await context.newPage()];
  await first.goto(`${base}/`);
  await second.goto(`${base}/`);
  await first.getByLabel("계절 테마").selectOption("spring");
  await expect(second.locator("html")).toHaveAttribute("data-season", "spring");
  await expect(second.getByLabel("계절 테마")).toHaveValue("spring");
});

test("a season change blends colors for 1.2s, then stops", async ({ page }) => {
  await page.goto(`${base}/`);
  const select = page.getByLabel("계절 테마");
  await select.selectOption("summer");
  await page.waitForTimeout(1500);
  const before = await paper(page);
  const midway = await select.evaluate(async (el: HTMLSelectElement) => {
    el.value = "autumn";
    el.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise((done) => setTimeout(done, 500));
    const style = getComputedStyle(document.documentElement);
    return {
      paper: style.getPropertyValue("--paper"),
      durations: style.transitionDuration,
      easing: style.transitionTimingFunction,
    };
  });
  expect(midway.durations).toMatch(/^1\.2s/);
  expect(midway.easing).toMatch(/^ease-in-out/);
  await page.waitForTimeout(1200);
  const after = await paper(page);
  expect(after).not.toBe(before);
  expect(midway.paper).not.toBe(before);
  expect(midway.paper).not.toBe(after);
  await expect(page.locator("html")).not.toHaveAttribute("data-season-shift");
});

test("reduced motion swaps seasons at once and stills the ambient art", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${base}/`);
  const select = page.getByLabel("계절 테마");
  for (const value of seasons) {
    await select.selectOption(value);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    expect(
      await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(({ playState }) => playState === "running").length
      )
    ).toBe(0);
  }
});

test("each season shows only its own decorative artwork", async ({ page }) => {
  await page.goto(`${base}/`);
  const art = page.locator(".season-ambient svg");
  await expect(art).toHaveCount(seasons.length);
  await expect(page.locator(".season-ambient")).toHaveAttribute(
    "aria-hidden",
    "true"
  );
  for (const value of seasons) {
    await page.getByLabel("계절 테마").selectOption(value);
    await expect
      .poll(() =>
        art.evaluateAll(
          (nodes) =>
            nodes.filter((el) => getComputedStyle(el).visibility === "visible")
              .length
        )
      )
      .toBe(1);
  }
});

test("text meets WCAG AA contrast in all eight palettes", async ({ page }) => {
  await page.goto(`${base}/`);
  const failures = await page.evaluate((names) => {
    const root = document.documentElement;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const luminance = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data]
        .slice(0, 3)
        .map((value) => {
          const c = value / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const ratio = (a: string, b: string) => {
      const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
      return (high! + 0.05) / (low! + 0.05);
    };
    const pairs = [
      ["--ink", "--paper", 7],
      ["--ink", "--surface", 7],
      ["--muted-foreground", "--paper", 4.5],
      ["--muted-foreground", "--surface", 4.5],
      ["--focus", "--paper", 4.5],
      ["--focus", "--surface", 4.5],
      ["--code-ink", "--code-bg", 4.5],
    ] as const;
    const result: string[] = [];
    const papers = new Set<string>();
    for (const dark of [false, true])
      for (const name of names) {
        root.classList.toggle("dark", dark);
        root.dataset["season"] = name;
        const style = getComputedStyle(root);
        papers.add(style.getPropertyValue("--paper"));
        for (const [text, background, minimum] of pairs) {
          const actual = ratio(
            style.getPropertyValue(text),
            style.getPropertyValue(background)
          );
          if (actual < minimum)
            result.push(
              `${name}${dark ? " dark" : ""} ${text} on ${background}: ${actual.toFixed(2)}`
            );
        }
      }
    if (papers.size !== 8) result.push(`${papers.size} distinct papers`);
    return result;
  }, seasons);
  expect(failures).toEqual([]);
});
