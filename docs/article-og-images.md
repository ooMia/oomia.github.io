# 공유 이미지

> **Authority:** REFERENCE\
> **Owner:** Site share image rendering\
> **Scope:** `apps/web` 정적 빌드가 만드는 Open Graph 이미지\
> **Read when:** 공유 이미지의 디자인, 글꼴, 대상 페이지를 바꿀 때\
> **Source of truth:** [`apps/web/src/lib/og`](../apps/web/src/lib/og)

링크를 공유하면 나오는 1200×630 PNG를 빌드할 때 만든다. 네트워크와 시스템 글꼴을 쓰지 않으므로 같은 입력은 항상 같은 파일이 된다.

| 대상 | 주소 | 내용 |
| --- | --- | --- |
| 글 | `/social-previews/<sha256>.png` | 제목, 카테고리, 발행일 |
| 홈, 영어 홈, 포트폴리오, 타임라인, 연말 보고서 | `/social-previews/<이름>.png` | [`pages.ts`](../apps/web/src/lib/og/pages.ts)에 적은 문구 |

- Docs가 검증된 `derived/article-previews.json` 이미지를 주면 그 이미지를 쓴다.
- 색은 발행일의 계절을 따른다. 빌드 날짜를 쓰면 계절마다 모든 이미지가 바뀌어 SNS에 남은 이전 이미지와 섞인다.
- 포트폴리오와 타임라인은 `canvas-core-mcp`의 완성된 문서라 이미지 주소를 직접 적는다. 그래서 이름 있는 주소는 바꾸지 않는다.
- 글꼴은 `@fontsource/noto-sans-kr`에서 제목에 필요한 조각만 읽는다. 글꼴에 없는 문자(이모지)는 이미지에서만 뺀다. 전체 제목은 `og:title`에 있다.
- 긴 제목은 글자를 줄이고 네 줄에서 자른다.

`article-social-images.test.ts`가 크기, 여백, 긴 제목을 확인하고 `verify-article-social.mjs`와 `verify-discovery.mjs`가 빌드 결과를 확인한다.
