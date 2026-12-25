export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];
export type SeasonMode = Season | "auto";

export const SEASON_STORAGE_KEY = "oomia-season-mode";

/** Meteorological seasons in the reader's local calendar: spring starts in March. */
export function seasonForDate(date: Date): Season {
  return SEASONS[Math.floor(((date.getMonth() + 10) % 12) / 3)]!;
}

/** Missing, legacy or tampered stored values all mean automatic. */
export function parseSeasonMode(value: string | null | undefined): SeasonMode {
  return SEASONS.find((season) => season === value) ?? "auto";
}

export function resolveSeason(mode: SeasonMode, date: Date): Season {
  return mode === "auto" ? seasonForDate(date) : mode;
}

/**
 * Blocking <head> script that sets the season before first paint. It cannot
 * import modules, so season.test.ts holds it to resolveSeason()'s behavior.
 * Storage access throws when the browser blocks it; that also means automatic.
 */
export const seasonBootstrap = `(()=>{const s=${JSON.stringify(SEASONS)};let m;try{m=localStorage.getItem(${JSON.stringify(SEASON_STORAGE_KEY)})}catch{}document.documentElement.dataset.season=s.includes(m)?m:s[Math.floor((new Date().getMonth()+10)%12/3)]})()`;
