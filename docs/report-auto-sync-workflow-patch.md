# Report auto-sync workflow patch (`deploy.yaml` / `ci.yml`)

> Pickle GitHub App 토큰은 `.github/workflows/` 푸시 권한(`workflows: write`)이 없어
> 워크플로 변경을 이 PR 커밋에서 제외했다. 아래 패치는 `docs/report-auto-sync-workflow.patch`와
> 같은 내용이며, 사용자의 `workflow` 스코프 토큰이나 GitHub 웹 편집기로 적용한다.

## 왜 필요한가

- `deploy.yaml`의 **Publish Site**는 `REPORTS_REQUIRED=1`과 `PRIVATES_GITHUB_PAT`으로
  `.github/scripts/resolve-reports.mjs`를 실행해 `ooMia/canvas-core-mcp` `archive/index.json`의
  최신 `christmas-edition`을 해석·SHA-256 검증한 뒤 `apps/web/data/reports/`에 주입해야 한다.
- 패치 전에는 `resolved-reports.ts`의 가드가 **Publish Site** 워크플로에서 미해석 stub을 감지해
  빌드를 실패시킨다. 따라서 패치 없이 머지해도 stub 보고서가 배포되지는 않지만, 배포가 진행되지 않는다.
- `ci.yml`은 resolver `node:test`를 CI에서 돌리고 PR 검증 빌드에서도 최신 보고서를 해석한다
  (`REPORTS_REQUIRED` 미설정 → PAT이 `canvas-core-mcp`를 못 읽으면 stub으로 통과).

## 착수 전 확인 (`PRIVATES_GITHUB_PAT` → `ooMia/canvas-core-mcp` Contents: read)

- **실행 환경:** Windows PowerShell 7
- **`cwd`:** 아무 위치(저장소 클론 불필요, `gh` 인증만 필요)
- **사전 조건:** `gh auth login`이 `ooMia/oomia.github.io` 관리자 계정으로 완료되어 있고,
  저장소 시크릿 `PRIVATES_GITHUB_PAT`의 값이 `$env:PRIVATES_GITHUB_PAT`에 로드되어 있을 것.
  앞 명령은 시크릿 존재만, 뒤 명령은 실제 read 권한만 확인한다(권한 없으면 HTTP 404).

```powershell
gh secret list -R ooMia/oomia.github.io | Select-String PRIVATES_GITHUB_PAT; gh api "repos/ooMia/canvas-core-mcp/contents/archive/index.json?ref=main" -H "Authorization: Bearer $env:PRIVATES_GITHUB_PAT" --jq ".sha"
```

`canvas-core-mcp`는 비공개 저장소이므로 시크릿을 못 읽는 토큰은 404를 반환한다.
그 경우 Fine-grained PAT의 Repository access에 `ooMia/canvas-core-mcp`(Contents: Read-only)를 추가한다.

## 적용 방법

### 방법 A — 로컬 git (`workflow` 스코프)

- **실행 환경:** Windows PowerShell 7 (Git for Windows 포함)
- **`cwd`:** `ooMia/oomia.github.io` 클론 루트 (이 PR 브랜치 `feat/annual-report-2026`)
- **사전 조건:** `gh auth refresh -s workflow` 완료, 작업 트리 clean

```powershell
gh auth refresh -s workflow; git apply docs/report-auto-sync-workflow.patch; git add .github/workflows/ci.yml .github/workflows/deploy.yaml; git commit -m "ci: resolve report artifacts in Site CI and Publish Site"; git push
```

성공 확인: `git show --stat --oneline HEAD`에 `.github/workflows/ci.yml`·
`.github/workflows/deploy.yaml`가 보이고, PR의 Site CI가 실행된다.

### 방법 B — GitHub 웹 편집기

1. `.github/workflows/deploy.yaml`의 "Checkout resolved Docs production snapshot" 스텝 뒤에
   `Resolve and verify report artifacts from canvas-core-mcp` 스텝을 추가하고,
   `Record content revisions` 스텝에 `env: REPORTS_REQUIRED: "1"`을 넣는다.
2. `.github/workflows/ci.yml`에서 검증 스텝을
   `run: node --test .github/scripts/*.node-test.mjs .github/scripts/resolve-reports.test.mjs`로 바꾸고,
   Docs 체크아웃 뒤·`Record content revisions` 앞에 `Resolve report artifacts for PR validation` 스텝을 추가한다.

정확한 diff는 `docs/report-auto-sync-workflow.patch`를 그대로 따른다.

## 패치 후 `Publish Site` 로그에서 확인할 것

- `Report artifacts` 스텝: `Resolved 2026: christmas-edition@<version> sha256=<64hex> bytes=<n>`
- `Record content revisions` 스텝 요약:
  - `Canvas revision used: \`<canvas-core-mcp main SHA>\``
  - `Resolved reports: \`2026: christmas-edition@<version> sha256 <64hex>\``
- 실패 시: `REPORTS_REQUIRED=1`이므로 HTTP 404/401(권한 부족) 또는 SHA 불일치는 배포를 중단한다.
