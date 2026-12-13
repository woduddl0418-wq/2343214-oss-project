const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/server/app');
const { createTaskStore } = require('../../src/server/taskStore');
const { buildBrowserBundle } = require('../../src/server/bundle');

let server;
let base;
let tmp;

async function start(options) {
  server = createServer(options);
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}

beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-')); });
afterEach(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  server = null;
  fs.rmSync(tmp, { recursive: true, force: true });
});

const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

describe('health & monitoring', () => {
  test('/healthz 200 ok', async () => {
    await start({ env: { APP_VERSION: '9.9.9' } });
    const res = await fetch(`${base}/healthz`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok', version: '9.9.9' });
  });
  test('SIMULATE_UNHEALTHY 이면 503 (롤백 트리거)', async () => {
    await start({ env: { SIMULATE_UNHEALTHY: 'true' } });
    const res = await fetch(`${base}/healthz`);
    expect(res.status).toBe(503);
  });
  test('/readyz 와 /metrics', async () => {
    await start({ env: {} });
    expect((await (await fetch(`${base}/readyz`)).json()).ready).toBe(true);
    const text = await (await fetch(`${base}/metrics`)).text();
    expect(text).toContain('studyflow_http_requests_total');
  });
});

describe('tasks API', () => {
  test('CRUD 흐름', async () => {
    await start({ env: {} });
    const created = await (await fetch(`${base}/api/tasks`, json('POST', { title: 'A', subject: 'OSS', dueDate: '2026-12-13' }))).json();
    expect(created.status).toBe('todo');

    const patched = await fetch(`${base}/api/tasks/${created.id}`, json('PATCH', { status: 'done' }));
    expect((await patched.json()).status).toBe('done');

    expect((await (await fetch(`${base}/api/tasks`)).json())).toHaveLength(1);
    expect((await fetch(`${base}/api/tasks/${created.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await fetch(`${base}/api/tasks/${created.id}`, { method: 'DELETE' })).status).toBe(404);
    expect((await fetch(`${base}/api/tasks/nope`, json('PATCH', { status: 'done' }))).status).toBe(404);
    expect((await fetch(`${base}/api/tasks/nope`, { method: 'PUT' })).status).toBe(405);
  });
  test('검증 오류와 잘못된 JSON 은 400', async () => {
    await start({ env: {} });
    const bad = await fetch(`${base}/api/tasks`, json('POST', { title: '' }));
    expect(bad.status).toBe(400);
    const invalid = await fetch(`${base}/api/tasks`, { method: 'POST', body: '{oops' });
    expect((await invalid.json()).error).toBe('invalid JSON');
    expect((await fetch(`${base}/api/unknown`, { method: 'POST' })).status).toBe(404);
  });
  test('DATA_FILE 영속화', async () => {
    const file = path.join(tmp, 'data', 'tasks.json');
    const store = createTaskStore({ file });
    store.add({ title: 'x', subject: 'y', dueDate: '2026-12-01' });
    expect(createTaskStore({ file }).list()).toHaveLength(1);
    expect(store.setStatus('missing', 'done')).toBeNull();
    expect(store.remove('missing')).toBe(false);
    expect(createTaskStore().list()).toEqual([]);
  });
});

describe('flags & events API', () => {
  test('사용자별 플래그와 variant, env override 반영', async () => {
    await start({ env: { FF_DARK_MODE: 'true' } });
    const body = await (await fetch(`${base}/api/flags?user=beta-tester-1`)).json();
    expect(body.flags.dark_mode).toEqual({ value: true, reason: 'env_override' });
    expect(body.flags.deadline_reminder.value).toBe(true);
    expect(['A', 'B']).toContain(body.experiments.dashboard_layout);
    const anon = await (await fetch(`${base}/api/flags`)).json();
    expect(anon.userId).toBe('anonymous');
    expect((await (await fetch(`${base}/api/flag-config`)).json()).flags).toBeDefined();
  });
  test('이벤트 수집: 유효/무효 분리, JSONL 저장', async () => {
    const eventsFile = path.join(tmp, 'ev', 'events.jsonl');
    await start({ env: {}, eventsFile });
    const good = { type: 'task_created', userId: 'u', variant: 'A', experiment: 'dashboard_layout', timestamp: new Date().toISOString() };
    const res = await (await fetch(`${base}/api/events`, json('POST', [good, { type: 'bad' }]))).json();
    expect(res).toEqual({ accepted: 1, rejected: 1 });
    await fetch(`${base}/api/events`, json('POST', good));
    expect(fs.readFileSync(eventsFile, 'utf8').trim().split('\n')).toHaveLength(2);
    expect(await (await fetch(`${base}/api/events`)).json()).toHaveLength(2);
  });
});

describe('static files', () => {
  test('index.html, 번들, 404, 경로 탈출 차단', async () => {
    await start({ env: {} });
    expect(await (await fetch(`${base}/`)).text()).toContain('StudyFlow');
    expect((await fetch(`${base}/style.css`)).headers.get('content-type')).toContain('text/css');
    expect(await (await fetch(`${base}/studyflow-lib.js`)).text()).toContain('window.StudyFlow');
    expect(await (await fetch(`${base}/config.js`)).text()).toContain('"mode":"server"');
    expect((await fetch(`${base}/nope.html`)).status).toBe(404);
    expect((await fetch(`${base}/..%2fpackage.json`)).status).toBe(404);
  });
  test('번들은 브라우저에서 실행 가능한 코드', () => {
    const window = {};
    new Function('window', buildBrowserBundle())(window);
    expect(window.StudyFlow.tasks.completionRate([{ status: 'done' }])).toBe(100);
    expect(window.StudyFlow.ab.assignVariant({ salt: 's', variants: [{ key: 'A', weight: 1 }] }, 'u')).toBe('A');
  });
});
