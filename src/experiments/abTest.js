'use strict';

const { bucket } = require('../core/hash');

/**
 * 가중치 기반 variant 할당. 같은 (salt, userId) 는 항상 같은 variant 를 받는다.
 */
function assignVariant(experiment, userId) {
  if (!experiment || experiment.enabled === false) return null;
  if (!userId) throw new Error('userId is required for assignment');

  const variants = experiment.variants || [];
  const total = variants.reduce((sum, v) => sum + Number(v.weight || 0), 0);
  if (total <= 0) throw new Error('experiment needs at least one weighted variant');

  const point = (bucket(experiment.salt || 'default', userId) / 100) * total;
  let cumulative = 0;
  for (const variant of variants) {
    cumulative += Number(variant.weight || 0);
    if (point < cumulative) return variant.key;
  }
  return variants[variants.length - 1].key;
}

const EVENT_TYPES = Object.freeze([
  'exposure',
  'task_created',
  'task_completed',
  'task_deleted',
  'session_start',
]);

/**
 * 이벤트 추적기. sink 함수(파일, fetch, 배열 등)에 표준 형식의 이벤트를 전달한다.
 * exposure 이벤트는 사용자·실험당 한 번만 기록한다(중복 노출 방지).
 */
function createTracker({ sink, now = () => new Date() } = {}) {
  if (typeof sink !== 'function') throw new Error('sink function is required');
  const exposed = new Set();

  function track({ type, userId, experiment, variant, properties = {} }) {
    if (!EVENT_TYPES.includes(type)) throw new Error(`Unknown event type: ${type}`);
    if (!userId) throw new Error('userId is required');

    if (type === 'exposure') {
      const key = `${experiment}:${userId}`;
      if (exposed.has(key)) return null;
      exposed.add(key);
    }

    const event = {
      type,
      userId,
      experiment: experiment || null,
      variant: variant || null,
      properties,
      timestamp: now().toISOString(),
    };
    sink(event);
    return event;
  }

  return { track };
}

function validateEvent(event) {
  return Boolean(
    event && EVENT_TYPES.includes(event.type) && event.userId && !Number.isNaN(Date.parse(event.timestamp)),
  );
}

module.exports = { assignVariant, createTracker, validateEvent, EVENT_TYPES };
