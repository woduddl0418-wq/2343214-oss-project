#!/usr/bin/env node
'use strict';

/**
 * Canary 1% -> 10% -> 50% -> 100% 롤아웃 + 헬스체크 기반 자동 롤백 시뮬레이터.
 *
 * stable(현재 버전)과 canary(새 버전) 서버를 실제로 띄우고, 사용자 해시 버킷으로
 * 트래픽을 나눈 뒤 각 단계마다 canary 의 /healthz 와 요청 오류율을 검사한다.
 * 임계치를 넘으면 canary 트래픽을 0% 로 되돌리고(rollback) 종료한다.
 *
 * 사용법:
 *   node scripts/node/canary-rollout.js                     # 정상 시나리오 -> 100% 승격
 *   node scripts/node/canary-rollout.js --fail-at 50        # 50% 단계에서 장애 주입 -> 자동 롤백
 *   node scripts/node/canary-rollout.js --out experiments/rollout-logs/x.json
 */
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createApp } = require('../../src/server/app');
const { bucket } = require('../../src/core/hash');

const ROOT = path.resolve(__dirname, '../..');

function parseArgs(argv) {
  const args = { failAt: null, out: null, config: path.join(ROOT, 'rollout/canary.json') };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--fail-at') args.failAt = Number(argv[++i]);
    else if (argv[i] === '--out') args.out = argv[++i];
    else if (argv[i] === '--config') args.config = argv[++i];
  }
  return args;
}

async function listen(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

async function probe(url) {
  try {
    const res = await fetch(url);
    return res.status;
  } catch (err) {
    return 0;
  }
}

async function runCanary({ config, failAt = null, log = console.log }) {
  const stableEnv = { APP_VERSION: '1.0.0' };
  const canaryEnv = { APP_VERSION: '1.0.1', SIMULATE_UNHEALTHY: 'false' };
  const stable = await listen(createApp({ env: stableEnv }));
  const canary = await listen(createApp({ env: canaryEnv }));
  const hc = config.healthcheck;

  const report = {
    service: config.service,
    startedAt: new Date().toISOString(),
    scenario: failAt ? `failure injected at ${failAt}%` : 'healthy',
    stages: [],
    result: null,
    finalCanaryTraffic: 0,
  };

  try {
    for (const percent of config.stages) {
      if (failAt !== null && percent >= failAt) canaryEnv.SIMULATE_UNHEALTHY = 'true';

      // 1) 트래픽 분배: 사용자 해시 버킷 < percent 이면 canary 로 라우팅 (사용자 고정)
      let canaryRequests = 0;
      let canaryErrors = 0;
      for (let i = 0; i < config.requestsPerStage; i += 1) {
        const toCanary = bucket('canary', `user-${i}`) < percent;
        const status = await probe(`${toCanary ? canary.url : stable.url}${hc.path}`);
        if (toCanary) {
          canaryRequests += 1;
          if (status >= 500 || status === 0) canaryErrors += 1;
        }
      }

      // 2) bake 단계: canary 헬스체크 연속 실패 확인
      let consecutiveFailures = 0;
      let maxConsecutive = 0;
      for (let i = 0; i < config.bakeChecks; i += 1) {
        const ok = (await probe(`${canary.url}${hc.path}`)) === 200;
        consecutiveFailures = ok ? 0 : consecutiveFailures + 1;
        maxConsecutive = Math.max(maxConsecutive, consecutiveFailures);
      }

      const errorRate = canaryRequests ? (canaryErrors / canaryRequests) * 100 : 0;
      const healthy = errorRate <= hc.maxErrorRatePercent && maxConsecutive < hc.maxConsecutiveFailures;
      const stage = {
        trafficPercent: percent,
        canaryRequests,
        canaryErrors,
        errorRatePercent: Math.round(errorRate * 100) / 100,
        maxConsecutiveHealthFailures: maxConsecutive,
        decision: healthy ? (percent === 100 ? 'complete' : 'promote') : 'rollback',
        at: new Date().toISOString(),
      };
      report.stages.push(stage);
      log(`[canary] ${String(percent).padStart(3)}% | canary req=${canaryRequests} err=${canaryErrors} (${stage.errorRatePercent}%) | health fail streak=${maxConsecutive} -> ${stage.decision.toUpperCase()}`);

      if (!healthy) {
        report.result = 'rolled_back';
        report.finalCanaryTraffic = config.rollback.targetTrafficPercent;
        log(`[canary] 헬스체크 임계치 초과 -> 자동 롤백: canary 트래픽 ${percent}% -> ${report.finalCanaryTraffic}% (stable 1.0.0 유지)`);
        break;
      }
      report.finalCanaryTraffic = percent;
    }
    if (!report.result) {
      report.result = 'promoted';
      log('[canary] 모든 단계 통과 -> 1.0.1 을 100% 로 승격');
    }
  } finally {
    stable.server.close();
    canary.server.close();
  }
  report.finishedAt = new Date().toISOString();
  return report;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const config = JSON.parse(fs.readFileSync(args.config, 'utf8'));
  runCanary({ config, failAt: args.failAt }).then((report) => {
    if (args.out) {
      fs.mkdirSync(path.dirname(args.out), { recursive: true });
      fs.writeFileSync(args.out, `${JSON.stringify(report, null, 2)}\n`);
      console.log(`[canary] report -> ${args.out}`);
    }
    // 롤백된 경우 CI 에서 확인할 수 있도록 exit code 로 알린다 (EXPECT_ROLLBACK=1 이면 성공으로 간주)
    const expectRollback = process.env.EXPECT_ROLLBACK === '1';
    const ok = expectRollback ? report.result === 'rolled_back' : report.result === 'promoted';
    process.exit(ok ? 0 : 1);
  });
}

module.exports = { runCanary, parseArgs };
