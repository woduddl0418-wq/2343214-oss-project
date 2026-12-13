const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildReport, summarizeAudit, summarizeSnyk, readJson } = require('../../scripts/node/security-report');

const audit = {
  metadata: { vulnerabilities: { critical: 0, high: 1, moderate: 1, low: 0, info: 0 } },
  vulnerabilities: {
    lodash: { name: 'lodash', severity: 'high', range: '<4.17.21', fixAvailable: true, via: [{ title: 'Prototype Pollution' }] },
    foo: { name: 'foo', severity: 'moderate', range: '<1.0.0', fixAvailable: false, via: ['bar'] },
  },
};
const snyk = { vulnerabilities: [
  { id: 'SNYK-1', packageName: 'lodash', severity: 'high', title: 'Prototype Pollution', isUpgradable: true },
  { id: 'SNYK-1', packageName: 'lodash', severity: 'high', title: 'dup' },
] };

test('npm audit 요약', () => {
  const s = summarizeAudit(audit);
  expect(s.items).toHaveLength(2);
  expect(s.items[0].title).toBe('Prototype Pollution');
  expect(summarizeAudit(null).available).toBe(false);
});

test('Snyk 요약은 중복 ID 를 제거', () => {
  expect(summarizeSnyk(snyk).counts).toEqual({ high: 1 });
  expect(summarizeSnyk(null).available).toBe(false);
});

test('리포트에 high 이상 건수와 표가 포함', () => {
  const { markdown, blocking } = buildReport({ audit, snyk, now: new Date('2026-12-13'), context: { sha: 'abcdef123', runUrl: 'http://run' } });
  expect(blocking).toBe(2);
  expect(markdown).toContain('보안 스캔 리포트 (2026-12-13)');
  expect(markdown).toContain('`lodash`');
  expect(markdown).toContain('조치 필요');
});

test('취약점이 없고 Snyk 미설정인 경우', () => {
  const { markdown, blocking } = buildReport({ audit: { metadata: { vulnerabilities: {} }, vulnerabilities: {} }, snyk: null });
  expect(blocking).toBe(0);
  expect(markdown).toContain('발견된 취약점 없음');
  expect(markdown).toContain('SNYK_TOKEN 미설정');
});

test('readJson 은 없는/빈/깨진 파일에 null', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-'));
  fs.writeFileSync(path.join(dir, 'empty.json'), '');
  fs.writeFileSync(path.join(dir, 'bad.json'), '{');
  fs.writeFileSync(path.join(dir, 'ok.json'), '{"a":1}');
  expect(readJson(path.join(dir, 'nope.json'))).toBeNull();
  expect(readJson(path.join(dir, 'empty.json'))).toBeNull();
  expect(readJson(path.join(dir, 'bad.json'))).toBeNull();
  expect(readJson(path.join(dir, 'ok.json'))).toEqual({ a: 1 });
  expect(readJson()).toBeNull();
});
