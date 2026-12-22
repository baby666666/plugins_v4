'use strict';

// Run from the repository: node tests/dockerentry.cjs build
// Requires Node.js, tar and Playwright with Chromium. There are no device,
// account or network prerequisites. No package code outside the web UI runs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const ipks = path.resolve(__dirname, '..', process.argv[2] || 'build', 'ipk');
const matches = fs.readdirSync(ipks).filter(n => /^plugin-dockerentry-x86_64-v[\d.]+-Build\d{12}\.ipk$/.test(n));
assert.equal(matches.length, 1, 'Expected one x86_64 Docker installer in ' + ipks);
const helper = path.join(ipks, matches[0]);
const readMember = name => execFileSync('tar', ['-xOf', helper, './html/' + name], { maxBuffer: 1 << 20 });
const sha256 = data => createHash('sha256').update(data).digest('hex');
const manifest = JSON.parse(readMember('docker-package.json'));
assert.match(manifest.file, /^plugin-docker-x86_64-v\d+\.\d+\.\d+-Build\d{12}\.ipk$/);
const engine = path.join(ipks, manifest.file);
assert.equal(fs.statSync(engine).size, manifest.bytes);
assert.equal(sha256(fs.readFileSync(engine)), manifest.sha256, 'Engine IPK does not match the helper manifest');

const origin = 'http://dockerentry.invalid';
const root = '/plugins/dockerentry/';
const entry = origin + root + 'index.html';
const download = 'https://baby666666.github.io/plugins_v4/ipk/' + manifest.file;
const web = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['install.js', 'text/javascript'],
  ['sha256.min.js', 'text/javascript'],
  ['logo.png', 'image/png']
].map(([name, contentType]) => [root + name, { contentType, body: readMember(name) }]));

// A second hash chunk catches truncation and errors beyond the first 2 MiB.
// The full real IPK is also checked once in the browser against its manifest.
const sample = Buffer.alloc(2 * 1024 * 1024 + 77, 0x52);
const corrupt = Buffer.from(sample);
corrupt[corrupt.length - 1] ^= 1;
const sampleManifest = { ...manifest, bytes: sample.length, sha256: sha256(sample) };
const current = manifest.version;
const installed = '已安装 Docker v' + current;
const managed = { version: current, actions: ['manage'], initial: installed };
const native = { actions: ['system'], initial: '检测到系统 Docker' };
const previous = { version: '1.1.23', actions: ['manage'], initial: '请先停用旧版 Docker' };
const update = { version: '1.1.23', actions: ['install', 'choose', 'manage'], initial: '可更新 Docker v1.1.23' };
const upgrade = { ...update, version: '1.1.24', initial: '可更新 Docker v1.1.24', installed: 1 };
const repair = { version: current, actions: update.actions, initial: '可修复 Docker v' + current };
const unknown = { actions: [], initial: '检查未完成' };
const online = { op: 'online', downloads: 1 };
const local = { op: 'local' };
const send = { uploads: 1, installs: 1 };

