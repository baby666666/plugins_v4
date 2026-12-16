(() => {
  'use strict';
  function encoded(obj){
    const bytes=new TextEncoder().encode(JSON.stringify(obj));
    if (bytes.length>46080) throw new Error('规则内容过大，请减少规则或缩短备注。');
    let text='';
    for(const octet of bytes)text+=String.fromCharCode(octet);
    return btoa(text).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  }
  window.lanroute=async function(action,payload){
    if(!['show','validate','apply'].includes(action))throw new Error('不支持的请求');
    if(location.protocol==='file:')throw new Error('请从爱快插件管理中打开岚途分流。');
    const param=action==='show'?{TYPE:'data'}:{lrdata:encoded(payload)};
    const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),150000);
    try{
      const response=await fetch('/Action/call',{method:'POST',headers:{'Content-Type':'application/json'},
        signal:ac.signal,mode:'same-origin',credentials:'same-origin',cache:'no-store',redirect:'error',
        body:JSON.stringify({func_name:'plugin_lanroute',action,param})});
      if(!response.ok)throw new Error('读取管理接口失败，HTTP '+response.status);
      const r=await response.json();
      let data=r.Data??r.results??r;
      if(typeof data==='string'){try{data=JSON.parse(data)}catch{data=null}}
      if(typeof data?.ok!=='boolean'&&typeof data?.data?.ok==='boolean')data=data.data;
      if(typeof data?.ok!=='boolean')throw new Error('管理器未返回有效结果，请在已登录的插件版内重新读取。');
      return data;
    }catch(e){
      if(e.name==='AbortError')throw new Error('请求超时，请先重新读取规则确认结果。');
      if(e.name==='SyntaxError')throw new Error('请从已登录的 4.0.318 插件管理页面打开。');
      throw e;
    }finally{clearTimeout(timer)}
  };
})();
