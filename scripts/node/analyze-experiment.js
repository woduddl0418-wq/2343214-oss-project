#!/usr/bin/env node
'use strict';

/**
 * 13주차: A/B 실험 이벤트 분석기 (핵심 지표 변화 측정 + 통계 검정).
 *
 * 사용법:
 *   node scripts/node/analyze-experiment.js --in experiments/data/ab-dashboard-layout-2w.jsonl \
 *     [--from 2026-12-06] [--to 2026-12-13] [--out experiments/reports/final] [--title "..."]
 * 출력: <out>.md (리포트), <out>.json (수치)
 */
const fs = require('node:fs');
const path = require('node:path');

// ---------- 통계 유틸 ----------
function erf(x) {
  // Abramowitz-Stegun 7.1.26
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return sign * y;
}
const normalCdf = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
const twoSidedP = (z) => 2 * (1 - normalCdf(Math.abs(z)));
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const variance = (xs) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1);
};
const round = (x, d = 3) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);

function welchTest(a, b) {
  const se = Math.sqrt(variance(a) / a.length + variance(b) / b.length);
  const diff = mean(b) - mean(a);
  const z = se ? diff / se : 0;
  return { diff, z, p: twoSidedP(z), ci95: [diff - 1.96 * se, diff + 1.96 * se] };
}

function twoProportionTest(x1, n1, x2, n2) {
  const p1 = n1 ? x1 / n1 : 0;
  const p2 = n2 ? x2 / n2 : 0;
  const pooled = n1 + n2 ? (x1 + x2) / (n1 + n2) : 0;
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
  const z = se ? (p2 - p1) / se : 0;
  const seDiff = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
  return { p1, p2, diff: p2 - p1, z, p: twoSidedP(z), ci95: [p2 - p1 - 1.96 * seDiff, p2 - p1 + 1.96 * seDiff] };
}

/** Sample Ratio Mismatch: 기대 비율 대비 카이제곱(df=1) */
function srmTest(nA, nB, expectedA = 0.5) {
  const n = nA + nB;
  const eA = n * expectedA;
  const eB = n - eA;
  const chi2 = (nA - eA) ** 2 / eA + (nB - eB) ** 2 / eB;
  return { chi2, p: twoSidedP(Math.sqrt(chi2)) };
}

// ---------- 집계 ----------
function loadEvents(file) {
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

const kstDate = (iso) => new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 10);

function analyze(events, { from, to } = {}) {
  const inRange = events.filter((e) => (!from || kstDate(e.timestamp) >= from) && (!to || kstDate(e.timestamp) <= to));
  const users = new Map();
  const daily = new Map();

  for (const e of inRange) {
    if (!e.variant) continue;
    if (!users.has(e.userId)) users.set(e.userId, { variant: e.variant, created: 0, completed: 0, days: new Set(), first: e.timestamp });
    const u = users.get(e.userId);
    u.days.add(kstDate(e.timestamp));
    if (e.type === 'task_created') u.created += 1;
    if (e.type === 'task_completed') u.completed += 1;

    const day = kstDate(e.timestamp);
    if (!daily.has(day)) daily.set(day, { A: { created: 0, completed: 0, active: new Set() }, B: { created: 0, completed: 0, active: new Set() } });
    const d = daily.get(day)[e.variant];
    if (d) {
      d.active.add(e.userId);
      if (e.type === 'task_created') d.created += 1;
      if (e.type === 'task_completed') d.completed += 1;
    }
  }

  const lastDay = inRange.length ? kstDate(inRange[inRange.length - 1].timestamp) : null;
  const byVariant = { A: [], B: [] };
  users.forEach((u) => byVariant[u.variant] && byVariant[u.variant].push(u));

  const summarize = (list) => {
    const created = list.reduce((a, u) => a + u.created, 0);
    const completed = list.reduce((a, u) => a + u.completed, 0);
    const eligible = list.filter((u) => lastDay && (Date.parse(lastDay) - Date.parse(kstDate(u.first))) / 86400000 >= 7);
    const retained = eligible.filter((u) => [...u.days].some((d) => (Date.parse(d) - Date.parse(kstDate(u.first))) / 86400000 >= 7));
    return {
      users: list.length,
      tasksCreated: created,
      tasksCompleted: completed,
      completedPerUser: round(mean(list.map((u) => u.completed))),
      createdPerUser: round(mean(list.map((u) => u.created))),
      taskCompletionRate: round(created ? completed / created : 0),
      usersWithCompletion: list.filter((u) => u.completed > 0).length,
      d7Eligible: eligible.length,
      d7Retained: retained.length,
    };
  };

  const A = summarize(byVariant.A);
  const B = summarize(byVariant.B);
  const primary = welchTest(byVariant.A.map((u) => u.completed), byVariant.B.map((u) => u.completed));
  const activation = twoProportionTest(A.usersWithCompletion, A.users, B.usersWithCompletion, B.users);
  const retention = twoProportionTest(A.d7Retained, A.d7Eligible, B.d7Retained, B.d7Eligible);
  const srm = srmTest(A.users, B.users);

  return {
    period: { from: from || (inRange[0] && kstDate(inRange[0].timestamp)), to: to || lastDay },
    totalEvents: inRange.length,
    variants: { A, B },
    tests: {
      primary_completedPerUser: {
        liftPercent: round(A.completedPerUser ? (primary.diff / A.completedPerUser) * 100 : 0, 1),
        diff: round(primary.diff), z: round(primary.z), p: round(primary.p, 4), ci95: primary.ci95.map((x) => round(x)),
      },
      activation_usersWithCompletion: { diffPp: round(activation.diff * 100, 2), z: round(activation.z), p: round(activation.p, 4) },
      retention_d7: { A: round(retention.p1), B: round(retention.p2), diffPp: round(retention.diff * 100, 2), p: round(retention.p, 4) },
      srm: { chi2: round(srm.chi2), p: round(srm.p, 4), ok: srm.p > 0.01 },
    },
    daily: [...daily.entries()].sort().map(([day, v]) => ({
      day,
      A: { active: v.A.active.size, created: v.A.created, completed: v.A.completed },
      B: { active: v.B.active.size, created: v.B.created, completed: v.B.completed },
    })),
  };
}

