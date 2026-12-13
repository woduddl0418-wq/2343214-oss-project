#!/usr/bin/env node
'use strict';

/**
 * 13주차: dashboard_layout A/B 테스트 2주(14일) 운영 데이터 생성기.
 *
 * ⚠️ 실제 사용자 트래픽이 없는 과제 환경이므로, 실제 앱 코드(assignVariant, createTracker)를
 * 그대로 사용해 가상 사용자 행동을 시뮬레이션한다. 시드가 고정되어 있어 재현 가능하다.
 * 실서비스에서는 /api/events 로 수집된 experiments/events-live.jsonl 을 동일한 분석기로 처리하면 된다.
 *
 * 사용법: node scripts/node/simulate-experiment.js [--users 600] [--days 14] [--start 2026-11-29] [--seed 13]
 */
const fs = require('node:fs');
const path = require('node:path');
const config = require('../../config/feature-flags.json');
const { assignVariant, createTracker } = require('../../src/experiments/abTest');

const ROOT = path.resolve(__dirname, '../..');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(rand, lambda) {
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= rand();
  } while (p > limit);
  return k - 1;
}

/** 가정한 행동 모델 (실험 설계 문서의 가설과 동일) */
const MODEL = {
  segments: [
    { name: 'light', share: 0.45, activeProb: 0.35, createLambda: 0.6 },
    { name: 'regular', share: 0.4, activeProb: 0.55, createLambda: 1.0 },
    { name: 'heavy', share: 0.15, activeProb: 0.8, createLambda: 1.6 },
  ],
  dailyDecay: 0.97,
  completeProb: { A: 0.3, B: 0.355 }, // 가설: 진행률 카드 + D-day 강조가 완료를 촉진
  activeBoost: { A: 0, B: 0.03 },
};

function simulate({ users = 600, days = 14, start = '2026-11-29', seed = 13 } = {}) {
  const rand = mulberry32(seed);
  const experiment = config.experiments.dashboard_layout;
  const events = [];
  let clock = new Date(`${start}T00:00:00+09:00`);
  const tracker = createTracker({ sink: (e) => events.push(e), now: () => clock });

  const pickSegment = () => {
    let r = rand();
    for (const s of MODEL.segments) {
      if ((r -= s.share) < 0) return s;
    }
    return MODEL.segments[0];
  };

  for (let u = 0; u < users; u += 1) {
    const userId = `sim-user-${String(u).padStart(4, '0')}`;
    const variant = assignVariant(experiment, userId);
    const segment = pickSegment();
    const joinDay = Math.floor(rand() * (days - 4));
    const open = [];
    let taskSeq = 0;

    for (let day = joinDay; day < days; day += 1) {
      const age = day - joinDay;
      const pActive = day === joinDay ? 1 : (segment.activeProb + MODEL.activeBoost[variant]) * MODEL.dailyDecay ** age;
      if (rand() >= pActive) continue;

      const base = new Date(`${start}T00:00:00+09:00`).getTime() + day * 86400000;
      clock = new Date(base + (9 + Math.floor(rand() * 13)) * 3600000 + Math.floor(rand() * 3600000));
      const common = { userId, experiment: 'dashboard_layout', variant };
      tracker.track({ ...common, type: 'session_start', properties: { segment: segment.name, day } });
      tracker.track({ ...common, type: 'exposure', properties: { day } });

      const created = day === joinDay ? Math.max(1, poisson(rand, segment.createLambda + 1)) : poisson(rand, segment.createLambda);
      for (let i = 0; i < created; i += 1) {
        clock = new Date(clock.getTime() + 60000);
        const taskId = `${userId}-t${(taskSeq += 1)}`;
        open.push(taskId);
        tracker.track({ ...common, type: 'task_created', properties: { taskId, day } });
      }
      for (let i = open.length - 1; i >= 0; i -= 1) {
        if (rand() < MODEL.completeProb[variant]) {
          clock = new Date(clock.getTime() + 60000);
          tracker.track({ ...common, type: 'task_completed', properties: { taskId: open[i], day } });
          open.splice(i, 1);
        }
      }
    }
  }
  return events.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const get = (flag, fallback) => {
    const i = args.indexOf(flag);
    return i === -1 ? fallback : args[i + 1];
  };
  const events = simulate({
    users: Number(get('--users', 600)),
    days: Number(get('--days', 14)),
    start: get('--start', '2026-11-29'),
    seed: Number(get('--seed', 13)),
  });
  const out = path.resolve(ROOT, get('--out', 'experiments/data/ab-dashboard-layout-2w.jsonl'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `${events.map((e) => JSON.stringify(e)).join('\n')}\n`);
  console.log(`${events.length} events -> ${path.relative(ROOT, out)}`);
}

module.exports = { simulate, mulberry32, poisson, MODEL };
