# Site presentation foundation

> **Authority:** POLICY\
> **Owner:** Site layout, typography, theme, navigation and Article presentation\
> **Scope:** `ooMia/oomia.github.io` presentation runtime\
> **Enforced by:** Site composition, native renderer, tests and browser validation

이 문서는 Site의 현재 presentation baseline을 소유한다. 시안 07의 채택과 실제 구현을 반영하여 이전 C1-W4의 compact-top-only TOC/neutral palette baseline을 발전시켰다. 세션별 시안이나 historical Evidence를 current code의 대체 원본으로 취급하지 않는다.

## Principles and ownership

- **Writing/blog first:** 본문과 글 탐색을 우선한다. Fumadocs documentation page tree와 path-derived taxonomy를 콘텐츠에 강제하지 않는다.
- **Native Markdown first:** `.md`는 native Sätteri, `.mdx`는 native MDX 및 기존 semantic enhancements를 유지한다. 디자인 때문에 문서를 변환하거나 두 번째 runtime compiler/evaluation 경로를 추가하지 않는다.
- **Canonical identity:** Docs source와 Astro entry ID가 원본이다. metadata, headings, reading time, 대표 이미지와 locale route를 구분한다. 원문과 번역을 별개 글로 집계하지 않는다.
- **Public extension points:** Fumadocs provider, HomeLayout header slot, DocsBody, Core TOC를 실제로 사용한다. 별도 theme lifecycle/heading observer를 복제하지 않는다.
- **Local presentation:** Site의 editorial 조판·배치·native pre/table adapter는 owning presentation component가 소유한다. Callout/LinkCard는 기존 component boundary와 source semantics를 유지한다.

| Concern                                              | Owner                                                    |
| ---------------------------------------------------- | -------------------------------------------------------- |
| canonical article / persisted producer outputs       | Docs                                                     |
| AI translation production                            | Engine / Docs workflow; this Site slice does not run it  |
| native parsing / integrity token comparison          | `@workspace/md` and existing Astro integration           |
| discovery, publishability, translation verification  | Site content collection / `lib/content`                  |
| routes, social metadata and Docs revision            | Astro pages and existing metadata projection             |
| theme / locale context and shell                     | Fumadocs Astro RootProvider + HomeLayout                 |
| active heading                                       | Fumadocs Core AnchorProvider / TOCItem / useActiveAnchor |
| reading progress, tags, artwork and editorial layout | Site presentation components                             |

## Runtime composition

```text
canonical Docs → Astro collections → native processors → Astro render
                                                    → SiteFrame
                                                      ├─ HomeLayout header
                                                      ├─ HomeContent (static) / ArticleFrame
                                                      │   └─ AnchorProvider + DocsBody + ArticleTOC
                                                      └─ SiteFooter
```

Provider and page presentation share one React island. Astro-rendered Article content and Profile/Activity remain static children. Fumadocs owns theme persistence/system preference; theme hotkey is disabled. The header calls its public `useTheme().setTheme` directly so persistence happens in the click handler before immediate navigation; it does not defer the write inside a view transition. RootProvider receives explicit KO/EN locale context and BASE_PATH-aware navigation. Site does not introduce a second localStorage theme or MutationObserver controller.

## Home and navigation

Home uses the accepted Ideas into / systems typography, then every visible article grouped into descending `YYYY ARCHIVE` years, an independent Profile and a subordinate Profile/Activity. It is static Astro output; small scripts add filtering, search and seasons. Metadata and reading time come from actual records/render results. There is no separate featured card, so the newest article is simply the first one.

