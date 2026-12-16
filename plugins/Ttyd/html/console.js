(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const output = $('terminal'), input = $('cmd'), toggle = $('toggle'), refresh = $('refresh');
  const keys = Array.from(document.querySelectorAll('.tt-keys [data-view]'));
  const views = new Set(['overview','uptime','date','uname','free','df','cpu','ip','route','net','ps','load']);
  const aliases = new Map([
    ['uname -a','uname'],['uname -r','uname'],['free -m','free'],['free -h','free'],
    ['df -h','df'],['ip a','ip'],['ip addr','ip'],['ip address','ip'],['ip addr show','ip'],
    ['ip route','route'],['ip route show','route'],['route -n','route'],['ps aux','ps'],
    ['ps -ef','ps'],['lscpu','cpu'],['ifconfig','ip']
  ]);
  const helpText = [
    'overview   系统概览     uptime   运行时间',
    'date       路由器时间   uname    内核版本',
    'cpu        处理器       load     系统负载',
    'free       内存         df       磁盘',
    'ip         网卡地址     route    路由表',
    'net        网络流量     ps       进程',
    '',
    'watch net     每 5 秒刷新，在原位置更新',
    'watch off     停止跟踪，也可以按 Ctrl+C',
    'ps | head 10  仅显示前 10 行，也可用 tail',
    'history       查看本次记录，↑ ↓ 切换命令',
    'clear         清屏，Ctrl+L 同样有效',
    'copy          复制最近一次输出',
    '',
    '支持 uname -a、free -m、df -h、ip addr、ip route 等别名。'
  ].join('\n');
  let active = false, known = false, busy = false, syncing = false, last = 'overview', cursor = 0;
  let watching = false, timer = 0, liveRow = null, recent = '', sequence = 0;
  const history = [];
  function notice(text = '', error = false) {
    $('notice').textContent = text;
    $('notice').dataset.error = String(error);
  }
  function paint() {
    $('status').textContent = !known ? (busy ? '连接中' : '未连接') : active ? '路由端运行中' : '路由端已停止';
    $('status').dataset.state = !known && !busy ? 'error' : active ? 'ready' : 'idle';
    toggle.textContent = active ? '停止' : '启动';
    toggle.dataset.active = String(active);
    toggle.disabled = busy || !known;
    refresh.disabled = busy;
    $('run').disabled = busy;
    $('clear').disabled = syncing;
    $('guestOpen').disabled = syncing && known;
    $('sshOpen').disabled = !known || syncing || (!active && busy);
    $('watch').disabled = !active || !known;
    $('watch').textContent = watching ? '暂停' : '跟踪';
    $('watch').setAttribute('aria-pressed', String(watching));
    for (const key of keys) {
      key.disabled = busy || !known || !active;
      key.setAttribute('aria-pressed', String(active && key.dataset.view === last.split(' ')[0]));
    }
    output.setAttribute('aria-busy', String(busy));
    $('copy').disabled = !recent;
  }
  function nearBottom() {
    return output.scrollHeight - output.clientHeight - output.scrollTop < 32;
  }
  function goDown() {
    output.scrollTop = output.scrollHeight;
    $('down').hidden = true;
  }
  function print(title, text, {replace = false, error = false} = {}) {
    const follow = !replace || nearBottom();
    let row = replace && liveRow && liveRow.isConnected ? liveRow : null;
    if (!row) {
      row = document.createElement('article');
      const heading = document.createElement('div');
      heading.className = 'tt-line';
      heading.append(document.createElement('span'), document.createElement('time'));
      row.append(heading, document.createElement('pre'));
      output.append(row);
      while (output.childElementCount > 40) output.firstElementChild.remove();
    }
    row.className = error ? 'tt-error' : '';
    row.querySelector('span').textContent = '› ' + title;
    const stamp = row.querySelector('time');
    stamp.textContent = new Date().toLocaleTimeString('zh-CN', {hour12:false});
    stamp.title = '浏览器本地时间';
    row.querySelector('pre').textContent = text;
    if (replace) liveRow = row;
    if (!error) recent = text;
    if (follow) goDown();
    else $('down').hidden = nearBottom();
    paint();
  }
  function request(action, param = {}) {
    return new Promise((resolve, reject) => {
      AjaxPost('/Action/call', {func_name:'plugin_Ttyd', action, param}, r => {
        if (!r || !(Number(r.Result)>0 && Number(r.Result)%10000===0)) return reject();
        resolve(r.Data || {});
      }, reject);
    });
  }
  function parse(line) {
    const chunks = line.trim().toLowerCase().replace(/\s+/g,' ').split('|');
    if (chunks.length > 2) return null;
    const name = chunks[0].trim();
    const view = aliases.get(name) || name;
    if (!views.has(view)) return null;
    const filter = chunks.length === 2 ? /^(head|tail)(?: (?:-n )?([1-9][0-9]{0,2}))?$/.exec(chunks[1].trim()) : null;
    if (chunks.length === 2 && !filter) return null;
    const count = filter ? Number(filter[2] || 10) : 0;
    return {view, count, tail:filter && filter[1]==='tail', label:view + (filter ? ' | '+filter[1]+' '+count : '')};
  }
  function remember(label) {
    if (history[history.length-1] !== label) history.push(label);
    if (history.length > 40) history.shift();
    cursor = history.length;
  }
  function stopWatch() {
    clearTimeout(timer);
    watching = false;
    liveRow = null;
    notice();
    paint();
  }
  function enqueue() {
    clearTimeout(timer);
    if (!watching || document.hidden) return;
    timer = setTimeout(() => {
      if (busy) enqueue();
      else inspect(last, true);
    }, 5000);
  }
  function decode(data) {
    if (Number(data.ok) !== 1 || typeof data.output !== 'string') throw Error();
    const raw = atob(data.output);
    return new TextDecoder('utf-8').decode(Uint8Array.from(raw, c => c.charCodeAt(0))).replace(/\r\n?/g,'\n').trimEnd();
  }
  async function inspect(cmd, live = false) {
    const query = parse(cmd);
    if (!query || busy) return;
    if (!known || !active) return notice('请先启动终端。',true);
    const id = ++sequence;
    last = query.label;
    busy = true;
    paint();
    notice('读取中…');
    try {
      // 只发送预定义查询标识。管道、命令行内容和历史记录均不上传。
      const data = await request('show',{TYPE:'inspect',view:query.view});
      if (id !== sequence) return;
      let text = decode(data);
      if (query.count) {
        const lines = text.split('\n');
        text = (query.tail ? lines.slice(-query.count) : lines.slice(0,query.count)).join('\n');
      }
      print((live ? 'watch ' : '')+query.label, text || '暂无数据', {replace:live});
      notice(watching ? '每 5 秒更新' : '');
    } catch (_) {
      if (id !== sequence) return;
      stopWatch();
      print(query.label,'无法读取结果，请刷新状态后重试。',{error:true});
    } finally {
      if (id === sequence) { busy = false; paint(); enqueue(); }
    }
  }
  async function sync(action = 'show', openShell = false) {
    if (busy) return;
    stopWatch();
    const previouslyActive = active;
    syncing = busy = true;
    paint();
    notice('读取状态…');
    try {
      if (action === 'Ttyd_stop') window.closeLocalSSH?.();
      if (action !== 'show') await request(action);
      const data = await request('show',{TYPE:'status'});
      if (![0,1,'0','1'].includes(data.status)) throw Error();
      known = true;
      active = Number(data.status)===1;
      notice();
      if (!active) {
        if (previouslyActive && action !== 'Ttyd_stop') window.closeLocalSSH?.();
        last = 'overview';
        if (previouslyActive) {
          history.length = cursor = 0;
          input.value = '';
          clearScreen(true);
        }
        if (!output.childElementCount) print('Ttyd','点击“独立 Linux”直接操作临时系统，无需密码。\n点击“启动”查看路由器，主机登录需要系统账号。\n可输入 help 查看支持的命令。');
      }
    } catch (_) {
      known = false;
      active = false;
      notice('读取状态失败，请刷新后重试。',true);
    } finally {
      syncing = busy = false;
      paint();
    }
    if (active && openShell) await window.openLocalSSH();
    else if (active && !$('readConsole').hidden) inspect(action==='Ttyd_start' ? 'overview' : last);
  }
  function clearScreen(force = false) {
    if (syncing && !force) return;
    stopWatch();
    sequence++;
    busy = false;
    output.textContent = '';
    recent = '';
    goDown();
    paint();
  }
  async function copy() {
    if (!recent) return notice('没有可以复制的内容。');
    try {
      await navigator.clipboard.writeText(recent);
      notice('已复制最近一次输出。');
    } catch (_) {
      const node = Array.from(output.querySelectorAll('article:not(.tt-error) pre')).pop();
      if (node) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      notice('请使用系统复制功能。');
    }
  }
  function submit(line) {
    const cmd = line.trim().toLowerCase();
    if (!cmd) return;
    if (cmd==='watch off' || cmd==='stop') return stopWatch();
    if (cmd==='clear' || cmd==='cls') return clearScreen();
    if (cmd==='copy') return copy();
    if (busy) return notice('正在读取，请稍候。');
    stopWatch();
    if (cmd==='help' || cmd==='?') return print('help',helpText);
    if (cmd==='history') return print('history',history.map((v,i) => (i+1)+'  '+v).join('\n') || '本次还没有执行命令。');
    const live = /^watch(?:\s|$)/.test(cmd);
    const query = parse(live ? cmd.slice(5).trim() || last : cmd);
    if (!query) return notice('不支持该命令。输入 help 查看可用命令。',true);
    if (!active) return notice('请先启动终端。',true);
    remember((live ? 'watch ' : '')+query.label);
    watching = live;
    inspect(query.label, live);
  }
  $('commandForm').onsubmit = e => {
    e.preventDefault();
    const line = input.value;
    input.value = '';
    submit(line);
    input.focus({preventScroll:true});
  };
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      cursor = Math.max(0,Math.min(history.length,cursor+(e.key==='ArrowUp'?-1:1)));
      input.value = history[cursor] || '';
    } else if (e.ctrlKey && e.key.toLowerCase()==='l') {
      e.preventDefault();
      clearScreen();
    } else if (e.key==='Escape' || (e.ctrlKey && e.key.toLowerCase()==='c' && !window.getSelection().toString())) {
      stopWatch();
      input.value = '';
    }
  });
  for (const key of keys) key.onclick = () => submit(key.dataset.view);
  $('help').onclick = () => submit('help');
  $('history').onclick = () => submit('history');
  $('watch').onclick = () => submit(watching?'watch off':'watch');
  $('clear').onclick = () => clearScreen();
  $('copy').onclick = () => copy();
  $('down').onclick = goDown;
  output.addEventListener('scroll', () => { $('down').hidden = nearBottom(); }, {passive:true});
  $('guestOpen').onclick = () => {
    stopWatch();
    window.showOfflineLinux?.();
  };
  $('sshOpen').onclick = () => {
    stopWatch();
    if (typeof window.openLocalSSH==='function') {
      if (!active && window.isSecureContext) sync('Ttyd_start',true);
      else window.openLocalSSH();
    }
    else notice('本机终端组件暂不可用，请刷新后重试。',true);
  };
  toggle.onclick = () => sync(active?'Ttyd_stop':'Ttyd_start');
  refresh.onclick = () => sync();
  document.addEventListener('visibilitychange',enqueue);
  window.addEventListener('pagehide', stopWatch);
  sync();
})();
