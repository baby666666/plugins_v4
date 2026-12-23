(() => {
  'use strict';
  const source = new URLSearchParams(location.search).get('from');
  const embedded = source === 'docker' || source === 'marketsetup';
  const el = id => document.getElementById(id);
  const base = 'https://baby666666.github.io/plugins_v4/ipk/';
  const onlineStages = {
    checking:'路由器正在检查安装条件', downloading:'路由器正在下载',
    rechecking:'路由器正在校验已有安装包',
    verifying:'路由器正在校验 SHA-256', installing:'路由器正在安装 Docker'
  };
  const onlineHints = {
    checking:'手机可关闭此页，稍后重新打开助手查看进度。请勿重启路由器。',
    rechecking:'已有安装包通过校验后，路由器将直接安装。手机可关闭此页。',
    verifying:'下载已完成，校验通过后将自动安装。手机可关闭此页。',
    installing:'校验已通过，路由器正在解压并检查组件。手机可关闭此页，请勿重启路由器。'
  };
  const onlineErrors = {
    network:'路由器无法下载安装包。请检查联网状态后重试。',
    dns:'路由器无法解析软件源域名。请检查 DNS 设置和外网连接。',
    source:'软件源未提供安装包。请刷新软件源并检查助手更新。',
    timeout:'下载超时。请检查路由器到软件源的网络连接，再重试。',
    tls:'路由器无法与软件源建立 HTTPS 连接。请检查下载线路。',
    certificate:'软件源证书校验失败，已停止下载。请检查路由器的系统时间和受信任证书。',
    size:'下载的安装包大小不符，已停止安装。请检查下载线路。',
    hash:'SHA-256 校验失败，已停止安装。请更新助手或重试。',
    space:'空间不足。请检查临时空间和插件存储。',
    active:'请先停止容器并停用 Docker 服务，再重试。',
    conflict:'检测到其他 Docker 组件，已停止安装。请检查现有服务。',
    busy:'另一项安装正在进行。请稍后刷新状态。',
    install:'安装未通过检查。请查看插件日志，再刷新状态。',
    interrupted:'路由器任务中断。请刷新状态后再试。',
    unsupported:'当前系统不支持在线安装，请检查助手版本。',
    cache:'无法保存安装包。请检查插件存储后重试。',
    changed:'安装环境发生变化。请刷新状态并重新确认。'
  };
  const stages = {
    none: '', ready: '',
    installing: '安装程序尚未完成。请稍后刷新状态，期间不要重复安装。',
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
    el('refresh').disabled = value;
    el('install').disabled = value || !!previous?.onlineShort;
    el('choose').disabled = el('file').disabled = value || !!previous?.localShort;
    for (const id of ['back','manage','system','download']) el(id).setAttribute('aria-disabled', String(value));
  }
  function clearActions() {
    previous = null;
    el('capacityHint').hidden = true;
    el('info').open = false;
    el('info').hidden = true;
    for (const id of ['choose','install','manage','system']) el(id).hidden = true;
  }
  function httpReason(status, upload) {
    if (upload && status === 413) return '上传文件超过请求大小限制。请检查管理入口或反向代理的上传上限。';
    if (status === 507) return '存储空间不足。请检查临时空间和插件存储。';
    if (status === 401 || status === 403) return '请检查当前管理权限并刷新。';
    if (status === 504 || status === 408) return '请求超时。请刷新状态，避免重复操作。';
    return '请检查网络并重试。';
  }
  function request(path, body, label) {
    const upload = body instanceof FormData;
    const installing = body?.action === 'install';
    const action = label || (upload ? '上传本地安装包' : installing ? '安装插件' : '读取清单');
    const retry = '请检查管理连接并刷新状态。';
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      let timer, last = Date.now(), loaded = 0;
      const finish = (fn, value) => {
        clearInterval(timer);
        fn(value);
      };
      const fail = msg => finish(reject, new Error(msg));
      function halt(msg) {
        // Progress can fire after the final chunk, when abort alone no longer emits onabort.
        fail(msg);
        x.abort();
      }
      x.open(body ? 'POST' : 'GET', path);
      x.timeout = upload ? 1800000 : installing ? 300000 : 20000;
      x.responseType = 'json';
      if (upload) {
        const started = Date.now();
        let size = pkg.bytes;
        function update() {
          const idle = Math.floor((Date.now() - last) / 1000);
          if (idle >= 90 && loaded < size) return halt(action + '已连续 90 秒没有进度。' + retry);
          const elapsed = Math.floor((Date.now() - started) / 1000);
          const note = loaded >= size ? '正在等待响应，请勿重复操作。' :
            idle >= 10 ? '等待数据 ' + idle + ' 秒。' : '请保持本页打开。';
          progress(action, loaded, size, mib(loaded) + ' / ' + mib(size) + '，已用 ' + elapsed + ' 秒。' + note);
        }
        x.upload.onprogress = event => {
          if (event.total) size = event.total;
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
        if (x.status !== 200) return fail(action + '失败（HTTP ' + x.status + '）。' + httpReason(x.status, upload));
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
  const task = action => request('/Action/call', {
    func_name:'plugin_dockerentry', action, param:{}
  }, action === 'start' ? '启动路由器安装' : '取消下载');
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
    const state = await request('./entry-state.json' + q).catch(() => null);
    el('notice').hidden = state?.linked === true;
    pkg = p;
  }
  async function preflight() {
    const d = await call('plugin_dockerentry', 'preflight', '安装环境检查');
    const sizes = ['tmp_free_kb','tmp_required_kb','ipk_free_kb','ipk_required_kb'];
    const directSizes = ['online_free_kb','online_required_kb','online_cache_free_kb','online_cache_required_kb'];
    const separate = directSizes.some(key => d[key] !== undefined);
    if (separate) sizes.push(...directSizes);
    const {online_status:stage, online_bytes:bytes, online_error:error} = d;
    const active = Object.prototype.hasOwnProperty.call(onlineStages, stage);
    if (!['free','empty','owned','running','conflict'].includes(d.engine_state) ||
        !Object.prototype.hasOwnProperty.call(stages, d.status_code) ||
        (!active && !['idle','done','error','cancelled'].includes(stage)) ||
        !Number.isSafeInteger(bytes) || bytes < 0 || typeof error !== 'string' ||
        !sizes.every(key => Number.isSafeInteger(d[key]) && d[key] >= -1)) {
      throw new Error('安装环境状态不完整。请刷新，或重新安装匹配版本的 Docker 安装助手。');
    }
    const row = (part, label) => {
      const free = d[part + '_free_kb'], need = d[part + '_required_kb'];
      return {label, free, need, low:free >= 0 && need >= 0 && free < need};
    };
    const local = [row('tmp', '临时空间'), row('ipk', '插件存储')];
    const direct = separate ? [row('online', '安装目录'), row('online_cache', '安装包缓存')] : local;
    const shortage = list => list.filter(item => item.low).map(item => item.label).join('、');
    // During a job the staged bytes are already included in df's used space.
    // Initial capacity requirements cannot be applied a second time.
    const onlineShort = active ? '' : shortage(direct);
    const localShort = active ? '' : shortage(local);
    const missing = onlineShort && localShort ? onlineShort : '';
    const format = n => n < 0 ? '未知' : mib(n * 1024);
    direct.forEach(({label, free, need, low}, i) => {
      el(i ? 'cacheLabel' : 'runLabel').textContent = label;
      const output = el(i ? 'ipkSpace' : 'tmpSpace');
      output.textContent = '剩余 ' + format(free) + (active ? '' : '，预计需要 ' + format(need));
      output.parentElement.classList.toggle('short', !active && low);
    });
    el('space').hidden = false;
    return {engine:d.engine_state, code:d.status_code, missing, onlineShort, localShort, active, stage, bytes, error};
  }
  async function inspect(state) {
    state = state || await preflight();
    // The engine can briefly disappear while the router swaps the plugin.
    if (state.active) return state;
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
    el('info').hidden = el('choose').hidden = el('install').hidden = !s.allowed;
    el('install').textContent = '由路由器' + (s.mode === 'repair' ? '修复' : s.version ? '更新' : '安装') + ' Docker';
    const hint = el('capacityHint');
    hint.hidden = !s.allowed || !s.onlineShort;
    if (!hint.hidden) hint.textContent = '在线安装的' + s.onlineShort + '不足。';
    const localHint = el('localHint');
    localHint.hidden = !s.localShort;
    if (!localHint.hidden) localHint.textContent = '手动离线安装的' + s.localShort + '不足。';
    const note = diagnosis(s);
    if (s.system) show('检测到系统 Docker', note);
    else if (s.code === 'installing') show('正在安装 Docker', note, 'warn');
    else if (s.stage === 'error' && !s.verified && !s.ready) {
      const error = Object.prototype.hasOwnProperty.call(onlineErrors, s.error) ? onlineErrors[s.error] : '';
      show('路由器安装未完成', error || note || onlineErrors.install, 'warn');
    }
    else if (s.mode && s.missing) show('安装空间不足', note, 'warn');
    else if (s.allowed && !s.version) show('尚未安装 Docker', note || (s.onlineShort ?
      '请释放空间后刷新状态。' : '路由器会自动下载、校验并安装。任务开始后，手机可关闭此页，稍后重新打开助手查看进度。'), note ? 'warn' : '');
    else if (s.allowed && s.mode === 'repair') show('可修复 Docker v' + s.version, (note || '当前版本未通过完整性检查。') + '请先备份，再手动修复。', 'warn');
    else if (s.allowed) show('可更新 Docker v' + s.version, '请先备份配置和容器数据，更新后再启用服务。');
    else if (s.mode) show(s.mode === 'upgrade' ? '请先停用旧版 Docker' : '请先停用 Docker', '备份后手动停止容器并关闭 Docker 服务，再返回此页刷新。助手不会自动停用服务。', 'warn');
    else if (s.networkMissing) show('应用市场网络未就绪', '请稍后刷新。如刚更换工作盘，请先停用 Docker 并切回原工作盘，或在可中断网络时重启路由器。已有同名网络不会被覆盖。','warn');
    else if (s.ready) show('Docker 已就绪', '可返回应用市场，再次选择需要安装的应用。','ok');
    else if (s.version !== pkg.version) show('已安装 Docker v' + s.version, '助手不会覆盖或降级此版本，请打开插件查看状态。');
    else show('已安装 Docker v' + s.version, s.startup ? '请打开插件，选择工作盘并启用 Docker。' :
      '请打开插件启用服务。启动完成后，可从插件返回应用市场。','ok');
  }
  // Only poll the router. Reopening this page never starts or repeats a task.
  const pause = () => new Promise(resolve => setTimeout(resolve, 1200));
  async function monitor(state, startProblem = '') {
    clearActions();
    const cancel = el('cancel');
    let stopping = false, retries = 0, idle = 0;
    cancel.disabled = false;
    cancel.onclick = async () => {
      if (cancel.hidden || stopping) return;
      stopping = true;
      cancel.disabled = true;
      try {
        await task('stop');
      } catch (_) {
        // A lost reply cannot tell us whether the download was cancelled.
        stopping = false;
        if (!cancel.hidden) cancel.disabled = false;
      }
    };
    try {
      for (;;) {
        if (!state) {
          try {
            state = await preflight();
            retries = 0;
          } catch (err) {
            cancel.hidden = true;
            if (++retries >= 3) {
              show('无法读取安装进度', '任务可能仍在运行，请恢复连接后刷新状态，勿重复安装。', 'warn');
              return;
            }
            show('正在重新连接路由器', '恢复连接后会继续显示进度。');
            await pause();
            continue;
          }
        }
        if (state.active) {
          const title = onlineStages[state.stage];
          cancel.hidden = state.stage !== 'downloading';
          if (cancel.hidden) {
            show(title, onlineHints[state.stage]);
          } else if (stopping) {
            show('正在取消下载', '等待路由器确认。');
          } else {
            progress(title, state.bytes, pkg.bytes, mib(state.bytes) + ' / ' + mib(pkg.bytes) + '。下载完成后自动校验并安装。手机可关闭此页。');
          }
          await pause();
          state = null;
          continue;
        }
        cancel.hidden = true;
        if (state.stage === 'idle' && ++idle < 3) {
          await pause();
          state = null;
          continue;
        }
        if (state.stage === 'idle') {
          show('未确认路由器任务', startProblem || '请先刷新状态，确认任务是否已开始。', 'warn');
          return;
        }
        show('正在复核安装结果', '正在确认插件版本、组件归属和 Docker Compose。');
        const result = await inspect(state);
        if (state.stage === 'done') {
          if (!result.verified && !result.system) {
            show('安装未完成', diagnosis(result) || '未确认目标版本或组件状态，请刷新状态并检查插件日志。', 'warn');
          } else render(result);
          return;
        }
        render(result);
        if (state.stage === 'cancelled' && result.allowed) show('下载已取消', '再次点击安装按钮即可重试。');
        return;
      }
    } finally {
      cancel.hidden = true;
      cancel.onclick = null;
    }
  }
  async function refresh() {
    if (busy) return;
    lock(true);
    clearActions();
    el('space').hidden = true;
    show('正在检查 Docker 环境');
    try {
      await metadata();
      const state = await inspect();
      if (state.active) await monitor(state);
      else render(state);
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
    const shortage = localFile ? 'localShort' : 'onlineShort';
    if (busy || !previous?.allowed || previous[shortage]) return;
    if (localFile && (!el('info').open || el('info').hidden)) return;
    if (previous.version && !confirm('确认已备份配置和容器数据，并停用容器和 Docker 服务？将重新安装 Docker v' + pkg.version + '。')) return;
    lock(true);
    if (!localFile) {
      el('info').open = false;
      el('info').hidden = true;
    }
    const before = previous;
    let phase = '检查';
    try {
      if (localFile) {
        phase = '校验';
        await verify(localFile);
        phase = '检查';
      }
      show('复核服务与可用空间', '安装期间请勿启动 Docker 或重复安装。');
      const latest = await inspect();
      if (latest.active) {
        await monitor(latest);
        return;
      }
      if (!latest.allowed || latest[shortage] || latest.version !== before.version || latest.mode !== before.mode) {
        render(latest);
        return;
      }
      if (!localFile) {
        phase = '安装';
        show('正在启动路由器安装', '请等待路由器确认任务。');
        let problem;
        try { await task('start'); }
        catch (err) { problem = err.message; }
        // The task may have started even if the response was lost.
        await monitor(null, problem);
        return;
      }
      const form = new FormData();
      form.append('file', localFile, pkg.file);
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
