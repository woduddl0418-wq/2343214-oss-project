# 10주차 — 멀티 플랫폼 배포 자동화

## 1. 프런트엔드 자동 배포 + PR 프리뷰 (GitHub Pages)
- 워크플로: [`.github/workflows/pages.yml`](../.github/workflows/pages.yml)
- `npm run build:static` → `dist/` (서버 없이 localStorage 로 동작하는 정적 모드, 빌드 시 `FF_*` 환경 변수 주입)
- **운영**: main push → `gh-pages` 브랜치 루트 → https://woduddl0418-wq.github.io/2343214-oss-project/
- **PR 프리뷰**: PR 생성/갱신 시 `gh-pages/pr-preview/pr-<번호>/` 에 배포하고 PR 에 URL 코멘트, PR 이 닫히면 자동 삭제
  (예: `https://woduddl0418-wq.github.io/2343214-oss-project/pr-preview/pr-3/`)
- 최초 1회 설정: Settings → Pages → Source **Deploy from a branch**, Branch **gh-pages / (root)**

## 2. Docker 기반 배포 파이프라인 전략
```mermaid
flowchart LR
  PR[Pull Request] --> CI[Node CI<br/>Jest 80% + E2E]
  PR --> PV[PR Preview<br/>GitHub Pages]
  PR --> DB[Docker build<br/>push 없이 smoke test]
  CI -->|merge| MAIN[main]
  MAIN --> IMG[GHCR 이미지<br/>latest / 1.0.x / sha]
  MAIN --> PAGES[GitHub Pages 운영]
  MAIN --> CR[Cloud Run 배포<br/>asia-northeast3]
  CR --> HC{/healthz 200?}
  HC -- yes --> MON[Uptime check<br/>+ Actions 모니터]
  HC -- no --> RB[이전 리비전으로<br/>자동 롤백]
  MAIN -. 수동 .-> CAN[Canary 1→10→50→100%]
```
| 원칙 | 적용 |
|---|---|
| Build once, deploy many | 같은 Dockerfile 로 GHCR(배포 산출물 보관)과 Artifact Registry(Cloud Run) 이미지를 만들며 커밋 SHA 로 태깅 |
| 불변 이미지 + 버전 태그 | `latest`, `1.0.1`, `sha-xxxxxxx` 동시 태깅 → 어떤 커밋이 배포됐는지 추적 가능 |
| Shift-left 검증 | PR 단계에서 단위/E2E 테스트, 컨테이너 smoke test, 프리뷰 배포 |
| 설정은 환경 변수 | `PORT`, `APP_VERSION`, `FF_*` 플래그를 이미지 밖에서 주입 (12-factor) |
| 안전한 배포 | 배포 직후 헬스체크 실패 시 이전 리비전으로 트래픽 100% 복귀, Canary 로 점진 노출 |
| 관측 가능성 | `/healthz`, `/readyz`, `/metrics`(Prometheus 형식), Cloud Monitoring uptime check, Actions cron 모니터 |

## 3. GCP Cloud Run 컨테이너 배포 자동화 + 헬스체크/모니터링
- 워크플로: [`.github/workflows/deploy-cloudrun.yml`](../.github/workflows/deploy-cloudrun.yml)
  1. Artifact Registry 저장소 확인/생성 → 이미지 빌드·푸시
  2. 현재 서비스 리비전 기록(롤백용)
  3. `gcloud run deploy` (startup probe / liveness probe = `/healthz`)
  4. 배포 후 `/healthz` 10회 재시도 → 실패 시 **이전 리비전으로 자동 롤백**
  5. Cloud Monitoring **uptime check**(`studyflow-healthz`, 5분 주기) 생성
- 외부 모니터링: [`.github/workflows/uptime-monitor.yml`](../.github/workflows/uptime-monitor.yml) — 30분마다 Pages 와 Cloud Run `/healthz` 점검, 실패 시 `incident` 이슈 생성·복구 시 자동 종료
- 설정 방법
  ```bash
  gcloud iam service-accounts create gha-deployer
  for r in run.admin artifactregistry.admin iam.serviceAccountUser monitoring.editor; do
    gcloud projects add-iam-policy-binding $PROJECT_ID \
      --member serviceAccount:gha-deployer@$PROJECT_ID.iam.gserviceaccount.com --role roles/$r
  done
  gcloud iam service-accounts keys create key.json --iam-account gha-deployer@$PROJECT_ID.iam.gserviceaccount.com
  ```
  GitHub → Settings → Secrets and variables → Actions: `GCP_SA_KEY`(key.json 내용) 시크릿, `GCP_PROJECT_ID` 변수, 배포 후 `CLOUD_RUN_URL` 변수
  > 시크릿이 없으면 워크플로가 실패하지 않고 "건너뜀" 안내만 남기도록 구성되어 있다.
