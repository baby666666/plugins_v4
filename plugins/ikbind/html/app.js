'use strict'
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
let boundChoice,activeIPs=[]
let cfg,meta,scopeDraft,dirty=false,tab='rules',page=0,search='',busy=false,handler,stats={},tests={},timer,selected=new Set(),visible=[]
const text=(id,v)=>$(id).textContent=v
const set=(id,v)=>$(id).innerHTML=v
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
function enc(a){return btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
// iKuai 4.0.318 forwards data for show. Mutations retain their dedicated
// action and are never retried on an ambiguous network response.
async function call(action,data={}){
 if(location.protocol==='file:')throw Error('请从爱快已登录的插件管理页打开。')
 const ac=new AbortController(),to=setTimeout(()=>ac.abort(),95000)
 const send=async(op,param)=>{
  const r=await fetch('/Action/call',{method:'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal:ac.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({func_name:'plugin_ikbind',action:op,param})})
  if(!r.ok)throw Error('管理接口 HTTP '+r.status)
  const obj=await r.json()
  if((obj.code!=null&&Number(obj.code)!==0)||(obj.Result!=null&&Number(obj.Result)%10000!==0))throw Error('系统未接受本次操作，请检查登录状态和操作权限。')
  let d=obj.Data??obj.results??obj
  if(typeof d==='string')d=JSON.parse(d)
  if(typeof d?.ok!=='boolean'&&d?.data)d=d.data
  return {d,generic:(obj.code===0||obj.code==='0'||obj.Result===10000||obj.Result===0)&&obj.Data==null&&obj.results==null&&typeof d?.ok!=='boolean'}
 }
 try{
  let d
  if(action==='show'){
   ({d}=await send('show',{TYPE:'data'}))
  }else{
   const ikbdata=enc(new TextEncoder().encode(JSON.stringify(data)))
   if(action==='page'||action==='stats'){
    ({d}=await send('show',{TYPE:'data',ikbview:action,ikbdata}))
   }else{
    const ikbref=uid()
    const answer=await send(action,{ikbdata,ikbref})
    d=answer.d
    if(answer.generic){
     ({d}=await send('show',{TYPE:'data',ikbview:'receipt',ikbref}))
     if(d?.op!==action||d?.ref!==ikbref)throw Error('无法核对操作回执，请重新读取配置确认结果。')
    }else if(d?.ref!=null&&(d.ref!==ikbref||d.op!==action)){
     throw Error('操作回执不匹配，请重新读取配置确认结果。')
    }
   }
  }
  if(d?.ok!==true)throw Error(d?.error||'未收到有效结果，请检查固件及插件安装状态。')
  return d
 }catch(e){if(e.name==='AbortError')throw Error('请求超时，请先重新读取并确认状态。');if(e.name==='SyntaxError')throw Error('请从已登录的 4.0.318 插件管理页面打开。');throw e}finally{clearTimeout(to)}
}
function toast(msg){text('toast',msg);$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4800)}
function note(msg,cls=''){text('notice',msg);$('notice').className=cls}
async function run(fn){
 if(busy)return
 busy=true;document.body.classList.add('busy');$('submit').disabled=true
 try{await fn()}catch(e){if($('dlg').open)text('error',e.message);else{note(e.message,'error');toast(e.message)}}finally{busy=false;document.body.classList.remove('busy');$('submit').disabled=false}
}
async function load(){
 const m=await call('show')
 const {on,lan,udp,dns,rev}=m,rows=Math.max(m.nodeCount,m.ruleCount)
 const nodes=[],rules=[]
 for(let start=0;start<rows;start+=32){
  if(rows>64)note('读取配置　'+Math.round(100*start/rows)+'%')
  const p=await call('page',{start,rev})
  nodes.push(...p.nodes);rules.push(...p.rules)
 }
 if(nodes.length!==m.nodeCount||rules.length!==m.ruleCount)throw Error('读取内容不完整，请重试。')
 cfg={on,lan,udp,dns,rev,nodes,rules};meta=m;scopeDraft=readScope(lan);dirty=false;selected.clear();stats={};tests={}
 boundChoice=undefined;activeIPs=on&&lan==='bound'?rules.map(r=>r.ip):[]
 $('panel').hidden=false;render()
}
function header(){
 const suspended=cfg.rules.filter(x=>x.paused).length, w=meta.warning||meta.daemon?.warning
 const live=meta.on&&meta.daemon&&!w
 const m=(name,v,foot)=>`<div class="metric"><small>${name}</small><strong>${v}</strong><small>${esc(foot)}</small></div>`
 set('summary',m('接管状态',`<i class="led ${live?'on':'off'}"></i>${w?'需检查':live?'运行中':'未启用'}`,meta.guard==='bound'?'仅绑定的 IPv4':meta.guard?'接口 '+scopeLabel(meta.guard):cfg.lan==='bound'?'未绑定走原线路':'未修改现有线路')+m('终端绑定',cfg.rules.length,suspended+' 台暂停')+m('SOCKS5 节点',cfg.nodes.length,'仅固定出口')+m('DNS 路径',cfg.lan==='bound'&&!meta.on?'原线路':'随代理',cfg.lan==='bound'&&!meta.on?'未启用绑定代理':cfg.udp?'UDP 关联已配置':'普通 UDP 阻断'))
 $('save').disabled=!dirty;text('save',dirty?'应用更改 •':'应用更改')
 text('revision','配置版本 '+meta.rev+(dirty?'　含未保存修改':''))
 if(w)note(w+'　请从独立管理口核查，保持受管终端离线。','error')
 else if(dirty&&cfg.lan==='bound')note(cfg.on?'应用后仅代理已绑定的 IPv4。暂停会阻断，删除会恢复原线路。请勿绑定管理设备。':meta.on?'应用后将解除管控，原受管地址可能直连。只想断网请使用暂停。':'应用后仅保存配置。未启用管控，终端仍走原线路。','draft')
 else if(dirty)note('草稿尚未应用。快速切换与检测仅在保存后可用。','error')
 else if(cfg.lan==='bound'){
  if(live)note('仅代理绑定的私网 IPv4。暂停或代理失效时阻断，未绑定走原线路。请另行禁用 IPv6。','good')
  else if(cfg.rules.length)note('管控未启用。请在接管设置中启用后应用，当前绑定不会代理。','draft')
  else note('添加代理节点，绑定私网 IPv4，再点「应用更改」即可启用。未绑定走原线路。请勿绑定管理设备，并另行禁用 IPv6。')
 }
 else if(live)note('受管接口禁止直接转发。未绑定、暂停和 IPv6 流量阻断。节点状态以实际检测为准。','good')
 else note('先添加代理节点与终端绑定，再到接管设置选择专用 LAN 或 VPN 入口。请使用其他接口管理路由器。')
}
function render(){
 if(!cfg)return
 header();document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('current',tab===x.dataset.tab))
 set('toolbar','');set('pager','')
 if(tab==='settings')return settings()
 if(tab==='check')return checks()
 const r=tab==='rules'
 set('toolbar',`<div class="tools"><input type="search" id="search" value="${esc(search)}" placeholder="${r?'搜索 IP、备注或节点':'搜索节点、IP 或账号'}"><button data-do="refresh">${r?'更新统计':'检测本页'}</button></div><div class="tools"><button data-do="export">导出</button><button data-do="import">批量导入</button>${r?'<button data-do="remap">CSV 换绑</button>':''}<button class="primary" data-do="add">＋ 添加${r?'绑定':'节点'}</button></div>`)
 $('search').oninput=e=>{search=e.target.value;page=0;list()}
 list()
}
const bytes=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GB':n>=1048576?(n/1048576).toFixed(1)+' MB':n>=1024?(n/1024).toFixed(1)+' KB':(n||0)+' B'
function btn(id,name,i='',extra=''){return `<button class="text ${extra}" data-do="${id}" data-i="${i}">${name}</button>`}
function list(){
 const r=tab==='rules',q=search.toLowerCase().trim(),ns=new Map(cfg.nodes.map(n=>[n.id,n])),counts=new Map()
 for(const a of cfg.rules)counts.set(a.node,(counts.get(a.node)||0)+1)
 const items=cfg[tab].map((v,i)=>({v,i})).filter(({v})=>(r?[v.ip,v.label,ns.get(v.node)?.name,ns.get(v.node)?.host]:[v.name,v.host,v.user]).join(' ').toLowerCase().includes(q))
 page=Math.max(0,Math.min(page,Math.ceil(items.length/30)-1));visible=items.slice(page*30,page*30+30)
 if(!visible.length){
 set('work',`<div class="empty"><b>${q?'没有匹配项':r?'还没有终端绑定':'添加第一个 SOCKS5 节点'}</b><p>${q?'换个关键词试试。':r?'每个内网 IPv4 独立选择一个出口。可单独切换，也可批量导入。':'支持无认证或账号密码认证，节点地址使用固定 IPv4。'}</p>${q?'':`<button class="primary" data-do="${r&&!cfg.nodes.length?'gotoNodes':'add'}">${r&&!cfg.nodes.length?'先添加节点':r?'添加绑定':'添加节点'}</button>`}</div>`)
 set('pager','');return
 }
 let html=r&&selected.size?`<div class="box tools">已选 ${selected.size} 台 <button data-do="batch">换绑</button><button data-do="pauseAll">暂停</button><button data-do="resumeAll">恢复</button><button data-do="deselect">取消选择</button></div>`:''
 const heads=r?['<input type="checkbox" id="all" aria-label="选择本页">终端 / 备注','绑定节点','状态','当前连接','上行 / 下行','操作']:['节点名称','服务器','账号','DNS（TCP）','终端数','连通检测','操作']
 html+='<div class="scroller"><table><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'
 for(const {v,i} of visible){
 if(r){
 const n=ns.get(v.node),s=stats[v.ip],failed=s&&s.lastFail>s.lastOK&&!v.paused
 const label=v.paused?'已暂停':dirty?'草稿':!meta.on?'未接管':!meta.daemon||meta.warning?'需检查':failed?'近期失败':s?.active?'有连接':'已绑定'
 html+=`<tr><td><label><input type="checkbox" data-pick="${i}" ${selected.has(v.ip)?'checked':''}>${esc(v.ip)}</label><small>${esc(v.label||'')}</small></td><td><strong>${esc(n?.name||'未找到节点')}</strong><small>${n?esc(n.host+':'+n.port):''}</small></td><td><span class="pill ${failed?'red':v.paused||dirty||!meta.on?'gray':''}">${label}</span></td><td>${s?.active??'—'}${s?.udpReader>=0?'<small>UDP 线程 '+Number(s.udpReader)+'</small>':''}</td><td>${s?bytes(s.up)+' / '+bytes(s.down):'—'}<small>${s?.failed?'失败 '+s.failed+' 次':''}</small></td><td>${btn('switch','换绑',i)+btn('pause',v.paused?'恢复':'暂停',i)+btn('edit','编辑',i)+btn('del','删除',i,'danger')}</td></tr>`
 }else{
 const t=tests[v.id]
 html+=`<tr><td><strong>${esc(v.name)}</strong></td><td>${esc(v.host)}:${esc(v.port)}</td><td>${esc(v.user||'无认证')}</td><td>${esc(v.dns||cfg.dns)}</td><td>${counts.get(v.id)||0}</td><td><span class="pill ${!t?'gray':t.bad?'red':''}" title="${esc(t?.error)}">${esc(t?.text||'未检测')}</span></td><td>${btn('probe','检测',i)+btn('edit','编辑',i)+btn('del','删除',i,'danger')}</td></tr>`
 }}
 set('work',html+'</tbody></table></div>')
 $('work').querySelectorAll('tbody tr').forEach(tr=>Array.from(tr.cells).forEach((td,j)=>{td.dataset.label=j?heads[j]:(r?'终端':'节点')}))
 if(r){$('all').checked=visible.every(({v})=>selected.has(v.ip));$('all').onchange=e=>{for(const {v} of visible)e.target.checked?selected.add(v.ip):selected.delete(v.ip);list()}}
 set('pager',`<span>共 ${items.length} 条　每页 30 条</span><div class="tools"><button data-do="prev" ${page?'':'disabled'}>上一页</button>${page+1} / ${Math.ceil(items.length/30)}<button data-do="next" ${(page+1)*30>=items.length?'disabled':''}>下一页</button></div>`)
}
const lanName=/^lan[0-9]{1,4}([.][0-9]{1,4})?$/
const vpnName=/^(ppp|l2tp|pptp|tun|tap|ovpn|sovpn|wg|wireguard|ikec|ipsec|vpn)[0-9]{0,5}([.][0-9]{1,4})?[+]?$/
function validVPNName(name){return typeof name==='string'&&name.length<=15&&vpnName.test(name)}
function readScope(raw=''){
 if(raw==='bound')return {mode:'bound',lan:'',vpnInterface:'',vpnCIDR:''}
 if(!raw.startsWith('vpn:'))return {mode:'lan',lan:raw,vpnInterface:'',vpnCIDR:''}
 const [,vpnInterface,...tail]=raw.split(':')
 return {mode:'vpn',lan:'',vpnInterface,vpnCIDR:tail.join(':')}
}
function scopeLabel(raw){
 if(raw==='bound')return '仅绑定的 IPv4'
 const s=readScope(raw)
 return s.mode==='vpn'?'VPN · '+s.vpnInterface+' · '+s.vpnCIDR:raw
}
function ipv4Number(ip){
 const octets=String(ip).split('.')
 if(octets.length!==4||octets.some(o=>!/^(0|[1-9][0-9]{0,2})$/.test(o)||Number(o)>255))return NaN
 return octets.reduce((n,o)=>n*256+Number(o),0)
}
function vpnProblem({vpnInterface,vpnCIDR}){
 if(!validVPNName(vpnInterface))return '请填写有效的 VPN 接口名或前缀，含末尾的 + 最多 15 个字符。'
 const [ip,bits,...rest]=vpnCIDR.split('/'),start=ipv4Number(ip),size=2**(32-Number(bits))
 const [a,b]=ip.split('.').map(Number)
 const minBits=a===10?8:a===172&&b>=16&&b<=31?12:a===192&&b===168?16:Infinity
 if(rest.length||!/^(?:[89]|[12][0-9]|3[0-2])$/.test(bits)||Number(bits)<minBits||start%size!==0)
  return '请填写规范的私网 IPv4 网段，如 10.44.0.0/24。仅允许 10.0.0.0/8、172.16.0.0/12、192.168.0.0/16 及其子网。'
 const contains=ip=>{const n=ipv4Number(ip);return n>=start&&n<start+size}
 const node=cfg.nodes.find(n=>contains(n.host))
 if(node)return '代理节点 '+node.host+' 与 VPN 地址池重叠，请使用独立网段。'
 const rule=cfg.rules.find(r=>!contains(r.ip))
 if(rule)return '绑定地址 '+rule.ip+' 不在 VPN 接管网段 '+vpnCIDR+' 内，请核对所有绑定，包括暂停的终端。'
 return ''
}
function showVPNStatus(){
 const s=scopeDraft,problem=vpnProblem(s)
 const target=s.vpnInterface.endsWith('+')?'所有以 '+s.vpnInterface.slice(0,-1)+' 开头的接口':'接口 '+s.vpnInterface
 $('vpnStatus').classList.toggle('bad',!!problem)
 text('vpnStatus',problem||'匹配'+target+'，共 '+cfg.rules.length+' 条绑定。')
}
function syncBound(){
 if(cfg.lan==='bound')cfg.on=!!cfg.rules.length&&(boundChoice??(meta.on||(!meta.guard&&(!meta.ruleCount||meta.lan!=='bound'))))
}
function settings(){
 const s=scopeDraft,vpn=s.mode==='vpn',bound=s.mode==='bound',lock=meta.on?'disabled':''
 const opts=[...new Set([...(Array.isArray(meta.interfaces)?meta.interfaces:[]),s.lan].filter(x=>lanName.test(x)))]
 const found=[...new Set((Array.isArray(meta.vpnInterfaces)?meta.vpnInterfaces:[]).filter(x=>validVPNName(x)&&!x.endsWith('+')))]
 const boundHelp=`<div class="caution"><strong>只代理手动绑定的私网 IPv4。</strong>未绑定的地址沿用爱快原线路。暂停会阻断该地址，删除绑定会恢复原线路。增删绑定、换节点无需解除管控。
 <p>按爱快实际收到的源地址识别。请固定终端地址，避免地址复用或上游 NAT，并确保爱快有到终端的回程路由。请用未绑定的地址管理路由器。</p>
 本模式不处理 IPv6 或隧道外流量。请另行禁用 IPv6，VPN 客户端需将默认路由和 DNS 都送入隧道。</div>`
 const lanField=`<label>专用 LAN 接口<select id="lan" ${lock}><option value="">请选择，禁止使用当前管理口</option>${opts.map(x=>`<option ${s.lan===x?'selected':''}>${esc(x)}</option>`).join('')}</select></label>`
 const vpnFields=`<label>VPN 接口或动态前缀<input id="vpnInterface" value="${esc(s.vpnInterface)}" list="vpnInterfaces" autocomplete="off" spellcheck="false" placeholder="如 tun0 或 ppp+" aria-describedby="vpnHelp" ${lock}></label>
 <datalist id="vpnInterfaces">${found.map(x=>`<option value="${esc(x)}"></option>`).join('')}</datalist>
 <label>VPN 专用 IPv4 网段（CIDR）<input id="vpnCIDR" value="${esc(s.vpnCIDR)}" autocomplete="off" spellcheck="false" placeholder="如 10.44.0.0/24" aria-describedby="vpnStatus" ${lock}></label>`
 const vpnHelp=`<p id="vpnHelp">${found.length?'可选择检测到的接口或手填。':'尚未检测到 VPN 接口，可手填。'}tun0 仅匹配该接口，ppp+ 匹配所有以 ppp 开头的接口，包括将来创建的接口。切换模式会保留绑定。</p>
 <div id="vpnStatus" role="status"></div>
 <div class="caution"><strong>请只选择专用 VPN 入口。</strong>匹配的整个接口或接口组都会受管，网段外、未绑定、暂停和 IPv6 流量均阻断。禁止与 WAN 拨号或管理口共用，包括使用相同前缀的接口。请从其他接口管理。
 <p>为每位用户固定分配唯一的 VPN 地址，避免地址复用导致串线。客户端应使用全隧道，将默认路由与 DNS 都指向 VPN，并阻断隧道断开后的直连。路由器无法管控绕过隧道的流量。</p>
 启用前请备份并关闭受管流量加速，设置常驻禁止直连策略。插件会在 /etc/mnt/ikuai_firstboot.sh 写入开机阻断规则，解除管控时移除。</div>`
 set('work',`<section class="box scope"><h2>接管范围</h2>
 <div class="grid"><label>接管模式<select id="scopeMode" ${lock}><option value="bound" ${bound?'selected':''}>仅绑定的 IPv4</option><option value="lan" ${s.mode==='lan'?'selected':''}>专用 LAN 接口</option><option value="vpn" ${vpn?'selected':''}>VPN 客户端</option></select></label>
 ${bound?'':vpn?vpnFields:lanField}
 <label>默认上游 DNS（IPv4:TCP 端口）<input id="dns" value="${esc(cfg.dns)}"></label></div>
 ${bound?boundHelp:vpn?vpnHelp:'<div class="caution">启用后整个选定接口都将受管，包含未登记设备。除 DHCP 请求和本插件的代理入口外，终端无法从该接口访问路由器管理页。请从另一接口操作，先关闭该 LAN 的流量加速，设置常驻禁止直连策略。启用时将修改 /etc/mnt/ikuai_firstboot.sh，在开机时临时封锁选定 LAN，直到防火墙和内核就绪。解除管控时移除此片段。请先备份配置。</div>'}
 <div class="row"><label><input type="checkbox" id="udp" ${cfg.udp?'checked':''} ${meta.on?'disabled':''}>代理普通 UDP</label><span>需 TPROXY 和节点支持 UDP ASSOCIATE。关闭后 UDP 仅允许 DNS。${bound?'':'开启普通 UDP 时，路由器在所有非 lan 前缀的接口上阻断本机发出的 IPv4 ICMP 主机不可达（3/1），会影响其他线路的同类错误通知。'}</span></div>
 <div class="row"><label><input type="checkbox" id="on" ${cfg.on?'checked':''}>${bound?'启用绑定代理':vpn?'启用专用 VPN 管控':'启用专用 LAN 管控'}</label><span>${bound?'首次添加绑定后自动勾选。取消并应用将让全部绑定恢复原线路。':'解除后恢复系统路由。修改模式、接口、网段或 UDP 设置前需隔离终端并解除管控。'}</span></div>
 <p>${bound?'已绑定的 IPv4 流量中，':'IPv6 禁止转发。'}TCP / UDP 53 统一通过绑定代理连接上游 DNS 的 TCP 端口，UDP 查询按内网 IP 和当前绑定独立复用连接，空闲 10 秒关闭，不共享缓存。加密 DNS 作为普通业务流量走同一出口。</p>
 </section><section class="box"><h2>配置维护</h2><p>导出的 JSON 不含密码，导入至新设备需重新填写。节点密码在路由器私有配置文件中明文保存，请使用可信管理网络和 HTTPS。</p><div class="tools"><button data-do="backup">导出脱敏配置</button><button data-do="restore">导入配置</button></div></section>`)
 if(vpn&&(s.vpnInterface||s.vpnCIDR))showVPNStatus()
 const sync=()=>{
  cfg.lan=s.mode==='bound'?'bound':s.mode==='vpn'?'vpn:'+s.vpnInterface+':'+s.vpnCIDR:s.lan
  dirty=true;header()
 }
 if(!meta.on){
  $('scopeMode').onchange=e=>{s.mode=e.target.value;sync();if(s.mode==='bound')syncBound();else cfg.on=false;header();settings();$('scopeMode').focus()}
  for(const key of bound?[]:vpn?['vpnInterface','vpnCIDR']:['lan'])$(key).oninput=e=>{
   s[key]=e.target.value.trim();sync();if(vpn)showVPNStatus()
  }
 }
 for(const key of ['dns','udp','on'])$(key).oninput=e=>{cfg[key]=e.target.type==='checkbox'?e.target.checked:e.target.value.trim();if(bound&&key==='on')boundChoice=cfg.on;dirty=true;header()}
}
function checks(){
 const pk=meta.daemon?.packets
 const stat=(...keys)=>pk&&keys.every(k=>pk[k]!=null)?keys.map(k=>pk[k]).join(' / '):'—'

 const rows=[['内核版本','sing-box 1.14.10 / IKBind '+meta.version],['进程号',meta.daemon?.pid||'未运行'],['可用文件描述符上限',meta.daemon?.fd||'—'],['描述符预算拒绝次数',meta.daemon?.overloaded??'—'],['UDP 接收 / 交给代理 / 回送',meta.daemon?.packets?[meta.daemon.packets.read,meta.daemon.packets.sent,meta.daemon.packets.returned].join(' / '):'—'],['UDP 回程批次 / 合批包 / 单发回退',meta.daemon?.packets?.txMultiCalls!=null?[meta.daemon.packets.txMultiCalls,meta.daemon.packets.txMultiPackets,meta.daemon.packets.txMultiSuffix].join(' / '):'—'],['UDP 分配方式',pk?.shardMask?'源地址分配 · 掩码 0x'+pk.shardMask.toString(16):pk?.readers?'系统分配':'未启用'],
 ['四个分路监听端口',pk?.shardMask?stat('shardPort0','shardPort1','shardPort2','shardPort3'):'—'],
 ...(meta.virtio?.cpus===4?[['临时端口保留',meta.reservedPortsActive?'本插件保留 8 个端口':'未接管，沿用系统设置']]:[]),
 ['独立监听数 / 累计独立代理关联',stat('soloReaders','privateRelays')],
 ['平均每批接收包数',pk?.read&&pk.batches0!=null?(pk.read/Math.max(1,Array.from({length:pk.readers},(_,i)=>pk['batches'+i]||0).reduce((a,b)=>a+b,0))).toFixed(2):'—'],
 ['合批等待 / 唤醒超时 2 ms 以上',stat('parks','lateWakes')],
 ['合批平均 / 最长实际等待（毫秒）',pk?.parks?[(pk.parkNs/1e6/pk.parks).toFixed(3),(pk.maxParkNs/1e6).toFixed(3)].join(' / '):'—'],
 ['分路不符已拒绝',stat('shardMismatch')],
 ['关联并发上限 / 请求 / 等待',stat('assocLimit','assocAttempts','assocWait')],
 ['关联超时 / 排队总时长（毫秒）',pk?.assocTimeout!=null?pk.assocTimeout+' / '+(pk.assocWaitUs/1000).toFixed(1):'—'],
 ['SOCKS5 关联平均耗时',pk?.assocAttempts?(pk.assocUs/1000/pk.assocAttempts).toFixed(2)+' ms':'—'],
 ['DNS 新建 / 复用 / 当前空闲',stat('dnsDial','dnsReuse','dnsIdle')],
 ['DNS 过期 / 写前剔除 / 重试',stat('dnsExpired','dnsStale','dnsRetry')],
 ['高负载 DNS 错峰次数 / 平均计划等待',pk?.dnsSpaced?pk.dnsSpaced+' / '+(pk.dnsHoldUs/1000/pk.dnsSpaced).toFixed(2)+' ms':'—'],
 ['DNS 首次 TCP 超时后重拨',stat('dnsConnectRetry')],
 ['DNS 错误应答 / 池满',stat('dnsInvalid','dnsPoolFull')],
 ['UDP 关联失败 / 队列拒绝',meta.daemon?.packets?[meta.daemon.packets.openFail,meta.daemon.packets.queueFull].join(' / '):'—'],['UDP 发包 / 回包错误',meta.daemon?.packets?[meta.daemon.packets.sendFail,meta.daemon.packets.replyFail].join(' / '):'—'],['UDP 监听数 / 分路收包',meta.daemon?.packets?.readers?meta.daemon.packets.readers+' 路 · '+Array.from({length:Math.min(8,meta.daemon.packets.readers)},(_,i)=>meta.daemon.packets['rx'+i]).join(' / '):'—'],['UDP 绑定线程 / CPU 编号',meta.daemon?.packets?.readers?(meta.daemon.packets.pinned||0)+' 路 · '+Array.from({length:Math.min(8,meta.daemon.packets.readers)},(_,i)=>meta.daemon.packets['cpu'+i]??'自动').join(' / '):'—'],['CPU 提示 / 事件循环关联 / 回包',meta.daemon?.packets?.readers?[meta.daemon.packets.hints??0,meta.daemon.packets.registrations??0,meta.daemon.packets.polled??0].join(' / '):'—'],['UDP 回包暂时阻塞丢弃',meta.daemon?.packets?.replyBusy??'—'],['UDP 分路溢出',meta.daemon?.packets?.readers&&meta.daemon.packets.overflow0!=null?Array.from({length:Math.min(8,meta.daemon.packets.readers)},(_,i)=>meta.daemon.packets['overflow'+i]).join(' / '):'—'],['UDP 分路满批次数',meta.daemon?.packets?.readers&&meta.daemon.packets.full0!=null?Array.from({length:Math.min(8,meta.daemon.packets.readers)},(_,i)=>meta.daemon.packets['full'+i]).join(' / '):'—'],['UDP / DNS 总接收缓冲 (MiB)',meta.daemon?.packets?[(meta.daemon.packets.rcvbuf/1048576).toFixed(meta.daemon.packets.rcvbuf<1048576?4:1),(meta.daemon.packets.dnsRcvbuf/1048576).toFixed(1)].join(' / '):'—'],['UDP / DNS 监听溢出',meta.daemon?.packets?[meta.daemon.packets.overflow,meta.daemon.packets.dnsOverflow].join(' / '):'—'],['防火墙管控记录',meta.guard?scopeLabel(meta.guard):'未启用'],['内核配置版本',meta.daemon?.rev??'—'],['系统检查',meta.warning||meta.daemon?.warning||(meta.on?'挂钩检查通过':'未接管')]]
 set('work',`<section class="box"><div class="paneltitle"><h2>内核与防火墙</h2><button data-do="repair">检查并修复</button></div>${rows.map(([k,v])=>`<div class="row"><b>${k}</b><span>${esc(v)}</span></div>`).join('')}${meta.guard&&!meta.on?'<button data-do="clear" class="warn">清理残留管控</button>':''}</section><section class="box"><h2>VirtIO 队列设置</h2><p>${meta.virtio?.active?(meta.virtio.mode==='rt'?'已启用 · 本地处理与短接收队列':meta.virtio.mode==='short'?'已启用 · 队列本地处理与短轮询预算':'已启用 · 队列本地处理'):meta.virtio?.mode&&meta.virtio.mode!=='off'?'配置未完全生效，请先恢复并核对网卡。':meta.virtio?.available?'当前使用系统设置。':'需要 2、4 或 8 核、两张队列数等于核心数的 VirtIO 网卡和 lan1 普通 UDP 管控。'}</p><p>本地处理关闭 eth0 和 eth1 的 RPS 软件分发。${meta.virtio?.cpus===2?'双核仅支持本地处理。先记录丢包、延迟和 CPU，效果变差时恢复系统设置。':'短预算还会把全机网络轮询上限调整为 300 包和 2000 微秒。八路监听时可选短接收队列，将每路接收缓冲请求调到 4 KiB，减少积压但可能增加丢包。约一秒后刷新检查缓冲总量。'}调优会影响其他业务，重启后重新应用。</p>${meta.virtio?.cpus===4?'<p>四核调优仅在默认端口范围且保留列表为空时，排除 2500、2502、2504、2506、2508、2510、15602、32016，避免系统自动选作本地端口。已有保留列表保持原样。</p>':''}${(meta.virtio?.owned||meta.virtio?.mode&&meta.virtio.mode!=='off')?'<button data-do="qoff">恢复系统设置</button>':meta.virtio?.available?'<button data-do="qlocal">仅本地处理</button>'+(meta.virtio.cpus>=4?' <button data-do="qshort">本地处理与短预算</button>':'')+(meta.virtio.cpus===8&&meta.daemon?.packets?.readers===8?'<button data-do="qrt">本地处理与短接收队列</button>':''):''}</section><section class="box"><h2>上线检查</h2><p>先用一台非管理终端测试。切换前后核对出口与 DNS，在节点离线、内核停止、系统重启时检查 WAN 抓包。此页仅检查本地规则与进程，不能验证真实出口。</p><p>若启用失败，保持受管终端离线，检查 iptables、ip6tables、REDIRECT、TPROXY、策略路由表 2431、优先级 12431 与端口 47660、47662–47666。关闭其他接管同一接口的插件。</p></section>`)
}
function modal(title,html,fn,label='保存草稿'){
 text('title',title);set('fields',html);text('submit',label);text('error','');handler=fn;$('dlg').showModal()
}
function close(){handler=null;$('dlg').close();set('fields','')}
$('close').onclick=close
$('dlg').oncancel=e=>{e.preventDefault();if(!busy)close()}
$('form').onsubmit=e=>{e.preventDefault();run(async()=>{text('error','');if(await handler()!==false)close()})}
function draft(){syncBound();dirty=true;selected.clear();stats={};render()}
function field(title,id,val='',type='text',help=''){return `<label>${title}<input id="f_${id}" type="${type}" value="${esc(val)}" autocomplete="off" placeholder="${esc(help)}"></label>`}
const val=k=>$('f_'+k).value.trim()
function options(id){return `<label class="field">目标代理<select id="f_node">${cfg.nodes.map(n=>`<option value="${esc(n.id)}" ${n.id===id?'selected':''}>${esc(n.name+'　'+n.host+':'+n.port)}</option>`).join('')}</select></label>`}
function validate(){
 if(meta.on&&(cfg.lan!==meta.lan||cfg.udp!==meta.udp))throw Error('请先隔离受管终端并解除管控，再修改接管范围或 UDP 模式。')
 const s=scopeDraft
 if(s.mode==='vpn'){
  const problem=vpnProblem(s)
  if(problem)throw Error(problem)
 }else if(s.lan&&!lanName.test(s.lan))throw Error('请选择有效的专用 LAN 接口。')
 const ips=new Set(),ns=new Set(cfg.nodes.map(n=>n.id))
 for(const r of cfg.rules){if(ips.has(r.ip)||!ns.has(r.node))throw Error('绑定重复或找不到节点 '+r.ip);ips.add(r.ip)}
}
function edit(i){
 if(tab==='nodes'){
 const v=cfg.nodes[i]||{}
 modal(i<0?'添加 SOCKS5 节点':'编辑代理节点',`<div class="grid">${field('名称','name',v.name)}${field('节点 IPv4','host',v.host,'text','例如 203.0.113.10') }${field('端口','port',v.port||1080,'number') }${field('上游 DNS（留空继承）','dns',v.dns,'text',cfg.dns)}${field('用户名（可选）','user',v.user)}${field('密码','pass',v.pass,'password',v.saved?'留空保留已存密码':'可选')}</div><p class="hint">服务器地址只能使用 IPv4。修改地址、端口或账号后须重新填写密码。</p>`,()=>{
 const n={id:v.id||uid(),name:val('name'),host:val('host'),port:Number(val('port')),user:val('user'),pass:$('f_pass').value,dns:val('dns'),saved:!!v.saved&&!!val('user')}
 if(!n.name||!n.host||!Number.isInteger(n.port)||n.port<1||n.port>65535)throw Error('请填写节点名称、IPv4 和有效端口。')
 if(n.user&&!n.pass&&(!n.saved||v.host!==n.host||v.port!==n.port||v.user!==n.user))throw Error('请填写密码。')
 if(!n.user&&n.pass)throw Error('请填写用户名。')
 if(i<0)cfg.nodes.push(n);else cfg.nodes[i]=n
 delete tests[n.id];draft()
 })
 }else{
 if(!cfg.nodes.length)throw Error('请先添加代理节点。')
 const v=cfg.rules[i]||{}
 modal(i<0?'添加终端绑定':'编辑终端绑定',options(v.node)+`<div class="grid">${field('内网 IPv4','ip',v.ip,'text','192.168.20.10') }${field('备注','label',v.label)}</div><p class="hint">${cfg.lan==='bound'?'请填爱快实际收到的私网源 IPv4，勿绑定管理地址。改 IP 后旧地址恢复原线路。':scopeDraft.mode==='vpn'?'请在 VPN 服务端固定分配地址，避免重复使用。未绑定地址会被阻断。':'建议在 DHCP 中固定终端 IP。未绑定地址会被阻断。'}</p>`,()=>{
 const r={ip:val('ip'),label:val('label'),node:val('node'),paused:!!v.paused}
 if(!r.ip||cfg.rules.some((x,j)=>j!==i&&x.ip===r.ip))throw Error('IP 为空或已存在。')
 if(i<0)cfg.rules.push(r);else cfg.rules[i]=r;draft()
 })
 }}
function parseLine(row,strict=false){
 row=row.replace(/^\uFEFF/,'');const cols=[];let val='',quoted=false,closed=false
 for(let i=0;i<row.length;i++){
  const c=row[i]
  if(strict&&closed&&c!==','&&!/\s/.test(c))throw Error('CSV 引号后存在多余字符。')
  if(c==='"'){
   if(quoted&&row[i+1]==='"'){val+='"';i++}
   else{if(strict&&!quoted&&val.trim())throw Error('CSV 引号位置错误。');closed=quoted;quoted=!quoted}
  }
  else if(c===','&&!quoted){cols.push(val);val='';closed=false}
  else val+=c
 }
 if(quoted)throw Error('CSV 引号不完整。')
 return [...cols,val]
}
function remapPlan(input,allowShared){
 if(!input.trim())throw Error('请粘贴需要换绑的 IP 和节点名称。')
 if(input.length>16777216)throw Error('换绑内容过大。')
 const rows=input.replace(/^\uFEFF/,'').replace(/(?:\r\n|\r|\n)$/,'').split(/\r\n|\r|\n/)
 if(rows.length>32768)throw Error('一次最多换绑 32768 条。')
 const existing=new Set(cfg.rules.map(r=>r.ip)),names=new Map(),targets=new Map()
 for(const n of cfg.nodes)names.set(n.name,names.has(n.name)?null:n.id)
 for(const [i,line] of rows.entries()){
  const prefix='第 '+(i+1)+' 行'
  if(!line.trim())throw Error(prefix+'为空行。')
  let a
  try{a=parseLine(line,true).map(v=>v.trim())}catch(e){throw Error(prefix+'的'+e.message)}
  const [ip,name]=a
  if(a.length!==2||!ip||!name||line.includes('\0'))throw Error(prefix+'须填写两列，依次为内网 IP 和节点名称。')
  if(!existing.has(ip))throw Error(prefix+'的 IP 尚未绑定。')
  if(targets.has(ip))throw Error(prefix+'的 IP 重复。')
  if(!names.has(name))throw Error(prefix+'找不到目标节点。')
  if(!names.get(name))throw Error(prefix+'的目标节点名称不唯一。')
  targets.set(ip,names.get(name))
 }
 // Check the final assignment so exchanging nodes needs no temporary free node.
 const counts=new Map(),changed=[]
 const rules=cfg.rules.map(r=>{
  const node=targets.get(r.ip)??r.node
  counts.set(node,(counts.get(node)||0)+1)
  if(node===r.node)return r
  changed.push(node)
  return {...r,node}
 })
 if(!changed.length)throw Error('所有绑定均未改变。')
 const shared=new Set(changed.filter(id=>counts.get(id)>1)).size
 if(shared&&!allowShared)throw Error('换绑后有 '+shared+' 个目标节点将被共用。请调整映射或明确允许共享。')
 return {rules,total:rows.length,changed:changed.length,shared}
}
function remap(){
 if(!cfg.rules.length)throw Error('请先添加终端绑定。')
 const stage=dirty||(!cfg.on&&!!meta.guard)
 modal('批量换绑 CSV','<p class="hint">每行填写已有内网 IP 和目标节点名称，用英文逗号分隔，不含表头。节点名称必须唯一。仅更换出口，保留原有备注、暂停状态及节点凭据。</p>'+
 '<textarea id="remap" aria-label="批量换绑 CSV" spellcheck="false" placeholder="192.168.20.10,出口02&#10;192.168.20.11,出口01"></textarea>'+
 '<label><input id="shared" type="checkbox"> 允许多个终端共用目标节点</label>'+
 '<p id="progress" class="hint" role="status">'+(stage?'本次换绑先合入草稿，点击「应用更改」后提交。':'确认后分片上传，整批只提交一次。')+'</p>',async()=>{
  validate()
  const {rules,total,changed,shared}=remapPlan($('remap').value,$('shared').checked)
  const msg='共 '+total+' 行，换绑 '+changed+' 条，保持原样 '+(total-changed)+' 条。'+(shared?'有 '+shared+' 个目标节点将被共用。':'')
  if(!confirm(msg+'\n'+(stage?'确认合入草稿？':'确认整批提交？变更终端的原连接将断开。')))return false
  const next={...cfg,rules}
  if(stage){cfg=next;draft();toast('已将 '+changed+' 条换绑合入草稿');return}
  await uploadConfig(next,msg=>text('progress',msg))
  toast('已换绑 '+changed+' 条')
 },stage?'校验并合入草稿':'校验并提交')
}
function bulk(){
 const r=tab==='rules'
 if(r&&!cfg.nodes.length)throw Error('请先添加代理节点。')
 modal(r?'批量导入绑定':'批量导入节点',`<p class="hint">${r?'每行填写 内网IP,节点名称,备注 。仅填写 IP 时按照节点列表顺序依次绑定，每个 IP 分配一个节点。':'每行填写 名称,IPv4,端口,用户名,密码,上游DNS 。后三项可省略。也支持 IPv4:端口:用户名:密码。'}</p><textarea id="bulk" spellcheck="false" placeholder="${r?'192.168.20.10,出口01,前台':'出口01,203.0.113.10,1080'}"></textarea><p class="hint">无表头 CSV。粘贴内容仅在当前页面处理，应用后才提交。</p>`,()=>{
 const rows=$('bulk').value.split(/\r?\n/).filter(s=>s.trim())
 if(!rows.length)throw Error('请粘贴内容。')
 const existing=new Set(cfg.rules.map(v=>v.ip)),names=new Map()
 for(const n of cfg.nodes)names.set(n.name,names.has(n.name)?null:n.id)
 const add=rows.map((line,i)=>{
 const a=parseLine(line)
 if(r){
 const [ip,name,label='',paused='']=a.map(v=>v.trim())
 const node=name?names.get(name):cfg.nodes[i]?.id
 if(!node||!ip||existing.has(ip)||a.length>4)throw Error('第 '+(i+1)+' 行地址重复、节点不足或节点名称不唯一。')
 existing.add(ip);return {ip,node,label,paused:paused==='暂停'}
 }
 if(a.length===1){
 const [ip,p,u,...pw]=line.split(':');a.splice(0,1,ip+':'+p,ip,p,u||'',pw.join(':'))
 }
 const [name,host,p,user='',pass='',dns='']=a
 if(!host||!name||!p||!Number.isInteger(+p)||+p<1||+p>65535||a.length>6)throw Error('第 '+(i+1)+' 行格式有误。')
 return {id:uid(),name:name.trim(),host:host.trim(),port:+p,user,pass,dns:dns.trim()}
 })
 cfg[tab]=cfg[tab].concat(add);draft()
 })
}
function download(name,s){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([s],{type:'application/octet-stream'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function csv(){
 const m=new Map(cfg.nodes.map(n=>[n.id,n.name]))
 const data=tab==='rules'?cfg.rules.map(v=>[v.ip,m.get(v.node),v.label,v.paused?'暂停':'']):cfg.nodes.map(v=>[v.name,v.host,v.port,v.user,'',v.dns])
 const quote=x=>'"'+String(x??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"'
 download('ikbind-'+tab+'.csv','\ufeff'+data.map(a=>a.map(quote).join(',')).join('\r\n'))
}
function confirmBound(){
 if(cfg.on&&!cfg.rules.length)throw Error('请先添加终端绑定，或取消启用以仅保存节点。')
 const current=new Set(cfg.rules.map(r=>r.ip))
 const removed=activeIPs.filter(ip=>!current.has(ip))
 const summary='确认提交 '+cfg.nodes.length+' 个节点、'+cfg.rules.length+' 条绑定？'
 if(!cfg.on&&(meta.on||meta.guard==='bound')){
  return prompt('所有受管 IPv4 将恢复爱快原线路，流量和 DNS 可能直连。若要保持阻断，请取消并改用暂停。\n输入「解除」确认。')==='解除'
 }
 if(!cfg.on)return confirm(summary+'仅保存配置，终端仍走原线路。')
 if(removed.length)return confirm(summary+'\n'+removed.slice(0,5).join('、')+' 等 '+removed.length+' 个地址将恢复爱快原线路，流量和 DNS 可能直连。若要阻断，请保留绑定并暂停。')
 if(!meta.on)return confirm(summary+'\n仅代理已绑定的私网 IPv4，暂停的地址会被阻断。未绑定保持原线路。请确认未绑定管理地址，已另行禁用 IPv6，并配置好回程路由。')
 return confirm(summary+'发生变化的终端会断开原连接。')
}
async function save(){
 validate()
 if(cfg.on&&!cfg.lan)throw Error('请指定独立的 LAN，不能使用当前管理入口。')
 if(cfg.lan==='bound'&&(!meta.guard||meta.guard==='bound')){
  if(!confirmBound())return
 }else if(cfg.on!==meta.on||(!cfg.on&&meta.guard)){
 const name=cfg.on?cfg.lan:(meta.guard||meta.lan)
 const scope=readScope(name)
 if(scope.mode==='vpn'){
  const warning=cfg.on?'匹配的整个接口或接口组都将受管。请确认不与 WAN 或管理口共用，已备份并从其他接口管理。将向 /etc/mnt/ikuai_firstboot.sh 写入开机阻断规则。':'解除管控将恢复系统路由，终端可能直连。请先断开受管设备。'
  if(!scope.vpnCIDR||prompt(warning+'\n'+scopeLabel(name)+'\n输入网段 '+scope.vpnCIDR+' 确认。')!==scope.vpnCIDR)return
 }else if(prompt((cfg.on?'整个接口将禁止直接转发和访问管理页。将向 /etc/mnt/ikuai_firstboot.sh 写入开机阻断规则，解除管控时移除。请确认已备份并从另一接口管理。':'解除管控后将恢复系统路由，终端可能直连。请先断开受管设备。')+'\n输入接口名 '+name+' 确认。')!==name)return
 }else if(!confirm('确认提交 '+cfg.nodes.length+' 个节点、'+cfg.rules.length+' 条绑定？发生变化的终端会断开原连接。'))return
 await uploadConfig(cfg,note);toast('已应用配置')
}
async function uploadConfig(next,progress){
 const token=uid(),b=new TextEncoder().encode(JSON.stringify(next))
 if(b.length>16777216)throw Error('配置超过 16 MiB。')
 for(let offset=0;offset<b.length;offset+=21000){
 progress('上传配置　'+Math.round(100*offset/b.length)+'%')
 await call('chunk',{token,offset,data:enc(b.slice(offset,offset+21000))})
 }
 const args={token,offset:b.length,confirm:'confirm'}
 progress('正在校验配置…')
 await call('validate',args)
 progress('正在提交并读取新配置…')
 await call('apply',args);await load()
}
async function change(ips,id){
 if(ips.length>512)throw Error('快速操作单次最多 512 条。')
 const update=()=>{const all=new Set(ips);for(const r of cfg.rules)if(all.has(r.ip)){if(id==='@pause'||id==='@resume')r.paused=id==='@pause';else r.node=id}}
 if(dirty){update();draft();return}
 const out=await call('rebind',{ips,id,rev:cfg.rev})
 update();cfg.rev=meta.rev=out.rev;if(meta.daemon)meta.daemon.rev=out.rev
 selected.clear();stats={};render();toast('绑定已更新')
}
async function probe(i){
 const n=cfg.nodes[i]
 if(dirty)throw Error('请先应用配置再检测。')
 try{const d=await call('probe',{id:n.id});tests[n.id]={text:d.ms+' ms'}}
 catch(e){tests[n.id]={text:'失败',bad:true,error:e.message}}
}
async function action(op,i){
 if(!cfg)return
 const v=cfg[tab]?.[i]
 switch(op){
 case 'add':return edit(-1)
 case 'gotoNodes':tab='nodes';render();return edit(-1)
 case 'edit':return edit(i)
 case 'import':return bulk()
 case 'remap':return remap()
 case 'export':return csv()
 case 'del':
 if(tab==='nodes'&&cfg.rules.some(x=>x.node===v.id))throw Error('请先迁移或删除该节点的绑定。')
 if(confirm('删除 '+(v.ip||v.name)+'？'+(tab==='nodes'?'':cfg.lan==='bound'?'应用后该地址恢复爱快原线路，流量和 DNS 可能直连。要阻断请改用暂停。':'受管接口内未绑定的设备将被阻断。'))){cfg[tab].splice(i,1);draft()}return
 case 'deselect':selected.clear();return list()
 case 'pause':case 'pauseAll':case 'resumeAll':{
 const ips=v?[v.ip]:[...selected],resume=op==='resumeAll'||v?.paused
 if(confirm((resume?'恢复':'暂停并阻断')+' '+ips.length+' 台终端？'+(dirty?'保存草稿后需应用。':'立即生效。')))await change(ips,resume?'@resume':'@pause')
 return}
 case 'switch':case 'batch':{
 const ips=v?[v.ip]:[...selected]
 return modal(v?'切换 '+v.ip+' 的出口':'批量换绑 '+ips.length+' 台设备',options(v?.node)+'<p class="hint">仅变更绑定的终端会断开原连接。已暂停的终端不会自动恢复。</p>',()=>change(ips,val('node')),dirty?'保存草稿':'立即切换')}
 case 'probe':await probe(i);list();if(tests[v.id].bad)toast(tests[v.id].error);return
 case 'refresh':if(tab==='nodes'){
 if(dirty)throw Error('请先应用草稿。')
 const jobs=visible.slice()
 await Promise.all(Array.from({length:3},async()=>{while(jobs.length){await probe(jobs.shift().i);list()}}))
 }else{if(!meta.daemon||dirty)throw Error('请先启动管控并应用更改。')
 const d=await call('stats',{ips:visible.map(x=>x.v.ip)});if(d.rev!==cfg.rev)throw Error('配置已变化，请重新读取。')
 stats=d.stats;list();toast('已刷新，TCP 字节数按已结束的传输方向累计。')}return
 case 'prev':page--;return list()
 case 'next':page++;return list()
 case 'qoff':case 'qlocal':case 'qrt':case 'qshort':{
 if(dirty)throw Error('请先保存或撤销草稿。')
 const id=op.slice(1)
 if(!confirm(id==='off'?'取消开机应用，并恢复仍由本插件控制的网卡和端口参数？':'将关闭 eth0、eth1 的 RPS 软件分发。'+(id==='rt'?'普通 UDP 接收缓冲请求缩至每路 4 KiB，拥塞时可能增加丢包。':id==='short'?'同时修改全机网络轮询预算为 300 包、2000 微秒。':'')+(meta.virtio?.cpus===4?'默认范围且保留列表为空时，全机临时端口分配还将排除上列 8 个端口。':'')+'会影响其他业务，重启后重新应用。确认继续？'))return
 await call('qprofile',{id,rev:meta.rev,confirm:'confirm'});return load()
 }
 case 'repair':if(dirty)throw Error('请先保存或撤销草稿。');await call('repair');return load()
 case 'clear':cfg.on=false;dirty=true;return save()
 case 'backup':return download('ikbind-public.json',JSON.stringify({...cfg,nodes:cfg.nodes.map(n=>({...n,pass:''}))},null,2))
 case 'restore':return modal('导入脱敏配置','<input type="file" id="restore" accept=".json"><p class="hint">替换当前草稿。不会自动启用接管。管控开启时保留当前模式、接口、网段和 UDP 设置。新设备请重新填写密码。</p>',async()=>{
 if(!$('restore').files[0])throw Error('请选择文件。')
 const c=JSON.parse(await $('restore').files[0].text())
 if(!c||(!meta.on&&typeof c.lan!=='string')||!Array.isArray(c.nodes)||!Array.isArray(c.rules)||!c.nodes.every(n=>typeof n.id==='string'&&/^[a-zA-Z0-9_-]+$/.test(n.id))||!c.rules.every(r=>typeof r.ip==='string'))throw Error('文件格式不正确。')
 cfg={rev:meta.rev,on:meta.on,lan:meta.on?meta.lan:c.lan,udp:meta.on?meta.udp:c.udp,dns:c.dns,nodes:c.nodes,rules:c.rules}
 scopeDraft=readScope(cfg.lan);boundChoice=meta.on
 draft()})
 }
}
$('panel').onclick=e=>{const b=e.target.closest('[data-do]');if(b)run(()=>action(b.dataset.do,b.dataset.i===''?-1:Number(b.dataset.i)))}
$('panel').onchange=e=>{if(e.target.hasAttribute('data-pick')){const ip=cfg.rules[+e.target.dataset.pick].ip;e.target.checked?selected.add(ip):selected.delete(ip);list()}}
$('tabs').onclick=e=>{if(e.target.dataset.tab){tab=e.target.dataset.tab;page=0;search='';selected.clear();render()}}
$('reload').onclick=()=>{if(!dirty||confirm('丢弃未应用的草稿并重新读取？'))run(load)}
$('save').onclick=()=>run(save)
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}})
run(load)
