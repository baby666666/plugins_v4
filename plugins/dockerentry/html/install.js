(() => {
  'use strict';
  const source = new URLSearchParams(location.search).get('from');
  const embedded = source === 'docker' || source === 'marketsetup';
  const el = id => document.getElementById(id);
  const base = 'https://baby666666.github.io/plugins_v4/ipk/';
  const offline = '可下载下方的离线安装包，再选择本地 IPK。';
  const stages = {
    none: '', ready: '',
    installing: '安装程序尚未完成。请稍后刷新状态，期间不要重复上传。',
    components: '安装包未完整解压或组件缺失。请检查临时空间并重新下载。',
    space: '安装时空间不足。请检查下方临时空间和插件存储。',
    conflict: '检测到已有 Docker 组件。请确认系统及其他插件的状态。',
    active: 'Docker 正在使用中。请先备份并手动停止容器和服务。',
    cache: '插件包未能保存。请检查插件存储挂载、剩余空间和写入状态。',
    compose: 'Docker Compose 检查未通过，请检查插件版本或修复安装。',
    runtime: 'Docker 运行环境检查未通过，请检查插件日志及磁盘。'
  };
  let pkg, busy = false, previous = null;
  const mib = bytes => (bytes / 1048576).toFixed(1) + ' MiB';
  function show(title, hint = '', klass = '') {
    el('state').className = klass;
    el('status').textContent = title;
    el('hint').textContent = hint;
    el('bar').hidden = true;
  }
  function progress(stage, loaded, size, hint = '请保持本页打开，期间请勿进行其他上传。') {
    const percent = Math.min(100, Math.floor(100 * loaded / size));
    show(stage + '  ' + percent + '%', hint);
    el('bar').value = percent;
    el('bar').hidden = false;
  }
  function lock(value) {
    busy = value;
    for (const id of ['install','refresh','choose','file']) el(id).disabled = value;
    for (const id of ['back','manage','system']) el(id).setAttribute('aria-disabled', String(value));
  }
  function clearActions() {
    previous = null;
    for (const id of ['choose','install','manage','system']) el(id).hidden = true;
  }
  function httpReason(status) {
    if (status === 413) return '上传文件超过请求大小限制。请检查管理入口或反向代理的上传上限。';
    if (status === 507) return '存储空间不足。请检查临时空间和插件存储。';
    if (status === 401 || status === 403) return '请检查当前管理权限并刷新。';
    if (status === 504 || status === 408) return '请求超时。请刷新状态，避免重复操作。';
    return '请检查网络并重试。';
  }
  function request(path, body, label) {
    const download = path.startsWith(base);
    const upload = body instanceof FormData;
    const installing = body?.action === 'install';
    const action = label || (download ? '下载安装包' : upload ? '上传安装包' : installing ? '安装插件' : '读取清单');
    const retry = download ? offline : '请检查管理连接并刷新状态。';
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      let timer, last = Date.now(), loaded = 0;
      const finish = (fn, value) => {
        clearInterval(timer);
        if (download) {
          el('cancel').onclick = null;
          el('cancel').hidden = true;
        }
        fn(value);
      };
      const fail = msg => finish(reject, new Error(msg));
      function halt(msg) {
        // Progress can fire after the final chunk, when abort alone no longer emits onabort.
        fail(msg);
        x.abort();
      }
      x.open(body ? 'POST' : 'GET', path);
      x.timeout = download || upload ? 1800000 : installing ? 300000 : 20000;
      x.responseType = download ? 'blob' : 'json';
      if (download || upload) {
        const started = Date.now();
        let size = pkg.bytes;
        function update() {
          const idle = Math.floor((Date.now() - last) / 1000);
          if (idle >= 90 && loaded < size) return halt(action + '已连续 90 秒没有进度。' + retry);
          const elapsed = Math.floor((Date.now() - started) / 1000);
          const note = loaded >= size ? '正在等待响应，请勿重复操作。' :
            idle >= 10 ? '等待数据 ' + idle + ' 秒。' + (download ? '可取消后改用本地 IPK。' : '') : '请保持本页打开。';
          progress(action, loaded, size, mib(loaded) + ' / ' + mib(size) + '，已用 ' + elapsed + ' 秒。' + note);
        }
        if (download) {
          x.withCredentials = false;
          el('cancel').hidden = false;
          el('cancel').onclick = () => halt('下载已取消。' + offline);
        }
        (download ? x : x.upload).onprogress = event => {
          if (download && event.loaded > pkg.bytes) return halt('下载文件超出清单大小，已停止下载。请更新助手或选择匹配的离线安装包。');
          if (upload && event.total) size = event.total;
          if (event.loaded > loaded) last = Date.now();
          loaded = event.loaded;
          update();
        };
        update();
        timer = setInterval(update, 1000);
      } else if (body) x.setRequestHeader('Content-Type', 'application/json');
      x.onerror = x.onabort = () => fail(action + '连接中断。' + retry);
      x.ontimeout = () => fail(action + '超时。' + retry);
      x.onload = () => {
        const o = x.response;
        if (x.status !== 200) return fail(action + '失败（HTTP ' + x.status + '）。' + (download ? offline : httpReason(x.status)));
        if (!o || typeof o !== 'object') return fail(action + '未返回有效数据。' + retry);
        if (body) {
          const ok = o.code !== undefined ? o.code === 0 :
            Number.isInteger(o.Result) && o.Result > 0 && o.Result % 10000 === 0;
          if (!ok) {
            const code = o.code ?? o.Result;
            return fail(action + '失败' + (Number.isInteger(code) ? '（错误码 ' + code + '）' : '（响应格式异常）') +
              '。请检查管理权限、可用空间及插件日志。');
          }
        }
        finish(resolve, body ? o.results ?? o.Data ?? o.data ?? {} : o);
      };
      try {
        x.send(upload ? body : body ? JSON.stringify(body) : null);
      } catch (_) { fail(action + '未能发出。' + retry); }
    });
  }
  const call = (func_name, TYPE, label) =>
    request('/Action/call', {func_name, action:'show', param:{TYPE}}, label);
  async function metadata() {
    const q = '?v=' + Date.now();
    const p = await request('./docker-package.json' + q);
    if (!/^plugin-docker-x86_64-v\d+\.\d+\.\d+-Build\d{12}\.ipk$/.test(p.file) ||
        p.file.split('-v')[1].split('-Build')[0] !== p.version ||
        !Number.isSafeInteger(p.bytes) || p.bytes <= 0 || !/^[a-f0-9]{64}$/.test(p.sha256))
      throw new Error('安装清单无效，请更新 Docker 安装助手。');
    el('version').textContent = 'v' + p.version + ' · x86_64 · ' + (p.bytes / 1048576).toFixed(1) + ' MiB';
    el('download').href = base + p.file;
    el('filename').textContent = p.file;
    el('hash').textContent = 'SHA-256  ' + p.sha256;
    el('info').hidden = false;
    const state = await request('./entry-state.json' + q).catch(() => null);
    el('notice').hidden = state?.linked === true;
    pkg = p;
  }
  async function preflight() {
    const d = await call('plugin_dockerentry', 'preflight', '安装环境检查');
    const sizes = ['tmp_free_kb','tmp_required_kb','ipk_free_kb','ipk_required_kb'];
    if (!['free','empty','owned','running','conflict'].includes(d.engine_state) ||
        !Object.prototype.hasOwnProperty.call(stages, d.status_code) ||
        !sizes.every(key => Number.isSafeInteger(d[key]) && d[key] >= -1)) {
      throw new Error('安装环境状态不完整。请刷新，或重新安装匹配版本的 Docker 安装助手。');
    }
    const missing = [];
    const format = n => n < 0 ? '未知' : mib(n * 1024);
    for (const [part, label] of [['tmp','临时空间'],['ipk','插件存储']]) {
      const free = d[part + '_free_kb'], need = d[part + '_required_kb'];
      const low = free >= 0 && need >= 0 && free < need;
      const output = el(part + 'Space');
      output.textContent = '剩余 ' + format(free) + '，预计需要 ' + format(need);
      output.parentElement.classList.toggle('short', low);
      if (low) missing.push(label);
    }
    el('space').hidden = false;
    return {engine:d.engine_state, code:d.status_code, missing:missing.join('、')};
  }
  async function inspect() {
    const plugins = (await call('plugins', 'data', '读取插件列表')).data;
    const sys = await call('docker', 'docker_status', '读取系统 Docker 状态');
    const market = await call('appmarket', 'containterd_status', '读取应用市场状态');
    if (!Array.isArray(plugins) || ![0,1].includes(market.is_installed) ||
        ![0,1].includes(market.is_running) || !Number.isInteger(sys.docker_status)) {
      throw new Error('无法确认系统 Docker 状态，已停止安装。请检查固件和管理权限。');
    }
    const found = plugins.filter(p => p.name === 'docker');
    if (sys.docker_status !== 0 || found.length > 1 || found.some(p => p.type !== 'external')) {
      return {system:true};
    }
    const state = await preflight();
    const {engine, code} = state;
    const claimed = engine === 'owned' || engine === 'empty';
    if (engine === 'conflict' || (market.is_installed && !claimed && engine !== 'running') ||
        (!found.length && (market.is_running || engine === 'running'))) return {system:true};
    if (code === 'installing') return state;
    const active = engine === 'running' || market.is_running === 1;
    if (!found.length) {
      state.mode = 'install';
    } else {
      state.version = found[0].version;
      if (typeof state.version !== 'string' || !state.version) throw new Error('插件版本未知，无法安全更新。');
      const old = ['1.1.23','1.1.24','1.1.25','1.1.26'].includes(state.version) && state.version !== pkg.version;
      const same = state.version === pkg.version;
      // A disabled toggle alone is insufficient. Also check the service and the market.
      if (old || same) {
        const service = await call('docker_server', 'status,data,disks', '读取 Docker 服务状态');
        const config = Array.isArray(service.data) ? service.data[0] : service.data;
        if (![0,1].includes(service.status) || !['yes','no'].includes(config?.enabled)) {
          throw new Error('无法确认服务是否已停用。请打开 Docker 插件检查状态后重试。');
        }
        state.busy = active || service.status !== 0 || config.enabled !== 'no';
      }
      if (old) {
        state.mode = 'upgrade';
      } else {
        const r = await call('docker_server', 'runtime', '检查 Docker 运行环境');
        if (![0,1].includes(r.compose_ready)) throw new Error('无法确认 Docker Compose 状态，请刷新后重试。');
        state.networkMissing = r.engine_ready === 1 && r.network_ready === 0;
        state.ready = market.is_installed === 1 && market.is_running === 1 && r.market_ready === 1;
        state.startup = r.storage_ready === 0;
        state.verified = same && code === 'ready' && r.compose_ready === 1 && (engine === 'owned' || engine === 'running');
        if (same && !state.verified) state.mode = 'repair';
        if (r.engine_ready === 1) state.busy = true;
      }
    }
    state.allowed = !!state.mode && !state.busy && !state.missing && !active &&
      (engine === 'free' || claimed);
    return state;
  }
  function diagnosis(s) {
    if (s.missing) return s.missing + '不足。请先腾出空间，再刷新状态。工作盘与插件临时解包空间分开计算。';
    if (s.system) return '请使用系统入口管理现有服务。助手不会覆盖已有组件。';
    return stages[s.code] || '';
  }
  function render(s) {
    if (embedded && s.verified && s.version && !s.system) {
      location.replace('/plugins/docker/index.html?from=' + source);
      return;
    }
    previous = s;
    el('manage').hidden = !s.version;
    el('system').hidden = !s.system;
    el('choose').hidden = el('install').hidden = !s.allowed;
    el('install').textContent = s.mode === 'repair' ? '修复 Docker' : s.version ? '更新 Docker' : '安装 Docker';
    const note = diagnosis(s);
    if (s.system) show('检测到系统 Docker', note);
    else if (s.code === 'installing') show('正在安装 Docker', note, 'warn');
    else if (s.mode && s.missing) show('安装空间不足', note, 'warn');
    else if (s.allowed && !s.version) show('尚未安装 Docker', note || '在线安装或选择下方指定版本的 IPK。安装后，打开插件设置工作盘。', note ? 'warn' : '');
    else if (s.allowed && s.mode === 'repair') show('可修复 Docker v' + s.version, (note || '当前版本未通过完整性检查。') + '请先备份，再手动修复。', 'warn');
    else if (s.allowed) show('可更新 Docker v' + s.version, '请先备份配置和容器数据，更新后再启用服务。');
    else if (s.mode) show(s.mode === 'upgrade' ? '请先停用旧版 Docker' : '请先停用 Docker', '备份后手动停止容器并关闭 Docker 服务，再返回此页刷新。助手不会自动停用服务。', 'warn');
    else if (s.networkMissing) show('应用市场网络未就绪', '请稍后刷新。如刚更换工作盘，请先停用 Docker 并切回原工作盘，或在可中断网络时重启路由器。已有同名网络不会被覆盖。','warn');
    else if (s.ready) show('Docker 已就绪', '可返回应用市场，再次选择需要安装的应用。','ok');
    else if (s.version !== pkg.version) show('已安装 Docker v' + s.version, '助手不会覆盖或降级此版本，请打开插件查看状态。');
    else show('已安装 Docker v' + s.version, s.startup ? '请打开插件，选择工作盘并启用 Docker。' :
      '请打开插件启用服务。启动完成后，可从插件返回应用市场。','ok');
  }
  async function refresh() {
    if (busy) return;
    lock(true);
    clearActions();
    el('info').hidden = el('space').hidden = true;
    show('正在检查 Docker 环境');
    try {
      await metadata();
      render(await inspect());
    } catch (e) { show('检查未完成', e.message + ' 请刷新状态重试。', 'warn'); }
    finally { lock(false); }
  }
  async function verify(file) {
    if (file.size !== pkg.bytes) throw new Error('文件大小不符，请选择对应的完整安装包。');
    // HTTP management pages may not expose crypto.subtle. Hash incrementally
    // with the bundled js-sha256 to keep memory bounded on mobile.
    const hash = window.sha256.create();
    const chunk = 2 * 1024 * 1024;
    for (let i = 0; i < file.size; i += chunk) {
      hash.update(await file.slice(i, i + chunk).arrayBuffer());
      progress('校验安装包', Math.min(i + chunk, file.size), file.size);
    }
    if (hash.hex() !== pkg.sha256) throw new Error('SHA-256 校验失败，文件未上传。请重新下载对应版本。');
  }
  async function install(localFile) {
    if (busy || !previous?.allowed) return;
    if (previous.version && !confirm('确认已备份配置和容器数据，并停用容器和 Docker 服务？将重新安装 Docker v' + pkg.version + '。')) return;
    lock(true);
    const before = previous;
    let phase = '下载';
    try {
      const file = localFile || await request(base + pkg.file);
      phase = '校验';
      await verify(file);
      phase = '检查';
      show('复核服务与可用空间', '安装期间请勿启动 Docker 或进行其他上传。');
      const latest = await inspect();
      if (!latest.allowed || latest.version !== before.version || latest.mode !== before.mode) {
        render(latest);
        return;
      }
      const form = new FormData();
      form.append('file', file, pkg.file);
      phase = '上传';
      await request('/Action/upload', form);

      phase = '安装';
      show('正在安装 Docker', '正在解压和检查组件，请保持本页打开并避免重复上传。');
      let problem;
      try {
        await request('/Action/call', {func_name:'plugin_pgstore',action:'install',param:{}});
      } catch (e) { problem = e.message; }
      // A successful reply is insufficient. A timeout may also occur after a successful install.
      show('正在复核安装结果', '正在确认插件版本、组件归属和 Docker Compose。');
      let result;
      try {
        result = await inspect();
      } catch (e) {
        throw new Error([problem, e.message].filter(Boolean).join(' '));
      }
      if (!result.verified) {
        const reason = result.code === 'installing' ? stages.installing :
          diagnosis(result) || '没有同时确认目标版本、组件归属和 Docker Compose。请检查插件日志。';
        throw new Error([problem, reason].filter(Boolean).join(' '));
      }
      render(result);
    } catch (e) {
      const recheck = ['检查','上传','安装'].includes(phase);
      if (recheck) clearActions();
      show(phase + '未完成', e.message + (recheck ? ' 请先刷新状态再重试。' : ''), 'warn');
    } finally { lock(false); }
  }
  if (source === 'marketsetup') el('back').hidden = true;
  if (source === 'pluginmarket') {
    el('back').textContent = '‹ 返回插件市场';
    el('back').href = '/plugins/02.pgstore/index.html';
    el('back').target = '_self';
  }
  el('refresh').onclick = refresh;
  el('install').onclick = () => install();
  el('choose').onclick = () => el('file').click();
  el('file').onchange = e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) install(file);
  };
  window.addEventListener('pageshow', e => { if (e.persisted) refresh(); });
  refresh();
})();
