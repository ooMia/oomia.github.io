import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vite-plus/test";

import {
  parseSeasonMode,
  resolveSeason,
  seasonBootstrap,
  seasonForDate,
  SEASONS,
} from "./season";

const months = Array.from({ length: 12 }, (_, month) => month);

describe("season selection", () => {
  it("follows local calendar boundaries", () => {
    expect(
      months.map((month) => seasonForDate(new Date(2026, month, 1)))
    ).toEqual([
      "winter",
      "winter",
      "spring",
      "spring",
      "spring",
      "summer",
      "summer",
      "summer",
      "autumn",
      "autumn",
      "autumn",
      "winter",
    ]);
    expect(seasonForDate(new Date(2028, 1, 29, 23, 59, 59))).toBe("winter");
    expect(seasonForDate(new Date(2028, 2, 1))).toBe("spring");
  });

  it("treats unknown stored values as automatic", () => {
    expect(parseSeasonMode("summer")).toBe("summer");
    for (const value of [null, undefined, "", "auto", "fall"])
      expect(parseSeasonMode(value)).toBe("auto");
  });

  it("keeps the blocking bootstrap equal to the module logic", () => {
    const run = (month: number, getItem: () => string | null) => {
      const dataset: { season?: string } = {};
      runInNewContext(seasonBootstrap, {
        localStorage: { getItem },
        document: { documentElement: { dataset } },
        Date: class {
          getMonth = () => month;
        },
      });
      return dataset.season;
    };
    for (const month of months)
      for (const stored of [null, "auto", "invalid", ...SEASONS])
        expect(run(month, () => stored)).toBe(
          resolveSeason(parseSeasonMode(stored), new Date(2026, month, 15))
        );
    expect(
      run(6, () => {
        throw new Error("Storage is blocked");
      })
    ).toBe("summer");
  });
});
