import { describe, expect, it } from "vite-plus/test";

import {
  isApplePlatform,
  isSearchShortcut,
  searchArticles,
  type SearchRecord,
} from "./search";

const record = (value: Partial<SearchRecord>): SearchRecord => ({
  title: "",
  description: "",
  category: "Java & Engineering",
  tags: ["JAVA"],
  headings: [],
  body: "",
  url: "/",
  language: "ko",
  ...value,
});

describe("article search", () => {
  const body = record({ title: "본문", body: "정규식을 컴파일한다" });
  const title = record({ title: "정규식 Pattern", tags: ["REGEX"] });

  it("ranks titles above body matches and finds Korean words with particles", () => {
    expect(searchArticles([body, title], "정규식")).toEqual([title, body]);
  });

  it("requires every term, across fields and letter case", () => {
    expect(searchArticles([body, title], "regex PATTERN")).toEqual([title]);
    expect(searchArticles([body, title], "정규식 없음")).toEqual([]);
  });

  it("finds one word in either spelling, with a particle too", () => {
    const category = "Dev Log & Workflow";
    const java = record({ title: "순수 Java로 만들기", tags: [], category });
    const korean = record({ title: "컨테이너 정리", tags: [], category });
    const both = [java, korean];
    expect(searchArticles(both, "자바")).toEqual([java]);
    expect(searchArticles(both, "자바로 만들기")).toEqual([java]);
    expect(searchArticles(both, "Container")).toEqual([korean]);
    expect(searchArticles(both, "자바스크립트")).toEqual([]);
  });

  it("keeps listing order for an empty query", () => {
    expect(searchArticles([body, title], "  ")).toEqual([body, title]);
  });
});

describe("search shortcut", () => {
  const press = (event: Partial<Parameters<typeof isSearchShortcut>[0]>) => ({
    altKey: false,
    code: "KeyK",
    ctrlKey: false,
    key: "k",
    metaKey: false,
    shiftKey: false,
    ...event,
  });

  it("uses the platform's own modifier", () => {
    expect(isSearchShortcut(press({ metaKey: true }), true)).toBe(true);
    expect(isSearchShortcut(press({ ctrlKey: true }), true)).toBe(false);
    expect(isSearchShortcut(press({ ctrlKey: true }), false)).toBe(true);
    expect(isSearchShortcut(press({ metaKey: true }), false)).toBe(false);
    expect(isSearchShortcut(press({}), false)).toBe(false);
    expect(
      isSearchShortcut(press({ ctrlKey: true, shiftKey: true }), false)
    ).toBe(false);
  });

  it("works during Korean input and on remapped Latin layouts", () => {
    for (const key of ["ㅏ", "Process", "Unidentified"])
      expect(isSearchShortcut(press({ ctrlKey: true, key }), false)).toBe(true);
    // Dvorak: the physical K key types "t", and "k" sits on the V key.
    expect(isSearchShortcut(press({ ctrlKey: true, key: "t" }), false)).toBe(
      false
    );
    expect(
      isSearchShortcut(press({ ctrlKey: true, code: "KeyV" }), false)
    ).toBe(true);
  });

  it("recognizes Apple platforms", () => {
    expect(isApplePlatform("MacIntel")).toBe(true);
    expect(isApplePlatform("Win32")).toBe(false);
    expect(isApplePlatform("Linux x86_64")).toBe(false);
  });
});
