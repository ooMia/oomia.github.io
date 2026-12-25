import type { KeyboardEvent, ReactNode } from "react";

import { useEffect, useId, useRef, useState } from "react";

import type { CategoryId } from "@/lib/presentation/articles";

import {
  canonicalTag,
  CATEGORIES,
  categoryLabel,
  type HomeStory,
  type TagIndex,
} from "@/lib/presentation/articles";
import { localeDate, type SiteLocale } from "@/lib/presentation/locale";

import { ArticleTags } from "./ArticleTags";
import { ArticleVisual } from "./ArticleVisual";
import { Icon } from "./Icon";
import { SiteFooter, SiteFrame } from "./SiteFrame";
import "./home.css";

export interface HomeFrameProps {
  pathname: string;
  homeUrl: string;
  stories: readonly HomeStory[];
  tagIndex: TagIndex;
  locale?: "ko" | "en";
  localeUrl?: string;
  children?: ReactNode;
}

// Metadata backticks keep the same inline-code meaning as article prose.
function metadataText(text: string) {
  return text
    .split(/(`[^`]+`)/g)
    .map((part, index) =>
      part.startsWith("`") && part.endsWith("`") ? (
        <code key={index}>{part.slice(1, -1)}</code>
      ) : (
        part
      )
    );
}

function storyYear(
  publishedAt: string | undefined,
  locale: SiteLocale
): string {
  if (!publishedAt) return locale === "en" ? "Undated" : "연도 미상";
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    timeZone: "Asia/Seoul",
  }).format(new Date(publishedAt));
}

function StoryEyebrow({
  story,
  locale,
  prefix,
}: {
  story: HomeStory;
  locale: SiteLocale;
  prefix?: string;
}) {
  return (
    <p className="home-story-meta home-story-eyebrow">
      {prefix && (
        <>
          <span className="home-featured-label">{prefix}</span>
          <span aria-hidden="true">·</span>
        </>
      )}
      {story.publishedAt && (
        <time dateTime={story.publishedAt}>
          {localeDate(story.publishedAt, locale)}
        </time>
      )}
      {story.publishedAt && <span aria-hidden="true">·</span>}
      <span>{story.readingMinutes} min read</span>
    </p>
  );
}

function isCategoryId(value: string): value is CategoryId {
  return CATEGORIES.some((category) => category.id === value);
}

export function HomeFrame({
  pathname,
  homeUrl,
  stories,
  tagIndex,
  locale = "ko",
  localeUrl,
  children,
}: HomeFrameProps) {
  const [selectedTag, setSelectedTag] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | "">("");
  const picker = useRef<HTMLDetailsElement>(null);
  const recent = useRef<HTMLHeadingElement>(null);
  const yearId = useId();
  const text = (ko: string, en: string) => (locale === "en" ? en : ko);

  useEffect(() => {
    // Static SSR and the first client render match; the URL is applied after hydration.
    const restoreFilter = () => {
      const params = new URLSearchParams(window.location.search);
      const tag = canonicalTag(params.get("tag") ?? "") ?? "";
      const category = params.get("category") ?? "";
      setSelectedTag(tag && Object.hasOwn(tagIndex.counts, tag) ? tag : "");
      setSelectedCategory(isCategoryId(category) ? category : "");
    };
    const closeOutside = (event: MouseEvent) => {
      if (
        picker.current?.open &&
        event.target instanceof Node &&
        !picker.current.contains(event.target)
      )
        picker.current.open = false;
    };
    restoreFilter();
    window.addEventListener("popstate", restoreFilter);
    document.addEventListener("click", closeOutside);
    return () => {
      window.removeEventListener("popstate", restoreFilter);
      document.removeEventListener("click", closeOutside);
    };
  }, [tagIndex]);

  function syncUrl(tag: string, category: CategoryId | "") {
    const url = new URL(window.location.href);
    if (tag) url.searchParams.set("tag", tag);
    else url.searchParams.delete("tag");
    if (category) url.searchParams.set("category", category);
    else url.searchParams.delete("category");
    window.history.replaceState(null, "", url);
  }

  function scrollToRecent() {
    // Filtering adds/removes the featured section; measure after React commits it.
    window.requestAnimationFrame(() =>
      recent.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
        block: "start",
      })
    );
  }

  function selectTag(tag: string) {
    const next = canonicalTag(tag) ?? "";
    const value = next && Object.hasOwn(tagIndex.counts, next) ? next : "";
    setSelectedTag(value);
    syncUrl(value, selectedCategory);
    if (picker.current) picker.current.open = false;
    picker.current?.querySelector("summary")?.focus({ preventScroll: true });
    scrollToRecent();
  }

  function selectCategory(category: CategoryId | "") {
    setSelectedCategory(category);
    syncUrl(selectedTag, category);
    scrollToRecent();
  }

  function clearFilters() {
    setSelectedTag("");
    setSelectedCategory("");
    syncUrl("", "");
    if (picker.current) picker.current.open = false;
    scrollToRecent();
  }

  function pickerKeys(event: KeyboardEvent<HTMLDetailsElement>) {
    if (!picker.current) return;
    const summary = picker.current.querySelector("summary");
    const buttons = Array.from(
      picker.current.querySelectorAll<HTMLButtonElement>(
        ".home-tag-pane button"
      )
    );
    if (event.key === "Escape" && picker.current.open) {
      event.preventDefault();
      picker.current.open = false;
      summary?.focus({ preventScroll: true });
      return;
    }
    if (event.target === summary && event.key === "ArrowDown") {
      event.preventDefault();
      picker.current.open = true;
      buttons[0]?.focus();
      return;
    }
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? buttons.length - 1
            : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) %
              buttons.length;
      buttons[next]?.focus();
    }
  }

  const hasFilter = Boolean(selectedCategory || selectedTag);
  const featured = hasFilter ? undefined : stories[0];
  const originalCount = stories.filter(
    (story) => (story.language ?? "ko") === "ko"
  ).length;
  const translatedCount = stories.length - originalCount;
  const listed = hasFilter
    ? stories.filter(
        (story) =>
          (!selectedCategory || story.category === selectedCategory) &&
          (!selectedTag || story.tags.includes(selectedTag))
      )
    : stories.slice(1);
  const categoryCounts = new Map<CategoryId, number>();
  for (const story of stories)
    categoryCounts.set(
      story.category,
      (categoryCounts.get(story.category) ?? 0) + 1
    );
  const yearGroups: { year: string; stories: HomeStory[] }[] = [];
  for (const story of listed) {
    const year = storyYear(story.publishedAt, locale);
    const group = yearGroups[yearGroups.length - 1];
    if (group?.year === year) group.stories.push(story);
    else yearGroups.push({ year, stories: [story] });
  }
  const headingLabel = selectedTag
    ? `#${selectedTag}`
    : selectedCategory
      ? categoryLabel(selectedCategory, locale)
      : text("최근 글", "Recent notes");

  return (
    <SiteFrame
      pathname={pathname}
      homeUrl={homeUrl}
      locale={locale}
      {...(localeUrl ? { localeUrl } : {})}
    >
      <div id="homepage" className="home-page">
        <header id="main" tabIndex={-1} className="home-hero">
          <div className="home-hero-top">
            <p className="home-eyebrow">Software / Writing / Experiments</p>
            <span className="home-edition">FIELD NOTES</span>
          </div>
          <h1>
            <span>Ideas into</span>
            <br />
            <em>systems.</em>
          </h1>
          <div className="home-hero-bottom">
            <a className="home-explore" href="#recent-articles">
              Explore the notes <Icon name="arrow-right" />
            </a>
            <span className="home-folio" aria-hidden="true">
              {String(stories.length).padStart(2, "0")} NOTES · ALWAYS IN
              PROGRESS
            </span>
          </div>
        </header>

        {locale === "en" && stories.length > 0 && (
          <p className="home-language-notice" role="note">
            <Icon name="languages" />
            {translatedCount === 0
              ? "Articles are shown in the Korean original. English translations are not available yet."
              : originalCount > 0
                ? `${translatedCount} of ${stories.length} articles have English translations. Other articles show the Korean original.`
                : "English translations from Korean."}
          </p>
        )}

        {featured && (
          <section
            className="home-featured"
            aria-label={text("최근 Article", "Latest article")}
          >
            <div className="home-featured-copy">
              <StoryEyebrow
                story={featured}
                locale={locale}
                prefix={text("최근 Article", "Latest article")}
              />
              <h2 className="home-story-title" lang={featured.language ?? "ko"}>
                <a href={featured.url}>{metadataText(featured.title)}</a>
              </h2>
              <p
                className="home-story-description"
                lang={featured.language ?? "ko"}
              >
                {metadataText(featured.description)}
              </p>
              <ArticleTags
                tags={featured.tags}
                category={featured.category}
                homeUrl={homeUrl}
                locale={locale}
              />
            </div>
            <a
              className="home-cover home-featured-cover"
              lang={featured.language ?? "ko"}
              href={featured.url}
              aria-label={featured.title}
            >
              <ArticleVisual visual={featured.visual} priority />
            </a>
          </section>
        )}

        <div className="home-below">
          <section className="home-latest" aria-labelledby="recent-articles">
            <div className="home-section-heading">
              <h2 id="recent-articles" ref={recent} tabIndex={-1}>
                {headingLabel}
              </h2>
              <span aria-live="polite">
                {listed.length} {text("개의 글", "articles")}
              </span>
            </div>
            <div className="home-filter-bar">
              <div
                className="home-category-tabs"
                role="group"
                aria-label={text("카테고리", "Categories")}
              >
                <button
                  type="button"
                  aria-pressed={!selectedCategory}
                  onClick={() => selectCategory("")}
                >
                  {text("전체", "All")}
                </button>
                {CATEGORIES.map((category) => (
                  <button
                    type="button"
                    key={category.id}
                    aria-pressed={selectedCategory === category.id}
                    onClick={() => selectCategory(category.id)}
                  >
                    <span>{categoryLabel(category.id, locale)}</span>
                    <span className="home-category-count">
                      {categoryCounts.get(category.id) ?? 0}
                    </span>
                  </button>
                ))}
              </div>
              <div className="home-tag-filter">
                <details
                  ref={picker}
                  className="home-tag-picker"
                  onKeyDown={pickerKeys}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget))
                      event.currentTarget.open = false;
                  }}
                >
                  <summary>
                    <span>
                      {selectedTag
                        ? `#${selectedTag}`
                        : text("모든 태그", "All tags")}
                    </span>
                    <Icon name="chevron-down" />
                  </summary>
                  <div
                    className="home-tag-pane"
                    role="group"
                    aria-label={text(
                      "태그별 글 모아보기",
                      "Browse articles by tag"
                    )}
                    data-scroll-surface
                  >
                    <button
                      type="button"
                      onClick={() => selectTag("")}
                      aria-pressed={!selectedTag}
                    >
                      <span>{text("전체 글", "All articles")}</span>
                      <span>({stories.length})</span>
                    </button>
                    {tagIndex.order.map((tag) => (
                      <button
                        type="button"
                        key={tag}
                        onClick={() => selectTag(tag)}
                        aria-pressed={selectedTag === tag}
                      >
                        <span>#{tag}</span>
                        <span>({tagIndex.counts[tag]})</span>
                      </button>
                    ))}
                  </div>
                </details>
                {hasFilter ? (
                  <button
                    className="home-filter-clear"
                    type="button"
                    onClick={clearFilters}
                  >
                    {text("전체 글 보기", "All articles")}
                    <Icon name="arrow-right" />
                  </button>
                ) : (
                  <p className="home-filter-hint">
                    {text("주제별로 읽어보세요.", "Find a thread to follow.")}
                  </p>
                )}
              </div>
            </div>
            {yearGroups.map((group, groupIndex) => {
              const headingId = `${yearId}-year-${groupIndex}`;
              return (
                <section
                  className="home-year"
                  key={group.year}
                  aria-labelledby={headingId}
                >
                  <p className="home-year-heading" id={headingId}>
                    {group.year}
                  </p>
                  <ul className="home-stories">
                    {group.stories.map((story) => (
                      <li
                        className="home-story"
                        key={story.id}
                        data-article-id={story.id}
                      >
                        <div className="home-story-copy">
                          <StoryEyebrow story={story} locale={locale} />
                          <h3
                            className="home-story-title"
                            lang={story.language ?? "ko"}
                          >
                            <a href={story.url}>{metadataText(story.title)}</a>
                          </h3>
                          <p
                            className="home-story-description"
                            lang={story.language ?? "ko"}
                          >
                            {metadataText(story.description)}
                          </p>
                          <ArticleTags
                            tags={story.tags}
                            category={story.category}
                            homeUrl={homeUrl}
                            locale={locale}
                          />
                        </div>
                        <a
                          className="home-cover home-cover-mini"
                          lang={story.language ?? "ko"}
                          href={story.url}
                          aria-label={story.title}
                        >
                          <ArticleVisual visual={story.visual} />
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            {!listed.length && (
              <div className="home-empty" role="status">
                <p>
                  {!stories.length
                    ? text(
                        "아직 공개된 글이 없습니다.",
                        "No articles are available yet."
                      )
                    : text(
                        "선택한 조건에 맞는 글이 없습니다.",
                        "No articles match the selected filters."
                      )}
                </p>
                {stories.length > 0 && (
                  <button
                    type="button"
                    className="home-empty-reset"
                    onClick={clearFilters}
                  >
                    {text("필터 초기화", "Reset filters")}
                  </button>
                )}
              </div>
            )}
          </section>

          <aside className="home-profile" aria-labelledby="profile-title">
            <span className="home-profile-mark" aria-hidden="true">
              m.
            </span>
            <p className="home-eyebrow">Behind the notes</p>
            <h2 id="profile-title">ooMia</h2>
            <p className="home-profile-intro">
              {text(
                "구조를 고민하고, 작게 실험하며, 오래 쓸 수 있는 소프트웨어를 만듭니다.",
                "I think through structure, run small experiments, and build software that lasts."
              )}
            </p>
            <nav
              className="home-contact"
              aria-label={text("연락처", "Contact")}
            >
              <a
                href="https://github.com/ooMia"
                aria-label="GitHub"
                title="GitHub"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="github" />
              </a>
              <a
                href="https://www.linkedin.com/in/김현학/"
                aria-label="LinkedIn"
                title="LinkedIn"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="linkedin" />
              </a>
              <a
                href="mailto:dev@oomia.click"
                aria-label={text("이메일 보내기", "Send email")}
                title={text("이메일 보내기", "Send email")}
              >
                <Icon name="mail" />
              </a>
            </nav>
            <div className="home-profile-links">
              <a
                href="https://solved.ac/profile/hs1891179"
                target="_blank"
                rel="noopener noreferrer"
              >
                solved.ac <Icon name="external-link" />
              </a>
              <a
                href="https://gravatar.com/oomia6"
                target="_blank"
                rel="noopener noreferrer"
              >
                Gravatar <Icon name="external-link" />
              </a>
            </div>
          </aside>
        </div>
        {children && (
          <div className="home-activity" lang={locale === "en" ? "en" : "ko"}>
            {children}
          </div>
        )}
        <SiteFooter locale={locale} />
      </div>
    </SiteFrame>
  );
}
