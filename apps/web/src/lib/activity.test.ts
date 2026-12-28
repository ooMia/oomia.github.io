import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { getActivity, parseGithubActivity } from "./activity";

function calendar(counts: number[]) {
  const days = counts.map((contributionCount, index) => ({
    date: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
    contributionCount,
  }));
  return {
    data: {
      user: {
        contributionsCollection: {
          contributionCalendar: {
            // Deliberately unordered weeks: dates own the order.
            weeks: [
              { contributionDays: days.slice(3) },
              { contributionDays: days.slice(0, 3) },
            ],
          },
        },
      },
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GitHub activity", () => {
  it("keeps 90 days but measures streaks over the whole response", () => {
    const activity = parseGithubActivity(calendar(Array(120).fill(1)));
    expect(activity.days).toHaveLength(90);
    expect(activity.days.at(-1)!.date).toBe("2026-04-30");
    expect(activity.total).toBe(90);
    expect(activity.currentStreak).toBe(120);
  });

  it("does not break the current streak before today's first contribution", () => {
    const streak = (counts: number[]) => {
      const { currentStreak, longestStreak } = parseGithubActivity(
        calendar(counts)
      );
      return [currentStreak, longestStreak];
    };
    expect(streak([1, 1, 1, 0, 2, 3, 0])).toEqual([2, 3]);
    expect(streak([1, 1, 1, 0, 2, 0, 0])).toEqual([0, 3]);
    expect(streak([0, 0, 0, 0])).toEqual([0, 0]);
  });

  it("rejects an error payload", () => {
    expect(() =>
      parseGithubActivity({ data: { user: null }, errors: [{}] })
    ).toThrow();
  });
});

it("shares a failed GitHub request between both homepages", async () => {
  const fetch = vi.fn(async () => new Response("challenge", { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const missing = { github: undefined };
  expect(await getActivity("token")).toEqual(missing);
  expect(await getActivity("token")).toEqual(missing);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(
    "https://api.github.com/graphql",
    expect.objectContaining({ method: "POST" })
  );
});
