import { z } from "astro/zod";

const GITHUB_LOGIN = "ooMia";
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

/** A missing token or unavailable contribution history leaves the profile link usable. */
async function load(githubToken: string | undefined) {
  try {
    return { github: await githubActivity(githubToken) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`[activity] GitHub is unavailable: ${reason}`);
    return { github: undefined };
  }
}

let activity: ReturnType<typeof load> | undefined;

/** Share a single GitHub request across the KO and EN homepages. */
export function getActivity(githubToken: string | undefined) {
  return (activity ??= load(githubToken));
}
