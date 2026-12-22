'use strict';

// Run with node --test tests/ikbind.cjs. Exercise the plugin's own transport
// and paginated loader without a router, network, third-party modules or DOM.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {webcrypto} = require('node:crypto');
const vm = require('node:vm');

const file = join(__dirname, '../plugins/ikbind/html/app.js');
const source = readFileSync(file, 'utf8');
const startUI = source.lastIndexOf('\nrun(load)');
assert(startUI > 0, 'Missing plugin startup');
const client = new vm.Script(source.slice(0, startUI) + `
  render = () => {};
  ({call, load, uploadConfig, syncBound, config: () => cfg});
`, {filename: file});
const generic = {code: 0, message: 'Success'};
const success = results => ({...generic, results});
const data = p => JSON.parse(Buffer.from(p.ikbdata, 'base64url').toString('utf8'));

function setup(answer) {
  const requests = [];
  async function fetch(url, options) {
    assert.equal(url, '/Action/call');
    assert.equal(options.method, 'POST');
    assert.equal(options.credentials, 'same-origin');
    const {func_name, action, param} = JSON.parse(options.body);
    assert.equal(func_name, 'plugin_ikbind');
    requests.push({action, param});
    const body = await answer(action, param, requests.length);
    return {ok: true, json: async () => body};
  }
  const api = client.runInNewContext({
    fetch, crypto: webcrypto, btoa, AbortController, TextEncoder, setTimeout, clearTimeout,
    location: {protocol: 'https:'}, window: {addEventListener() {}},
    document: {getElementById: () => ({})}
  });
  return {...api, requests, actions: () => requests.map(r => r.action)};
}

test('200 nodes, seven pages and stats all use show with the correct view', async () => {
  const nodes = Array.from({length: 200}, (_, i) => ({id: 'n' + i, name: '出口' + i}));
  const rules = nodes.map(({id}, i) => ({ip: '10.44.0.' + (10 + i), node: id}));
  const starts = [];
  const ips = rules.slice(0, 2).map(r => r.ip);
  const c = setup((op, p) => {
    assert.equal(op, 'show');
    assert.equal(p.TYPE, 'data');
    assert(!p.ikbref);
    if (!p.ikbview) return success({ok: true, rev: 8, nodeCount: 200, ruleCount: 200});
    if (p.ikbview === 'stats') {
      assert.deepEqual(data(p), {ips});
      return success({ok: true, rev: 8, stats: {[ips[0]]: {failed: 1}}});
    }
    assert.equal(p.ikbview, 'page');
    const {rev, start} = data(p);
    assert.equal(rev, 8);
    starts.push(start);
    return success({ok: true, nodes: nodes.slice(start, start+32), rules: rules.slice(start, start+32)});
  });
  await c.load();
  assert.deepEqual(starts, [0,32,64,96,128,160,192]);
  assert.deepEqual(Array.from(c.config().nodes), nodes);
  assert.deepEqual(Array.from(c.config().rules), rules);
  assert.equal((await c.call('stats', {ips})).stats[ips[0]].failed, 1);
  assert.equal(c.requests.length, 9);
});

test('generic firmware success requires a separate matching receipt for every mutation', async () => {
  const refs = new Set();
  let last;
  const c = setup((op, p) => {
    if (op === 'show') {
      assert.deepEqual(p, {TYPE: 'data', ikbview: 'receipt', ikbref: last.ref});
      return success({...last, ok: true, rev: 2});
    }
    assert.match(p.ikbref, /^[0-9a-f]{32}$/);
    assert(!refs.has(p.ikbref));
    refs.add(p.ikbref);
    assert.deepEqual(data(p), {rev: 1, label: '出口一'});
    last = {op, ref: p.ikbref};
    return generic;
  });
  const ops = ['chunk','chunk','validate','apply','rebind','repair','qprofile','probe'];
  for (const op of ops) {
    const d = await c.call(op, {rev: 1, label: '出口一'});
    assert.equal(d.rev, 2);
    assert.equal(d.op, op);
  }
  assert.deepEqual(c.actions(), ops.flatMap(op => [op, 'show']));
});

for (const [name, reply, error] of [
  ['business failure', r => success({...r, ok: false, error: '配置已变化'}), /配置已变化/],
  ['different operation', r => success({...r, op: 'rebind'}), /回执/],
  ['stale reference', r => success({...r, ref: r.ref.replace(/^./, v => v === 'a' ? 'b' : 'a')}), /回执/],
  ['missing reference', () => success({ok: true, op: 'apply'}), /回执/],
  ['empty receipt', () => generic, /回执/],
  ['receipt timeout', () => {throw new DOMException('timeout', 'AbortError')}, /超时/]
]) {
  test(name + ' rejects without repeating apply', async () => {
    let ref;
    const c = setup((op, p) => {
      if (op === 'apply') {ref = p.ikbref; return generic}
      assert.equal(p.ikbref, ref);
      assert.equal(p.ikbview, 'receipt');
      return reply({ok: true, op: 'apply', ref});
    });
    await assert.rejects(c.call('apply', {rev: 1}), error);
    assert.deepEqual(c.actions(), ['apply','show']);
  });
}

test('lost apply response and explicit firmware failure are never retried', async () => {
  for (const [reply, error] of [
    [() => {throw new Error('connection closed')}, /connection closed/],
    [() => ({code: 1, results: {ok: true}}), /系统未接受/],
    [() => success({ok: false, error: '不允许应用'}), /不允许应用/],
    [() => success({ok: true, op: 'apply', ref: 'bad'}), /回执/]
  ]) {
    const c = setup(reply);
    await assert.rejects(c.call('apply'), error);
    assert.deepEqual(c.actions(), ['apply']);
  }
});

test('direct business response does not require a second request', async () => {
  const c = setup(() => ({Data: {ok: true, rev: 4}}));
  assert.equal((await c.call('rebind')).rev, 4);
  assert.deepEqual(c.actions(), ['rebind']);
});

test('first IP enables bound mode and deleting the last IP releases it', async () => {
  const c = setup(() => success({ok: true, on: false, lan: 'bound', guard: '',
    rev: 0, nodeCount: 0, ruleCount: 0}));
  await c.load();
  const cfg = c.config();
  cfg.nodes.push({id: 'nodeA'});
  c.syncBound();
  assert.equal(cfg.on, false);
  cfg.rules.push({ip: '10.44.0.10', node: 'nodeA'});
  c.syncBound();
  assert.equal(cfg.on, true);
  cfg.rules[0].paused = true;
  c.syncBound();
  assert.equal(cfg.on, true);
  cfg.rules.pop();
  c.syncBound();
  assert.equal(cfg.on, false);
});

test('editing a disabled profile does not silently enable saved rules or switch LAN mode', async () => {
  for (const lan of ['bound', 'lan1']) {
    const c = setup((op, p) => success(p.ikbview === 'page'
      ? {ok: true, nodes: [{id: 'nodeA'}], rules: [{ip: '10.44.0.10', node: 'nodeA'}]}
      : {ok: true, on: false, lan, guard: '', rev: 3, nodeCount: 1, ruleCount: 1}));
    await c.load();
    c.config().rules.push({ip: '10.44.0.11', node: 'nodeA'});
    c.syncBound();
    assert.equal(c.config().lan, lan);
    assert.equal(c.config().on, false);
  }
});
