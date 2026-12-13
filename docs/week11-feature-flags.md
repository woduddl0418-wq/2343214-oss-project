# 11주차 — Feature Flags 및 점진적 배포

## 1. Feature Flag 4개 (환경 변수 / 대상 사용자 기준 토글)
설정: [`config/feature-flags.json`](../config/feature-flags.json) · 평가 로직: [`src/flags/featureFlags.js`](../src/flags/featureFlags.js)

| 플래그 | 제어 방식 | 동작 |
|---|---|---|
| `dark_mode` | **환경 변수** `FF_DARK_MODE=true` | 다크 모드 |
| `deadline_reminder` | **대상 사용자** (`beta-tester-1/2`, `professor`) + 제외 사용자 + 25% 롤아웃 | D-3 이내 마감 배너 |
| `subject_grouping` | 50% 롤아웃 (사용자 해시) | 과목별 그룹 보기 |
| `export_csv` | 킬 스위치(`enabled:false`), 대상 사용자 | CSV 내보내기 |

평가 우선순위: **환경 변수 `FF_<FLAG>` → 킬 스위치 → 제외 사용자 → 대상 사용자 → 롤아웃 %(FNV-1a 해시 버킷) → 기본값**

확인 방법
```bash
FF_DARK_MODE=true npm start
curl "localhost:3000/api/flags?user=beta-tester-1"
# {"flags":{"dark_mode":{"value":true,"reason":"env_override"},"deadline_reminder":{"value":true,"reason":"target_user"},...}}
```
브라우저에서는 `/?user=beta-tester-1` 처럼 사용자를 바꿔 접속 → 화면 하단 "실험 정보" 에서 평가 결과와 사유 확인.

## 2. A/B 테스트 (2 variant) — 할당 일관성 + 이벤트 추적
- 실험 `dashboard_layout`: **A** 기존 리스트 / **B** 진행률 카드 + D-day 강조 (50:50)
- [`src/experiments/abTest.js`](../src/experiments/abTest.js)
  - `assignVariant`: `hash(salt:userId)` 버킷으로 가중치 할당 → **같은 사용자는 항상 같은 variant** (서버·브라우저 동일 코드)
  - `createTracker`: `exposure`(사용자당 1회 중복 제거), `session_start`, `task_created`, `task_completed`, `task_deleted` 이벤트를 표준 형식으로 기록 → `POST /api/events` → `EVENTS_FILE`(JSONL)
- 테스트([`tests/unit/abTest.test.js`](../tests/unit/abTest.test.js)): 반복 호출 시 동일 variant, 10,000명 SRM(47~53%), salt 변경 시 재할당, exposure 중복 제거

| A (control) | B (treatment) |
|---|---|
| ![A](images/variant-A-list.png) | ![B](images/variant-B-cards.png) |

## 3. (선택) Canary 1% → 10% → 50% → 100% + 헬스체크 기반 자동 롤백
- 설정: [`rollout/canary.json`](../rollout/canary.json) (단계, 단계별 요청 수, 오류율 2% / 연속 헬스체크 실패 2회 임계치)
- 시뮬레이터: [`scripts/node/canary-rollout.js`](../scripts/node/canary-rollout.js) — stable(1.0.0)/canary(1.0.1) 서버를 실제로 띄워 사용자 해시 기준으로 트래픽을 나누고 단계마다 `/healthz` 를 검사
- 워크플로: [`.github/workflows/canary.yml`](../.github/workflows/canary.yml) — 시뮬레이션 2개 시나리오 + (GCP 시크릿이 있으면) Cloud Run 트래픽 분할로 실제 canary

검증 로그 ([`experiments/rollout-logs/`](../experiments/rollout-logs))
```
# 정상 시나리오
[canary]   1% | canary req=2 err=0 (0%) | health fail streak=0 -> PROMOTE
[canary]  10% | canary req=39 err=0 (0%) | health fail streak=0 -> PROMOTE
[canary]  50% | canary req=197 err=0 (0%) | health fail streak=0 -> PROMOTE
[canary] 100% | canary req=400 err=0 (0%) | health fail streak=0 -> COMPLETE
# 50% 단계 장애 주입 (--fail-at 50)
[canary]  50% | canary req=197 err=197 (100%) | health fail streak=5 -> ROLLBACK
[canary] 헬스체크 임계치 초과 -> 자동 롤백: canary 트래픽 50% -> 0% (stable 1.0.0 유지)
```
