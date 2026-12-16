(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const copy = o => JSON.parse(JSON.stringify(o));
  const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const wrap = (cls, ...children) => {
    const e = el('div', cls);
    e.append(...children);
    return e;
  };
  const icon = name => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const u = document.createElementNS(s.namespaceURI,'use');
    s.setAttribute('class','icon');
    s.setAttribute('aria-hidden','true');
    u.setAttribute('href','#i-'+name);
    s.append(u);
    return s;
  };
  const button = (text, cls, handler, symbol) => {
    const b = el('button', cls);
    b.type='button';
    b.title=text;
    b.setAttribute('aria-label',text);
    if (symbol) b.append(icon(symbol));
    if (!b.classList.contains('icon-button') && !b.classList.contains('switch')) b.append(text);
    b.onclick=handler;
    return b;
  };
  const idPattern=/^[0-9a-f]{8}$/;
  const ifacePattern=/^(?!lan|lo$)[a-z][a-z0-9_.-]{0,19}$/i;
  const known = Object.prototype.hasOwnProperty;
  const empty = {revision:0,nodes:[],rules:[]};
  let saved = copy(empty), draft = copy(empty), states = {}, interfaces = [];
  let ready=false, busy='', tab='rules', stale=false, submitHandler;
  const changed = () => !equal(saved,draft);
  const lines = str => str.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const ruleName = (r,i) => '规则「'+(r.name || ('第 '+(i+1)+' 条'))+'」';
  const nameOf = (exit, cfg=draft) => exit.startsWith('@') ?
    (cfg.nodes.find(n => '@'+n.id===exit)?.name || '节点已移除') : exit;
  const configPayload = () => ({
    revision:draft.revision,
    nodes:draft.nodes.map(({id,name,host,port,user,pass})=>({id,name,host,port,user,pass:pass||''})),
    rules:copy(draft.rules)
  });
  function makeIdFactory(){
    const ids=new Set([...draft.nodes,...draft.rules].map(x=>x.id));
    return () => {
      let id;
      do {
        const a=new Uint8Array(4);
        crypto.getRandomValues(a);
        id=Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');
      } while(ids.has(id));
      ids.add(id);
      return id;
    };
  }
  function requireThat(valid,msg){ if (!valid) throw new Error(msg); }
  function ipv4(str) {
    const a=str.split('.');
    return a.length===4 && a.every(s=>/^(0|[1-9]\d{0,2})$/.test(s) && +s<=255);
  }
  function range(str,privateOnly=false) {
    const [ip,prefix='32',...extra]=str.split('/');
    if (!ipv4(ip)||extra.length||!/^(0|[1-9]\d?)$/.test(prefix)||+prefix>32) return null;
    const parts=ip.split('.').map(Number);
    const [a,b]=parts;
    if (privateOnly && (+prefix<24 || !(a===10 || a===172 && b>=16 && b<=31 || a===192 && b===168))) return null;
    const start=parts.reduce((v,c)=>v*256+c,0), size=2**(32-Number(prefix));
    return start%size===0 ? [start,start+size-1] : null;
  }
  const domain = str => str.length<=253 && str.includes('.') && /[a-z]/i.test(str.split('.').pop()) &&
    str.split('.').every(s=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(s));
  const reserved=['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
    '172.16.0.0/12','192.0.0.0/24','192.168.0.0/16','198.18.0.0/15','224.0.0.0/4','240.0.0.0/4'].map(s=>range(s));
  const sameEndpoint = (a,b) => a.host===b.host && a.port===b.port && a.user===b.user;
  const validPort = s => /^[1-9]\d{0,4}$/.test(s) && +s<=65535;
  const validName = s => typeof s==='string' && s.trim().length && Array.from(s).length<=32 && !/[\x00-\x1f\x7f]/.test(s);
  function check(cfg) {
    requireThat(cfg.nodes.length<=32 && cfg.rules.length<=64,'最多保存 32 个节点和 64 条规则，请减少数量。');
    const ids=new Set(), ranges=[];
    for (const item of [...cfg.nodes,...cfg.rules]) {
      requireThat(idPattern.test(item.id) && !ids.has(item.id),'发现无效或重复的条目标识，请重新读取。');
      ids.add(item.id);
      requireThat(validName(item.name),'名称需要 1 到 32 个字符。');
    }
    cfg.nodes.forEach(n=>{
      const label='节点「'+n.name+'」';
      const [a,b]=n.host.split('.').map(Number);
      requireThat(ipv4(n.host) && a>0 && a<224 && a!==127 && !(a===169 && b===254) && validPort(String(n.port)),label+'需要有效的 IPv4 地址和 1 到 65535 的端口。');
      requireThat([n.user,n.pass].every(s=>!/[\x00-\x1f\x7f-\x9f]/.test(s) && new TextEncoder().encode(s).length<=255),label+'的账号和密码不能包含控制字符，各不超过 255 字节。');
      const old=saved.nodes.find(x=>x.id===n.id);
      requireThat(!old?.hasPass || sameEndpoint(n,old) || n.pass,label+'修改地址、端口或用户名后请重新填写密码，或删除后重建。');
      requireThat(Boolean(n.user)===Boolean(n.pass || n.hasPass),label+'请同时填写用户名和密码，或同时留空。');
    });
    cfg.rules.forEach((r,i)=>{
      const label=ruleName(r,i);
      const src=range(r.source,true), socks=r.exit.startsWith('@'), isDomain=domain(r.target);
      requireThat(src,label+'请填写私网 IPv4 或对齐网络地址的 /24 至 /32 网段。');
      requireThat(!r.target || range(r.target) || isDomain,label+'目标须为 IPv4、CIDR 或纯域名。');
      requireThat(socks ? cfg.nodes.some(n=>'@'+n.id===r.exit) : ifacePattern.test(r.exit),label+'请选择有效的线路或输入接口短名。');
      requireThat(Number.isInteger(r.priority) && r.priority>=0 && r.priority<=63,label+'优先级须为 0 到 63 的整数。');
      requireThat(['tcp','udp','any'].includes(r.proto),label+'协议无效。');
      requireThat(!socks || r.proto==='tcp' && !isDomain,label+'使用 SOCKS5 时仅支持 TCP，目标不能是域名。');
      if (socks && r.target){
        const ip=range(r.target)[0];
        requireThat(!reserved.some(([lo,hi])=>ip>=lo && ip<=hi),label+'使用 SOCKS5 时请填写公网 IPv4 目标或留空。');
      }
      requireThat(!isDomain || !r.ports && r.proto==='any' && r.priority===31,label+'域名目标使用任意协议和默认优先级 31，请留空端口。');
      const ports=r.ports.split(',');
      requireThat(!r.ports || r.proto!=='any',label+'指定端口时请选择 TCP 或 UDP。');
      requireThat(!r.ports || ports.length<=8 && ports.every(validPort) && new Set(ports).size===ports.length,label+'请用逗号分隔最多 8 个不同端口，范围为 1 到 65535。');
      if (!r.enabled) return;
      for(const p of ranges) {
        requireThat(p.rule.source!==r.source || p.rule.target!==r.target || p.rule.proto!==r.proto || p.rule.ports!==r.ports,label+'与「'+p.name+'」的匹配条件相同。');
        requireThat(!(p.socks || socks) || p.src[1]<src[0] || src[1]<p.src[0],
          label+'与「'+p.name+'」的来源重叠。SOCKS5 来源不能与其他已启用规则重叠。');
      }
      ranges.push({src,socks,name:r.name,rule:r});
    });
  }
  function notice(msg,kind='') {
    $('notice').textContent=msg;
    $('notice').className=kind;
    $('notice').hidden=!msg;
  }
  function safeText(value) {
    let s=String(value||'');
    for(const n of draft.nodes) if(n.pass) s=s.split(n.pass).join('••••');
    return s.slice(0,800);
  }
  function warnings(res){
    return (Array.isArray(res.warnings)?res.warnings:[]).map(safeText).filter(Boolean).join('\n');
  }
  function statistic(){
    const enabled=saved.rules.filter(r=>r.enabled);
    const viewed=enabled.filter(r=>typeof states[r.id]==='boolean');
    const active=viewed.filter(r=>states[r.id]).length, down=viewed.length-active;
    const missing=enabled.length-viewed.length;
    const used=new Set(enabled.filter(r=>r.exit.startsWith('@')).map(r=>r.exit)).size;
    $('enabled').textContent=ready?enabled.length:'—';
    $('total').textContent=ready?'共 '+saved.rules.length+' 条':'';
    $('running').textContent=ready && (!missing || viewed.length)?active:'—';
    $('runtime').className=(missing || down)?'warn':'';
    $('runtime').textContent=!ready?'':missing?missing+' 条待核实':down?down+' 条未运行':enabled.length?'全部正常':'暂无启用';
    $('nodeCount').textContent=ready?saved.nodes.length:'—';
    $('inUse').textContent=ready?used+' 个在用':'';
    $('ruleBadge').textContent=ready?draft.rules.length:'—';
    $('nodeBadge').textContent=ready?draft.nodes.length:'—';
    $('revision').textContent=ready?'配置版本 '+saved.revision:'';
  }
  function controls(){
    const dirty=changed(), locked=!ready || !!busy;
    $('sync').textContent=busy || (stale?'读取失败':dirty?'有未应用更改':ready?'已同步':'未连接');
    $('sync').className='sync '+(busy?'':stale || !ready?'error':dirty?'pending':'ok');
    $('reload').disabled=!!busy;
    $('reload').lastChild.nodeValue=dirty?'放弃草稿':'重新读取';
    $('validate').disabled=locked;
    const restore=!dirty && saved.rules.some(r=>r.enabled && states[r.id]===false);
    $('apply').disabled=locked || (!dirty && !restore) || stale;
    $('stop').disabled=locked || !draft.rules.some(r=>r.enabled);
    $('add').disabled=$('batch').disabled=locked || draft[tab].length>=(tab==='rules'?64:32);
    $('hint').textContent=dirty?'顶部统计为上次读取的设备状态，当前更改尚未生效。':'更改保存在当前页面，应用后生效。';
    $('form').querySelectorAll('button').forEach(b=>b.disabled=!!busy);
  }
  function changeSummary() {
    const result=[];
    for(const k of ['rules','nodes']){
      const label=k==='rules'?'规则':'节点';
      for (const item of saved[k]) if (!draft[k].some(d=>d.id===item.id)) result.push('删除'+label+' · '+item.name);
      for (const item of draft[k]){
        const old=saved[k].find(s=>s.id===item.id);
        if (equal(old,item)) continue;
        let verb=old?'修改':'新增';
        if (old && k==='rules' && item.enabled!==old.enabled) verb=item.enabled?'启用':'停用';
        const detail=k==='rules'?item.source+' → '+nameOf(item.exit):item.host+':'+item.port;
        result.push(verb+label+' · '+item.name+'  ('+detail+')');
      }
    }
    return result;
  }
  function saveDraft(next){
    check(next);
    draft=next;
    notice('');
    $('search').value='';
    $('filter').value='';
    draw();
  }
  function closeDialog() {
    if ($('editor').open) $('editor').close();
    $('body').replaceChildren();
    submitHandler=null;
    $('formError').hidden=true;
    $('formError').textContent='';
  }
  function showError(err){
    const msg=safeText(err?.message || err || '操作失败，请稍后再试。');
    if ($('editor').open){
      $('formError').textContent=msg;
      $('formError').hidden=false;
    } else notice(msg,'error');
  }
  function modal(title, content, label, handler, red=false) {
    $('editorTitle').textContent=title;
    $('body').replaceChildren(...content);
    $('body').scrollTop=0;
    $('cancel').hidden=!handler;
    $('submit').textContent=label;
    $('submit').className=red?'danger':'primary';
    $('formError').hidden=true;
    submitHandler=handler;
    $('editor').showModal();
  }
  $('editor').oncancel=e=>{e.preventDefault();if(!busy)closeDialog()};
  $('cancel').onclick=$('close').onclick=()=>{if(!busy)closeDialog()};
  $('form').onsubmit=async e=>{
    e.preventDefault();
    if (busy) return;
    try {
      if (submitHandler) await submitHandler();
      closeDialog();
    } catch(error){ showError(error); }
  };
  async function call(action) {
    requireThat(typeof window.lanroute==='function','未连接管理接口，请在爱快插件管理页面中打开。');
    const res=action==='show'?await window.lanroute('show'):await window.lanroute(action,configPayload());
    requireThat(res?.ok===true,safeText(res?.error)||'设备未确认操作，请重新读取后检查。');
    return res;
  }
  function accept(res) {
    const cfg=res.config;
    requireThat(Number.isInteger(cfg?.revision) && Array.isArray(cfg.nodes) && Array.isArray(cfg.rules),'设备未返回完整配置，请重新读取。');
    const records=cfg.nodes.map(n=>({id:n.id,name:n.name,host:n.host,port:n.port,user:n.user||'',pass:'',hasPass:!!n.hasPass}));
    const entries=cfg.rules.map(r=>({id:r.id,name:r.name,source:r.source,target:r.target||'',ports:r.ports||'',proto:r.proto,exit:r.exit,priority:r.priority,enabled:!!r.enabled}));
    saved={revision:cfg.revision,nodes:records,rules:entries};
    draft=copy(saved);
    states=res.states || {};
    interfaces=[...new Set((Array.isArray(res.interfaces)?res.interfaces:[]).filter(n=>ifacePattern.test(n)))];
    ready=true;
    stale=false;
  }
  function setBusy(label) {
    busy=label;
    controls();
    $('list').inert=!!busy;
    $('list').querySelectorAll('button').forEach(b=>b.disabled=!!busy);
  }
  async function reload(){
    setBusy('正在读取');
    try {
      const res=await call('show');
      accept(res);
      notice(warnings(res),'warn');
    } catch(e) {
      stale=true;
      if ($('editor').open) throw e;
      showError(e);
    } finally {setBusy('');draw();}
  }
  async function commit(){
    setBusy('正在应用');
    try {
      const res=await call('apply');
      const warn=warnings(res);
      try {
        const refreshed=await call('show');
        accept(refreshed);
        const combined=[...new Set([warn,warnings(refreshed)].filter(Boolean))].join('\n');
        notice(combined || '已应用更改并重新读取设备状态。',combined?'warn':'ok');
      } catch {
        if (res.config) accept(res);
        else {ready=false;draft=copy(empty);saved=copy(empty);}
        stale=true;
        notice('设备已确认写入，但未能重新读取状态。请重新读取核实，避免重复提交。'+(warn?'\n'+warn:''),'warn');
      }
    } finally {setBusy('');draw();}
  }
  async function verify(apply) {
    if (busy || !ready) return;
    setBusy('正在校验');
    try {
      check(draft);
      const res=await call('validate'), changes=changeSummary();
      const body=[el('p','',apply?'将以下更改写入设备。线路切换可能影响现有连接。':'设备校验通过。草稿仍在当前页面，尚未写入设备。')];
      body.push(el('div','preview',changes.join('\n')||(apply?'重新应用已保存的分流规则，恢复缺失的配置。':'没有待应用的更改。')));
      if (warnings(res)) body.push(el('div','warn-box',warnings(res)));
      modal(apply?'确认应用更改':'校验结果',body,apply?'确认应用':'完成',apply?commit:null);
    } catch(e){ showError(e); }
    finally {setBusy('');}
  }
  $('reload').onclick=()=>changed()?modal('放弃草稿并重新读取？',[el('p','','未应用的规则和节点更改将被设备当前配置替换。')],'放弃并读取',reload,true):reload();
  $('validate').onclick=()=>verify(false);
  $('apply').onclick=()=>verify(true);
  $('stop').onclick=()=>modal('停用全部规则？',[el('p','','将停用草稿中全部 '+draft.rules.filter(r=>r.enabled).length+' 条启用规则，包括筛选外的规则。应用更改后生效。')],'全部停用',()=>{
    const next=copy(draft);
    next.rules.forEach(r=>r.enabled=false);
    saveDraft(next);
  },true);
  function input(id,value='',placeholder='',type='text',required=true) {
    const n=el(type==='textarea'?'textarea':'input');
    if(type!=='textarea')n.type=type;
    n.id=id;
    n.value=value;
    n.placeholder=placeholder;
    n.autocomplete=type==='password'?'new-password':'off';
    n.spellcheck=false;
    n.required=required;
    return n;
  }
  function select(id,options,value) {
    const n=el('select');
    n.id=id;
    for(const [key,label] of options)n.add(new Option(label,key));
    n.value=value;
    return n;
  }
  function field(title,control,hint) {
    const n=el('label','field',title);
    n.append(control);
    if(hint)n.append(el('small','',hint));
    return n;
  }
  function checkbox(id,checked) {
    const n=input(id,'','','checkbox',false);
    n.checked=checked;
    return n;
  }
  const exits=()=>[
    ...interfaces.map(i=>[i,i]),
    ...draft.nodes.map(n=>['@'+n.id,'SOCKS5 · '+n.name+' ('+n.host+':'+n.port+')'])
  ];
  function put(key,entry){
    const next=copy(draft);
    const i=next[key].findIndex(x=>x.id===entry.id);
    if(i===-1)next[key].push(entry);
    else next[key][i]=entry;
    saveDraft(next);
  }
  function editRule(row) {
    const options=exits();
    const isManual=row && !options.some(([v])=>v===row.exit);
    const name=input('ruleName',row?.name,'如 办公电脑');
    const priority=input('priority',row?.priority??31,'','number');
    priority.min=0;priority.max=63;
    const source=input('source',row?.source,'192.168.1.10');
    const target=input('target',row?.target,'全部目标','text',false);
    const ports=input('ports',row?.ports,'全部端口','text',false);
    const proto=select('proto',[['any','任意协议'],['tcp','TCP'],['udp','UDP']],row?.proto||'any');
    const exit=select('exit',[...options,['manual:','手动填写 WAN / VPN 接口']],isManual?'manual:':row?.exit||options[0]?.[0]||'manual:');
    const manual=input('interface',isManual?row.exit:'','如 wan1');
    const manualField=field('接口短名',manual);
    const enabled=checkbox('enabledRule',row?.enabled??true);
    const checkLabel=el('label','check');
    checkLabel.append(enabled,'启用规则');
    const explanation=el('p','note');
    function refresh(){
      manual.disabled=manualField.hidden=exit.value!=='manual:';
      const socks=exit.value.startsWith('@');
      const host=domain(target.value.trim());
      proto.disabled=socks || host;
      priority.disabled=ports.disabled=host;
      if(host) {
        proto.value='any';
        priority.value=31;
        ports.value='';
      } else if (socks) proto.value='tcp';
      explanation.textContent=host && socks?'SOCKS5 不支持域名目标，请改用 WAN / VPN 线路。':host?'域名只通过 WAN / VPN 分流，使用任意协议、全部端口和系统默认优先级 31。':socks?'仅处理 lan* 接口私网来源的公网 TCP 流量。其来源不能与其他已启用规则重叠。':'来源可填私网 IPv4 或 /24 至 /32 的网络地址。目标留空表示不限，域名不带协议和路径。';
    }
    target.oninput=exit.onchange=refresh;
    refresh();
    modal(row?'编辑分流规则':'添加分流规则',[
      wrap('pair ratio',field('规则名称',name),field('优先级 0–63',priority)),
      field('来源 IPv4 或网段',source),
      field('出口线路',exit),manualField,
      field('目标 IPv4、网段或域名',target),
      wrap('pair',field('协议',proto),field('目标端口',ports,'最多 8 个，用逗号分隔')),
      explanation,checkLabel
    ],'保存草稿',()=>put('rules',{
      id:row?.id||makeIdFactory()(),name:name.value.trim(),source:source.value.trim(),target:target.value.trim().toLowerCase(),
      ports:ports.value.trim().replace(/，/g,',').split(',').map(p=>p.trim()).join(','),
      proto:proto.value,exit:exit.value==='manual:'?manual.value.trim():exit.value,priority:+priority.value,enabled:enabled.checked
    }));
  }
  function editNode(row){
    const name=input('nodeName',row?.name,'如 华东出口');
    const host=input('host',row?.host,'节点 IPv4 地址');
    const port=input('port',row?.port??1080,'','number');
    port.min=1;port.max=65535;
    const user=input('user',row?.user,'可选','text',false);
    const pass=input('pass','',row?.hasPass||row?.pass?'留空保持原密码':'可选','password',false);
    modal(row?'编辑 SOCKS5 节点':'添加 SOCKS5 节点',[
      field('节点名称',name),wrap('pair ratio',field('服务器 IPv4',host),field('端口',port)),
      wrap('pair',field('用户名',user),field('密码',pass)),
      el('p','note','仅添加你管理的节点。无需认证时，用户名与密码均留空。已保存的密码不回显，修改地址、端口或用户名时请重填密码。要清空密码，请删除后重新添加。')
    ],'保存草稿',()=>{
      const node={id:row?.id||makeIdFactory()(),name:name.value.trim(),host:host.value.trim(),port:+port.value,user:user.value.trim(),
        pass:pass.value||row?.pass||'',hasPass:!!row?.hasPass};
      requireThat(!(row?.hasPass || row?.pass) || sameEndpoint(row,node) || pass.value,'修改地址、端口或用户名后请重新填写密码。');
      put('nodes',node);
    });
  }
  function batchRules(){
    const text=input('addresses','','每行一个私网 IPv4 地址','textarea');
    const choices=el('div','choices'),selected=[];
    const manual=input('extraLine','','如 wan1,wan2','text',false);
    const preview=el('div','preview');
    const submitLines=()=>[...new Set([...selected,...manual.value.split(/[,，]/).map(s=>s.trim()).filter(Boolean)])];
    const update=()=>{
      const adr=lines(text.value), chosen=submitLines();
      preview.textContent=adr.length && chosen.length?adr.length+' 条规则 · '+chosen.length+' 条线路\n'+adr.slice(0,64).map((ip,i)=>ip+' → '+nameOf(chosen[i%chosen.length])).join('\n'):'输入地址并选择至少一条线路，预览轮询顺序。';
    };
    exits().forEach(([value,label],i)=>{
      const cell=el('label','choice'), cb=checkbox('line'+i,false), order=el('small');
      cell.append(cb,el('span','',label),order);
      cell.dataset.value=value;
      cb.onchange=()=>{
        if(cb.checked) selected.push(value);
        else selected.splice(selected.indexOf(value),1);
        for(const c of choices.children) c.lastChild.textContent=selected.includes(c.dataset.value)?selected.indexOf(c.dataset.value)+1:'';
        update();
      };
      choices.append(cell);
    });
    choices.hidden=!choices.children.length;
    text.oninput=manual.oninput=update;
    update();
    modal('批量分配线路',[
      field('来源地址 · 剩余 '+(64-draft.rules.length)+' 条',text),
      el('p','','按勾选顺序轮询分配线路'),choices,
      field('手动追加 WAN / VPN 接口',manual,'可选，用逗号分隔，排在勾选线路之后。'),
      preview,el('p','note','新规则默认启用，目标和端口不限，优先级 31。SOCKS5 线路使用 TCP，WAN / VPN 使用任意协议。')
    ],'加入草稿',()=>{
      const ips=lines(text.value), selectedExits=submitLines(), next=copy(draft), id=makeIdFactory();
      requireThat(ips.length && ips.length<=64-next.rules.length,'请检查来源地址数量，最多保留 64 条规则。');
      requireThat(selectedExits.length,'请选择出口线路。');
      requireThat(new Set(ips).size===ips.length,'来源地址重复，请每个地址只填写一次。');
      requireThat(manual.value.split(/[,，]/).every(x=>!x.trim() || ifacePattern.test(x.trim())),'手动添加的线路应为接口短名，如 wan1。');
      ips.forEach((ip,i)=>{
        requireThat(ipv4(ip) && range(ip,true),'第 '+(i+1)+' 行需要单个私网 IPv4 地址。');
        const exit=selectedExits[i%selectedExits.length];
        next.rules.push({id:id(),name:'设备 '+ip,source:ip,target:'',ports:'',proto:exit.startsWith('@')?'tcp':'any',exit,priority:31,enabled:true});
      });
      saveDraft(next);
    });
  }
  function csv(line,i){
    const cols=[];
    let val='', quoted=false,closed=false;
    const invalid='第 '+(i+1)+' 行格式不正确，请检查引号和列数。';
    for(let j=0;j<line.length;j++){
      const c=line[j];
      if(quoted){
        if(c!=='"') val+=c;
        else if(line[j+1]==='"'){val+='"';j++;}
        else {quoted=false;closed=true;}
      } else if(c===','){cols.push(val);val='';closed=false;}
      else if(c==='"' && !val && !closed)quoted=true;
      else {requireThat(!closed && c!=='"',invalid);val+=c;}
    }
    cols.push(val);
    requireThat(!quoted && [3,5].includes(cols.length),invalid);
    const [name,host,port,user='',pass='']=cols;
    requireThat(validName(name) && ipv4(host.trim()) && validPort(port.trim()),'第 '+(i+1)+' 行名称、IPv4 地址或端口无效。');
    return {name:name.trim(),host:host.trim(),port:+port,user:user.trim(),pass,hasPass:false};
  }
  function batchNodes(){
    const data=input('csvData','','粘贴 CSV 文本，内容会隐藏','textarea');
    data.className='masked';
    const preview=el('div','preview','等待输入');
    const parse=()=>{
      const records=data.value.split(/\r?\n/).filter(s=>s.trim());
      requireThat(records.length>0 && records.length<=32-draft.nodes.length,'请检查导入数量，最多保留 32 个节点。');
      return records.map(csv);
    };
    data.oninput=()=>{
      try{
        const rows=parse();
        preview.textContent=rows.map(r=>r.name+' · '+r.host+':'+r.port).join('\n');
      } catch(e){preview.textContent=e.message;}
    };
    modal('批量导入 SOCKS5 节点',[
      el('p','note','仅导入你管理的节点。每行填写 名称,IPv4,端口,用户名,密码，无需表头。免认证节点仅填前三列。字段包含逗号时用双引号包裹。'),
      field('CSV 文本 · 剩余 '+(32-draft.nodes.length)+' 个节点',data),preview,
      el('small','','预览不包含账号和密码，应用更改后才保存到设备。')
    ],'加入草稿',()=>{
      const rows=parse(), next=copy(draft), id=makeIdFactory();
      for(const r of rows)next.nodes.push({id:id(),...r});
      saveDraft(next);
    });
  }
  function remove(item) {
    const key=tab;
    if(key==='nodes'){
      const refs=draft.rules.filter(r=>r.exit==='@'+item.id);
      if(refs.length){
        modal('节点仍被使用',[el('p','','请先修改或移除引用此节点的规则，包括已停用的规则。'),el('div','preview',refs.map(r=>r.name).join('\n'))],'知道了');
        return;
      }
    }
    modal(key==='rules'?'删除规则？':'删除节点？',[el('p','','将从草稿中移除「'+item.name+'」。应用更改后生效。')],'删除',()=>{
      const next=copy(draft);
      next[key]=next[key].filter(r=>r.id!==item.id);
      saveDraft(next);
    },true);
  }
  function status(r) {
    if(!equal(saved.rules.find(x=>x.id===r.id),r)) return 'pending';
    if(r.exit.startsWith('@') && !equal(saved.nodes.find(x=>'@'+x.id===r.exit),draft.nodes.find(x=>'@'+x.id===r.exit))) return 'pending';
    if (!r.enabled) return 'disabled';
    if(!known.call(states,r.id) || typeof states[r.id]!=='boolean')return 'unknown';
    return states[r.id]?'active':'down';
  }
  const labels={active:'运行中',down:'未运行',unknown:'待核实',disabled:'已停用',pending:'待应用'};
  function makeTable(records,rules){
    const table=el('table');
    const headers=rules?['规则名称','来源 / 目标','出口线路','协议 / 端口','状态','操作']:['节点名称','节点地址','认证方式','关联规则','操作'];
    const widths=rules?[19,22,16,14,12,17]:[26,24,17,18,15];
    const head=table.createTHead().insertRow();
    headers.forEach((t,i)=>{
      const th=el('th','',t);
      th.style.width=widths[i]+'%';
      th.scope='col';
      head.append(th);
    });
    const body=table.createTBody();
    records.forEach(item=>{
      const tr=body.insertRow();
      const cell=(label,...children)=>{
        const td=tr.insertCell();
        if(label)td.dataset.label=label;
        td.append(...children);
        return td;
      };
      const ops=[];
      if(rules) {
        const s=status(item), socks=item.exit.startsWith('@');
        cell('',el('b','',item.name),el('small','','优先级 '+item.priority));
        cell('来源 / 目标',item.source,el('small','','→ '+(item.target||'全部目标')));
        cell('出口线路',nameOf(item.exit),el('small','',socks?'SOCKS5':'WAN / VPN'));
        cell('协议 / 端口',el('span','chip',item.proto==='any'?'任意':item.proto.toUpperCase()),el('small','',item.ports||'全部端口'));
        cell('状态',el('span','pill '+s,labels[s])).className='status';
        const toggle=button((item.enabled?'停用':'启用')+' '+item.name,'switch',()=>{
          try{put('rules',{...item,enabled:!item.enabled});}catch(e){showError(e);}
        });
        toggle.setAttribute('role','switch');
        toggle.setAttribute('aria-checked',String(item.enabled));
        ops.push(toggle);
      } else {
        const refs=draft.rules.filter(r=>r.exit==='@'+item.id);
        const pending=!equal(saved.nodes.find(x=>x.id===item.id),item);
        cell('',el('b','',item.name),el('small','',pending?'待应用':'SOCKS5'));
        cell('节点地址',item.host+':'+item.port);
        cell('认证方式',item.user?'用户名及密码':'免认证');
        cell('关联规则',refs.length+' 条',el('small','','启用 '+refs.filter(r=>r.enabled).length+' 条'));
      }
      ops.push(button('编辑 '+item.name,'icon-button',()=>rules?editRule(item):editNode(item),'edit'),
               button('删除 '+item.name,'icon-button delete',()=>remove(item),'trash'));
      cell('',...ops).className='operations';
    });
    return table;
  }
  function list(){
    const rules=tab==='rules', q=$('search').value.trim().toLowerCase(), filter=$('filter').value;
    const records=draft[tab].filter(item=>{
      if (rules && filter && status(item)!==filter) return false;
      const keys=rules?[item.name,item.source,item.target,item.proto,item.ports,nameOf(item.exit)]:[item.name,item.host,item.port];
      return keys.join(' ').toLowerCase().includes(q);
    });
    $('count').textContent=ready?'显示 '+records.length+' / '+draft[tab].length+(rules?' 条规则':' 个节点'):'';
    if(ready && records.length) $('list').replaceChildren(makeTable(records,rules));
    else {
      const empty=wrap('empty',wrap('empty-mark',wrap('tile',icon(ready?tab:'refresh'))));
      if(!ready) empty.append(el('h3','',busy?'正在读取配置':'无法读取设备配置'),el('p','',busy?'请稍候。':'请检查管理连接后重新读取。'));
      else if(q || filter){
        empty.append(el('h3','','没有匹配的结果'),el('p','','尝试其他关键词，或清除当前筛选条件。'),
          button('清除筛选','',()=>{$('search').value='';$('filter').value='';list();}));
      } else {
        empty.append(el('h3','',rules?'还没有分流规则':'还没有 SOCKS5 节点'),
          el('p','',rules?'选择来源设备和出口线路，也可以将多台设备轮流分配到不同线路。':'添加你管理的节点，即可在分流规则中选择它作为出口。'),
          button(rules?'添加第一条规则':'添加第一个节点','primary',()=>rules?editRule():editNode(),'add'));
      }
      $('list').replaceChildren(empty);
    }
    $('list').querySelectorAll('button').forEach(b=>b.disabled=!!busy);
  }
  function draw(){
    const rules=tab==='rules';
    $('rulesTab').setAttribute('aria-pressed',String(rules));
    $('nodesTab').setAttribute('aria-pressed',String(!rules));
    $('stop').hidden=$('filter').hidden=!rules;
    $('search').placeholder=rules?'搜索规则、地址或线路':'搜索节点、地址或端口';
    $('addLabel').textContent=rules?'添加规则':'添加节点';
    $('batchLabel').textContent=rules?'批量分配':'批量导入';
    statistic();
    controls();
    list();
  }
  function switchTab(value){
    tab=value;
    $('search').value='';
    $('filter').value='';
    draw();
  }
  $('rulesTab').onclick=()=>switchTab('rules');
  $('nodesTab').onclick=()=>switchTab('nodes');
  $('add').onclick=()=>tab==='rules'?editRule():editNode();
  $('batch').onclick=()=>tab==='rules'?batchRules():batchNodes();
  $('search').oninput=$('filter').onchange=list;
  draw();
  reload();
})();
