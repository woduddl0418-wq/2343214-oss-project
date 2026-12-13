# 12주차 — Shift-Left 테스트 자동화

## 1. Jest 단위 테스트 80% 이상 커버리지 + CI 자동 실행
- 설정: `package.json` → `jest.coverageThreshold.global` = statements/branches/functions/lines **80%** (미달 시 CI 실패)
- 워크플로: [`.github/workflows/node-ci.yml`](../.github/workflows/node-ci.yml) — PR/main push 마다 Node 20·22 매트릭스로 `npm run test:ci`, 커버리지 표를 Step Summary 에 게시하고 `coverage-report` 아티팩트 업로드
- 로컬 결과 (2026-12-13, 테스트 79개)

| 항목 | 커버리지 |
|---|---:|
| Statements | 99.17% (241/243) |
| Branches | 92.52% (161/174) |
| Functions | 100% (62/62) |
| Lines | 99.51% (204/205) |

## 2. TDD (Red → Green → Refactor) 로 핵심 기능 5개 이상 구현
테스트: [`tests/unit/tasks.test.js`](../tests/unit/tasks.test.js) · 구현: [`src/core/tasks.js`](../src/core/tasks.js)

| # | 기능 | 함수 |
|---|---|---|
| 1 | 과제 생성 + 입력 검증 | `createTask` |
| 2 | 과제 상태 변경(불변) | `updateTaskStatus` |
| 3 | 전체 완료율 | `completionRate` |
| 4 | 마감일 순 정렬(완료 과제 뒤로) | `sortByDeadline` |
| 5 | 과목별 그룹화 | `groupBySubject` |
| 6 | D-day / 마감 초과 판정 | `getDDay`, `isOverdue` |

커밋 기록으로 사이클 확인 (`git log --oneline`):
```
38e79df test(red): add failing tests for 5 core task features (TDD)      ← 🔴 구현 없이 테스트만 → 실패
270445c feat(green): minimal implementation passing core task tests     ← 🟢 최소 구현으로 통과
179ed18 refactor: simplify core task logic with pure helpers (tests stay green) ← 🔵 리팩터링, 테스트 유지
```

## 3. (선택) Playwright E2E + 실패 시 스크린샷 아티팩트
- 시나리오: [`e2e/task-flow.spec.js`](../e2e/task-flow.spec.js) — 과제 등록 → D-day·마감 배너 확인 → 완료 → 완료율 변경 → 삭제(확인 창) / 잘못된 입력 오류 메시지
- [`playwright.config.js`](../playwright.config.js): `screenshot: 'only-on-failure'`, `trace/video: 'retain-on-failure'`
- CI 의 `e2e` job: 실패 시 `test-results/` 를 **`e2e-failure-screenshots` 아티팩트**로 업로드, HTML 리포트는 항상 업로드
- 실패 시연: Actions → Node CI → Run workflow → `force_e2e_failure` 체크 → 의도적 실패 테스트가 스크린샷을 남김

## 4. (선택) 레거시 코드 테스트 보강 후 리팩터링 안정성 검증
대상: 모듈 최상단에서 바로 실행되던 `scripts/collect_metrics.py`(DORA 지표)
```
5e29280  test(legacy): add golden-master characterization test before refactoring
48dc319  refactor(legacy): split collect_metrics.py into pure functions (golden master stays green) + unit tests
```
1. **특성화 테스트 먼저** — [`tests/test_metrics_characterization.py`](../tests/test_metrics_characterization.py): 리팩터링 전 출력 JSON 을 [`tests/fixtures/dora-golden.json`](../tests/fixtures/dora-golden.json) 으로 고정(시간 의존 필드 제외)
2. **리팩터링** — `load_events`, `lead_time_hours`, `recovery_hours`, `calculate_metrics`, `main` 등 순수 함수로 분리
3. **안정성 검증** — Golden Master + 기존 테스트 + 경계 조건 단위 테스트([`tests/test_metrics_units.py`](../tests/test_metrics_units.py)) 12개 모두 통과, 기존 Python CI(ubuntu/windows × 3.11/3.12) 에서 재검증
