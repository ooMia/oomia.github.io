import { z } from "astro/zod";

const GITHUB_LOGIN = "ooMia";
const SOLVEDAC_HANDLE = "hs1891179";
const TIMEOUT_MS = 8000;

export interface ContributionDay {
  readonly date: string;
  readonly count: number;
}
export interface GithubActivity {
  /** The most recent 90 calendar days, oldest first. */
  readonly days: readonly ContributionDay[];
  readonly total: number;
  readonly currentStreak: number;
  /** Within the year GitHub returns, not all time. */
  readonly longestStreak: number;
}
export interface SolvedacActivity {
  readonly tier: string;
  readonly solvedCount: number;
  readonly maxStreak: number;
}

const githubResponse = z.object({
  data: z.object({
    user: z.object({
      contributionsCollection: z.object({
        contributionCalendar: z.object({
          weeks: z.array(
            z.object({
              contributionDays: z.array(
                z.object({
                  date: z.iso.date(),
                  contributionCount: z.number().int().nonnegative(),
                })
              ),
            })
          ),
        }),
      }),
    }),
  }),
});

const solvedacResponse = z.object({
  tier: z.number().int().min(0).max(31),
  solvedCount: z.number().int().nonnegative(),
  maxStreak: z.number().int().nonnegative(),
});

export function parseGithubActivity(response: unknown): GithubActivity {
  const { weeks } =
    githubResponse.parse(response).data.user.contributionsCollection
      .contributionCalendar;
  const year = weeks
    .flatMap((week) => week.contributionDays)
    .map(({ date, contributionCount }) => ({ date, count: contributionCount }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  let run = 0;
  let longestStreak = 0;
  for (const { count } of year) {
    run = count > 0 ? run + 1 : 0;
    longestStreak = Math.max(longestStreak, run);
  }
  // A build early in the day must not report a broken streak: today can still
  // receive a contribution.
  const settled = year.at(-1)?.count === 0 ? year.slice(0, -1) : year;
  const lastGap = settled.findLastIndex(({ count }) => count === 0);
  const days = year.slice(-90);
  return {
    days,
    total: days.reduce((sum, { count }) => sum + count, 0),
    currentStreak: settled.length - 1 - lastGap,
    longestStreak,
  };
}

/** solved.ac numbers tiers 1 (Bronze V) through 30 (Ruby I), then 31 Master. */
export function tierName(tier: number) {
  if (tier === 0) return "Unrated";
  if (tier === 31) return "Master";
  const groups = ["Bronze", "Silver", "Gold", "Platinum", "Diamond", "Ruby"];
  const levels = ["V", "IV", "III", "II", "I"];
  return `${groups[Math.floor((tier - 1) / 5)]} ${levels[(tier - 1) % 5]}`;
}

export function parseSolvedacActivity(response: unknown): SolvedacActivity {
  const { tier, solvedCount, maxStreak } = solvedacResponse.parse(response);
  return { tier: tierName(tier), solvedCount, maxStreak };
}

async function requestJson(url: string, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as unknown;
}

async function githubActivity(token: string | undefined) {
  if (!token) throw new Error("ACTIVITY_GITHUB_TOKEN is not set");
  return parseGithubActivity(
    await requestJson("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: `query ($login: String!) { user(login: $login) { contributionsCollection { contributionCalendar { weeks { contributionDays { date contributionCount } } } } } }`,
        variables: { login: GITHUB_LOGIN },
      }),
    })
  );
}

async function solvedacActivity() {
  return parseSolvedacActivity(
    await requestJson(
      `https://solved.ac/api/v3/user/show?handle=${SOLVEDAC_HANDLE}`,
      { headers: { Accept: "application/json" } }
    )
  );
}

/** Supplementary data never fails a build: the widget links to the profile. */
async function optional<T>(name: string, load: () => Promise<T>) {
  try {
    return await load();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`[activity] ${name} is unavailable: ${reason}`);
    return undefined;
  }
}

let activity: ReturnType<typeof load> | undefined;
async function load(githubToken: string | undefined) {
  const [github, solvedac] = await Promise.all([
    optional("GitHub", () => githubActivity(githubToken)),
    optional("solved.ac", solvedacActivity),
  ]);
  return { github, solvedac };
}

/** One request per provider per build, shared by the KO and EN homepages. */
export function getActivity(githubToken: string | undefined) {
  return (activity ??= load(githubToken));
}
