// One tab, one local ttyd session. Only NaCl boxes pass through the RPC log.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const area=$('sshArea'), read=$('readConsole');
  const text=new TextEncoder();
  let session=null, revision=0;
  const hex=a=>Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');
  const unhex=s=>{
    if(!/^(?:[A-Fa-f0-9]{2})+$/.test(s)) throw Error();
    return Uint8Array.from(s.match(/../g), b=>parseInt(b,16));
  };
  const join=(...items)=>{
    const b=new Uint8Array(items.reduce((n,a)=>n+a.length,0));
    let index=0; for(const x of items){b.set(x,index);index+=x.length} return b;
  };
  function rpc(param){
    return new Promise((resolve,reject)=>AjaxPost('/Action/call',
      {func_name:'plugin_Ttyd',action:'show',param},r=>{
        if (!r || r.Result%10000!==0 || !r.Data) return reject(Error());
        resolve(r.Data);
      },()=>reject(Error())));
  }
  async function exchange(pkt) {
    const data=await rpc({TYPE:'terminal',packet:hex(pkt)});
    if (Number(data.ok)!==1||!data.frame) throw Error();
    return unhex(data.frame);
  }
  function dims(term){
    const data=new Uint8Array(4), v=new DataView(data.buffer);
    v.setUint16(0,Math.min(320,Math.max(15,term.cols)));
    v.setUint16(2,Math.min(120,Math.max(4,term.rows)));
    return data;
  }
  function nonce(s,n) {
    const a=new Uint8Array(24); a.set(s.id);
    new DataView(a.buffer).setUint32(20,n);
    return a;
  }
  function button(label,click) {
    const b=document.createElement('button'); b.type='button'; b.textContent=label;b.onclick=click;
    return b;
  }
  function info(msg,settings) {
    const box=document.createElement('div'); box.className='ssh-info';
    const item=document.createElement('span');item.textContent=msg;box.append(item);
    if(settings) {
      const a=document.createElement('a'); a.href='/#/loginManagementRemote';a.target='_top';
      a.textContent='查看远程访问设置';box.append(a);
    }
    box.append(button('关闭',()=>closeLocalSSH()));
    area.replaceChildren(box);
  }
  function wake(s){
    if(s.timer){clearTimeout(s.timer);s.timer=null}
    if(!s.busy && s.id && !s.ended) pump(s);
  }
  function dispose(s){
    if(s.ended)return;
    s.ended=true;
    clearTimeout(s.timer);s.timer=null;
    s.shared?.fill(0);s.key?.secretKey.fill(0);
    s.pending.fill(0);
    s.ro?.disconnect();s.term.dispose();
  }
  function closeLocalSSH(){
    revision++;
    const s=session;session=null;
    area.replaceChildren();
    read.hidden=false;
    $('sshOpen').textContent='SSH 登录';
    if(s){
      s.closing=true;
      s.ro?.disconnect();
      if(s.id)wake(s);else dispose(s);
    }
  }
  function ended(s,msg){
    if(s===session) {
      session=null;revision++;read.hidden=false;
      $('sshOpen').textContent='SSH 登录';info(msg,false);
    }
    dispose(s);
  }
  async function pump(s) {
    if(s.busy||s.ended)return;
    s.busy=true;
    let wait=350;
    try {
      const seq=s.seq++;
      let input;
      if(s.closing) input=Uint8Array.of(3);
      else if(s.resize){s.resize=false;input=join([2],dims(s.term))}
      else if(s.pending.length){
        input=join([1],s.pending.slice(0,360));s.pending=s.pending.slice(360);
      }else input=Uint8Array.of(0);
      const serial=new Uint8Array(8);new DataView(serial.buffer).setUint32(4,seq);
      const payload=nacl.box.after(input,nonce(s,2*seq),s.shared);
      input.fill(0);
      const answer=await exchange(join([2],s.id,serial,payload));
      const plain=nacl.box.open.after(answer,nonce(s,2*seq+1),s.shared);
      if(!plain||!plain.length)throw Error();
      if(s.closing && plain[0]===1){dispose(s);return}
      if(plain.length>1&&!s.closing){s.term.write(plain.slice(1));wait=20}
      if(plain[0]===1){ended(s,'SSH 已断开。可重新登录。');return}
    } catch (_) {
      ended(s,'本机 SSH 连接中断，请核对系统服务与登录权限。');return;
    } finally { s.busy=false }
    if(!s.ended) s.timer=setTimeout(()=>wake(s),s.closing||s.pending.length||s.resize?0:wait);
  }
  function send(s,input){
    if(!s.id||s.ended||s.closing)return;
    const bytes=text.encode(input);
    if(bytes.length+s.pending.length>8192){s.label.textContent='请分段粘贴，每次不超过 8 KiB';return}
    s.pending=join(s.pending,bytes); wake(s);
  }
  async function openLocalSSH(){
    if(session){closeLocalSSH();return}
    const current=++revision;
    area.textContent='正在读取本机 SSH 状态…';
    try{
      const d=await rpc({TYPE:'status'});
      if(revision!==current)return;
      if(Number(d.status)!==1){info('请先启动 Ttyd。');return}
      if(Number(d.interactive)!==1) {
        info('路由器原生 SSH 未开启。下方命令可以直接查看系统。远程维护可能允许外部访问，插件不会开启它。',true);return;
      }
      if(!window.isSecureContext){
        info('请使用受信任的 HTTPS 地址登录路由管理页，再打开内嵌 SSH。下方只读命令仍可使用。',false);
        return;
      }
      if(!window.nacl||!window.Terminal||!window.FitAddon)throw Error();
      read.hidden=true;
      const header=document.createElement('div'),screen=document.createElement('div'),keys=document.createElement('div');
      header.className='ssh-tools';keys.className='ssh-keys';screen.id='sshScreen';
      const label=document.createElement('span');label.textContent='正在连接本机 SSH…';label.setAttribute('role','status');
      header.append(label,button('断开',closeLocalSSH));
      area.replaceChildren(header,screen,keys);
      $('sshOpen').textContent='返回查询';
      const term=new Terminal({cursorBlink:true,fontFamily:'ui-monospace,Menlo,monospace',fontSize:13,
        scrollback:1200,allowProposedApi:false,theme:{background:'#0a1017',foreground:'#e1eaf4',cursor:'#71e2c2'}});
      const s=session={term,key:nacl.box.keyPair(),label,seq:0,pending:new Uint8Array(0),busy:false};
      const fit=new FitAddon.FitAddon();
      term.loadAddon(fit);term.open(screen);fit.fit();
      const reply=await exchange(join([1],s.key.publicKey,dims(term)));
      if(revision!==current||s.ended)return;
      if(reply.length!==49 ||reply[0]!==1)throw Error();
      s.id=reply.slice(1,17);s.shared=nacl.box.before(reply.slice(17),s.key.secretKey);
      s.key.secretKey.fill(0);
      label.textContent='本机 SSH · '+d.port+' · 使用系统 SSH 账号登录';
      term.onData(data=>send(s,data));
      term.onResize(()=>{s.resize=true;wake(s)});
      if(window.ResizeObserver){s.ro=new ResizeObserver(()=>{if(!s.ended)fit.fit()});s.ro.observe(screen)}
      for(const [title,key] of [['Esc','\x1b'],['Tab','\t'],['Ctrl+C','\x03'],['↑','\x1b[A'],['↓','\x1b[B'],['←','\x1b[D'],['→','\x1b[C'],['回车','\r']]){
        keys.append(button(title,()=>{send(s,key);term.focus()}));
      }
      term.focus();wake(s);
    }catch(_){
      if(revision!==current)return;
      closeLocalSSH();
      info('无法打开本机 SSH。请检查插件状态和系统 SSH 设置。',true);
    }
  }
  Object.assign(window,{openLocalSSH,closeLocalSSH});
  window.addEventListener('pagehide',closeLocalSSH);
})();
