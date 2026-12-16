(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const main=$('ttydMain'), area=$('guestArea'), screen=$('guestScreen');
  const status=$('guestStatus'), confirmBox=$('guestConfirm');
  const keys=$('guestKeys'), open=$('guestOpen'), close=$('guestClose');
  const controls=[['Esc','\x1b'],['Tab','\t'],['Ctrl+C','\x03'],['Ctrl+D','\x04'],['Ctrl+L','\x0c'],
    ['←','\x1b[D'],['↓','\x1b[B'],['↑','\x1b[A'],['→','\x1b[C'],['回车','\r']];
  let session=null;
  const send=(s,text)=>{
    if(s!==session||!s.worker||s.ended||area.hidden||!confirmBox.hidden)return;
    const bytes=new TextEncoder().encode(text);
    s.worker.postMessage({type:'input',bytes},[bytes.buffer]);
  };
  for(const [label,text] of controls){
    const b=document.createElement('button');
    b.type='button';b.textContent=label;
    b.onclick=()=>{if(session?.ready){send(session,text);session.term.focus()}};
    keys.append(b);
  }
  function message(state,text){
    status.dataset.state=state;status.textContent=text;
    for(const b of keys.children)b.disabled=state!=='ready';
  }
  function finish(s,failed){
    if(session!==s||s.ended)return;
    s.ended=true;
    clearTimeout(s.timeout);
    s.worker?.terminate();s.worker=null;
    s.ready=false;
    confirmBox.hidden=true;
    close.textContent='重新打开';
    open.textContent='独立 Linux';
    message(failed?'error':'ended',failed?'加载失败，请检查浏览器及插件文件后重试':'会话已结束');
    if(failed)s.term?.writeln('\r\n此终端需要浏览器支持 WebAssembly 和 Web Worker。');
  }
  function destroy(){
    const s=session;session=null;
    if(s){
      clearTimeout(s.timeout);
      s.worker?.terminate();s.observer?.disconnect();s.term?.dispose();
    }
    screen.replaceChildren();
    confirmBox.hidden=true;
    open.textContent='独立 Linux';close.textContent='结束';
  }
  function showRouter(){
    if(session?.ended)destroy();
    if(session){
      session.worker?.postMessage({type:'pause',value:true});
      open.textContent='继续 Linux';
    }
    confirmBox.hidden=true;
    area.hidden=true;main.removeAttribute('data-guest');
    open.focus({preventScroll:true});
  }
  function fit(s){
    if(!area.hidden&&s===session&&s.fit&&screen.clientWidth>0)s.fit.fit();
  }
  window.showOfflineLinux=()=>{
    // Never switch a live host terminal's keyboard to another destination.
    if($('readConsole').hidden)return;
    window.closeLocalSSH?.();
    main.dataset.guest='1';area.hidden=false;
    if(session){
      session.worker?.postMessage({type:'pause',value:false});
      fit(session);session.term?.focus();return;
    }
    const s=session={};
    message('loading','加载本地文件…');
    try {
      const term=s.term=new Terminal({
        fontSize:innerWidth<540?13:14,fontFamily:'Menlo,Consolas,"Liberation Mono",monospace',
        lineHeight:1.2,scrollback:1800,cursorBlink:true,allowProposedApi:false,
        theme:{background:'#0a1017',foreground:'#d6e0eb',cursor:'#71e2c2'}
      });
      s.fit=new FitAddon.FitAddon();
      term.loadAddon(s.fit);term.open(screen);fit(s);
      if(window.ResizeObserver){
        s.observer=new ResizeObserver(()=>fit(s));s.observer.observe(screen);
      }
      term.onData(text=>send(s,text));
      const worker=s.worker=new Worker('vm/guest-worker.js?v=1113b');
      worker.onerror=()=>finish(s,true);
      worker.onmessage=({data:d})=>{
        if(s!==session||s.ended)return;
        if(d.type==='boot')message('booting','启动 Linux…');
        if(d.type==='out'){
          const size=d.bytes.byteLength;
          term.write(d.bytes,()=>s.worker?.postMessage({type:'ack',size}));
        }
        if(d.type==='ready'){
          s.ready=true;clearTimeout(s.timeout);
          message('ready','运行中 · /work');
          if(!area.hidden)term.focus();
        }
        if(d.type==='error'||d.type==='ended')finish(s,d.type==='error');
      };
      worker.postMessage({type:'boot',cols:term.cols,rows:term.rows});
      s.timeout=setTimeout(()=>finish(s,true),120000);
      term.focus();
    } catch(_){finish(s,true)}
  };
  $('guestSwitch').onclick=showRouter;
  close.onclick=()=>{
    if(session?.ended){destroy();window.showOfflineLinux();return}
    if(!session?.ready){destroy();showRouter();return}
    confirmBox.hidden=false;$('guestCancel').focus();
  };
  $('guestCancel').onclick=()=>{confirmBox.hidden=true;session?.term?.focus()};
  $('guestEnd').onclick=()=>{destroy();showRouter()};
  window.addEventListener('pagehide',()=>{destroy();area.hidden=true;main.removeAttribute('data-guest')});
})();
