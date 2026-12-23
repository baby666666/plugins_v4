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
const web = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['install.js', 'text/javascript'],
  ['direct.js', 'text/javascript'],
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
const update = { version: '1.1.23', actions: ['install', 'manage'], initial: '可更新 Docker v1.1.23' };
const upgrade = { ...update, version: '1.1.24', initial: '可更新 Docker v1.1.24', installed: 1 };
const repair = { version: current, actions: update.actions, initial: '可修复 Docker v' + current };
const unknown = { actions: [], initial: '检查未完成' };
const online = { op: 'online', starts: 1 };
const taskFailure = { ...online, end: '路由器安装未完成' };
const local = { op: 'local' };
const send = { uploads: 1, installs: 1 };
const capacity = {
  online_free_kb: 320000, online_required_kb: 260000,
  online_cache_free_kb: 180000, online_cache_required_kb: 78000
};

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
  ['distinct router estimates at exact threshold', {
    sizes:{ ...capacity, online_free_kb:260000, online_cache_free_kb:78000 }, spaceLabel:'253.9 MiB', width:320
  }],
  ['incomplete router estimate', { ...unknown, sizes:{online_free_kb: 1000} }],
  ['only router download fits', {
    ...online, sizes:capacity, tmpFree:1024, blocked:'choose', capacityHint:'手动离线安装的临时空间不足',
    end:installed, width:320
  }],
  ['only local IPK fits', {
    ...local, ...send, sizes:{...capacity, online_cache_free_kb:2048}, blocked:'install',
    capacityHint:'在线安装的安装包缓存不足', end:installed
  }],
  ['neither fits', {
    sizes:{...capacity, online_free_kb:1}, cacheFree:1, initial:'安装空间不足',
    hint:'安装目录不足', actions:[]
  }],
  ['router space changed before start', {
    op:'online', sizes:capacity, laterSizes:{...capacity, online_free_kb:8}, end:'尚未安装 Docker',
    finalHint:'请释放空间'
  }],
  ['local upload space changed before start', {
    ...local, sizes:capacity, laterSizes:{tmp_free_kb:8}, end:'尚未安装 Docker'
  }],
  ['staged bytes do not count against a running task', {
    ...online, sizes:capacity, reload:true, staged:true, end:installed
  }],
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
  ...[320, 1280].flatMap(width => [
    ['router downloads in background at ' + width, {
      ...online, width, checkStages:true, steps:['checking','downloading','verifying','installing','done'], end:installed
    }],
    ['retry from router cache at ' + width, {
      ...online, width, retry:true, starts:2, checkStages:true, steps:['rechecking','installing','done'], end:installed
    }],
    ['manual offline file selection at ' + width, { ...local, ...send, width, end:installed }]
  ]),
  ['router downloads after cache recheck', {
    ...online, checkStages:true, steps:['rechecking','downloading','verifying','installing','done'], end:installed
  }],
  ['refresh during router download', { ...online, reload:true, doubleClick:true, end:installed }],
  ['application market close and reopen', { ...online, marketReopen:true, width:320 }],
  ['reattach on page open without start', { reattach:true, initial:installed, actions:['manage'] }],
  ['job started in another window', { op:'online', race:true, end:installed }],
  ['cancel router download', { ...online, stops:1, end:'下载已取消' }],
  ['cancel not available while installing', { ...online, checkInstall:true, steps:['installing','done'], end:installed }],
  ['download failure', { ...taskFailure, error:'network', finalHint:'联网' }],
  ['router DNS failure', { ...taskFailure, error:'dns', finalHint:'DNS' }],
  ['router IPK unavailable', { ...taskFailure, error:'source', finalHint:'软件源' }],
  ['router timeout', { ...taskFailure, error:'timeout', finalHint:'下载超时' }],
  ['router TLS error', { ...taskFailure, error:'tls', finalHint:'HTTPS' }],
  ['router certificate error', { ...taskFailure, error:'certificate', finalHint:'系统时间', width:320 }],
  ['interrupted job', { ...taskFailure, error:'interrupted', finalHint:'中断' }],
  ['router hash mismatch', { ...taskFailure, error:'hash', finalHint:'SHA-256' }],
  ['failed job visible after reopening', { historical:'hash', initial:'路由器安装未完成', hint:'SHA-256' }],
  ['stale failure hidden after repair', { ...managed, historical:'hash' }],
  ['router size mismatch', { ...taskFailure, error:'size', finalHint:'大小' }],
  ['router storage check', { ...taskFailure, error:'space', finalHint:'空间' }],
  ['router stopped upgrade', { ...taskFailure, error:'active', finalHint:'停用' }],
  ['another installer is busy', { ...taskFailure, error:'busy', finalHint:'正在进行' }],
  ['conditions changed before commit', { ...taskFailure, error:'changed', finalHint:'重新确认' }],
  ['router command timeout but job started', { ...online, lostStart:true, end:installed }],
  ['router rejects start', { ...online, deny:true, end:'未确认路由器任务', finalHint:'HTTP 403' }],
  ['one poll lost', { ...online, loss:1, end:installed }],
  ['connection lost while polling', { ...online, loss:3, end:'无法读取安装进度', finalHint:'任务可能仍在运行' }],
  ['online task old-version upgrade', { ...online, ...upgrade, end:installed }],
  ['router task legacy API', { ...online, legacy:true, end:installed }],
  ['stale version after router install', { ...online, stale:true, end:'安装未完成' }],
  ['bad Compose after router install', { ...online, afterCompose:0, end:'安装未完成' }],
  ['bad ownership after router install', { ...online, afterEngine:'free', end:'安装未完成' }],
  ['unsupported router task state', { ...unknown, badTask:true }],
  ['corrupt local file', { ...local, download: 'corrupt', end: '校验未完成', finalHint: 'SHA-256' }],
  ['truncated local file', { ...local, download: 'short', end: '校验未完成', finalHint: '大小' }],
  ['native component appears before start', { op:'online', change: 'native', end: '检测到系统 Docker' }],
  ['newer version appears before start', { op:'online', change: 'newer', end: '已安装 Docker v1.1.99' }],
  ['status unavailable before start', { op:'online', change: 'error', end: '检查未完成' }],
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
  ['online simulation', { ...online, end: installed }],
  ['confirmed upgrade simulation', { ...local, ...update, ...send, end: installed }],
  ['full package SHA-256 in browser', { ...local, ...send, real: true, end: installed }]
];

