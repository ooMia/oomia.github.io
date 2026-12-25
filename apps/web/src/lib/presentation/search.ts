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

/**
 * Every whitespace-separated term must appear somewhere in a record. Substring
 * matching keeps Korean particles ("테스트를") searchable without a tokenizer.
 */
export function searchArticles(
  records: readonly SearchRecord[],
  query: string
): SearchRecord[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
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
      const scores = terms.map((term) =>
        Math.max(
          ...fields.map(([text, weight]) =>
            normalize(text).includes(term) ? weight : 0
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
