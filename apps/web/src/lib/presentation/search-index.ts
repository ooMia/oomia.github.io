import type { SiteLocale } from "./locale";
import type { SearchRecord } from "./search";

import { plainBody, plainText } from "../content/plain-text";
import { getArticleStories } from "./stories";

export async function searchIndexResponse(locale: SiteLocale) {
  const index: SearchRecord[] = (await getArticleStories(locale)).map(
    ({ story, body, headings }) => ({
      title: plainText(story.title),
      description: plainText(story.description),
      category: story.category,
      tags: story.tags,
      headings,
      body: plainBody(body),
      url: story.url,
      language: story.language,
    })
  );
  return Response.json(index);
}
