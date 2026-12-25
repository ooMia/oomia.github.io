import { describe, expect, it } from "vite-plus/test";

import { plainBody, plainSummary, plainText } from "./plain-text";

describe("plain text projection", () => {
  it("removes inline Markdown but keeps its words", () => {
    expect(
      plainText(
        "Java `Pattern`의 **정규식**과\n [`Matcher`](https://x.test)[^1]"
      )
    ).toBe("Java Pattern의 정규식과 Matcher");
    expect(plainText("a * b * c, x_y_z")).toBe("a * b * c, x_y_z");
  });

  it("shortens only overlong summaries and never splits a code point", () => {
    expect(plainSummary("짧은 `요약`")).toBe("짧은 요약");
    const long = plainSummary("단어 ".repeat(100), 20);
    expect(long).toMatch(/단어…$/);
    expect(Array.from(long).length).toBeLessThanOrEqual(20);
    expect(plainSummary("😀".repeat(30), 10)).toBe(`${"😀".repeat(9)}…`);
  });

  it("indexes prose without code blocks or structural markers", () => {
    expect(
      plainBody(
        '# 제목\n\n> 인용\n\n```java\nint hidden;\n```\n\n- 항목\n\n| a | b |\n| --- | --- |\n\n<Callout type="info">안내</Callout>'
      )
    ).toBe("제목 인용 항목 | a | b | 안내");
  });
});
