import { expect, test } from "vite-plus/test";

import { articleProcessors } from "./article-processors";

test("colons in ordinary prose never remove the text after them", async () => {
  const renderer = await articleProcessors(
    () => undefined
  ).markdown.createRenderer({});
  const prose =
    "대비는 4.5:1과 3:1이고, 7:1은 별도다. 자정 00:00까지 기다린다.";
  const { code } = await renderer.render(
    `${prose}\n\n:::note\nblock\n:::\n\n::leaf\n`
  );
  expect(code).toContain(prose);
  expect(code).toContain(":::note");
  expect(code).toContain("::leaf");
});
