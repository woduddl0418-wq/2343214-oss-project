# 9주차 — GitHub Packages 및 의존성 보안 자동화

## 1. npm 패키지 → GitHub Packages 배포 + 버전 업데이트
| 항목 | 내용 |
|---|---|
| 패키지 | `@woduddl0418-wq/studyflow` (`package.json` → `publishConfig.registry = https://npm.pkg.github.com`) |
| 워크플로 | [`.github/workflows/npm-publish.yml`](../.github/workflows/npm-publish.yml) |
| 1.0.0 배포 | Actions → **Publish npm package** → Run workflow (`bump = none`) |
| 1.0.1 배포 | 같은 워크플로를 `bump = patch` 로 실행 → `npm version patch` 로 `package.json` 1.0.1 커밋 + `v1.0.1` 태그 push → `npm publish` |
| 변경 내역 | [`CHANGELOG.md`](../CHANGELOG.md) |

설치 확인:
```bash
echo "@woduddl0418-wq:registry=https://npm.pkg.github.com" >> .npmrc
npm install @woduddl0418-wq/studyflow@1.0.1   # read:packages 권한 토큰 필요
node -e "const sf=require('@woduddl0418-wq/studyflow'); console.log(sf.tasks.completionRate([{status:'done'},{status:'todo'}]))"  # 50
```

## 2. Docker 이미지 자동 빌드/푸시 + 로컬 실행 검증
- [`Dockerfile`](../Dockerfile): node:22-alpine 멀티 스테이지, 운영 의존성만 설치, non-root(`node`) 실행, `HEALTHCHECK /healthz`
- [`.github/workflows/docker-publish.yml`](../.github/workflows/docker-publish.yml)
  - main push / `v*` 태그 → `ghcr.io/woduddl0418-wq/studyflow:{latest, 1.0.x, sha-xxxxxxx}` 푸시
  - PR → 빌드만 수행(push 안 함)
  - **Local run verification** 단계: 컨테이너를 `docker run` 으로 띄우고 `/healthz`, 과제 등록 API, Feature Flag 환경 변수 주입(`FF_DARK_MODE=true`)까지 curl 로 검증
- 로컬에서 직접 확인:
  ```bash
  docker pull ghcr.io/woduddl0418-wq/studyflow:latest
  docker run --rm -p 3000:3000 ghcr.io/woduddl0418-wq/studyflow:latest
  curl localhost:3000/healthz   # {"status":"ok","version":"1.0.x",...}
  ```

## 3. Dependabot 정책 + 보안 스캔 리포트 자동화
- [`.github/dependabot.yml`](../.github/dependabot.yml)
  - **스케줄**: npm·docker 매주 월 09:00 KST, GitHub Actions·pip 매월
  - **그룹**: `dev-dependencies`(minor+patch), `production-dependencies`(patch), `actions`(전체)
  - 메이저 업데이트는 그룹에서 제외해 개별 PR 로 검토
- [`.github/workflows/dependabot-auto-merge.yml`](../.github/workflows/dependabot-auto-merge.yml) — **자동 머지 조건**
  | update-type | 대상 | 처리 |
  |---|---|---|
  | patch | 전체 | 승인 + auto-merge(squash) |
  | minor | devDependencies, GitHub Actions | 승인 + auto-merge |
  | minor | production 의존성 | 수동 검토 |
  | major | 전체 | `needs-review` 라벨 + 코멘트, 수동 검토 |
  > auto-merge 는 Node CI 등 필수 체크 통과 후에만 병합된다. (Settings → General → *Allow auto-merge* 체크, Branch protection 에서 Node CI 필수 지정)
- [`.github/workflows/security-scan.yml`](../.github/workflows/security-scan.yml)
  - `npm audit --json` + (SNYK_TOKEN 시크릿이 있으면) `snyk test --json`
  - [`scripts/node/security-report.js`](../scripts/node/security-report.js) 가 마크다운 리포트 생성 → Step Summary, 아티팩트, **`security-report` 라벨 이슈 자동 생성/갱신**
  - 매주 월요일 + `package*.json` 변경 시 실행
- 최초 실행 결과 예시: [`docs/reports/security-report-2026-12-13.md`](reports/security-report-2026-12-13.md) (high 이상 0건, jest 하위 의존성 moderate 18건)
