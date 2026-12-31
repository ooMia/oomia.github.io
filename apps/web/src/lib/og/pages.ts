import type { Season } from "../presentation/season";

import { renderShareImage, SHARE_IMAGE_SIZE } from "./render";

/**
 * Pages other than Articles. The names are public URLs: the portfolio and the
 * timeline are complete documents from canvas-core-mcp that link theirs.
 */
const pages = {
  home: ["개발 기록과 실험", "Software / Writing / Experiments", "winter"],
  "home-en": [
    "Notes and experiments",
    "Software / Writing / Experiments",
    "winter",
  ],
  portfolio: ["문제 해결 사례와 결과", "Portfolio", "spring"],
  timeline: ["지금까지 한 일", "Timeline", "autumn"],
  "report-2026": ["2026 연말 보고서", "Year in review", "winter"],
} as const satisfies Record<string, readonly [string, string, Season]>;

export type SharePage = keyof typeof pages;
export const sharePages = Object.keys(pages) as SharePage[];

export function pageShareImage(page: SharePage) {
  return {
    path: `/social-previews/${page}.png`,
    ...SHARE_IMAGE_SIZE,
    mediaType: "image/png" as const,
  };
}

export function renderPageShareImage(page: SharePage) {
  const [title, eyebrow, season] = pages[page];
  return renderShareImage({
    title,
    eyebrow,
    season,
    footer: "oomia.github.io",
  });
}
