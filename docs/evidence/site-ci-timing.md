# Site CI 시간 측정, 2026-12-30

Site CI(`validation` 잡, `ubuntu-latest`)의 시간을 GitHub Actions API의 단계별 시각으로 잰 기록이다. 단위는 초이고 API 해상도가 1초라서 `0`은 1초 미만을 뜻한다. 러너마다 속도가 달라 같은 단계도 실행 사이에 수 초씩 차이가 난다. 현재 동작은 [Site CI 워크플로](../../.github/workflows/ci.yml)가 정한다.

## Playwright 브라우저 캐시

캐시 도입 전 최근 18회 실행(재실행 포함)에서 `Install offline diagram and regression browser`는 14~28초, 중앙값 20초였다. 이 단계는 시스템 패키지 설치와 브라우저 다운로드를 차례로 한다. 캐시는 다운로드만 없앤다.

| 실행 | 캐시 | 버전 확인 | 캐시 복원 | 설치 단계 | 캐시 저장 | 합계 | 잡 전체 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [PR 111 첫 실행](https://github.com/ooMia/oomia.github.io/actions/runs/52623956261) | MISS | 1 | 0 | 18 | 4 | 23 | 117 |
| [PR 111 두 번째 실행](https://github.com/ooMia/oomia.github.io/actions/runs/52624445632) | HIT | 0 | 3 | 8 | 0 | 11 | 74 |
| [PR 111 세 번째 실행](https://github.com/ooMia/oomia.github.io/actions/runs/52624779541) | HIT | 1 | 5 | 28 | 0 | 34 | 106 |

설치 단계를 로그 시각으로 나누면 HIT 사이의 차이는 모두 시스템 패키지 설치에서 나온다.

| 실행 | 시스템 패키지 | 브라우저 다운로드 |
| --- | ---: | ---: |
| [도입 전, PR 108](https://github.com/ooMia/oomia.github.io/actions/runs/52549909812) | 12 | 9 |
| [도입 전, PR 110](https://github.com/ooMia/oomia.github.io/actions/runs/52551521583) | 15 | 8 |
| PR 111 첫 실행, MISS | 10 | 8 |
| PR 111 두 번째 실행, HIT | 8 | 없음 |
| PR 111 세 번째 실행, HIT | 27 | 없음 |

- **HIT:** 다운로드 8~9초가 복원 3~5초로 바뀌어 약 3~6초 줄어든다.
- **MISS:** 저장과 버전 확인으로 약 5초 늘어난다.
- **남는 병목:** 시스템 패키지 설치 8~27초다. 러너에 따라 달라지고 캐시로는 줄지 않는다. 새로 설치되는 패키지 9개는 글꼴과 글꼴 도구이고 3개는 Pango 업그레이드다.

세 실행은 같은 Chromium 153으로 같은 검사를 모두 통과했고 건너뛴 검사는 없다.

캐시 크기는 약 284MB다. PR 실행이 만든 캐시는 그 PR 안에서만 다시 쓸 수 있고 Site CI는 `main`에서 돌지 않으므로, 모든 PR의 첫 실행은 MISS다. 기존 pnpm store 캐시도 같은 조건이다. 2026년 12월에는 PR 14개에서 Site CI가 23번 만들어졌다. 같은 비율이면 MISS 14번에 약 70초가 늘고 HIT 9번에 30~50초가 줄어, 합계로는 이득이 없다. 한 PR에 여러 번 푸시할 때만 이득이다.

## Turbo 빌드 캐시

[PR 108](https://github.com/ooMia/oomia.github.io/pull/108)에서 같은 소스로 잰 값이다. 캐시 처리에는 키 계산, 복원, 저장이 들어간다.

| 실행 | 캐시 | 빌드 | 캐시 처리 | 합계 | 잡 전체 |
| --- | --- | ---: | ---: | ---: | ---: |
| [기존 1](https://github.com/ooMia/oomia.github.io/actions/runs/52548157441/attempts/1) | 없음 | 5 | 0 | 5 | 79 |
| [기존 2](https://github.com/ooMia/oomia.github.io/actions/runs/52548157441/attempts/2) | 없음 | 8 | 0 | 8 | 101 |
| [적용 1](https://github.com/ooMia/oomia.github.io/actions/runs/52548832744/attempts/1) | MISS | 8 | 3 | 11 | 108 |
| [적용 2](https://github.com/ooMia/oomia.github.io/actions/runs/52548832744/attempts/2) | HIT | 0 | 1 | 1 | 81 |
| [적용 3](https://github.com/ooMia/oomia.github.io/actions/runs/52548832744/attempts/3) | HIT | 0 | 1 | 1 | 84 |

효과는 미미하다. HIT에서 줄어드는 시간은 평균 5.5초로 잡 전체의 약 6%이고, 실행 사이 편차(79~108초)보다 작다. MISS에서는 오히려 3초가 더 든다. Docs나 보고서 리비전이 바뀌면 키가 달라지고, 위와 같은 이유로 PR의 첫 실행은 항상 MISS다.

## 러너 대기와 중복 실행

- 러너 대기는 짧다. 위 18회에서 잡 생성부터 시작까지 5~10초였다.
- 311초로 보이던 [PR 108의 실행](https://github.com/ooMia/oomia.github.io/actions/runs/52548832744)은 세 번 실행한 기록이다. 첫 시도의 생성 시각부터 세 번째 시도의 종료 시각까지를 빼면 311초가 되지만, 시도별 대기는 7, 5, 6초였다.
- Site CI에는 PR 번호별 `concurrency` 그룹과 `cancel-in-progress: true`가 이미 있다. 트리거가 `pull_request`뿐이라 `main` 푸시는 이 그룹에 들어가지 않고, Publish Site는 취소하지 않는 별도 그룹 `pages`를 쓴다.

## 브라우저를 켜는 검사

- `test:docs-snapshot`은 브라우저를 켜지 않는다. 임시 문서로 Astro 빌드를 9번 차례로 실행하는데, 문서에 Mermaid가 없어 렌더러가 브라우저를 띄우는 경로에 닿지 않는다. 소스에서 확인한 내용이며 프로세스를 계측하지는 않았다.
- `test:native-rendering`은 fixture 빌드의 Mermaid 렌더링과 이어지는 화면 검사에서 각각 브라우저를 켠다. 둘은 다른 프로세스이고 네트워크 차단과 context 설정도 다르다. 합치면 두 검사의 격리가 약해지므로 그대로 둔다.
