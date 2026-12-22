// Only the three verified 4.0.318 modules import this code. All reads use
// the router's normal request client. Installation and service changes remain
// explicit user actions in the original interfaces.
import {b as request} from '/static/js/index-DlW6M3iE.js';

// The application market can stay open while a plugin is removed or reloaded.
// Check registration first, then confirm the same-origin page before displaying it.
const page = {
  manage:'/plugins/docker/index.html', install:'/plugins/dockerentry/index.html',
  store:'/plugins/02.pgstore/index.html'
};
const label = {manage:'Docker 容器',install:'Docker 安装助手',store:'插件市场'};
async function read(func_name, TYPE) {
  const r = await request('/Action/call', {func_name,action:'show',param:{TYPE}});
  if (!r || !(r.code != null ? Number(r.code) === 0 :
      r.Result != null && Number(r.Result) % 10000 === 0)) throw Error('无法读取 Docker 状态，请检查管理权限后重试。');
  return r.results || r.Data || {};
}
async function target() {
  const list=(await read('plugins','data')).data;
  if (!Array.isArray(list)) throw Error('插件列表尚未准备好。');
  const docker=list.filter(item=>item.name==='docker');
  if (docker.length===1 && docker[0].type==='external') return 'manage';
  if (docker.length) return 'native';
  const sys=(await read('docker','docker_status')).docker_status;
  if (!Number.isInteger(sys)) throw Error('未能读取系统 Docker 状态。');
  if (sys!==0) return 'native';
  return list.some(item=>item.name==='dockerentry' && item.type==='external')?'install':'missing';
}

