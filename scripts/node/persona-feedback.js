#!/usr/bin/env node
'use strict';

/**
 * 13주차: LLM 페르소나 피드백 수집 + 요약 리포트 생성.
 *
 *  1) (선택) ANTHROPIC_API_KEY 가 있으면 각 페르소나에 대해 LLM 을 호출해 feedback.json 을 새로 생성한다.
 *     node scripts/node/persona-feedback.js --generate
 *  2) feedback.json 을 집계해 experiments/personas/feedback-summary.md 를 만든다.
 *     node scripts/node/persona-feedback.js
 */
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.resolve(__dirname, '../../experiments/personas');
const MODEL = process.env.LLM_MODEL || 'claude-sonnet-5-5';

function buildPrompt(persona, result) {
  return [
    '당신은 아래 페르소나의 실제 사용자입니다. 방금 대학생 과제 관리 웹서비스 StudyFlow 를 사용했습니다.',
    `페르소나: ${persona.name} - ${persona.profile}`,
    `목표: ${persona.goal}`,
    `본 화면: 대시보드 variant ${result.variant} (A=리스트, B=진행률 카드+D-day 강조), 켜진 기능 플래그: ${result.flagsOn.join(', ') || '없음'}`,
    `수행한 시나리오와 결과: ${JSON.stringify(result.steps)}`,
    `최종 상태: ${JSON.stringify(result.finalState)}`,
    '제품 사실: 로그인/동기화 없음, 알림 없음, 하위 작업 없음, UI 한국어 전용, 오류 메시지 영어, 과목은 자유 입력.',
    '페르소나의 관점에서 솔직하게 평가하고 다음 JSON 만 출력하세요:',
    '{"ratings":{"usefulness":1-5,"easeOfUse":1-5,"npsScore":0-10},"liked":[...],"painPoints":[...],"featureRequests":[...],"quote":"한두 문장","variantReaction":"한 문장"}',
  ].join('\n');
}

async function generate() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY 가 필요합니다');
  const personas = JSON.parse(fs.readFileSync(path.join(DIR, 'personas.json'), 'utf8'));
  const { results } = JSON.parse(fs.readFileSync(path.join(DIR, 'scenario-results.json'), 'utf8'));
  const feedback = [];
  for (const persona of personas) {
    const result = results.find((r) => r.id === persona.id);
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 1024, messages: [{ role: 'user', content: buildPrompt(persona, result) }] }),
    });
    const body = await res.json();
    const text = body.content[0].text;
    const parsed = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    feedback.push({ id: persona.id, name: persona.name, userId: persona.userId, profile: persona.profile, variantSeen: result.variant, flagsOn: result.flagsOn, ...parsed });
    console.log(`${persona.id} done`);
  }
  const doc = { generatedBy: MODEL, generatedAt: new Date().toISOString().slice(0, 10), method: 'scripts/node/persona-feedback.js --generate', feedback };
  fs.writeFileSync(path.join(DIR, 'feedback.json'), `${JSON.stringify(doc, null, 2)}\n`);
}

const avg = (xs) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100;

function summarize(doc) {
  const f = doc.feedback;
  const nps = f.map((x) => x.ratings.npsScore);
  const promoters = nps.filter((s) => s >= 9).length;
  const detractors = nps.filter((s) => s <= 6).length;
  const byVariant = (v) => f.filter((x) => x.variantSeen === v);
  const variantRow = (v) => {
    const list = byVariant(v);
    return list.length ? `| ${v} | ${list.length} | ${avg(list.map((x) => x.ratings.usefulness))} | ${avg(list.map((x) => x.ratings.easeOfUse))} | ${avg(list.map((x) => x.ratings.npsScore))} |` : `| ${v} | 0 | - | - | - |`;
  };

  return [
    '# LLM 페르소나 사용자 피드백 요약 (10명)',
    '',
    `- 생성: ${doc.generatedBy} · ${doc.generatedAt}`,
    `- 방법: ${doc.method}`,
    '',
    '## 정량 지표',
    `- 유용성 평균 **${avg(f.map((x) => x.ratings.usefulness))}/5**, 사용 편의성 평균 **${avg(f.map((x) => x.ratings.easeOfUse))}/5**`,
    `- NPS **${Math.round(((promoters - detractors) / f.length) * 100)}** (추천 ${promoters} · 중립 ${f.length - promoters - detractors} · 비추천 ${detractors})`,
    '',
    '| variant | 인원 | 유용성 | 편의성 | NPS 점수 평균 |',
    '|---|---:|---:|---:|---:|',
    variantRow('A'),
    variantRow('B'),
    '',
    '## 페르소나별 피드백',
    '| ID | 페르소나 | variant | 유용성 | 편의성 | NPS | 핵심 한마디 |',
    '|---|---|---|---:|---:|---:|---|',
    ...f.map((x) => `| ${x.id} | ${x.name} (${x.profile.split(',')[0]}) | ${x.variantSeen} | ${x.ratings.usefulness} | ${x.ratings.easeOfUse} | ${x.ratings.npsScore} | ${x.quote} |`),
    '',
    '## 상세',
    ...f.flatMap((x) => [
      `### ${x.id} ${x.name}`,
      `> ${x.quote}`,
      '',
      `- 👍 ${x.liked.join(' / ')}`,
      `- 👎 ${x.painPoints.join(' / ')}`,
      `- 💡 ${x.featureRequests.join(' / ')}`,
      `- A/B 반응: ${x.variantReaction}`,
      '',
    ]),
  ].join('\n');
}

if (require.main === module) {
  (async () => {
    if (process.argv.includes('--generate')) await generate();
    const doc = JSON.parse(fs.readFileSync(path.join(DIR, 'feedback.json'), 'utf8'));
    const md = summarize(doc);
    fs.writeFileSync(path.join(DIR, 'feedback-summary.md'), md);
    console.log(md.split('\n').slice(0, 18).join('\n'));
  })();
}

module.exports = { buildPrompt, summarize };
