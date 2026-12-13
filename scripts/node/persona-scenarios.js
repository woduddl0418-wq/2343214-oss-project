#!/usr/bin/env node
'use strict';

/**
 * 13주차: 페르소나별 사용자 시나리오를 실제 StudyFlow API 에 대해 실행하고 결과를 기록한다.
 * 결과(scenario-results.json)는 LLM 페르소나 피드백(persona-feedback.js)의 입력이 된다.
 *
 * 사용법: node scripts/node/persona-scenarios.js [--today 2026-12-13]
 */
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createApp } = require('../../src/server/app');
const { completionRate, isOverdue, getDDay } = require('../../src/core/tasks');

const ROOT = path.resolve(__dirname, '../..');
const DIR = path.join(ROOT, 'experiments/personas');

const addDays = (today, n) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);

async function runPersona(persona, today) {
  const server = http.createServer(createApp({ env: {} }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  const created = [];
  const steps = [];
  try {
    for (const step of persona.scenario) {
      let r;
      if (step.action === 'create') {
        r = await call('POST', '/api/tasks', { title: step.title, subject: step.subject, dueDate: addDays(today, step.dueInDays) });
        if (r.status === 201) created.push(r.body);
      } else if (step.action === 'complete') {
        r = await call('PATCH', `/api/tasks/${created[step.index].id}`, { status: 'done' });
      } else if (step.action === 'delete') {
        r = await call('DELETE', `/api/tasks/${created[step.index].id}`);
      } else {
        r = await call('GET', `/api/flags?user=${persona.userId}`);
      }
      const ok = step.expectError ? r.status >= 400 : r.status < 400;
      steps.push({ ...step, status: r.status, ok, error: r.body && r.body.error });
    }
    const tasks = (await call('GET', '/api/tasks')).body;
    const flags = (await call('GET', `/api/flags?user=${encodeURIComponent(persona.userId)}`)).body;
    const now = new Date(`${today}T00:00:00Z`);
    return {
      id: persona.id,
      userId: persona.userId,
      variant: flags.experiments.dashboard_layout,
      flagsOn: Object.entries(flags.flags).filter(([, v]) => v.value).map(([k]) => k),
      steps,
      allStepsPassed: steps.every((s) => s.ok),
      finalState: {
        tasks: tasks.length,
        completionRate: completionRate(tasks),
        overdue: tasks.filter((t) => isOverdue(t, now)).length,
        dueWithin3Days: tasks.filter((t) => t.status !== 'done' && getDDay(t.dueDate, now) >= 0 && getDDay(t.dueDate, now) <= 3).length,
      },
    };
  } finally {
    server.close();
  }
}

async function main() {
  const i = process.argv.indexOf('--today');
  const today = i === -1 ? '2026-12-13' : process.argv[i + 1];
  const personas = JSON.parse(fs.readFileSync(path.join(DIR, 'personas.json'), 'utf8'));
  const results = [];
  for (const p of personas) {
    const r = await runPersona(p, today);
    results.push(r);
    console.log(`${r.id} ${r.userId.padEnd(30)} variant=${r.variant} flags=[${r.flagsOn.join(',')}] steps=${r.steps.filter((s) => s.ok).length}/${r.steps.length} rate=${r.finalState.completionRate}% overdue=${r.finalState.overdue}`);
  }
  fs.writeFileSync(path.join(DIR, 'scenario-results.json'), `${JSON.stringify({ today, results }, null, 2)}\n`);
}

if (require.main === module) main();

module.exports = { runPersona };
