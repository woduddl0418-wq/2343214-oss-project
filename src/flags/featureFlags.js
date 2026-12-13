'use strict';

const { bucket } = require('../core/hash');

const TRUE_VALUES = ['1', 'true', 'on', 'yes'];
const FALSE_VALUES = ['0', 'false', 'off', 'no'];

/** dark_mode -> FF_DARK_MODE */
const envKey = (flagName) => `FF_${flagName.toUpperCase()}`;

function readEnvOverride(flagName, env = {}) {
  const raw = env[envKey(flagName)];
  if (raw === undefined || raw === null || raw === '') return undefined;
  const value = String(raw).toLowerCase();
  if (TRUE_VALUES.includes(value)) return true;
  if (FALSE_VALUES.includes(value)) return false;
  return undefined;
}

/**
 * 플래그 하나를 평가한다. 우선순위:
 * 1) 환경 변수 FF_<FLAG>  2) 킬 스위치(enabled=false)  3) 제외 사용자
 * 4) 대상 사용자  5) 롤아웃 비율(해시 버킷)  6) 기본값
 * @returns {{ value: boolean, reason: string }}
 */
function evaluateFlag(flagName, flag, { userId, env = {} } = {}) {
  if (!flag) return { value: false, reason: 'unknown_flag' };

  const override = readEnvOverride(flagName, env);
  if (override !== undefined) return { value: override, reason: 'env_override' };
  if (flag.enabled === false) return { value: false, reason: 'kill_switch' };
  if (userId && (flag.excludedUsers || []).includes(userId)) return { value: false, reason: 'excluded_user' };
  if (userId && (flag.targetUsers || []).includes(userId)) return { value: true, reason: 'target_user' };

  const rollout = Number(flag.rolloutPercentage || 0);
  if (userId && rollout > 0 && bucket(flagName, userId) < rollout) {
    return { value: true, reason: `rollout_${rollout}` };
  }
  return { value: Boolean(flag.defaultValue), reason: 'default' };
}

function evaluateAll(config, context = {}) {
  const flags = (config && config.flags) || {};
  return Object.fromEntries(
    Object.entries(flags).map(([name, flag]) => [name, evaluateFlag(name, flag, context)]),
  );
}

function isEnabled(config, flagName, context = {}) {
  const flags = (config && config.flags) || {};
  return evaluateFlag(flagName, flags[flagName], context).value;
}

module.exports = { envKey, readEnvOverride, evaluateFlag, evaluateAll, isEnabled };
