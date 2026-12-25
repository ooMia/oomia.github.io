import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  getActivity,
  parseGithubActivity,
  parseSolvedacActivity,
  tierName,
} from "./activity";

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

describe("solved.ac activity", () => {
  it("names tier boundaries", () => {
    expect([0, 1, 5, 6, 15, 16, 30, 31].map(tierName)).toEqual([
      "Unrated",
      "Bronze V",
      "Bronze I",
      "Silver V",
      "Gold I",
      "Platinum V",
      "Ruby I",
      "Master",
    ]);
  });

  it("projects only displayed fields and rejects unexpected data", () => {
    expect(
      parseSolvedacActivity({ tier: 11, solvedCount: 3, maxStreak: 2, bio: "" })
    ).toEqual({ tier: "Gold V", solvedCount: 3, maxStreak: 2 });
    expect(() => parseSolvedacActivity({ tier: 99 })).toThrow();
  });
});

it("turns provider failures into missing data and requests each provider once", async () => {
  const fetch = vi.fn(async () => new Response("challenge", { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const missing = { github: undefined, solvedac: undefined };
  expect(await getActivity("token")).toEqual(missing);
  expect(await getActivity("token")).toEqual(missing);
  expect(fetch).toHaveBeenCalledTimes(2);
});
