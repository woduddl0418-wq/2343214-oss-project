const config = require('../../config/feature-flags.json');
const { assignVariant, createTracker, validateEvent } = require('../../src/experiments/abTest');

const experiment = config.experiments.dashboard_layout;

describe('assignVariant - 사용자 할당 일관성', () => {
  test('같은 사용자는 몇 번을 호출해도 같은 variant', () => {
    for (let i = 0; i < 200; i += 1) {
      const first = assignVariant(experiment, `user-${i}`);
      for (let j = 0; j < 5; j += 1) expect(assignVariant(experiment, `user-${i}`)).toBe(first);
    }
  });
  test('50:50 가중치가 대략 균등하게 분배된다 (SRM 체크)', () => {
    const counts = { A: 0, B: 0 };
    for (let i = 0; i < 10000; i += 1) counts[assignVariant(experiment, `u-${i}`)] += 1;
    expect(counts.A / 10000).toBeGreaterThan(0.47);
    expect(counts.A / 10000).toBeLessThan(0.53);
  });
  test('salt 가 바뀌면 할당이 재섞인다', () => {
    const other = { ...experiment, salt: 'dashboard_layout_v2' };
    const diff = Array.from({ length: 500 }, (_, i) => `x-${i}`)
      .filter((u) => assignVariant(experiment, u) !== assignVariant(other, u)).length;
    expect(diff).toBeGreaterThan(100);
  });
  test('비활성 실험은 null', () => {
    expect(assignVariant({ ...experiment, enabled: false }, 'u')).toBeNull();
    expect(assignVariant(undefined, 'u')).toBeNull();
  });
  test('잘못된 입력은 오류', () => {
    expect(() => assignVariant(experiment)).toThrow('userId');
    expect(() => assignVariant({ variants: [{ key: 'A', weight: 0 }] }, 'u')).toThrow('weighted');
    expect(() => assignVariant({ variants: [] }, 'u')).toThrow('weighted');
  });
  test('가중치 100:0 이면 모두 A', () => {
    const exp = { salt: 's', variants: [{ key: 'A', weight: 100 }, { key: 'B' }] };
    expect(assignVariant(exp, 'any')).toBe('A');
  });
});

describe('createTracker - 이벤트 추적', () => {
  const fixed = () => new Date('2026-12-01T00:00:00Z');

  test('표준 형식 이벤트를 sink 로 전달', () => {
    const events = [];
    const { track } = createTracker({ sink: (e) => events.push(e), now: fixed });
    track({ type: 'task_created', userId: 'u1', experiment: 'dashboard_layout', variant: 'B', properties: { subject: 'OSS' } });
    expect(events).toEqual([{
      type: 'task_created', userId: 'u1', experiment: 'dashboard_layout', variant: 'B',
      properties: { subject: 'OSS' }, timestamp: '2026-12-01T00:00:00.000Z',
    }]);
    expect(validateEvent(events[0])).toBe(true);
  });
  test('exposure 는 사용자당 한 번만 기록', () => {
    const events = [];
    const { track } = createTracker({ sink: (e) => events.push(e) });
    track({ type: 'exposure', userId: 'u1', experiment: 'e', variant: 'A' });
    expect(track({ type: 'exposure', userId: 'u1', experiment: 'e', variant: 'A' })).toBeNull();
    track({ type: 'exposure', userId: 'u2', experiment: 'e', variant: 'B' });
    expect(events).toHaveLength(2);
    expect(events[0].properties).toEqual({});
  });
  test('기본값: 실험 정보 없는 이벤트는 null 필드', () => {
    const events = [];
    createTracker({ sink: (e) => events.push(e) }).track({ type: 'session_start', userId: 'u' });
    expect(events[0].experiment).toBeNull();
    expect(events[0].variant).toBeNull();
  });
  test('잘못된 이벤트는 거부', () => {
    const { track } = createTracker({ sink: () => {} });
    expect(() => track({ type: 'click', userId: 'u' })).toThrow('Unknown event type');
    expect(() => track({ type: 'task_created' })).toThrow('userId');
    expect(() => createTracker()).toThrow('sink');
    expect(validateEvent(null)).toBe(false);
    expect(validateEvent({ type: 'task_created', userId: 'u', timestamp: 'bad' })).toBe(false);
  });
});