async function test(browser, options) {
  const c = { width: 390, op: 'none', initial: '尚未安装 Docker', actions: ['install'], ...options };
  const context = await browser.newContext({
    viewport: { width: c.width, height: 830 }, serviceWorkers: 'block',
    isMobile: c.width < 700, hasTouch: c.width < 700, acceptDownloads: false
  });
  const counters = { starts: 0, stops: 0, uploads: 0, installs: 0 };
  const problems = [];
  let version = c.version;
  let preflights = 0, losses = c.loss || 0, release = !c.reload && !c.marketReopen;
  let step = c.historical ? 'error' : 'idle';
  const steps = [...(c.steps || (c.reattach || c.race ? ['downloading','done'] : ['done']))];
  let dialogs = 0, choosers = 0, fileSelected = false;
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

    // Any request to an Internet host, even the package's published URL, fails.
    if (url.origin !== origin) return reject();
    if (req.method() === 'GET') {
      if (c.marketReopen && p === '/') {
        return route.fulfill({contentType:'text/html', body:`
          <button id="open">Open</button>
          <script type="module">
          import {prepareDocker} from '/plugins/dockerentry/direct.js';
          const first = {code:0,results:{is_installed:0,is_running:0}};
          document.getElementById('open').onclick = () => {
            window.pending = prepareDocker(async () => first, first);
          };
          </script>`});
      }
      if (c.marketReopen && p === '/static/js/index-DlW6M3iE.js') {
        return route.fulfill({contentType:'text/javascript', body:`
          export async function b(url, data) {
            const r = await fetch(url, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)});
            return r.json();
          }`});
      }
      if (c.marketReopen && p === '/plugins/docker/index.html' && url.search === '?from=marketsetup') {
        return route.fulfill({contentType:'text/html; charset=utf-8', body:'<html data-ik-plugin="docker"><body><h1>Docker 容器管理</h1></body></html>'});
      }
      if (p === root + 'install.js' && url.search !== '?v=1.0.7') return reject();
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
      if (c.op !== 'local' || !fileSelected) return reject();
      counters.uploads++;
      if (c.uploadHTTP) return route.fulfill({ status: c.uploadHTTP });
      if (c.malformedUpload) return route.fulfill({ contentType: 'text/plain', body: 'invalid' });
      return c.uploadFail ? json({ code: 37 }) : reply({});
    }
    if (p !== '/Action/call') return reject();
    if (req.postDataBuffer().length > 512) return reject();
    const { func_name, action, param } = req.postDataJSON();
    if (func_name === 'plugin_pgstore' && action === 'install') {
      if (c.op !== 'local' || !fileSelected || counters.uploads !== 1) return reject();
      counters.installs++;
      if (c.installFail) return json({ code: 32 });
      if (!c.stale) version = current;
      if (c.installHTTP) return route.fulfill({ status: c.installHTTP });
      return reply({});
    }
    if (func_name === 'plugin_dockerentry' && ['start','stop'].includes(action)) {
      if (c.op !== 'online' || JSON.stringify(param) !== '{}') return reject();
      if (action === 'start') {
        counters.starts++;
        if (c.deny) return route.fulfill({ status:403 });
        if (c.lostStart) return route.abort();
      } else {
        if (step !== 'downloading') return reject();
        counters.stops++;
      }
      return reply({});
    }
    if (action !== 'show') return reject();
    const change = preflights > 1 ? c.change : null;
    if (c.fail === func_name || change === 'error') return json({ code: 2 });
    const committed = () => counters.installs > 0 || step === 'done';
    switch (func_name + '/' + param.TYPE) {
      case 'plugins/data': {
        const v = change === 'newer' ? '1.1.99' : version;
        const data = v ? [{ name: 'docker', version: v, type: c.kind ?? 'external' }] : [];
        if (c.duplicate) data.push({ ...data[0] });
        if (c.marketReopen) data.push({ name:'dockerentry', type:'external' });
        return reply({ data });
      }
      case 'docker/docker_status':
        return reply({ docker_status: change === 'native' ? 1 : c.system || 0 });
      case 'appmarket/containterd_status':
        return reply({ is_installed: c.installed ?? 0, is_running: c.running ?? 0 });
      case 'plugin_dockerentry/preflight': {
        preflights++;
        if ((counters.starts && !c.deny) || c.reattach || (preflights > 1 && c.race)) {
          if (losses > 0) { losses--; return route.abort(); }
          if (counters.stops) step = 'cancelled';
          else if (c.error || (c.retry && counters.starts === 1)) step = 'error';
          else if (!release || c.stops) step = 'downloading';
          else step = steps.shift() || 'done';
          if (step === 'done' && !c.stale) version = current;
        }
        return reply({
          tmp_free_kb: c.tmpFree ?? 512000, tmp_required_kb: 330000,
          ipk_free_kb: c.cacheFree ?? 524288, ipk_required_kb: 86000,
          ...c.sizes,
          ...(preflights > 1 ? c.laterSizes : {}),
          ...(c.staged && step === 'downloading' ? { online_cache_free_kb:8, tmp_free_kb:8 } : {}),
          online_status:c.badTask ? 'unexpected' : step,
          online_error:c.retry && step === 'error' ? 'install' : c.error || c.historical || 'none',
          online_bytes:step === 'downloading' ? Math.floor(meta.bytes / 2) : 0,
          engine_state: committed() ? c.afterEngine ?? 'owned' : c.engine ?? (version ? 'owned' : 'free'),
          status_code: committed() ? c.after ?? 'ready' : c.diagnostic ?? (version === current ? 'ready' : 'none')
        });
      }
      case 'docker_server/status,data,disks':
        return reply({ status: c.status || 0, data: [{ enabled: c.enabled || 'no' }], disks: [] });
      case 'docker_server/runtime':
        if (c.runtimeFail) return json({ code: 2 });
        return reply({
          market_ready: c.ready ?? 0, compose_ready: committed() ? c.afterCompose ?? 1 : c.compose ?? 1,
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
    context.on('page', () => problems.push('Unexpected browser window'));
    page.on('download', () => problems.push('Unexpected browser download'));
    page.on('filechooser', () => { choosers++; if (c.op !== 'local') problems.push('Unexpected file chooser'); });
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
    const actions = () => page.locator('section > .actions > :visible').evaluateAll(els => els.map(el => el.id));
    async function assertFolded() {
      assert.equal(await page.locator('#info').evaluate(el => el.open), false);
      assert(await page.locator('#choose').isHidden());
      assert(await page.locator('#download').isHidden());
      assert.doesNotMatch(await page.locator('body').innerText(), /上传|本地 IPK|下载离线安装包/);
    }
    if (c.marketReopen) {
      await page.goto(origin + '/#/applicationMarket');
      const frame = page.frameLocator('dialog iframe');
      await page.click('#open');
      await frame.locator('#install').click();
      await frame.locator('#cancel').waitFor();
      await page.locator('dialog button').click();
      assert.equal(await page.evaluate(() => window.pending), null);
      await page.click('#open');
      await frame.locator('#cancel').waitFor();
      assert((await frame.locator('#status').innerText()).includes('路由器正在下载'));
      assert(await frame.locator('#install').isHidden());
      release = true;
      await frame.getByText('Docker 容器管理').waitFor();
      assert.deepEqual(counters, { starts:1, stops:0, uploads:0, installs:0 });
      assert.deepEqual(problems, []);
      return;
    }
    await page.goto(entry);
    await settled();
    assert.equal(await text('status'), c.initial);
    assert.deepEqual(await actions(), c.actions);
    await assertFolded();
    if (c.actions.includes('install')) {
      assert.match(await text('install'), /^由路由器(安装|更新|修复) Docker$/);
      assert.equal(await page.locator('#info summary').innerText(), '手动离线安装');
    }
    if (c.hint) assert((await text('hint')).includes(c.hint));
    if (c.spaceLabel) assert((await text('space')).includes(c.spaceLabel));
    if (c.blocked) {
      assert(await page.locator('#' + c.blocked).isDisabled());
      assert(await page.locator('#' + (c.blocked === 'choose' ? 'install' : 'choose')).isEnabled());
      const hint = c.blocked === 'choose' ? '#info #localHint' : '#capacityHint';
      assert((await page.locator(hint).textContent()).includes(c.capacityHint));
    }
    if (c.linked !== undefined) assert(await page.locator('#notice').isVisible());
    if (c.op === 'online' || c.op === 'cancel') await page.locator('#install').click();
    if (c.doubleClick) await page.evaluate(() => document.querySelector('#install').click());
    if (c.retry) {
      await settled();
      assert.equal(await text('status'), '路由器安装未完成');
      await assertFolded();
      assert.deepEqual(counters, { starts:1, stops:0, uploads:0, installs:0 });
      await page.locator('#install').click();
    }
    if (c.checkStages) {
      const titles = {
        checking:'检查安装条件', downloading:'下载', rechecking:'校验已有安装包',
        verifying:'校验 SHA-256', installing:'安装 Docker'
      };
      for (const stage of c.steps.slice(0, -1)) {
        await page.locator('#status').filter({ hasText:'路由器正在' + titles[stage] }).waitFor();
        assert.match(await text('hint'), /手机可关闭此页/);
        if (stage === 'rechecking') assert.match(await text('hint'), /直接安装/);
        if (stage === 'verifying') assert.match(await text('hint'), /自动安装/);
        assert.equal(await page.locator('#cancel').isVisible(), stage === 'downloading');
        assert(await page.locator('#info').isHidden());
        await assertFolded();
      }
    }
    if (c.reload || c.stops) {
      await page.locator('#cancel').waitFor();
      assert((await text('status')).includes('路由器正在下载'));
      assert.equal(await page.locator('#bar').evaluate(e => e.value), 49);
      if (c.staged) {
        assert(await page.locator('#capacityHint').isHidden());
        assert.equal(await page.locator('#space .short').count(), 0);
        assert(!(await text('space')).includes('预计需要'));
      }
      if (c.reload) {
        await page.reload();
        await page.locator('#cancel').waitFor();
        assert.equal(counters.starts, 1);
        release = true;
      } else await page.locator('#cancel').click();
    }
    if (c.checkInstall) {
      await page.getByText('路由器正在安装 Docker').waitFor();
      assert(await page.locator('#cancel').isHidden());
    }
    if (c.op === 'local') {
      await page.locator('#info summary').click();
      assert(await page.locator('#info #choose').isVisible());
      assert(await page.locator('#info #download').isVisible());
      assert.equal(await page.locator('#download').getAttribute('href'), 'https://baby666666.github.io/plugins_v4/ipk/' + meta.file);
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#choose').click()]);
      assert.deepEqual(counters, { starts:0, stops:0, uploads:0, installs:0 });
      fileSelected = true;
      await chooser.setFiles(c.real ? engine : {
        name: meta.file, mimeType: 'application/octet-stream', buffer: bytes
      });
    }
    if (c.op !== 'none') await settled();
    if (c.op === 'online') await assertFolded();
    assert.equal(choosers, c.op === 'local' ? 1 : 0);
    if (c.end) assert.equal(await text('status'), c.end);
    if (c.finalHint) assert((await text('hint')).includes(c.finalHint));
    if (c.uploadFail || c.installFail || c.stale) assert(!(await actions()).includes('install'));
    if (c.error === 'network') assert(await page.locator('#choose').isEnabled());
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
