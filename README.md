# oss-project

## 🚀 9~13주차 과제 (StudyFlow 앱 + DevOps 자동화)

| 주차 | 주제 | 문서 | 주요 파일 |
|---|---|---|---|
| 9 | GitHub Packages · Docker · 의존성 보안 | [docs/week09](docs/week09-packages-security.md) | `npm-publish.yml`, `docker-publish.yml`, `dependabot.yml`, `dependabot-auto-merge.yml`, `security-scan.yml` |
| 10 | 멀티 플랫폼 배포 (Pages + PR 프리뷰, Cloud Run) | [docs/week10](docs/week10-deployment.md) | `pages.yml`, `deploy-cloudrun.yml`, `uptime-monitor.yml`, `Dockerfile` |
| 11 | Feature Flags · A/B · Canary | [docs/week11](docs/week11-feature-flags.md) | `config/feature-flags.json`, `src/flags`, `src/experiments`, `rollout/`, `canary.yml` |
| 12 | Shift-Left 테스트 (Jest 80%, TDD, E2E, 레거시) | [docs/week12](docs/week12-shift-left-testing.md) | `tests/unit`, `e2e`, `node-ci.yml`, `tests/test_metrics_*.py` |
| 13 | Lean Startup 실험 운영 | [docs/week13](docs/week13-lean-startup.md) · [결정 기록](docs/lean-startup/decision-2026-12-13.md) | `experiments/`, `experiment-*.yml` |

### 빠른 실행
```bash
npm ci
npm start                     # http://localhost:3000  (/?user=beta-tester-1 로 대상 사용자 플래그 확인)
npm run test:ci               # Jest + 커버리지 80% 임계치
npx playwright install chromium && npm run test:e2e
npm run canary:simulate -- --fail-at 50   # canary 자동 롤백 시나리오
npm run experiment:analyze    # 2주 A/B 분석 리포트
docker run -p 3000:3000 ghcr.io/woduddl0418-wq/studyflow:latest
```

### 처음 한 번 해야 하는 저장소 설정
1. **Settings → Pages**: Source = *Deploy from a branch*, Branch = `gh-pages` / root (첫 `Frontend deploy` 실행 후)
2. **Settings → General**: *Allow auto-merge* 체크 (Dependabot 자동 머지)
3. **Actions → Publish npm package** 를 `bump=none`(1.0.0) → `bump=patch`(1.0.1) 순서로 실행
4. (선택) Secrets: `SNYK_TOKEN`, `GCP_SA_KEY` / Variables: `GCP_PROJECT_ID`, `CLOUD_RUN_URL`

# 대학생 과제 관리 웹사이트

## 1. 프로젝트의 목적
대학생들이 여러 과목의 과제와 마감일을 한곳에서 관리하고, 과제 진행 상황을 쉽게 파악할 수 있도록 돕는 웹서비스를 개발한다.

## 2. 문제 정의
과목마다 과제와 제출 기한이 다르기 때문에 마감일을 놓치거나 진행 상황을 체계적으로 관리하기 어렵다. StudyFlow는 과제를 통합 관리하여 이러한 불편을 줄이는 것을 목표로 한다.

## 3. 핵심 기능
1. 과제 등록, 조회, 수정 및 삭제
2. 과목별 과제 목록과 마감일 관리
3. 과제 상태 변경 및 전체 완료율 표시

## 4. 기술 스택
- 프론트엔드: HTML, CSS, JavaScript
- 백엔드: Node.js (내장 http 모듈, 9주차부터 구현) — 초기 계획: Java, Spring Boot
- 데이터 저장: JSON 파일 (MySQL 연동은 향후 계획)
- 협업 및 형상 관리: Git, GitHub
- 자동화: GitHub Actions

## 5. 개발 계획
- 1~4주차: 개발 환경 구축, 요구사항 분석 및 화면 설계
- 5~8주차: 과제 관리 기능과 백엔드 구현
- 9~12주차: 데이터베이스 연동 및 테스트
- 13~16주차: 자동화, 사용성 개선, 배포 및 문서화

## 6. 기대 효과
과제 누락을 줄이고 학업 일정을 효율적으로 관리할 수 있고, GitHub 기반 개발 과정과 자동화 도구의 활용 경험도 쌓을 수 있다.



# DORA Metrics Collection Automation

## 1. 프로젝트 개요
GitHub Actions를 이용하여 DORA 4대 지표를 자동으로 수집하고 JSON 파일로 저장한다.

## 2. DORA 4대 지표
- **Lead Time for Changes:** 코드 변경부터 배포까지 걸리는 시간
- **Deployment Frequency:** 일정 기간 동안의 배포 빈도
- **MTTR:** 장애 발생 후 복구까지 걸리는 시간
- **Change Failure Rate:** 배포 중 실패한 변경의 비율

## 3. 파일 구조
- `.github/workflows/dora-metrics.yml`: GitHub Actions 자동 실행 설정
- `metrics/events.csv`: 이벤트 데이터
- `metrics/dora-metrics.json`: DORA 지표 계산 결과
- `scripts/collect_metrics.py`: 지표 계산 스크립트

## 4. 실행 방법
GitHub Actions에서 DORA Metrics Collection 워크플로를 실행한다. 실행 결과는 `metrics/dora-metrics.json`에 저장된다.

## 5. 결과 확인
GitHub Actions 실행 기록에서 작업 성공 여부를 확인하고, 생성된 JSON 파일에서 DORA 지표를 확인한다.

## 6. 프로젝트 소개
GitHub 활동 데이터를 활용하여 DORA Metrics를 수집하고 관리하는 프로젝트입니다.

## 7. 주요 기능
- DORA Metrics 데이터 수집
- GitHub Actions를 활용한 자동화
- JSON 형식으로 결과 저장
- 개발 활동 및 성과 분석

## 8. 프로젝트 구조
```text
2343214-oss-project/
├── .github/
│   └── workflows/
├── docs/
│   └── adr/
├── metrics/
│   ├── events.csv
│   └── dora-metrics.json
├── scripts/
│   └── collect_metrics.py
├── LICENSE
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
└── README.md
```

## 9. 실행 방법
1. 저장소를 Clone합니다.
2. Python 개발 환경을 준비합니다.
3. 필요한 파일과 라이브러리를 확인합니다.
4. 프로젝트 스크립트를 실행합니다.

## 10. 개발 환경
- Python
- Git
- GitHub
- GitHub Actions

## 11. 기여 방법
프로젝트에 기여하려면 CONTRIBUTING.md를 참고해 주세요.

## 12. 라이선스
본 프로젝트는 LICENSE 파일에 명시된 라이선스를 따릅니다.
