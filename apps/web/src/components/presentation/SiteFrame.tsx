import type { CSSProperties, ReactNode } from "react";

import { HomeLayout, useHomeLayout } from "fumadocs-ui/layouts/home";
import { RootProvider } from "fumadocs-ui/provider/astro";
import { useTheme } from "fumadocs-ui/provider/base";
import { createContext, useContext, useEffect, useState } from "react";

import type { SiteLocale } from "@/lib/presentation/locale";

import { languageSwitchUrl } from "@/lib/presentation/locale";
import { isApplePlatform } from "@/lib/presentation/search";
import { withBasePath } from "@/lib/utils";

import { AnnualReportBridge } from "./AnnualReportBridge";
import { Icon } from "./Icon";
import "./shared.css";
const HeaderContext = createContext({
  homeUrl: "/",
  pathname: "/",
  locale: "ko" as SiteLocale,
  localeUrl: "/en/",
  seasonSwitcher: undefined as ReactNode,
});
/** Home lists the notes; an Article is one of them. */
function notesCurrent(pathname: string, homeUrl: string) {
  if (`${pathname.replace(/\/$/, "")}/` === homeUrl) return "page";
  return pathname.startsWith(`${homeUrl}articles/`) ? "true" : undefined;
}
function SiteHeader() {
  const { slots } = useHomeLayout();
  const { homeUrl, pathname, locale, localeUrl, seasonSwitcher } =
    useContext(HeaderContext);
  const { resolvedTheme, setTheme } = useTheme();
  // The reader's platform is unknown until the page runs in their browser.
  const [shortcut, setShortcut] = useState("");
  useEffect(() => {
    setShortcut(isApplePlatform(navigator.platform) ? "⌘ K" : "Ctrl K");
  }, []);
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">
        {locale === "en" ? "Skip to content" : "본문으로 이동"}
      </a>
      <nav
        className="site-nav"
        aria-label={locale === "en" ? "Site navigation" : "사이트"}
      >
        <slots.navTitle className="site-brand" />
        <div className="site-destinations">
          <a
            href={`${homeUrl}#recent-articles`}
            aria-current={notesCurrent(pathname, homeUrl)}
          >
            {locale === "en" ? "Notes" : "기록"}
          </a>
          <a
            href={withBasePath("/portfolio/", import.meta.env.BASE_URL)}
            hrefLang="ko"
          >
            {locale === "en" ? "Portfolio" : "포트폴리오"}
          </a>
          <a href={`${homeUrl}#profile-title`}>
            {locale === "en" ? "About" : "소개"}
          </a>
        </div>
        <div className="site-nav-controls">
          <button
            type="button"
            className="site-search"
            data-search-open
            aria-haspopup="dialog"
            aria-label={locale === "en" ? "Search articles" : "글 검색"}
            aria-keyshortcuts="Control+K Meta+K"
          >
            <Icon name="search" />
            <kbd aria-hidden="true">{shortcut}</kbd>
          </button>
          <a
            className="site-locale"
            href={localeUrl}
            hrefLang={locale === "en" ? "ko" : "en"}
            aria-label={
              locale === "en"
                ? "KO, 한국어 원문으로 전환"
                : "EN, Switch to English"
            }
          >
            <Icon name="languages" />
            {locale === "en" ? "KO" : "EN"}
          </a>
          {seasonSwitcher}
          <button
            className="site-theme-toggle"
            aria-label={locale === "en" ? "Switch light or dark" : "밝기 전환"}
            onClick={() => {
              // Persist through the existing provider before a following link
              // click can unload this page. A view transition defers this write.
              setTheme(resolvedTheme === "dark" ? "light" : "dark");
            }}
          >
            <Icon name="sun" className="theme-light" />
            <Icon name="moon" className="theme-dark" />
          </button>
        </div>
      </nav>
    </header>
  );
}
export interface SiteFrameProps {
  pathname: string;
  homeUrl: string;
  children: ReactNode;
  annualReport?: boolean;
  locale?: SiteLocale;
  localeUrl?: string;
  /** Astro passes its static `season-switcher` slot as this prop. */
  seasonSwitcher?: ReactNode;
}
export function SiteFrame({
  pathname,
  homeUrl,
  children,
  annualReport = false,
  locale = "ko",
  localeUrl,
  seasonSwitcher,
}: SiteFrameProps) {
  const base = import.meta.env.BASE_URL;
  const alternate =
    localeUrl ??
    languageSwitchUrl(pathname, locale === "ko" ? "en" : "ko", base);
  return (
    <RootProvider
      pathname={pathname}
      search={{ enabled: false }}
      theme={{ hotKey: false, scriptProps: { "data-site-theme": "bootstrap" } }}
      i18n={{
        locale,
        defaultLanguage: "ko",
        locales: [
          { locale: "ko", name: "한국어" },
          { locale: "en", name: "English" },
        ],
        translations:
          locale === "ko"
            ? { search: "검색", toc: "목차", chooseLanguage: "언어" }
            : {
                search: "Search",
                toc: "On this page",
                chooseLanguage: "Language",
              },
        onLocaleChange: (value) => {
          if (value === "ko" || value === "en")
            window.location.assign(languageSwitchUrl(pathname, value, base));
        },
      }}
    >
      {annualReport && <AnnualReportBridge />}
      <HeaderContext.Provider
        value={{
          homeUrl,
          pathname,
          locale,
          localeUrl: alternate,
          seasonSwitcher,
        }}
      >
        <HomeLayout
          nav={{
            title: (
              <>
                <span className="brand-symbol" aria-hidden="true">
                  <i />
                  <i />
                </span>
                ooMia
              </>
            ),
            url: homeUrl,
          }}
          slots={{ header: SiteHeader }}
          style={{ "--fd-layout-width": "80rem" } as CSSProperties}
          searchToggle={{ enabled: false }}
        >
          {children}
        </HomeLayout>
      </HeaderContext.Provider>
    </RootProvider>
  );
}
export function SiteFooter({ locale = "ko" }: { locale?: SiteLocale }) {
  return (
    <footer className="site-footer">
      <span>© {new Date().getFullYear()} ooMia</span>
      <nav aria-label={locale === "en" ? "Site information" : "사이트 정보"}>
        <a href={withBasePath("/rss.xml", import.meta.env.BASE_URL)}>RSS ↗</a>
        <a href={withBasePath("/sitemap-index.xml", import.meta.env.BASE_URL)}>
          Sitemap ↗
        </a>
        <details>
          <summary>
            {locale === "en" ? "License unspecified" : "라이선스 미지정"} ⓘ
          </summary>
          <p>
            {locale === "en"
              ? "A shared license for Site code and article content has not been specified."
              : "Site 코드와 글 콘텐츠에 공통 라이선스가 별도로 명시되어 있지 않습니다."}
          </p>
        </details>
      </nav>
      <small>
        Powered by ooMia Publishing Platform ·{" "}
        <a
          href="https://astro.build/"
          aria-label={
            locale === "en" ? "Astro official website" : "Astro 공식 사이트"
          }
        >
          Astro
        </a>{" "}
        ·{" "}
        <a
          href="https://fumadocs.dev/"
          aria-label={
            locale === "en"
              ? "Fumadocs official website"
              : "Fumadocs 공식 사이트"
          }
        >
          Fumadocs
        </a>
      </small>
    </footer>
  );
}
