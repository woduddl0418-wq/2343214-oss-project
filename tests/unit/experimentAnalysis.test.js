const { simulate, mulberry32, poisson } = require('../../scripts/node/simulate-experiment');
const { analyze, toMarkdown, welchTest, twoProportionTest, srmTest, normalCdf } = require('../../scripts/node/analyze-experiment');

describe('통계 유틸', () => {
  test('normalCdf', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 5);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 3);
  });
  test('두 비율 검정', () => {
    const r = twoProportionTest(100, 1000, 130, 1000);
    expect(r.diff).toBeCloseTo(0.03, 5);
    expect(r.p).toBeLessThan(0.05);
    expect(twoProportionTest(0, 0, 0, 0).p).toBeCloseTo(1, 5);
  });
  test('Welch 검정: 동일 분포면 유의하지 않음', () => {
    expect(welchTest([1, 2, 3, 4], [1, 2, 3, 4]).p).toBeCloseTo(1, 5);
    expect(welchTest([1], [1]).z).toBe(0);
  });
  test('SRM', () => {
    expect(srmTest(500, 500).p).toBeCloseTo(1, 5);
    expect(srmTest(600, 400).p).toBeLessThan(0.001);
  });
});

describe('시뮬레이션', () => {
  test('시드가 같으면 결과가 같다(재현성)', () => {
    const a = simulate({ users: 40, days: 14, seed: 1 });
    const b = simulate({ users: 40, days: 14, seed: 1 });
    expect(a).toEqual(b);
    expect(mulberry32(5)()).toBe(mulberry32(5)());
    expect(poisson(mulberry32(1), 0.0001)).toBe(0);
  });
  test('같은 사용자는 모든 이벤트에서 같은 variant (할당 일관성)', () => {
    const events = simulate({ users: 80, days: 14, seed: 2 });
    const seen = new Map();
    events.forEach((e) => {
      if (seen.has(e.userId)) expect(e.variant).toBe(seen.get(e.userId));
      seen.set(e.userId, e.variant);
    });
  });
});

describe('analyze', () => {
  const events = simulate({ users: 200, days: 14, seed: 13 });
  const result = analyze(events);

  test('지표와 검정 결과를 계산한다', () => {
    expect(result.variants.A.users + result.variants.B.users).toBe(200);
    expect(result.tests.srm.ok).toBe(true);
    expect(result.daily.length).toBe(14);
    expect(result.tests.primary_completedPerUser.ci95).toHaveLength(2);
  });
  test('기간 필터', () => {
    const week = analyze(events, { from: '2026-12-06', to: '2026-12-12' });
    expect(week.daily.every((d) => d.day >= '2026-12-06' && d.day <= '2026-12-12')).toBe(true);
  });
  test('마크다운 리포트', () => {
    const md = toMarkdown(result, 'T');
    expect(md).toContain('# T');
    expect(md).toContain('사용자당 완료 과제');
    expect(toMarkdown(analyze([]))).toContain('A/B 테스트 리포트');
  });
});