function matches(kind,html) {
  if(kind==='install')return /\bid=["']install["']/.test(html) && /\bid=["']status["']/.test(html);
  if(kind==='manage')return /\bdata-ik-plugin=["']docker["']/.test(html) || /\bsrc=["'][^"']*docter\.js\b/.test(html);
  return kind==='store' && /\bid=["']app["']/.test(html) && html.includes('plugin_pgstore');
}
function element(tag,css,text) {
  const el=document.createElement(tag);
  el.style.cssText=css;
  if(text)el.textContent=text;
  return el;
}
function control(text,action,primary=false) {
  const b=element('button','cursor:pointer;min-height:36px;padding:6px 12px;border:1px solid #b7cde3;border-radius:7px;font:14px/1.5 system-ui;'+
    (primary?'background:#1677d2;color:white;border-color:#1677d2':'background:white;color:#1464b5'),text);
  b.type='button';b.onclick=action;
  return b;
}

// Shared by the standalone Docker route and the pending market operation.
// Each retry invalidates all earlier responses, even after a route change.
function mount(host,source,native,say,initial) {
  let generation=0,controller,timeout;
  const reset=()=>{
    generation++;
    clearTimeout(timeout);
    controller?.abort();
    host.replaceChildren();
  };
  function message(kind) {
    reset();
    say('准备 Docker');
    const missing=kind==='missing', failed=kind==='error', store=kind==='store';
    const title=missing?'需要 Docker 安装助手':failed?'无法读取 Docker 状态':label[kind]+'页面暂不可用';
    const detail=missing?'请在插件市场更新软件源，安装「Docker 安装助手」，然后点击「重新检查」。':
      failed?'请确认管理权限，等待插件加载后重试。':
      store?'请稍后重试，或在「插件管理 → 插件市场」安装助手并刷新管理页。':
      '插件可能还在加载。请稍后重新检查，或到插件市场更新「'+label[kind]+'」。';
    const card=element('section','box-sizing:border-box;margin:auto;width:min(100%,440px);padding:24px;color:#203149;font:14px/1.65 system-ui;text-align:center;overflow-wrap:anywhere');
    card.setAttribute('role',missing?'status':'alert');
    const row=element('div','display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap');
    if(!failed&&!store)row.append(control('打开插件市场',()=>open('store'),true));
    if(store)row.append(control('打开插件管理',()=>{location.hash='/plugins'},true));
    row.append(control('重新检查',()=>open(),failed));
    card.append(element('h2','margin:0;font:600 17px/1.5 system-ui',title),
      element('p','margin:8px 0 18px;color:#526580',detail),row);
    host.append(card);
  }
  async function open(kind) {
    reset();
    const id=generation;
    const busy=element('div','margin:auto;padding:18px;font:14px/1.5 system-ui;color:#526580','正在检查插件状态…');
    busy.setAttribute('role','status');
    host.append(busy);
    try {
      kind=kind||await target();
      if(id!==generation)return;
      if(kind==='native')return native();
      if(kind==='missing')return message(kind);
      const url=page[kind]+(kind==='store'?'':'?from='+source);
      controller=new AbortController();
      timeout=setTimeout(()=>controller.abort(),8000);
      const response=await fetch(url,{credentials:'same-origin',cache:'no-store',mode:'same-origin',
        redirect:'error',signal:controller.signal});
      const html=response.ok?await response.text():'';
      if(id!==generation)return;
      clearTimeout(timeout);
      if(!matches(kind,html))return message(kind);
      const frame=element('iframe','display:block;visibility:hidden;flex:1;min-height:0;width:100%;border:0;background:white');
      frame.title=label[kind];
      frame.onload=()=>{
        if(id!==generation)return;
        clearTimeout(timeout);
        // A removal between the check and navigation must not expose an nginx
        // error document. The installer itself can navigate to the manager.
        const doc=frame.contentDocument;
        const shown=Object.keys(page).find(k=>page[k]===doc?.location?.pathname);
        if(!shown || !matches(shown,doc.documentElement.outerHTML))return message(shown||kind);
        busy.remove();
        frame.style.visibility='visible';
        if(shown==='manage')say('请选择工作盘并开启 Docker 服务，就绪后将自动继续。');
      };
      frame.onerror=()=>{if(id===generation)message(kind)};
      if(kind==='store'){
        say('安装 Docker 安装助手后，请重新检查。');
        const bar=element('div','display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 14px;border-bottom:1px solid #e4ebf5;font:14px/1.5 system-ui');
        bar.append(element('strong','','插件市场'),control('重新检查',()=>open()));
        host.append(bar);
      } else say(kind==='install'?'安装 Docker 并开启服务后，将继续当前操作。':'请选择工作盘并开启 Docker 服务，就绪后将自动继续。');
      timeout=setTimeout(()=>{if(id===generation)message(kind)},20000);
      frame.src=url;
      host.append(frame);
    } catch {
      if(id===generation)message(kind||'error');
    }
  }
  open(initial);
  return reset;
}
export function directDocker(React, Original) {
  const H=React.createElement;
  return function DockerPage(props) {
    const [native,setNative]=React.useState(false);
    const host=React.useRef(null);
    React.useEffect(()=>mount(host.current,'docker',()=>setNative(true),()=>{}),[]);
    if(native)return H(Original,props);
    const height=window.CSS?.supports('height','100dvh')?'100dvh':'100vh';
    return H('div',{ref:host,style:{display:'flex',flexDirection:'column',width:'100%',
      height:'calc('+height+' - 96px)',minHeight:190,overflowY:'auto',background:'#fff'}});
  };
}

function validate(reply) {
  const d=reply?.results;
  if (!d || ![0,1].includes(d.is_installed) || ![0,1].includes(d.is_running)) {
    throw Error('未能读取应用市场的 Docker 状态，请刷新重试。');
  }
  return d;
}
async function ready(response) {
  const d=validate(response);
  if (d.is_installed!==1 || d.is_running!==1) return false;
  const r=await read('docker_server','runtime');
  return r.market_ready===1 && r.engine_ready===1 && r.storage_ready===1 &&
    r.compose_ready===1 && r.network_ready===1;
}

// Retain the originating market action, not a synthetic click or an install
// request. Only the native market can resume the original confirmation form.
let active=false;
export async function prepareDocker(query, first, local=false) {
  if(active) return null;
  active=true;
  const origin=location.href;
  try {
    const status=validate(first);
    if (local && status.upload_num===0) return first;
    const kind=await target();
    if (location.href!==origin) return null;
    if (kind==='native') return first;
    if (kind==='manage' && await ready(first)) return location.href===origin?first:null;
    if (location.href!==origin) return null;
    return await setup(query, kind, local);
  } finally { active=false; }
}
function setup(query, kind, local) {
  return new Promise((resolve,reject)=>{
    const dlg=document.createElement('dialog');
    dlg.setAttribute('aria-label','准备 Docker');
    dlg.style.cssText='position:fixed;inset:0;margin:auto;padding:0;width:min(96vw,1020px);max-width:100%;height:90vh;height:90dvh;max-height:100%;border:0;border-radius:12px;background:#fff;box-shadow:0 12px 60px #102d5538;color:#183452;z-index:3000';
    const head=document.createElement('div');
    head.style.cssText='display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #e4ebf5';
    const note=document.createElement('span');
    note.style.cssText='flex:1;min-width:0;font:14px/1.5 system-ui';
    note.setAttribute('role','status');
    note.textContent='正在检查 Docker 安装条件…';
    const close=document.createElement('button');
    close.type='button';
    close.style.cssText='padding:6px 12px;white-space:nowrap;color:#186dc5;background:#fff;border:1px solid #bdd4ed;border-radius:6px;font:14px/1.5 system-ui;cursor:pointer';
    close.textContent='取消';
    head.append(note,close);
    const host=element('div','display:flex;flex-direction:column;flex:1;min-height:0;overflow:auto');
    const body=document.createElement('div');
    body.style.cssText='display:flex;flex-direction:column;height:100%';
    body.append(head,host);dlg.append(body);
    let timer,dispose,done=false;
    function finish(reply) {
      if(done)return;
      done=true;clearTimeout(timer);dispose?.();
      window.removeEventListener('hashchange',cancel);
      window.removeEventListener('pagehide',cancel);
      if(dlg.open && dlg.close)dlg.close();
      dlg.remove();
      resolve(reply);
    }
    function cancel(){finish(null)}
    close.onclick=cancel;
    dlg.oncancel=cancel;
    dlg.onclose=cancel;
    window.addEventListener('hashchange',cancel);
    window.addEventListener('pagehide',cancel);
    async function poll() {
      if(done)return;
      try {
        const reply=await query();
        if(done)return;
        const d=validate(reply);
        if(local && d.upload_num===0)return finish(reply);
        if(await ready(reply))return finish(reply);
        if (d.is_running===1)note.textContent='正在等待工作盘、Compose 和容器网络就绪…';
      } catch {
        note.textContent='状态检查暂时失败，正在重试。也可以取消后检查管理权限。';
      }
      if(!done)timer=setTimeout(poll,2500);
    }
    document.body.append(dlg);
    try {
      if(dlg.showModal)dlg.showModal();
      else dlg.setAttribute('open','');
    } catch(e){dlg.remove();window.removeEventListener('hashchange',cancel);window.removeEventListener('pagehide',cancel);reject(e);return;}
    dispose=mount(host,'marketsetup',cancel,text=>{note.textContent=text},kind);
    timer=setTimeout(poll,1600);
  });
}
