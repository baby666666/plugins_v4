'use strict';

// IK_VENDOR_WEB=/path/to/www node tests/docker-disk-route.cjs
// Chromium runs entirely on local fixtures. No router or management session is used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const web = process.env.IK_VENDOR_WEB || process.argv[2];
assert(web, 'Set IK_VENDOR_WEB to the 4.0.318 www directory');
const plugins = path.resolve(__dirname, '../plugins');
const docker = path.join(plugins, 'docker/html');
const origin = 'https://router.invalid';
const entry = '/plugins/docker/index.html';
const partition = '/diskManagementDiskPartition';
const files = '/diskManagementFileManagement';
const menu = JSON.parse(fs.readFileSync(path.join(web, 'json/menu.json'), 'utf8'));
const hasPath = (obj, target) => obj && typeof obj === 'object' &&
  (obj.path === target || Object.values(obj).some(child => hasPath(child, target)));
for (const route of [partition, files]) assert(hasPath(menu, route), route + ' absent from menu');

const shell = `<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0}iframe{display:block;width:100%;height:100dvh;border:none}</style>
<main id="app"></main><script type="module">
import {prepareDocker, directDocker} from '/plugins/dockerentry/direct.js';
import {cY as dom, r as react} from '/static/js/vendor-2HUtOU5e.js';
const root = document.querySelector('main');
if (location.hash === '#/applicationMarket') {
  window.polls = window.resumes = 0;
  const stopped = {code:0, results:{is_installed:1, is_running:0, upload_num:1}};
  const query = async () => { window.polls++; return stopped; };
  window.pending = prepareDocker(query, stopped).then(reply => {
    if (reply) window.resumes++;
    return reply;
  });
} else if (location.hash === '#/docker') {
  dom.createRoot(root).render(react.createElement(directDocker(react, () => null)));
} else if (location.hash === '#/plugins') {
  root.innerHTML = '<iframe src="/wrapper"></iframe>';
}
</script>`;

const api = `
export const a = globalThis;
export function g(m) { return m?.__esModule && Object.hasOwn(m, 'default') ? m.default : m; }
export async function b(url, req) {
  if (url !== '/Action/call' || req.action !== 'show' || req.func_name !== 'plugins')
    throw Error('Unexpected market request');
  return {code:0, results:{data:[{name:'docker', type:'external'}]}};
}`;

async function exercise(browser, width, mode) {
  const mobile = width < 700;
  const context = await browser.newContext({
    viewport:{width, height:820}, isMobile:mobile, hasTouch:mobile, serviceWorkers:'block'
  });
  const errors = [];
  let reads = 0;
  context.on('page', tab => tab.on('pageerror', err => errors.push(err.message)));
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname;
    const reject = () => { errors.push(req.method() + ' ' + url.href); return route.abort(); };
    if (url.origin !== origin) return reject();
    if (req.method() === 'POST' && p === '/Action/call') {
      const data = req.postDataJSON();
      if (data.action !== 'show' || data.func_name !== 'docker_server') return reject();
      reads++;
      return route.fulfill({json:{code:0, results:{data:{workdisk:'', enabled:'no'}, status:0, disks:[]}}});
    }
    if (req.method() !== 'GET') return reject();
    const html = body => route.fulfill({contentType:'text/html; charset=utf-8', body});
    if (p === '/') return html(shell);
    if (p === '/wrapper') return html('<style>body{margin:0}iframe{width:100%;height:100%;border:0}</style><iframe src="'+entry+'"></iframe>');
    if (p === entry) return html(fs.readFileSync(process.env.IK_DOCKER_HTML || path.join(docker, 'index.html')));
    if (p === '/plugins/dockerentry/direct.js') return route.fulfill({path:path.join(plugins, 'dockerentry/html/direct.js')});
    if (p === '/static/js/index-DlW6M3iE.js') return route.fulfill({contentType:'text/javascript', body:api});
    if (/^\/static\/js\/(vue|vendor-2HUtOU5e|utils-DDlePC2_|dayjs-B-de3t0u)\.js$/.test(p))
      return route.fulfill({path:path.join(web,p)});
    if (/^\/plugins\/docker\/(js\/docter\.js|css\/docker\.css|image\/[\w.-]+)$/.test(p))
      return route.fulfill({path:path.join(docker,p.slice('/plugins/docker/'.length))});
    if (p === '/favicon.ico') return route.fulfill({status:204});
    return reject();
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(4500);
    if (mode === 'applicationMarket') await page.clock.install();
    const initial = origin + (mode === 'standalone' ? entry : '/#/' + mode);
    await page.goto(initial);
    const host = mode === 'plugins' ? page.frameLocator('iframe').frameLocator('iframe')
      : mode === 'standalone' ? page : page.frameLocator('iframe');
    const toggle = host.locator('.service-state label.checkbox_power');
    const confirm = host.getByRole('button', {name:'前往设置', exact:true});
    const click = locator => mobile ? locator.tap() : locator.click();
    await toggle.waitFor();
    assert.equal(reads, 1);
    if (mode === 'applicationMarket') {
      await page.locator('dialog[open] iframe[src$="?from=marketsetup"]').waitFor();
      await page.clock.fastForward(1700);
      assert(await page.evaluate(() => window.polls > 0));
    }
    await click(toggle);
    await confirm.waitFor();
    await click(host.getByRole('button', {name:'取消', exact:true}));
    await confirm.waitFor({state:'hidden'});
    assert.equal(page.url(), initial);
    assert.equal(context.pages().length, 1);
    if (mode === 'docker') {
      for (const name of ['fileManagement', 'JumpFilemanagement']) {
        const opened = context.waitForEvent('page', {timeout:4000});
        await host.locator('#app').evaluate((el, method) => el.__vue__[method](), name);
        const tab = await opened;
        await tab.waitForLoadState('domcontentloaded');
        assert.equal(tab.url(), origin + '/#' + files, name);
        assert.equal(page.url(), initial);
        await tab.close();
      }
    }
    await click(toggle);
    await click(confirm);
    await page.waitForURL(url => /diskpartition/i.test(url.hash));
    assert.equal(page.url(), origin + '/#' + partition);
    assert.equal(context.pages().length, 1);
    if (mode === 'applicationMarket') {
      await page.locator('dialog').waitFor({state:'detached'});
      assert.equal(await page.evaluate(() => window.pending), null);
      const count = await page.evaluate(() => window.polls);
      await page.clock.fastForward(6000);
      assert.deepEqual(await page.evaluate(() => [window.polls, window.resumes]), [count, 0]);
    }
    assert.equal(reads, 1);
    assert.deepEqual(errors, []);
    console.log('PASS', width, mode);
  } catch (error) {
    console.error(width, mode, errors);
    throw error;
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_PATH || undefined,
    args:['--disable-background-networking', '--disable-sync', '--no-first-run']
  });
  try {
    for (const width of [390, 320, 1280])
      for (const mode of ['applicationMarket', 'docker', 'plugins', 'standalone'])
        await exercise(browser, width, mode);
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
