import type { Category, Tag } from "../content/taxonomy-values";

export interface SearchRecord {
  readonly title: string;
  readonly description: string;
  readonly category: Category;
  readonly tags: readonly Tag[];
  readonly headings: readonly string[];
  readonly body: string;
  readonly url: string;
  readonly language: "ko" | "en";
}

const normalize = (value: string) => value.normalize("NFKC").toLowerCase();

/** One word in two scripts: articles write "Java" where a reader types "자바". */
const spellings: readonly (readonly string[])[] = [
  ["자바", "java"],
  ["깃허브", "github"],
  ["도커", "docker"],
  ["테스트", "test"],
  ["스프링", "spring"],
  ["컨테이너", "container"],
  ["에이전트", "agent"],
  ["아스트로", "astro"],
  ["클로드", "claude"],
  ["코덱스", "codex"],
  ["제미나이", "gemini"],
  ["챗지피티", "챗gpt", "chatgpt"],
  ["윈도우", "윈도", "windows"],
  ["리눅스", "linux"],
  ["파이썬", "python"],
  ["자동화", "automation"],
  ["문제해결", "트러블슈팅", "troubleshoot"],
  ["프리코스", "precourse"],
  ["정규식", "정규표현식", "regex"],
  ["인텔리제이", "intellij"],
  ["캔버스", "canvas"],
  ["보안", "security"],
  ["옵시디언", "obsidian"],
  ["마크다운", "markdown"],
  ["클라우드플레어", "cloudflare"],
  ["그레이들", "gradle"],
  ["제이유닛", "junit"],
  ["웹훅", "webhook"],
  ["테일스케일", "tailscale"],
  ["프롬프트", "prompt"],
];
const particle = /(?:으로|에서|을|를|이|가|은|는|의|로|에|와|과|도)$/;

/** The term as typed, then the same word in its other spellings. */
function alternatives(term: string) {
  const group = spellings.find(
    (words) =>
      words.includes(term) || words.includes(term.replace(particle, ""))
  );
  return [term, ...(group ?? [])];
}

/**
 * Every whitespace-separated term must appear somewhere in a record. Substring
 * matching keeps Korean particles ("테스트를") searchable without a tokenizer.
 * A term also matches the same word in its Korean or English spelling.
 */
export function searchArticles(
  records: readonly SearchRecord[],
  query: string
): SearchRecord[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean).map(alternatives);
  if (!terms.length) return [...records];
  return records
    .map((record) => {
      const fields: [string, number][] = [
        [record.title, 8],
        [record.tags.join(" "), 5],
        [record.category, 4],
        [record.headings.join(" "), 3],
        [record.description, 2],
        [record.body, 1],
      ];
      const scores = terms.map((words) =>
        Math.max(
          ...fields.map(([text, weight]) =>
            words.some((word) => normalize(text).includes(word)) ? weight : 0
          )
        )
      );
      return {
        record,
        score: scores.includes(0) ? 0 : scores.reduce((a, b) => a + b, 0),
      };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ record }) => record);
}

export function isApplePlatform(platform: string) {
  return /mac|iphone|ipad|ipod/i.test(platform);
}

type ShortcutEvent = Pick<
  KeyboardEvent,
  "altKey" | "code" | "ctrlKey" | "key" | "metaKey" | "shiftKey"
>;

/**
 * Cmd+K on Apple platforms, Ctrl+K elsewhere. A Korean IME reports "ㅏ" or
 * "Process" as `key`, so the physical key decides unless `key` is a Latin
 * letter; that exception keeps remapped layouts such as Dvorak correct.
 */
export function isSearchShortcut(event: ShortcutEvent, apple: boolean) {
  const modifier = apple
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
  if (!modifier || event.altKey || event.shiftKey) return false;
  return /^[a-z]$/i.test(event.key)
    ? event.key.toLowerCase() === "k"
    : event.code === "KeyK";
}