function toMarkdown(result, title = 'A/B 테스트 리포트: dashboard_layout') {
  const { A, B } = result.variants;
  const t = result.tests;
  const sig = t.primary_completedPerUser.p < 0.05;
  const lines = [
    `# ${title}`,
    '',
    `- 기간: **${result.period.from} ~ ${result.period.to}** (KST) · 이벤트 ${result.totalEvents.toLocaleString()}건`,
    `- 가설: B(진행률 카드 + D-day 강조)는 A(기존 리스트) 대비 **사용자당 완료 과제 수**를 늘린다`,
    `- SRM 검사: χ²=${t.srm.chi2}, p=${t.srm.p} → ${t.srm.ok ? '✅ 할당 비율 정상' : '⚠️ 할당 비율 이상 (결과 신뢰 불가)'}`,
    '',
    '## 핵심 지표',
    '| 지표 | A (control) | B (treatment) | 차이 | p-value |',
    '|---|---:|---:|---:|---:|',
    `| 사용자 수 | ${A.users} | ${B.users} | | |`,
    `| **사용자당 완료 과제 (Primary)** | ${A.completedPerUser} | ${B.completedPerUser} | ${t.primary_completedPerUser.liftPercent > 0 ? '+' : ''}${t.primary_completedPerUser.liftPercent}% | ${t.primary_completedPerUser.p} |`,
    `| 사용자당 등록 과제 | ${A.createdPerUser} | ${B.createdPerUser} | | |`,
    `| 과제 완료율 (완료/등록) | ${(A.taskCompletionRate * 100).toFixed(1)}% | ${(B.taskCompletionRate * 100).toFixed(1)}% | | |`,
    `| 1개 이상 완료한 사용자 비율 | ${((A.usersWithCompletion / A.users) * 100).toFixed(1)}% | ${((B.usersWithCompletion / B.users) * 100).toFixed(1)}% | ${t.activation_usersWithCompletion.diffPp}%p | ${t.activation_usersWithCompletion.p} |`,
    `| D7 리텐션 | ${A.d7Eligible ? `${(t.retention_d7.A * 100).toFixed(1)}% (${A.d7Retained}/${A.d7Eligible})` : '-'} | ${B.d7Eligible ? `${(t.retention_d7.B * 100).toFixed(1)}% (${B.d7Retained}/${B.d7Eligible})` : '-'} | ${t.retention_d7.diffPp ?? '-'}%p | ${t.retention_d7.p ?? '-'} |`,
    '',
    `Primary 지표 95% 신뢰구간(B−A): [${t.primary_completedPerUser.ci95.join(', ')}]`,
    '',
    `**판정:** ${sig ? (t.primary_completedPerUser.diff > 0 ? '✅ B 가 통계적으로 유의하게 우수 (p<0.05)' : '❌ B 가 유의하게 열등') : '➖ 유의한 차이 없음 (p≥0.05)'}`,
    '',
    '## 일별 추이',
    '| 날짜 | A 활성 | A 등록 | A 완료 | B 활성 | B 등록 | B 완료 |',
    '|---|---:|---:|---:|---:|---:|---:|',
    ...result.daily.map((d) => `| ${d.day} | ${d.A.active} | ${d.A.created} | ${d.A.completed} | ${d.B.active} | ${d.B.created} | ${d.B.completed} |`),
    '',
  ];
  return lines.join('\n');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const get = (flag, fallback) => {
    const i = args.indexOf(flag);
    return i === -1 ? fallback : args[i + 1];
  };
  const input = get('--in', 'experiments/data/ab-dashboard-layout-2w.jsonl');
  const result = analyze(loadEvents(input), { from: get('--from'), to: get('--to') });
  const md = toMarkdown(result, get('--title'));
  const out = get('--out');
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(`${out}.md`, md);
    fs.writeFileSync(`${out}.json`, `${JSON.stringify(result, null, 2)}\n`);
  }
  process.stdout.write(md);
}

module.exports = { analyze, toMarkdown, welchTest, twoProportionTest, srmTest, normalCdf, loadEvents };
