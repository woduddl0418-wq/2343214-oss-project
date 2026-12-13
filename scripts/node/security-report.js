#!/usr/bin/env node
'use strict';

/**
 * npm audit / Snyk JSON 결과를 마크다운 리포트로 변환한다.
 * 사용법: node scripts/node/security-report.js --audit audit.json [--snyk snyk.json] [--out report.md]
 * 결과는 GitHub Issue 본문 / Step Summary / docs 리포트로 사용된다.
 */
const fs = require('node:fs');

const SEVERITIES = ['critical', 'high', 'moderate', 'medium', 'low', 'info'];

function readJson(file) {
  if (!file || !fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, 'utf8').trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (err) {
    return null;
  }
}

function summarizeAudit(audit) {
  if (!audit) return { available: false, counts: {}, items: [] };
  const counts = (audit.metadata && audit.metadata.vulnerabilities) || {};
  const items = Object.values(audit.vulnerabilities || {}).map((v) => ({
    name: v.name,
    severity: v.severity,
    range: v.range,
    fixAvailable: Boolean(v.fixAvailable),
    title: (v.via || []).map((via) => (typeof via === 'string' ? via : via.title)).filter(Boolean)[0] || '',
  }));
  return { available: true, counts, items };
}

function summarizeSnyk(snyk) {
  if (!snyk) return { available: false, counts: {}, items: [] };
  const vulns = snyk.vulnerabilities || [];
  const counts = {};
  const seen = new Set();
  const items = [];
  vulns.forEach((v) => {
    if (seen.has(v.id)) return;
    seen.add(v.id);
    counts[v.severity] = (counts[v.severity] || 0) + 1;
    items.push({ name: v.packageName, severity: v.severity, title: v.title, id: v.id, fixAvailable: Boolean(v.isUpgradable || v.isPatchable) });
  });
  return { available: true, counts, items };
}

const sevRank = (s) => {
  const i = SEVERITIES.indexOf(s);
  return i === -1 ? 99 : i;
};

function table(items) {
  if (items.length === 0) return '_발견된 취약점 없음_ ✅\n';
  const rows = [...items].sort((a, b) => sevRank(a.severity) - sevRank(b.severity))
    .map((i) => `| ${i.severity} | \`${i.name}\` | ${i.title || i.range || ''} | ${i.fixAvailable ? '✅' : '❌'} |`);
  return ['| 심각도 | 패키지 | 내용 | 수정 가능 |', '|---|---|---|---|', ...rows].join('\n') + '\n';
}

function countsLine(counts) {
  return SEVERITIES.filter((s) => counts[s] !== undefined)
    .map((s) => `${s}: **${counts[s]}**`).join(' · ') || '-';
}

function buildReport({ audit, snyk, now = new Date(), context = {} }) {
  const a = summarizeAudit(audit);
  const s = summarizeSnyk(snyk);
  const blocking = ['critical', 'high'].reduce((n, sev) => n + (a.counts[sev] || 0) + (s.counts[sev] || 0), 0);
  const lines = [
    `# 🔒 보안 스캔 리포트 (${now.toISOString().slice(0, 10)})`,
    '',
    `- 커밋: \`${(context.sha || 'local').slice(0, 7)}\``,
    context.runUrl ? `- 실행 기록: ${context.runUrl}` : null,
    `- 판정: ${blocking > 0 ? `⚠️ high 이상 취약점 ${blocking}건 - 조치 필요` : '✅ high 이상 취약점 없음'}`,
    '',
    '## npm audit',
    a.available ? `심각도별: ${countsLine(a.counts)}\n\n${table(a.items)}` : '_npm audit 결과 없음_\n',
    '## Snyk',
    s.available ? `심각도별: ${countsLine(s.counts)}\n\n${table(s.items)}` : '_SNYK_TOKEN 미설정으로 Snyk 스캔을 건너뜀 (Settings > Secrets 에 SNYK_TOKEN 추가 시 활성화)_\n',
    '## 조치 가이드',
    '- `npm audit fix` 로 호환 범위 내 자동 수정',
    '- 메이저 업그레이드가 필요한 항목은 Dependabot PR 로 검토',
  ].filter((l) => l !== null);
  return { markdown: `${lines.join('\n')}\n`, blocking };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const get = (flag) => {
    const i = args.indexOf(flag);
    return i === -1 ? undefined : args[i + 1];
  };
  const { markdown, blocking } = buildReport({
    audit: readJson(get('--audit')),
    snyk: readJson(get('--snyk')),
    context: { sha: process.env.GITHUB_SHA, runUrl: process.env.RUN_URL },
  });
  if (get('--out')) fs.writeFileSync(get('--out'), markdown);
  process.stdout.write(markdown);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `blocking=${blocking}\n`);
}

module.exports = { buildReport, summarizeAudit, summarizeSnyk, readJson };
