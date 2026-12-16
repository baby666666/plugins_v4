(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const base = 'https://baby666666.github.io/plugins_v4/ipk/';
  let pkg, busy = false, previous = null;
  function show(title, hint = '', klass = '') {
    el('state').className = klass;
    el('status').textContent = title;
    el('hint').textContent = hint;
    el('bar').hidden = true;
  }
  function progress(stage, loaded, size) {
    const percent = Math.min(100, Math.floor(100 * loaded / size));
    show(stage + '  ' + percent + '%', '请保持本页打开，期间请勿进行其他上传。');
    el('bar').value = percent;
    el('bar').hidden = false;
  }
  function lock(value) {
    busy = value;
    for (const id of ['install','refresh','choose','file']) el(id).disabled = value;
    for (const id of ['back','manage','system']) el(id).setAttribute('aria-disabled', String(value));
  }
  function request(path, body, stage = '') {
    const download = path.startsWith(base);
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      const upload = body instanceof FormData;
      const msg = download ? '下载失败，可改用下方的离线安装包。' :
        '请求未完成，请检查管理登录状态并刷新。';
      x.open(body ? 'POST' : 'GET', path);
      x.timeout = download || upload || body?.action === 'install' ? 240000 : 20000;
      x.responseType = download ? 'blob' : 'json';
      if (download) {
        x.withCredentials = false;
        x.onprogress = e => {
          if (e.loaded > pkg.bytes) {
            reject(new Error('下载文件超出清单大小，已停止下载。请更新助手或选择匹配的离线安装包。'));
            x.abort();
            return;
          }
          progress(stage, e.loaded, pkg.bytes);
        };
      } else {
        if (upload) x.upload.onprogress = e => progress(stage,e.loaded,e.total || pkg.bytes);
        else if (body) x.setRequestHeader('Content-Type', 'application/json');
      }
      x.onerror = x.onabort = x.ontimeout = () => reject(new Error(msg));
      x.onload = () => {
        const o = x.response;
        if (x.status !== 200 || !o) return reject(new Error(msg));
        if (!body) return resolve(o);
        if (o.code !== undefined ? o.code !== 0 : !(o.Result > 0 && o.Result % 10000 === 0)) {
          const code = Number(o.code ?? o.Result);
          return reject(new Error('管理接口请求失败' + (Number.isInteger(code) ? '（' + code + '）' : '') +
            '，请检查管理员权限、可用空间和插件日志。'));
        }
        resolve(o.results ?? o.Data ?? o.data ?? {});
      };
      x.send(upload ? body : body ? JSON.stringify(body) : null);
    });
  }
  const call = (func_name, TYPE) => request('/Action/call', {func_name, action:'show', param:{TYPE}});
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
  async function inspect() {
    const plugins = (await call('plugins', 'data')).data;
    const sys = await call('docker', 'docker_status');
    const market = await call('appmarket', 'containterd_status');
    if (!Array.isArray(plugins) || ![0,1].includes(market.is_installed) ||
        ![0,1].includes(market.is_running) || !Number.isInteger(sys.docker_status))
      throw new Error('无法确认系统 Docker 状态，已停止安装。请检查固件和管理权限。');
    const found = plugins.filter(p => p.name === 'docker');
    if (sys.docker_status !== 0 || found.length > 1 ||
        (!found.length && (market.is_installed || market.is_running)))
      return {system:true};
    if (!found.length) return {allowed:true, version:null};
    const item = found[0];
    if (item.type && item.type !== 'external') return {system:true};
    if (item.version === '1.1.23') {
      const old = await call('docker_server','status,data,disks');
      return {version:item.version, allowed:old.status === 0 && old.data?.[0]?.enabled === 'no' &&
        !market.is_installed && !market.is_running};
    }
    const runtime = await call('docker_server','runtime').catch(() => ({}));
    return {version:item.version, ready:!!(market.is_installed && market.is_running && runtime.market_ready === 1),
      networkMissing:runtime.engine_ready === 1 && runtime.network_ready === 0,
      startup:runtime.storage_ready === 0, supported:runtime.compose_ready === 1};
  }
  function render(s) {
    previous = s;
    el('manage').hidden = !s.version;
    el('system').hidden = !s.system;
    el('choose').hidden = el('install').hidden = !s.allowed;
    el('install').textContent = s.version ? '更新 Docker' : '安装 Docker';
    if (s.system) show('检测到系统 Docker', '请使用系统入口管理现有服务。助手不会覆盖已有组件。');
    else if (s.allowed && !s.version) show('尚未安装 Docker', '在线安装或选择下方指定版本的 IPK。安装后，打开插件设置工作盘。');
    else if (s.allowed) show('可更新 Docker v' + s.version, '请先备份配置和容器数据，更新后再启用服务。');
    else if (s.version === '1.1.23') show('请先停用旧版 Docker', '备份数据并在插件中停止容器、关闭 Docker，随后返回此页刷新状态。','warn');
    else if (s.networkMissing) show('应用市场网络未就绪', '请稍后刷新。如刚更换工作盘，请先停用 Docker 并切回原工作盘，或在可中断网络时重启路由器。已有同名网络不会被覆盖。','warn');
    else if (s.ready) show('Docker 已就绪', '可返回应用市场，再次选择需要安装的应用。','ok');
    else if (!s.supported) show('已安装 Docker v' + s.version, '请打开插件检查运行环境或更新软件源。助手不会自动覆盖当前安装。','warn');
    else show('已安装 Docker v' + s.version, s.startup ? '请打开插件，选择工作盘并启用 Docker。' :
      '请打开插件启用服务。启动完成后，可从插件返回应用市场。','ok');
  }
  async function refresh() {
    if (busy) return;
    lock(true);
    el('choose').hidden = el('install').hidden = el('manage').hidden = el('system').hidden = true;
    show('正在检查 Docker 环境');
    try {
      await metadata();
      render(await inspect());
    } catch (e) { show('检查未完成', e.message, 'warn'); }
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
    if (previous.version && !confirm('确认已备份配置和容器数据，更新当前 Docker 插件？')) return;
    lock(true);
    let sent = false, phase = '下载';
    try {
      progress('准备安装包', 0, 1);
      const file = localFile || await request(base + pkg.file, null, '下载安装包');
      phase = '校验';
      await verify(file);
      phase = '检查';
      const latest = await inspect();
      if (!latest.allowed || latest.version !== previous.version) { render(latest); return; }
      const form = new FormData();
      form.append('file',file,pkg.file);
      phase = '上传';
      sent = true;
      await request('/Action/upload',form,'上传至路由器');
      phase = '安装';
      show('正在安装 Docker', '正在等待插件管理器确认，请勿关闭页面或重复上传。');
      await request('/Action/call',{func_name:'plugin_pgstore',action:'install',param:{}});
      const result = await inspect();
      if (result.version !== pkg.version) throw new Error('没有检测到目标版本，请刷新并查看插件日志。');
      render(result);
    } catch (e) {
      if (sent) el('choose').hidden = el('install').hidden = true;
      show(phase + '未完成', e.message + (sent ? ' 请先刷新状态再重试。' : ''), 'warn');
    } finally { lock(false); }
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
