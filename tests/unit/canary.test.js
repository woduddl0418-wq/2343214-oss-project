const { runCanary, parseArgs } = require('../../scripts/node/canary-rollout');

const config = {
  service: 'studyflow',
  stages: [1, 10, 50, 100],
  requestsPerStage: 60,
  bakeChecks: 3,
  healthcheck: { path: '/healthz', maxErrorRatePercent: 2, maxConsecutiveFailures: 2 },
  rollback: { automatic: true, targetTrafficPercent: 0 },
};
const quiet = () => {};

test('정상 canary 는 1-10-50-100 단계를 거쳐 승격된다', async () => {
  const report = await runCanary({ config, log: quiet });
  expect(report.result).toBe('promoted');
  expect(report.stages.map((s) => s.trafficPercent)).toEqual([1, 10, 50, 100]);
  expect(report.finalCanaryTraffic).toBe(100);
});

test('50% 에서 헬스체크 실패 시 자동 롤백된다', async () => {
  const report = await runCanary({ config, failAt: 50, log: quiet });
  expect(report.result).toBe('rolled_back');
  expect(report.stages.at(-1)).toMatchObject({ trafficPercent: 50, decision: 'rollback' });
  expect(report.finalCanaryTraffic).toBe(0);
});

test('CLI 인자 파싱', () => {
  expect(parseArgs(['--fail-at', '10', '--out', 'x.json', '--config', 'c.json']))
    .toEqual({ failAt: 10, out: 'x.json', config: 'c.json' });
});
