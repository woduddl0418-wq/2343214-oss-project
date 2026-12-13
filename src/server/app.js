'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { evaluateAll } = require('../flags/featureFlags');
const { assignVariant, validateEvent } = require('../experiments/abTest');
const { createTaskStore } = require('./taskStore');
const { buildBrowserBundle } = require('./bundle');
const pkg = require('../../package.json');

const PUBLIC_DIR = path.resolve(__dirname, '../../public');
const DEFAULT_FLAGS = path.resolve(__dirname, '../../config/feature-flags.json');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': MIME['.json'] });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1e6) reject(new Error('payload too large'));
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (err) {
        reject(new Error('invalid JSON'));
      }
    });
  });
}

function createApp({
  env = process.env,
  store = createTaskStore({ file: env.DATA_FILE }),
  flagsFile = env.FLAGS_FILE || DEFAULT_FLAGS,
  eventsFile = env.EVENTS_FILE,
} = {}) {
  const flagConfig = JSON.parse(fs.readFileSync(flagsFile, 'utf8'));
  const startedAt = Date.now();
  const counters = { requests: 0, errors: 0, events: 0 };
  const events = [];
  const bundle = buildBrowserBundle();

  const recordEvent = (event) => {
    events.push(event);
    counters.events += 1;
    if (eventsFile) {
      fs.mkdirSync(path.dirname(eventsFile), { recursive: true });
      fs.appendFileSync(eventsFile, `${JSON.stringify(event)}\n`);
    }
  };

  const routes = {
    'GET /healthz': (req, res) => {
      const unhealthy = String(env.SIMULATE_UNHEALTHY).toLowerCase() === 'true';
      sendJson(res, unhealthy ? 503 : 200, {
        status: unhealthy ? 'degraded' : 'ok',
        version: env.APP_VERSION || pkg.version,
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      });
    },
    'GET /readyz': (req, res) => sendJson(res, 200, { ready: true, tasks: store.list().length }),
    'GET /metrics': (req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4' });
      res.end([
        `studyflow_http_requests_total ${counters.requests}`,
        `studyflow_http_errors_total ${counters.errors}`,
        `studyflow_events_total ${counters.events}`,
        `studyflow_tasks_total ${store.list().length}`,
        '',
      ].join('\n'));
    },
    'GET /api/tasks': (req, res) => sendJson(res, 200, store.list()),
    'POST /api/tasks': async (req, res) => sendJson(res, 201, store.add(await readBody(req))),
    'GET /api/flags': (req, res, url) => {
      const userId = url.searchParams.get('user') || 'anonymous';
      const experiments = Object.fromEntries(
        Object.entries(flagConfig.experiments || {}).map(([name, exp]) => [name, assignVariant(exp, userId)]),
      );
      sendJson(res, 200, { userId, flags: evaluateAll(flagConfig, { userId, env }), experiments });
    },
    'GET /api/flag-config': (req, res) => sendJson(res, 200, flagConfig),
    'POST /api/events': async (req, res) => {
      const body = await readBody(req);
      const list = Array.isArray(body) ? body : [body];
      const valid = list.filter(validateEvent);
      valid.forEach(recordEvent);
      sendJson(res, 202, { accepted: valid.length, rejected: list.length - valid.length });
    },
    'GET /api/events': (req, res) => sendJson(res, 200, events),
    'GET /config.js': (req, res) => {
      res.writeHead(200, { 'Content-Type': MIME['.js'] });
      res.end(`window.STUDYFLOW_CONFIG = ${JSON.stringify({ mode: 'server', version: env.APP_VERSION || pkg.version })};\n`);
    },
    'GET /studyflow-lib.js': (req, res) => {
      res.writeHead(200, { 'Content-Type': MIME['.js'] });
      res.end(bundle);
    },
  };

  const handleTaskById = async (req, res, id) => {
    if (req.method === 'PATCH') {
      const { status } = await readBody(req);
      const task = store.setStatus(id, status);
      return task ? sendJson(res, 200, task) : sendJson(res, 404, { error: 'not found' });
    }
    if (req.method === 'DELETE') {
      return store.remove(id) ? sendJson(res, 204, {}) : sendJson(res, 404, { error: 'not found' });
    }
    return sendJson(res, 405, { error: 'method not allowed' });
  };

  const serveStatic = (res, pathname) => {
    const file = path.normalize(path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname));
    if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      return sendJson(res, 404, { error: 'not found' });
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    return res.end(fs.readFileSync(file));
  };

  return async function handler(req, res) {
    counters.requests += 1;
    const url = new URL(req.url, 'http://localhost');
    try {
      const route = routes[`${req.method} ${url.pathname}`];
      if (route) return await route(req, res, url);
      const match = url.pathname.match(/^\/api\/tasks\/([^/]+)$/);
      if (match) return await handleTaskById(req, res, decodeURIComponent(match[1]));
      if (req.method === 'GET') return serveStatic(res, url.pathname);
      return sendJson(res, 404, { error: 'not found' });
    } catch (err) {
      counters.errors += 1;
      return sendJson(res, 400, { error: err.message });
    }
  };
}

function createServer(options) {
  return http.createServer(createApp(options));
}

module.exports = { createApp, createServer };
