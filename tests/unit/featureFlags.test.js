const config = require('../../config/feature-flags.json');
const { envKey, readEnvOverride, evaluateFlag, evaluateAll, isEnabled } = require('../../src/flags/featureFlags');
const { fnv1a, bucket } = require('../../src/core/hash');

describe('hash', () => {
  test('같은 입력은 항상 같은 해시', () => {
    expect(fnv1a('user-1')).toBe(fnv1a('user-1'));
    expect(fnv1a('user-1')).not.toBe(fnv1a('user-2'));
  });
  test('bucket 은 0~100 범위', () => {
    for (let i = 0; i < 500; i += 1) {
      const b = bucket('flag', `u${i}`);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThan(100);
    }
  });
});

describe('환경 변수 제어', () => {
  test('플래그 이름을 FF_ 접두사 대문자로 변환', () => {
    expect(envKey('dark_mode')).toBe('FF_DARK_MODE');
  });
  test.each([
    ['true', true], ['1', true], ['ON', true],
    ['false', false], ['0', false], ['off', false],
    ['maybe', undefined], ['', undefined], [undefined, undefined],
  ])('FF 값 %s -> %s', (raw, expected) => {
    expect(readEnvOverride('dark_mode', { FF_DARK_MODE: raw })).toBe(expected);
  });
  test('env 가 기본값과 킬 스위치보다 우선한다', () => {
    expect(evaluateFlag('dark_mode', config.flags.dark_mode, { env: { FF_DARK_MODE: 'true' } }))
      .toEqual({ value: true, reason: 'env_override' });
    expect(evaluateFlag('export_csv', config.flags.export_csv, { userId: 'professor', env: { FF_EXPORT_CSV: 'on' } }).value)
      .toBe(true);
  });
  test('env 없이 dark_mode 는 기본값 false', () => {
    expect(evaluateFlag('dark_mode', config.flags.dark_mode, { userId: 'x' })).toEqual({ value: false, reason: 'default' });
  });
});

describe('대상 사용자 제어', () => {
  const flag = config.flags.deadline_reminder;
  test('대상 사용자는 항상 켜진다', () => {
    expect(evaluateFlag('deadline_reminder', flag, { userId: 'beta-tester-1' }))
      .toEqual({ value: true, reason: 'target_user' });
  });
  test('제외 사용자는 항상 꺼진다', () => {
    expect(evaluateFlag('deadline_reminder', flag, { userId: 'blocked-user' }))
      .toEqual({ value: false, reason: 'excluded_user' });
  });
  test('킬 스위치가 꺼져 있으면 대상 사용자도 꺼진다', () => {
    expect(evaluateFlag('export_csv', config.flags.export_csv, { userId: 'professor' }))
      .toEqual({ value: false, reason: 'kill_switch' });
  });
  test('롤아웃 비율이 대략 지켜지고 사용자별로 일관적이다', () => {
    const users = Array.from({ length: 4000 }, (_, i) => `user-${i}`);
    const on = users.filter((u) => isEnabled(config, 'deadline_reminder', { userId: u })).length;
    expect(on / users.length).toBeGreaterThan(0.22);
    expect(on / users.length).toBeLessThan(0.28);
    users.slice(0, 50).forEach((u) => {
      expect(isEnabled(config, 'deadline_reminder', { userId: u }))
        .toBe(isEnabled(config, 'deadline_reminder', { userId: u }));
    });
  });
  test('userId 가 없으면 롤아웃 대상이 아니다', () => {
    expect(evaluateFlag('subject_grouping', config.flags.subject_grouping, {}).reason).toBe('default');
  });
});

describe('evaluateAll / unknown', () => {
  test('3개 이상의 플래그를 한 번에 평가', () => {
    const result = evaluateAll(config, { userId: 'beta-tester-2' });
    expect(Object.keys(result).length).toBeGreaterThanOrEqual(3);
    expect(result.deadline_reminder.value).toBe(true);
  });
  test('정의되지 않은 플래그는 false', () => {
    expect(evaluateFlag('nope', undefined)).toEqual({ value: false, reason: 'unknown_flag' });
    expect(isEnabled(config, 'nope', {})).toBe(false);
    expect(evaluateAll(undefined)).toEqual({});
    expect(isEnabled(undefined, 'nope')).toBe(false);
  });
  test('defaultValue 가 true 이고 롤아웃이 없으면 true', () => {
    expect(evaluateFlag('x', { enabled: true, defaultValue: true }, { userId: 'a' }).value).toBe(true);
  });
});
