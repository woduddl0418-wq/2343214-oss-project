# 13주차 — Lean Startup 실험 운영

> Build → Measure → Learn 한 사이클을 StudyFlow 에 적용했다.
> ⚠️ 실제 사용자가 없는 과제 환경이므로 (1) 사용자 피드백은 과제 요구대로 **LLM 페르소나 10명**으로,
> (2) 2주 A/B 운영 데이터는 **실제 앱의 할당·추적 코드로 만든 재현 가능한 시뮬레이션(seed=13)** 으로 수집했다.
> 운영 서버가 생기면 `/api/events` 수집 데이터에 같은 분석 파이프라인을 그대로 적용한다.

## 1. 사용자 시나리오 기반 코드 생성·평가 + 페르소나 10명 피드백
| 단계 | 산출물 |
|---|---|
| 페르소나 10명 정의 (신입생, 취준생, 대학원생, 복수전공, 화면낭독기 사용자, 교환학생, 야간 재직자, 교수, 팀장, 미루는 학생) | [`experiments/personas/personas.json`](../experiments/personas/personas.json) |
| 페르소나별 시나리오를 **실제 API 에 실행하는 코드** (등록·완료·삭제·오류 입력·플래그 조회) | [`scripts/node/persona-scenarios.js`](../scripts/node/persona-scenarios.js) → [`scenario-results.json`](../experiments/personas/scenario-results.json) (10/10 시나리오 통과) |
| LLM 이 각 페르소나가 되어 시나리오 결과를 보고 평가 | [`scripts/node/persona-feedback.js`](../scripts/node/persona-feedback.js) (프롬프트 템플릿, `--generate` 로 Anthropic API 재생성 가능) → [`feedback.json`](../experiments/personas/feedback.json) |
| 집계 리포트 | [`experiments/personas/feedback-summary.md`](../experiments/personas/feedback-summary.md) |

**결과 요약**: 유용성 3.2/5, 편의성 3.5/5, NPS −50 (추천 1 · 중립 3 · 비추천 6)

| 반복 등장한 문제 | 언급 페르소나 | 조치 |
|---|---|---|
| 오류 메시지가 영어(`title is required`) | P06 | ✅ 즉시 수정 (한국어+영어 안내) |
| 입력 label 없음, '삭제' 버튼 구분 불가, 변경 안내 없음 | P05 | ✅ 즉시 수정 (label, aria-label, aria-live) |
| 삭제 확인 없음 | P09 | ✅ 즉시 수정 (확인 창) |
| 알림이 없어 앱을 열어야만 확인 | P01, P10 | 🧪 EXP-04 웹 푸시 알림 실험 |
| 로그인/기기 간 동기화 없음 | P07 | 🧪 EXP-05 Fake door 로 수요 검증 |
| 하위 작업·공유·캘린더 연동 | P03, P08, P09 | 백로그 |
| 카드형(B) 레이아웃 선호 | P02, P06, P08, P09 (+P10) | A/B 결과와 일치 |

## 2. Feature Flag 기반 A/B 테스트 2주 운영 → 핵심 지표 변화
- 실험: `dashboard_layout` (A 리스트 vs B 진행률 카드+D-day 강조), 50:50, 기간 2026-11-29 ~ 2026-12-12 (14일)
- 데이터: [`experiments/data/ab-dashboard-layout-2w.jsonl`](../experiments/data/ab-dashboard-layout-2w.jsonl) (600명, 9,446 이벤트) — [`simulate-experiment.js`](../scripts/node/simulate-experiment.js)
- 분석: [`analyze-experiment.js`](../scripts/node/analyze-experiment.js) (Welch 검정, 두 비율 z-검정, SRM χ²)
- 리포트: [최종 2주](../experiments/reports/ab-final-2w.md) · [1주차 W49](../experiments/reports/weekly-2026-W49.md) · [2주차 W50](../experiments/reports/weekly-2026-W50.md)

| 지표 | A | B | 변화 | p |
|---|---:|---:|---:|---:|
| **사용자당 완료 과제 (Primary)** | 3.769 | 4.498 | **+19.3%** | **0.0074** |
| 과제 완료율 (완료/등록) | 65.9% | 72.8% | +6.9%p | |
| 1개 이상 완료한 사용자 | 91.5% | 94.8% | +3.2%p | 0.117 |
| D7 리텐션 (가드레일) | 77.2% | 75.5% | −1.8%p | 0.676 |
| SRM | 295명 | 305명 | χ²=0.17 | 0.683 ✅ |

주차별: 1주차 lift +23.3% (p=0.044) → 2주차 +13.6% (p=0.076). 효과가 줄어드는 **신규성 효과(novelty effect)** 가능성이 있어 출시 후에도 지표를 계속 추적한다.

## 3. (선택) GitHub Issues / Projects / Actions 자동화
| 목적 | 구현 |
|---|---|
| 실험 백로그 | [`experiments/backlog.json`](../experiments/backlog.json) → [`experiment-backlog.yml`](../.github/workflows/experiment-backlog.yml) 이 `experiment` 라벨 이슈로 동기화(상태 라벨 `exp:backlog/running/done`), `EXPERIMENT_PROJECT_URL`+`PROJECT_TOKEN` 설정 시 Projects 보드에 자동 추가. 이슈 템플릿 [`experiment.yml`](../.github/ISSUE_TEMPLATE/experiment.yml) |
| 지표 수집 | 앱 → `POST /api/events` → JSONL, 주간 워크플로가 운영 서버(`CLOUD_RUN_URL`)의 `/api/events` 를 수집 |
| 주간 리포팅 | [`experiment-weekly-report.yml`](../.github/workflows/experiment-weekly-report.yml): 매주 월 09:00 KST 분석 → `experiments/reports/weekly-<ISO주>.md` 커밋 + `experiment-report` 이슈 게시 |

## 4. Pivot / Persevere 결정
→ [`docs/lean-startup/decision-2026-12-13.md`](lean-startup/decision-2026-12-13.md)
