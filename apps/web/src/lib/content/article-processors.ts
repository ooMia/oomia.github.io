import {
  readingTime,
  remarkReadingTime,
  satteri,
  unified,
} from "@workspace/md";

import type { LinkCardResolver } from "./link-card";

import {
  nativeArticlePresentation,
  nativeCodeSources,
  rehypeArticlePresentation,
} from "./article-native";
import { linkCardBinding } from "./link-card-binding";

export const markdownFeatures = {
  gfm: true,
  frontmatter: true,
  math: true,
  headingAttributes: true,
  // Directives read "4.5:1" or "00:00" as syntax and drop the text after the colon.
  directive: false,
  superscript: true,
  subscript: true,
  wikilinks: true,
  smartPunctuation: false,
};

/** Latte colors below 4.5:1 on its own background, darkened in the same hue. */
const latteReplacements = {
  "#04a5e5": "#0074a3",
  "#179299": "#03787f",
  "#1e66f5": "#1961f0",
  "#209fb5": "#007789",
  "#40a02b": "#207d02",
  "#6c6f85": "#686b81",
  "#7287fd": "#5161d4",
  "#7c7f93": "#686b7f",
  "#dc8a78": "#a45747",
  "#dd7878": "#ae4e50",
  "#df8e1d": "#9b5f02",
  "#e64553": "#cd2b40",
  "#ea76cb": "#b04095",
  "#fe640b": "#bc4600",
};

/** Shared native Shiki configuration for Markdown, MDX and contract fixtures. */
export const articleShikiConfig = {
  themes: { light: "catppuccin-latte", dark: "catppuccin-mocha" } as const,
  defaultColor: "light" as const,
  wrap: false,
  transformers: [
    {
      name: "readable-latte",
      preprocess(
        _code: string,
        options: {
          colorReplacements?:
            | Record<string, string | Record<string, string>>
            | undefined;
        }
      ) {
        options.colorReplacements = { "catppuccin-latte": latteReplacements };
      },
    },
  ],
};

/** Public Astro integration: native Markdown stays separate from MDX enhancement. */
export function articleProcessors(resolve: LinkCardResolver) {
  return {
    markdown: satteri({
      features: markdownFeatures,
      mdastPlugins: [readingTime, nativeCodeSources],
      hastPlugins: [nativeArticlePresentation],
    }),
    mdx: unified({
      gfm: true,
      smartypants: false,
      remarkPlugins: [remarkReadingTime, linkCardBinding(resolve)],
      rehypePlugins: [rehypeArticlePresentation],
    }),
  };
}