const cases = [
  ['small screen', { width: 320 }],
  ['wide screen', { width: 1280 }],
  ['unsupported UI notice', { width: 375, linked: false }],
  ['missing entry state', { width: 360, linked: 'missing' }],
  ['native component present', { ...native, system: 1 }],
  ['native service running', { ...native, running: 1, installed: 1 }],
  ['internal Docker package', { ...native, version: '1.1.23', kind: 'internal' }],
  ['duplicate components', { ...native, version: '1.1.23', duplicate: true }],
  ['existing system plus external record', { ...native, version: '1.1.24', system: 1, engine: 'owned' }],
  ['conflicting native files', { ...native, engine: 'conflict' }],
  ['running engine without metadata', { ...native, engine: 'running' }],
  ['market occupied without owner', { ...native, installed: 1, engine: 'free' }],
  ['confirmed empty directory', { installed: 1, engine: 'empty' }],
  ['confirmed plugin links after interruption', { installed: 1, engine: 'owned' }],
  ['unrecognized ownership', { ...unknown, engine: 'unknown' }],
  ['unknown capacity estimate', { tmpFree: -1, spaceLabel: '未知' }],
  ['invalid free space', { ...unknown, tmpFree: -2 }],
  ['insufficient temporary space', {
    tmpFree: 1024, initial: '安装空间不足', actions: [], hint: '临时空间', spaceLabel: '1.0 MiB', width: 320
  }],
  ['insufficient plugin storage', { cacheFree: 12, initial: '安装空间不足', actions: [], hint: '插件存储' }],
  ['install still running', { diagnostic: 'installing', initial: '正在安装 Docker', actions: [] }],
  ['preflight failed', { ...unknown, fail: 'plugin_dockerentry', hint: '安装环境检查' }],
  ['previous version enabled', { ...previous, enabled: 'yes', status: 1 }],
  ['previous version enabled but idle', { ...previous, enabled: 'yes' }],
  ['previous version disabled but running', { ...previous, status: 1 }],
  ['previous version disabled but path occupied', { ...native, version: '1.1.23', engine: 'conflict' }],
  ['previous version stopped with owned engine', { ...upgrade }],
  ['previous 1.1.25 stopped', { ...upgrade, version:'1.1.25', initial:'可更新 Docker v1.1.25' }],
  ['previous 1.1.26 stopped', { ...upgrade, version:'1.1.26', initial:'可更新 Docker v1.1.26' }],
  ['previous 1.1.26 running', { ...previous, version:'1.1.26', engine:'running' }],
  ['previous version stopped with empty directory', { ...upgrade, engine: 'empty' }],
  ['previous version still enabled', { ...previous, version: '1.1.24', enabled: 'yes' }],
  ['previous version still active', { ...previous, version: '1.1.24', engine: 'running' }],
  ['previous version service unknown', { ...unknown, version: '1.1.24', enabled: 'unknown' }],
  ['previous version requires exact external type', { ...native, version: '1.1.24', kind: '' }],
  ['previous version upgrade', { ...local, ...upgrade, ...send, end: installed }],
  ['same version failed Compose', { ...repair, compose: 0, diagnostic: 'compose', hint: 'Compose' }],
  ['same version needs repair despite previous success', { ...repair, compose: 0 }],
  ['same version needs repair despite functioning Compose', { ...repair, diagnostic: 'cache' }],
  ['same version cannot repair while enabled', {
    ...managed, enabled: 'yes', diagnostic: 'runtime', initial: '请先停用 Docker'
  }],
  ['same version repair confirmed', { ...local, ...repair, ...send, compose: 0, diagnostic: 'components', end: installed }],
  ['previous version with active market', { ...previous, installed: 1, running: 1 }],
  ['previous version update cancelled', { ...update, width: 320, op: 'cancel' }],
  ['current version ready', { ...managed, running: 1, installed: 1, ready: 1, initial: 'Docker 已就绪' }],
  ['dedicated disk needed', { ...managed, hint: '工作盘' }],
  ['network missing', {
    ...managed, running: 1, installed: 1, engineReady: 1, networkReady: 0,
    initial: '应用市场网络未就绪', hint: '工作盘', width: 320
  }],
  ['network unavailable overrides stale ready flag', {
    ...managed, running: 1, installed: 1, ready: 1, networkReady: 0,
    initial: '应用市场网络未就绪', hint: '同名网络', width: 1280
  }],
  ['inactive engine uses setup guidance', { ...managed, networkReady: 0, hint: '工作盘' }],
  ['newer version protected', { ...managed, version: '1.1.99', initial: '已安装 Docker v1.1.99' }],
  ['running newer version protected', {
    ...managed, version: '1.2.0', running: 1, installed: 1, ready: 1, initial: 'Docker 已就绪'
  }],
  ['legacy response', { legacy: true }],
  ['invalid manifest', { ...unknown, badManifest: true }],
  ['plugin list error', { ...unknown, fail: 'plugins' }],
  ['native component error', { ...unknown, fail: 'docker' }],
  ['market status error', { ...unknown, fail: 'appmarket' }],
  ['previous version status error', { ...unknown, version: '1.1.23', fail: 'docker_server' }],
  ['runtime error', { ...unknown, version: current, runtimeFail: true }],
  ['malformed installed flag', { ...unknown, installed: '0' }],
  ['unexpected installed flag', { ...unknown, installed: 2 }],
  ['runtime flag is string zero', { ...managed, running: 1, installed: 1, ready: '0' }],
  ['runtime flag is numeric zero', { ...managed, running: 1, installed: 1, ready: 0 }],
  ['unknown older version protected', { ...managed, version: '1.1.22', initial: '已安装 Docker v1.1.22' }],
  ['HTTP failure', { ...online, download: 'http-error', end: '下载未完成', finalHint: 'HTTP 503' }],
  ['cancel download', { ...online, download: 'cancel', end: '下载未完成', finalHint: '取消' }],
  ['network failure', { ...online, download: 'abort', end: '下载未完成' }],
  ['download exceeds manifest by one byte', { ...online, download: 'oversized', end: '下载未完成' }],
  ['corrupt download', { ...online, download: 'corrupt', end: '校验未完成', finalHint: 'SHA-256' }],
  ['corrupt local file', { ...local, download: 'corrupt', end: '校验未完成', finalHint: 'SHA-256' }],
  ['truncated local file', { ...local, download: 'short', end: '校验未完成', finalHint: '大小' }],
  ['native component appears during download', { ...online, change: 'native', end: '检测到系统 Docker' }],
  ['newer version appears during download', { ...online, change: 'newer', end: '已安装 Docker v1.1.99' }],
  ['status unavailable after download', { ...online, change: 'error', end: '检查未完成' }],
  ['upload failed', { ...local, uploads: 1, uploadFail: true, end: '上传未完成', finalHint: '37' }],
  ['upload rejected by HTTP server', { ...local, uploads: 1, uploadHTTP: 413, end: '上传未完成', finalHint: 'HTTP 413' }],
  ['invalid upload response', { ...local, uploads: 1, malformedUpload: true, end: '上传未完成' }],
  ['install failed', { ...local, ...send, installFail: true, end: '安装未完成' }],
  ['installed version missing after install', { ...local, ...send, stale: true, end: '安装未完成' }],
  ['component check after successful reply', { ...local, ...send, after: 'components', end: '安装未完成', finalHint: '组件' }],
  ['Compose check after successful reply', { ...local, ...send, afterCompose: 0, end: '安装未完成', finalHint: 'Compose' }],
  ['ownership check after successful reply', { ...local, ...send, afterEngine: 'free', end: '安装未完成' }],
  ['cache check after successful reply', { ...local, ...send, after: 'cache', end: '安装未完成', finalHint: '插件存储' }],
  ['failed call but installation confirmed', { ...local, ...send, installHTTP: 504, end: installed }],
  ['version alone is not proof after timeout', { ...local, ...send, installHTTP: 504, after: 'runtime', end: '安装未完成' }],
  ['online simulation', { ...online, ...send, end: installed }],
  ['confirmed upgrade simulation', { ...local, ...update, ...send, end: installed }],
  ['full package SHA-256 in browser', { ...local, ...send, real: true, end: installed }]
];

