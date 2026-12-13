# Changelog

## [1.0.1] - (npm-publish 워크플로 bump=patch 실행 시)
### Fixed
- 오류 메시지 한국어 안내, 입력 label / 삭제 버튼 aria-label / aria-live 추가 (13주차 페르소나 피드백 반영)
- 삭제 확인 창 추가, B 레이아웃 + 과목 그룹 보기 겹침 수정

## [1.0.0] - 2026-12-13
### Added
- 과제 핵심 로직(생성·상태 변경·완료율·마감 정렬·과목 그룹·D-day) — TDD 로 구현
- Feature Flag (환경 변수 / 대상 사용자 / 롤아웃 %) 와 A/B 테스트 할당·이벤트 추적
- REST API 서버(`/api/tasks`, `/api/flags`, `/api/events`, `/healthz`, `/metrics`)와 웹 프런트엔드
