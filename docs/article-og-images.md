# 빌드 타임 OG 이미지 생성 제안

> **Authority:** PROPOSAL (구현되지 않음)\
> **Owner:** Site article social metadata\
> **Scope:** `apps/web` 정적 빌드의 Article Open Graph 이미지\
> **Read when:** 글별 OG 이미지 생성을 구현하거나 디자인을 바꿀 때

글 제목, 카테고리, 계절 색을 담은 1200×630 PNG를 Astro 빌드에서 생성한다. 지금 동작하는 규칙은 [소비 계약](content-consumption-contract.md#article-social-metadata-and-derived-previews)이 소유하며, 이 문서는 그 위에 얹을 구조만 제안한다.

## 우선순위

`articleSocial()`은 이미 이미지 하나를 선택 인자로 받는다. 생성 이미지는 그 빈자리만 채운다.

1. Docs의 검증된 `derived/article-previews.json` 이미지
2. Site가 생성한 OG 이미지
3. 이미지 없음 (`twitter:card=summary`)

Docs preview를 생성 이미지로 통일하고 싶다면 1과 2의 순서만 바꾸면 된다. Site가 Docs에 파일을 쓰는 일은 없다.

## 구조

```text
src/lib/og/
  template.ts      (input) => Satori element. 순수 함수, 디자인은 여기서만 바꾼다
  palette.ts       Season => hex 색상. global.css의 light 토큰과 테스트로 맞춘다
  fonts.ts         node_modules의 Fontsource 파일 로드 (네트워크 없음)
  render.ts        satori(SVG) → sharp(PNG)
src/pages/og/[...id].png.ts   getStaticPaths()로 글마다 한 장
```

```ts
export interface OgImageInput {
  readonly title: string; // plainText()로 Markdown 표기를 제거한 제목
  readonly category: Category;
  readonly season: Season;
  readonly locale: SiteLocale;
}
```

- `@vercel/og`는 Satori에 Edge용 `ImageResponse`를 더한 패키지다. 정적 빌드에는 응답 객체가 필요 없으므로 `satori`를 직접 쓰고, PNG 변환은 이미 의존성에 있는 `sharp`에 맡긴다. 새 의존성은 `satori` 하나다.
- 카테고리별 도형이나 시리즈 표시는 `template.ts`에서 분기한다. endpoint와 metadata는 바뀌지 않는다.
- 영어 이미지는 `src/pages/en/og/[...id].png.ts`가 같은 `render()`를 호출하면 된다.

## 정해야 할 것

### 계절은 발행일로 정한다 (권장)

| 기준             | 결과                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------- |
| 발행일 (권장)    | 같은 글은 언제 빌드해도 같은 이미지다. 공유 캐시와 어긋나지 않고 글마다 색이 달라진다 |
| 빌드 날짜        | 계절마다 모든 이미지가 바뀐다. SNS는 이전 이미지를 캐시하므로 플랫폼별로 색이 섞인다  |
| 독자의 현재 설정 | 불가능하다. OG 이미지는 크롤러가 JavaScript 없이 읽는다                               |

`seasonForDate()`는 실행 환경의 시간대를 쓴다. 발행일에는 `Asia/Seoul` 기준 월을 넘겨 빌드 장소에 따라 결과가 달라지지 않게 한다.

### 한글 글꼴

Satori는 TTF, OTF, WOFF, WOFF2를 읽지만 variable font는 기본 굵기로만 그린다. Site의 `@fontsource-variable/noto-sans-kr`로는 굵은 제목을 만들 수 없으므로 정적 굵기의 한글 글꼴 하나를 추가해야 한다. Fontsource의 한글 파일은 unicode-range별로 나뉘어 있으니, 제목에 필요한 조각만 골라 `fonts`에 전달하거나 분할되지 않은 OTF 한 벌을 쓴다. 누락된 글자가 빈 사각형으로 배포되지 않도록 `loadAdditionalAsset`이 호출되면 빌드를 실패시킨다.

### 제목 길이

`lineClamp`로 세 줄까지 표시하고 글자 수에 따라 두 단계 글꼴 크기를 쓴다. 전체 제목은 `og:title`과 `og:image:alt`에 이미 있다.

## 검증

- 모든 공개 글의 `og:image`가 `dist`에 있고 1200×630 PNG인지 `verify-article-social.mjs`에서 확인한다.
- 같은 입력을 두 번 렌더링한 결과가 byte 단위로 같은지 확인한다.
- 가장 긴 제목, 영문 제목, 코드 표기가 있는 제목을 fixture로 눈으로 확인한다.
- 네트워크를 막은 `test:docs-snapshot` 빌드가 계속 통과해야 한다.

## 참고

- [Satori 글꼴과 CSS 지원 범위](https://github.com/vercel/satori#documentation)
- [Astro static file endpoints](https://docs.astro.build/en/guides/endpoints/#static-file-endpoints)
