# 🔒 보안 스캔 리포트 (2026-12-13)

- 커밋: `local`
- 판정: ✅ high 이상 취약점 없음

## npm audit
심각도별: critical: **0** · high: **0** · moderate: **18** · low: **0** · info: **0**

| 심각도 | 패키지 | 내용 | 수정 가능 |
|---|---|---|---|
| moderate | `@jest/core` | @jest/reporters | ✅ |
| moderate | `@jest/expect` | jest-snapshot | ✅ |
| moderate | `@jest/globals` | @jest/expect | ✅ |
| moderate | `@jest/reporters` | @jest/transform | ✅ |
| moderate | `@jest/transform` | babel-plugin-istanbul | ✅ |
| moderate | `babel-jest` | @jest/transform | ✅ |
| moderate | `babel-plugin-istanbul` | test-exclude | ✅ |
| moderate | `create-jest` | jest-config | ✅ |
| moderate | `glob` | Glob: Absolute `ignore` pattern silently bypassed when `root`/`cwd` path contains braces | ✅ |
| moderate | `jest` | @jest/core | ✅ |
| moderate | `jest-circus` | @jest/expect | ✅ |
| moderate | `jest-cli` | @jest/core | ✅ |
| moderate | `jest-config` | babel-jest | ✅ |
| moderate | `jest-resolve-dependencies` | jest-snapshot | ✅ |
| moderate | `jest-runner` | @jest/transform | ✅ |
| moderate | `jest-runtime` | @jest/globals | ✅ |
| moderate | `jest-snapshot` | @jest/transform | ✅ |
| moderate | `test-exclude` | glob | ✅ |

## Snyk
_SNYK_TOKEN 미설정으로 Snyk 스캔을 건너뜀 (Settings > Secrets 에 SNYK_TOKEN 추가 시 활성화)_

## 조치 가이드
- `npm audit fix` 로 호환 범위 내 자동 수정
- 메이저 업그레이드가 필요한 항목은 Dependabot PR 로 검토
