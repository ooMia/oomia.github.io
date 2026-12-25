import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { mdx } from "@workspace/md";
import { defineConfig } from "astro/config";
import { fileURLToPath } from "node:url";

import {
  articleProcessors,
  articleShikiConfig,
} from "../../../src/lib/content/article-processors";
import { setDiagramBrowser } from "../../../src/lib/content/mermaid";
import resolveFixtureCard from "../resolver";

setDiagramBrowser(process.env["PLAYWRIGHT_CHANNEL"]);
const processors = articleProcessors(resolveFixtureCard);
export default defineConfig({
  site: "https://example.test",
  output: "static",
  markdown: {
    processor: processors.markdown,
    shikiConfig: articleShikiConfig,
  },
  integrations: [mdx({ processor: processors.mdx }), react()],
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: { "@": fileURLToPath(new URL("../../../src", import.meta.url)) },
    },
  },
});