async function test(browser, options) {
  const c = { width: 390, op: 'none', initial: '尚未安装 Docker', actions: ['install', 'choose'], ...options };
  const context = await browser.newContext({ viewport: { width: c.width, height: 830 }, serviceWorkers: 'block' });
  const counters = { downloads: 0, uploads: 0, installs: 0 };
  const problems = [];
  let version = c.version;
  let dialogs = 0;
  const meta = c.real || c.op === 'none' ? manifest : sampleManifest;
  const bytes = c.download === 'corrupt' ? corrupt : c.download === 'short' ? sample.subarray(1) : sample;

  async function intercept(route) {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const json = data => route.fulfill({ json: data });
    const reply = data => json(c.legacy ? { Result: 10000, Data: data } : { code: 0, results: data });
    const reject = () => {
      problems.push('Unexpected request ' + req.method() + ' ' + p);
      return route.abort();
    };

    if (req.url() === download && req.method() === 'GET') {
      counters.downloads++;
      if (c.download === 'abort') return route.abort();
      if (c.download === 'cancel') return;
      return route.fulfill({
        status: c.download === 'http-error' ? 503 : 200,
        body: c.download === 'oversized' ? Buffer.concat([sample, Buffer.of(0)]) : bytes,
        contentType: 'application/octet-stream',
        headers: { 'Access-Control-Allow-Origin': origin }
      });
    }
    if (url.origin !== origin) return reject();
    if (req.method() === 'GET') {
      if (web.has(p)) return route.fulfill(web.get(p));
      if (p === '/favicon.ico') return route.fulfill({ status: 204 });
      if (p === root + 'docker-package.json') return json(c.badManifest ? { ...meta, sha256: 'bad' } : meta);
      if (p === root + 'entry-state.json') {
        return c.linked === 'missing' ? route.fulfill({ status: 404 }) : json({ linked: c.linked !== false });
      }
      return reject();
    }

    if (req.method() !== 'POST') return reject();
    if (p === '/Action/upload') {
      counters.uploads++;
      if (c.uploadHTTP) return route.fulfill({ status: c.uploadHTTP });
      if (c.malformedUpload) return route.fulfill({ contentType: 'text/plain', body: 'invalid' });
      return c.uploadFail ? json({ code: 37 }) : reply({});
    }
    if (p !== '/Action/call') return reject();
    const { func_name, action, param } = req.postDataJSON();
    if (func_name === 'plugin_pgstore' && action === 'install') {
      counters.installs++;
      if (c.installFail) return json({ code: 32 });
      if (!c.stale) version = current;
      if (c.installHTTP) return route.fulfill({ status: c.installHTTP });
      return reply({});
    }
    if (action !== 'show') return reject();
    const change = counters.downloads ? c.change : null;
    if (c.fail === func_name || change === 'error') return json({ code: 2 });
    switch (func_name + '/' + param.TYPE) {
      case 'plugins/data': {
        const v = change === 'newer' ? '1.1.99' : version;
        const data = v ? [{ name: 'docker', version: v, type: c.kind ?? 'external' }] : [];
        if (c.duplicate) data.push({ ...data[0] });
        return reply({ data });
      }
      case 'docker/docker_status':
        return reply({ docker_status: change === 'native' ? 1 : c.system || 0 });
      case 'appmarket/containterd_status':
        return reply({ is_installed: c.installed ?? 0, is_running: c.running ?? 0 });
      case 'plugin_dockerentry/preflight':
        return reply({
          tmp_free_kb: c.tmpFree ?? 512000, tmp_required_kb: 330000,
          ipk_free_kb: c.cacheFree ?? 524288, ipk_required_kb: 86000,
          engine_state: counters.installs ? c.afterEngine ?? 'owned' : c.engine ?? (version ? 'owned' : 'free'),
          status_code: counters.installs ? c.after ?? 'ready' : c.diagnostic ?? (version === current ? 'ready' : 'none')
        });
      case 'docker_server/status,data,disks':
        return reply({ status: c.status || 0, data: [{ enabled: c.enabled || 'no' }], disks: [] });
      case 'docker_server/runtime':
        if (c.runtimeFail) return json({ code: 2 });
        return reply({
          market_ready: c.ready ?? 0, compose_ready: counters.installs ? c.afterCompose ?? 1 : c.compose ?? 1,
          storage_ready: c.ready ?? 0,
          engine_ready: c.engineReady ?? c.ready ?? 0, network_ready: c.networkReady ?? c.ready ?? 0
        });
      default:
        return reject();
    }
  }

  try {
    await context.route('**/*', intercept);
    const page = await context.newPage();
    page.setDefaultTimeout(c.real ? 60000 : 8000);
    page.on('pageerror', e => problems.push(e.message));
    page.on('dialog', async dialog => {
      dialogs++;
      if (c.op === 'cancel') await dialog.dismiss();
      else await dialog.accept();
    });
    const settled = () => page.waitForFunction(() => !document.querySelector('#refresh').disabled &&
      !document.querySelector('#status').textContent.startsWith('正在检查'));
    const text = id => page.locator('#' + id).innerText();
    const actions = () => page.locator('.actions > :visible').evaluateAll(els => els.map(el => el.id));
    await page.goto(entry);
    await settled();
    assert.equal(await text('status'), c.initial);
    assert.deepEqual(await actions(), c.actions);
    if (c.hint) assert((await text('hint')).includes(c.hint));
    if (c.spaceLabel) assert((await text('space')).includes(c.spaceLabel));
    if (c.linked !== undefined) assert(await page.locator('#notice').isVisible());
    if (c.op === 'online' || c.op === 'cancel') await page.locator('#install').click();
    if (c.download === 'cancel') await page.locator('#cancel').click();
    if (c.op === 'local') {
      await page.locator('#file').setInputFiles(c.real ? engine : {
        name: meta.file, mimeType: 'application/octet-stream', buffer: bytes
      });
    }
    if (c.op !== 'none') await settled();
    if (c.end) assert.equal(await text('status'), c.end);
    if (c.finalHint) assert((await text('hint')).includes(c.finalHint));
    if (c.uploadFail || c.installFail || c.stale) assert(!(await actions()).includes('install'));
    if (c.download === 'oversized') assert(await page.locator('#choose').isEnabled());
    assert.equal(dialogs, c.version && c.op !== 'none' ? 1 : 0);
    for (const k of Object.keys(counters)) assert.equal(counters[k], c[k] || 0, 'Unexpected ' + k);
    assert.equal(page.url(), entry);
    if (await page.locator('#info').isVisible()) await page.locator('#info summary').click();
    const clipped = await page.evaluate(() => {
      const fields = document.querySelectorAll('.actions > *:not([hidden]),nav > *,#info:not([hidden]) code');
      const issues = Array.from(fields).filter(el => {
        const rect = el.getBoundingClientRect();
        return rect.left < -1 || rect.right > innerWidth + 1 ||
          el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      }).map(el => el.id);
      if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('page width');
      return issues;
    });
    assert.deepEqual(clipped, []);
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
}

async function main() {
  console.log(matches[0], sha256(fs.readFileSync(helper)));
  console.log(manifest.file, manifest.sha256);
  // Use a non-routing proxy as a second guard in addition to intercepting every request.
  const browser = await chromium.launch({ headless: true, proxy: { server: 'http://127.0.0.1:9' } });
  let passed = 0;
  try {
    for (const [name, options] of cases) {
      try {
        await test(browser, options);
        passed++;
      } catch (error) {
        console.error('FAIL', name, error.message);
      }
    }
  } finally {
    await browser.close();
  }
  console.log('Docker installer offline tests:', passed, '/', cases.length);
  if (passed !== cases.length) process.exitCode = 1;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
