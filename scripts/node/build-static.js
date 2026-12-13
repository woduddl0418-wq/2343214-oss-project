#!/usr/bin/env node
'use strict';

/**
 * GitHub Pages / Vercel / Netlify 용 정적 빌드.
 * public/ -> dist/ 복사, 브라우저 번들과 플래그 설정을 생성한다.
 * 빌드 시점의 FF_* 환경 변수가 config.js 에 주입되어 정적 배포에서도 env 기반 토글이 가능하다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { buildBrowserBundle } = require('../../src/server/bundle');
const pkg = require('../../package.json');

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.resolve(ROOT, process.argv[2] || 'dist');

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'public'), OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'studyflow-lib.js'), buildBrowserBundle());
fs.copyFileSync(path.join(ROOT, 'config/feature-flags.json'), path.join(OUT, 'flag-config.json'));

const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('FF_')));
const config = {
  mode: 'static',
  version: process.env.APP_VERSION || pkg.version,
  commit: (process.env.GITHUB_SHA || 'local').slice(0, 7),
  env,
};
fs.writeFileSync(path.join(OUT, 'config.js'), `window.STUDYFLOW_CONFIG = ${JSON.stringify(config)};\n`);
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log(`static build -> ${path.relative(ROOT, OUT)} (${JSON.stringify(config)})`);
