import { getCollection } from "astro:content";

import type { ArticleStory } from "./articles";

import { articleSourcePath } from "../content/article-source";
import { getListedArticleRecords } from "../content/articles";
import render from "../content/render";
import { articleVisual } from "./articles";
import { localizedArticleUrl, type SiteLocale } from "./locale";

/** The one localized Article listing behind Home and search. */
export async function getArticleStories(locale: SiteLocale) {
  const records = await getListedArticleRecords();
  const translations =
    locale === "en" ? await getCollection("articleTranslations") : [];
  return Promise.all(
    records.map(async ({ entry, metadata }) => {
      const translated = translations.find(
        ({ data }) => data.sourcePath === articleSourcePath(entry.filePath)
      );
      const source = translated ?? entry;
      const rendered = await render(source);
      const story: ArticleStory = {
        id: entry.id,
        title: translated?.data.title ?? metadata.title,
        description: translated?.data.description ?? metadata.description,
        url: localizedArticleUrl(entry.id, locale, import.meta.env.BASE_URL),
        publishedAt: metadata.publishedAt,
        readingMinutes: Math.ceil(
          rendered.remarkPluginFrontmatter.readingTime.minutes
        ),
        category: metadata.category,
        tags: metadata.tags,
        visual: articleVisual(metadata),
        language: translated ? "en" : "ko",
      };
      return {
        story,
        body: source.body ?? "",
        headings: rendered.headings.map(({ text }) => text),
      };
    })
  );
}
