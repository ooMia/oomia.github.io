import { expect, test } from "vite-plus/test";

import { compileSidebar, projectSidebar } from "./link-sidebar";

const base = {
  url: "https://EXAMPLE.com",
  title: "  One\n two ",
  summary: "  **Full** summary  ",
  generatedAt: "2026-05-01T12:00:00.123Z",
};
const expected = {
  ...base,
  url: "https://example.com/",
  title: "One two",
  summary: "**Full** summary",
};

test("projects only the closed sidebar contract, separately from the card", () => {
  const presentation = { locale: "ko-KR", summaryLines: ["하나", "둘", "셋"] };
  expect(
    projectSidebar([
      {
        ...base,
        description: "private",
        image: "private",
        preview: {
          state: "available",
          siteName: "Example",
          image: "private",
          description: "private",
        },
        presentation: { ...presentation, method: "inference" },
      },
    ])
  ).toEqual([{ ...expected, siteName: "Example", presentation }]);
});
test("missing or unavailable presentation keeps the original summary", () => {
  expect(
    projectSidebar([base, { ...base, presentation: { state: "unavailable" } }])
  ).toEqual([expected, expected]);
});
test("invalid records and skipped YouTube policy entries cannot break neighbors", () => {
  const invalid = [
    { summary: " " },
    { summary: "x".repeat(4001) },
    { url: "javascript:alert(1)" },
    { url: "https://user:password@example.org" },
    { title: " " },
    { generatedAt: "yesterday" },
    { presentation: { locale: "en", summaryLines: ["one"] } },
    { preview: { state: "available", siteName: "two\nlines" } },
    {
      url: "https://youtube.com/watch?v=example",
      extraction: { extractor: "url-policy" },
    },
  ];
  expect(
    projectSidebar([
      null,
      ...invalid.map((fields) => ({ ...base, ...fields })),
      base,
    ])
  ).toEqual([expected]);
  expect(
    projectSidebar([{ ...base, summary: "🚀".repeat(4000) }])
  ).toHaveLength(1);
  expect(projectSidebar({})).toEqual([]);
});
test("untrusted Markdown emits only safe nodes and absolute HTTP(S) destinations", () => {
  const summary = `<script>alert(1)</script>

<img onerror="alert(1)" src="https://invalid.example">

![remote](https://invalid.example) [bad](javascript:alert%281%29) [bad](jav&#x61;script:evil) [data](data:text/html,test) [relative](/path) [protocol](//evil.example) **ok** [web](https://example.com) [http](http://example.com)`;
  const serialized = JSON.stringify(
    compileSidebar([{ ...base, summary }])[0]?.content
  );
  expect(serialized).not.toMatch(
    /script|onerror|<img|invalid\.example|evil|data:|\/path/i
  );
  expect(serialized).toContain('"tag":"strong"');
  expect(serialized.match(/"href":/g)).toHaveLength(2);
  expect(serialized).toContain("https://example.com/");
  expect(serialized).toContain("http://example.com/");
});
