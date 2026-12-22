// Only the three verified 4.0.318 modules import this code. All reads use
// the router's normal request client. Installation and service changes remain
// explicit user actions in the original interfaces.
import {b as request} from '/static/js/index-DlW6M3iE.js';

const page = {
  manage: '/plugins/docker/index.html',
  install: '/plugins/dockerentry/index.html'
};
const label = {manage:'Docker 容器', install:'Docker 安装助手'};
async function read(func_name, TYPE) {
  const r = await request('/Action/call', {func_name,action:'show',param:{TYPE}});
  if (!r || !(r.code != null ? Number(r.code) === 0 :
      r.Result != null && Number(r.Result) % 10000 === 0)) throw Error('无法读取 Docker 状态，请检查管理权限后重试。');
  return r.results || r.Data || {};
}
async function target() {
  const list = (await read('plugins','data')).data;
  if (!Array.isArray(list)) throw Error('插件列表尚未准备好。');
  const docker = list.filter(item => item.name === 'docker');
  if (docker.length === 1 && docker[0].type === 'external') return 'manage';
  if (docker.length) return 'native';
  const sys = (await read('docker','docker_status')).docker_status;
  if (!Number.isInteger(sys)) throw Error('未能读取系统 Docker 状态。');
  return sys === 0 ? 'install' : 'native';
}
export function directDocker(React, Original) {
  const H=React.createElement;
  return function DockerPage(props) {
    const [kind,setKind]=React.useState('');
    const [attempt,retry]=React.useState(0);
    React.useEffect(()=>{
      let current=true;
      target().then(value=>{if(current)setKind(value)},()=>{if(current)setKind('error')});
      return ()=>{current=false};
    },[attempt]);
    if(kind==='native') return H(Original,props);
    if(kind==='error') return H('div',{role:'alert',style:{padding:18}},
      '无法读取 Docker 状态，请检查管理权限。 ',
      H('button',{type:'button',onClick:()=>{setKind(''); retry(n=>n+1)}},'重新检查'));
    if(!kind) return H('div',{role:'status',style:{padding:18}},'正在读取 Docker 状态…');
    const height=window.CSS?.supports('height','100dvh')?'100dvh':'100vh';
    return H('iframe',{key:kind,title:label[kind],src:page[kind]+'?from=docker',
      style:{display:'block',border:0,width:'100%',height:'calc('+height+' - 96px)',minHeight:190,background:'#fff'}});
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
    note.textContent=kind==='install'?'安装 Docker 并开启服务后，将继续当前操作。':'请选择工作盘并开启 Docker 服务，就绪后将自动继续。';
    const close=document.createElement('button');
    close.type='button';
    close.style.cssText='padding:6px 12px;white-space:nowrap;color:#186dc5;background:#fff;border:1px solid #bdd4ed;border-radius:6px;font:14px/1.5 system-ui;cursor:pointer';
    close.textContent='取消';
    head.append(note,close);
    const frame=document.createElement('iframe');
    frame.title=label[kind];
    frame.style.cssText='flex:1;min-height:0;width:100%;border:0;background:#fff';
    frame.src=page[kind]+'?from=marketsetup';
    const body=document.createElement('div');
    body.style.cssText='display:flex;flex-direction:column;height:100%';
    body.append(head,frame);dlg.append(body);
    let timer,done=false;
    function finish(reply) {
      if(done)return;
      done=true;clearTimeout(timer);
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
    timer=setTimeout(poll,1600);
  });
}