The navbar aligns with the Home shell and provides brand→home, three destinations (notes, portfolio, about), and search, locale, season and maintained theme controls. Destinations keep the same names and order at every width; at 700px and below they take a second row instead of disappearing. Notes is marked current on Home and Articles. Profile is the single contact area: GitHub, LinkedIn and email icon links have accessible names. Activity presents GitHub contributions as native text and an inline SVG sparkline. Both locales share one optional request per build. If the data is unavailable, the profile link stays visible. The [consumption contract](content-consumption-contract.md#activity-statistics) owns that build-time request. Gravatar uses its official URL in a native lazy iframe with a deliberate 336×402 viewport; the complete card scales to narrow widths. Provider-reported oEmbed geometry is not a layout input. Build neither contacts Gravatar nor stores a provider metadata cache. Provider image/CSS optimization and response cache headers remain provider-owned.

The profile links to the Korean [2026 annual report](../apps/web/src/pages/reports/2026.astro). Its Site shell owns the summary, full-page link, RSS and theme; when the Canvas artifact is unresolved it also shows an explicit stub notice. The embedded Christmas Edition is declared in [reports.json](../apps/web/src/config/reports.json) (`ooMia/canvas-core-mcp`, work `christmas-edition`, `latest`) and resolved at build time by [resolve-reports.mjs](../.github/scripts/resolve-reports.mjs): the latest semver `work` entry in `archive/index.json` selects a manifest whose byte SHA-256 and `index.html` blob SHA-256/byteSize are verified before the bytes are written to the gitignored `apps/web/data/reports/<slug>/index.html`. `resolved.json` records the Canvas revision and resolved release. The [static route](../apps/web/src/pages/reports/2026/edition/index.html.ts) reads that artifact, verifies its digest again and projects links under the deployment base; production requires resolution (`REPORTS_REQUIRED=1`), while local and pull-request builds without a credential or network render the honest stub instead of failing. The report is discoverable at `/reports/2026/`. Its separate `edition/` document declares `noindex` and retains the Site feed links. Publishing a newer archive version updates the Site on the next build; no HTML copy or digest constant is committed.

The frame permits scripts only. Its opaque origin requires a wildcard target for the theme sent to that specific frame window. The [bridge](../apps/web/src/components/presentation/AnnualReportBridge.tsx) mirrors the existing theme class on load and on provider updates. The child accepts only its direct parent at `https://oomia.github.io`, then reports height changes to that origin. The parent requires that frame window, an opaque origin and a finite numeric height, bounded to 320–8192 CSS pixels. Other origins retain a scrollable frame. [Browser checks](../apps/web/tests/annual-report.e2e.ts) replay the local build at the permitted origin.

The Home hero links the Korean [portfolio](../apps/web/src/pages/portfolio.astro) at `/portfolio/`. The same registry and resolver supply it (work `portfolio`, `latest`), but it is a complete document without a Site shell or frame. It is indexable and listed in the sitemap and `llms.txt`; an unresolved stub declares `noindex` and stays out of the sitemap.

The Home hero also links the Korean [timeline](../apps/web/src/pages/timeline/index.astro) at `/timeline/`. The registry supplies only its view (work `timeline`, `latest`). The entries, images and PDFs are Docs content under `content/timeline/<id>/`; the build reads them through the `timeline` collection, writes them into the view's `timeline-data` slot and publishes the files under `/timeline/<id>/`. A new experience is therefore one Docs change, and it is published like an article. [The file route](../apps/web/src/pages/timeline/%5B...file%5D.ts) also publishes the browser files of the pinned `pdfjs-dist`, which a reader downloads only when a PDF comes near the screen. The unresolved stub goes out without entries.

Card images are decorative 64×64 crops beside the linked title; an article without its own image uses the full width instead of a repeated icon. They and the faint, angled, masked Article header decoration remain lazy. The header decoration is also the Article's largest contentful paint, so both Article routes preload its file ahead of the fonts. Decoration alone is clipped and hidden from accessibility; tag menus remain outside that clip. Selected artwork is explicitly configured by stable Article ID in `lib/presentation/articles.ts`, never assigned by listing position or inferred from a social-preview screenshot. Existing selected SVGs live in `public/images/article-covers`. New articles use a metadata-keyword fallback; template/image choices can be changed in the owning presentation configuration without new Markdown syntax.

The skip link is the first focusable element of every Site page. `404.astro` is the one document GitHub Pages serves for missing paths: it offers search, the article list, the portfolio and the English home, and declares `noindex`.

## Article cards, filters and search

The article list is always called 기록 (Notes in English) and one entry a 글 (article). Controls are named in the page language.

A card reads category · date · reading time, title, a description of at most two lines, then up to three tag badges. The category and tag sets are closed and owned by the [content schema](content-consumption-contract.md#taxonomy), so counts and filters read the validated metadata without a second tag index.

The list filters by one category and any number of tags; an article must carry every selected tag. `?category=<slug>&tags=A,B` reproduces the state after reload or sharing, unknown values are ignored, and the earlier `?tag=` links still work. An empty combination names its conditions and offers only the single removals that do return articles. Tag badges are ordinary links to the current locale's Home. Without JavaScript the complete list stays visible and the filter controls are hidden. At 540px and below, one button reveals the tags and chosen tags stay visible while it is closed.

Search is one native `<dialog>` on every page, opened from the header, `Ctrl+K` or `⌘K`. The shortcut compares the physical key (`event.code`), so it also works while a Hangul IME is active, and Enter during composition only commits the syllable. A word also matches its other spelling, so "자바" finds "Java"; [search.ts](../apps/web/src/lib/presentation/search.ts) owns the pairs. A query without results offers to clear it or open the full list. `/api/search.json` and `/en/api/search.json` are static files fetched the first time a reader opens the dialog.

Titles remain complete and card height follows real text. Header controls stay within a 320px viewport by reducing search and season to icon buttons. Gutter and typography adjust at actual breakpoints. Interface text is at least 12px, and light code colors reach 4.5:1 on their background.

## Article reading layout and typography

ArticleFrame renders the full canonical body, actual metadata, author/dates, category, tag navigation and its configured image. Optional translation notices distinguish translated content from Korean fallback. It does not synthesize a reading summary from a prototype-only paragraph.

Desktop ≥1100px uses a 760px reading column and a 210px supporting TOC rail. Smaller screens use an inline native details/summary outline. This is Article reading support, not a documentation/category sidebar. Heading depth comes from native render results. Core alone selects active headings; Site moves a small marker and colors from that state.

DocsBody keeps the maintained prose primitive. Site-owned `article.css` applies Gowun Batang + Literata, start-aligned paragraphs with first-line indentation, bounded line length and responsive font size. Latin text uses the font's native spacing; reading does not require text-node splitting or generated Latin spans. Metadata/header and Home use Noto Sans KR; Hero uses the actual Space Grotesk typeface with Georgia italic. Code remains monospace and visually distinct. Quotes/tables retain their semantic structures and appropriate local sans treatment.

Text wraps between Korean words (`word-break: keep-all`) and long tokens may still break. Prose is not justified, because whole-word wrapping would stretch its spaces. `.prose` exists only around the rendered Article body; Home, headers, cards and navigation never inherit it. After the body, previous/next links stay within the article's category. LinkCard uses the UI sans family and start alignment; preview images retain their whole composition with intrinsic aspect ratio, a 14rem height cap and `contain`. Empty space uses the existing surface token. Image URLs, summary fragments and anchor semantics retain the existing consumer contract.

Native Astro pre/code highlighting uses Catppuccin Latte/Mocha through the shared Shiki configuration; the maintained theme class selects the generated token colors without a client highlighter. Code frames fit their content and toolbar within the reading column, while long lines scroll inside the frame without wrapping authored whitespace. Shared build-time HAST presentation adapters add code toolbars and keyboard-accessible table scroll regions through each native processor's extension point. Mermaid fences render to local light/dark SVG images with an expandable original source. These structures, diagrams and source remain readable without JavaScript. One delegated clipboard handler enables the static copy buttons and reports success or selects the source on clipboard failure; it does not move native nodes or rebuild the Article body. Fumadocs theme/TOC and the existing provider island remain the owners of their interactions.

Reading progress measures the rendered full Article body, excludes header/footer, reaches 100% when the body bottom is visible, and exposes min/max/current values. It does not claim comprehension. Scroll/progress/current-heading transitions are short and interruptible. `prefers-reduced-motion` removes smooth movement while retaining information, anchors and focus behavior.

## Shared visual roles

Seasonal palette values map to the existing shadcn/Fumadocs tokens, including `--muted` surface and `--muted-foreground` text. `--paper`, `--surface`, `--ink`, `--line` and other local aliases derive from that one palette. Light/dark roles preserve readable contrast. Fontsource font assets are self-hosted with license notices; prototype content-specific font subsets are not used for production text.

Season is an axis independent of light/dark: `html[data-season]` holds `spring`, `summer`, `autumn` or `winter`, `.dark` remains owned by the maintained theme, and `global.css` defines the palette for all eight combinations. The header select stores `oomia-season-mode`; `auto`, missing or invalid values follow the reader's local date (March, June, September and December start a season). A blocking head script sets the attribute before first paint and is authorized in the CSP by its own hash. An open page rechecks the date every minute and when it becomes visible, and follows changes from other tabs.

Colors blend for `1.2s ease-in-out` only while `data-season-shift` marks an actual season change, so page loads and light/dark toggles are unaffected. Home draws one hand-written SVG per season behind the Hero; only transform and opacity animate. `prefers-reduced-motion` removes the blend and all ambient movement. `tests/seasons.e2e.ts` measures text contrast in all eight palettes: at least 7:1 for body text and 4.5:1 for secondary, accent and code text.

Astro's Fonts API owns the Home display and Latin Article declarations, copied assets and metric-adjusted fallbacks. Its local provider reads pinned Fontsource packages and the existing Space Grotesk asset; sync/build does not contact a font CDN. Noto Sans KR uses the maintained Fontsource stylesheet and Article-only Gowun Batang uses Fontsource's files and Unicode ranges, so their large Korean Unicode declarations remain in cacheable CSS rather than enlarging every HTML document. `config/article-fonts.ts` lists the Gowun faces subset by subset, which lets gzip remove the ranges its two weights repeat; a unit test holds every range, weight and style to the Fontsource stylesheets. Noto Sans KR uses the same upstream v40 typeface as a variable font, so a Unicode range used at multiple weights is transferred once. All Fontsource Unicode ranges remain available; content-specific subsetting is not used.

Shared CSS declares Noto Sans KR without preloading its entire Korean character set. Home alone registers and preloads the critical Space Grotesk Hero face. Both Article routes register Gowun Batang 400/700 and normal/italic Literata without preloading their full sets. Literata has no generic fallback inside its generated variable, allowing Korean text to reach Gowun Batang. CSS uses generated variables for API fonts and named stacks for Fontsource stylesheets, retaining the established typefaces and their license notices. Home must not inherit prose declarations through the shared renderer. Performance claims require the controlled Lighthouse comparison, separate from these build checks.

Static pages use Astro's hash-based meta CSP. Site's finalizer adds only the explicitly marked Fumadocs theme bootstrap hash to Astro's generated policy; same-origin module scripts remain allowed for Astro's loader compatibility, while unapproved inline scripts, inline event handlers and eval are blocked. Style attributes remain allowed for native Shiki and React presentation, and next-themes' transition stylesheet has an explicit hash. GitHub Pages response-header controls, including HSTS refinements, COOP, frame-ancestor restrictions and the Trusted Types header audit, remain outside this meta-policy's guarantees.

Root scrollbars follow page background. TOC/tag/table/code scroll surfaces declare their own opaque background token. Native code blocks keep their Shiki surface and independent thumb colors. A new painted scrolling component should declare its surface rather than guessing rendered alpha backgrounds.

## KO / EN

Korean retains existing URLs. English uses `/en/` with BASE_PATH-aware helpers, document/section language and explicit original links. Fumadocs context translates UI, while validated optional Docs artifacts supply actual translated prose. Missing artifacts show Korean fallback clearly and do not claim AI translation; fallback Article URLs canonicalize to the original and are noindex. Valid translated counterparts use language-specific social metadata and reciprocal alternate links. See [translation consumption](article-translations.md).

## Verification and delivery

Current commands and profiles are owned by [README Browser validation](../README.md#browser-validation), package scripts and test configuration. Unit/type checks, immutable network-blocked Docs fixture, native translation fixture, full corpus build, and responsive runtime checks are separate evidence. CI, merge, Pages deployment and public audit remain separate claims.

The integration updates existing behavior tests for the new composition rather than preserving obsolete heading names or exact DOM child structure. Contact activation, missing activity data, season selection and contrast, filters, search, canonical metadata parity, code preservation, theme/locale continuity, TOC keyboard/no-JS behavior and non-root base navigation remain verification targets.

Earlier [C1-W4 evidence](evidence/c1-w4-presentation/README.md) and [homepage evidence](evidence/c1-w4-homepage/README.md) are historical revision-bound snapshots. New evidence is linked from the implementation Issue/PR. Home interactive Hero exploration remains separate in [#75](https://github.com/ooMia/oomia.github.io/issues/75).

## Revisit boundary

Update this baseline with the implementing PR when introducing documentation page trees, moving source ownership, requiring Site-specific MDX syntax, replacing the theme/Core TOC owner, or changing native rendering/production boundaries. Palette, spacing, icon and breakpoint tuning remain reversible implementation choices with appropriate rendered verification.

## References

- [Fumadocs Astro](https://www.fumadocs.dev/docs/manual-installation/astro), [Headless TOC](https://www.fumadocs.dev/docs/headless/components/toc), [Theme](https://www.fumadocs.dev/docs/ui/theme)
- [Astro content collections](https://docs.astro.build/en/guides/content-collections/), [React integration](https://docs.astro.build/en/guides/integrations-guide/react/)
- [Astro Fonts](https://docs.astro.build/en/guides/fonts/), [local font provider](https://docs.astro.build/en/reference/font-provider-reference/#local)
- [Fontsource Gowun Batang](https://fontsource.org/fonts/gowun-batang), [Literata](https://fontsource.org/fonts/literata)
