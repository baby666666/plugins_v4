// Local unit fixtures exercise actual published modules without a management session or any network traffic.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {execFileSync}=require('child_process');
const {chromium}=require('playwright');
assert(process.argv[2], 'Usage: node tests/docker-direct.cjs <vendor-web>');
const ep=path.resolve(__dirname,'../plugins/dockerentry'), web=path.resolve(process.argv[2],'static/js');
const helperPage='/plugins/dockerentry/index.html',dockerPage='/plugins/docker/index.html';
const storePage='/plugins/02.pgstore/index.html';
const html=new Map([
 [helperPage,fs.readFileSync(path.join(ep,'html/index.html'),'utf8')],
 [dockerPage,fs.readFileSync(path.join(ep,'../docker/html/index.html'),'utf8')],
 [storePage,'<!doctype html><div id="app">plugin_pgstore</div>']
]);
const frameHTML=new Map([
 [helperPage,'<!doctype html><h2 id="status">Assistant</h2><button id="install">Install</button>'],
 [dockerPage,'<!doctype html><html data-ik-plugin="docker"><div id="app">Containers</div></html>'],
 [storePage,html.get(storePage)]
]);
const sed=(n,p)=>execFileSync('sed',['-f',path.join(ep,'script',n+'.sed'),path.join(web,p)],{encoding:'utf8'});
const install=sed('install','index-CbzABIpD.js'),market=sed('market','index-2yfFesDs.js');
function between(s,x,y) {
 let a=s.indexOf(x);assert(a>=0,x);
 let b=s.indexOf(y,a+x.length);assert(b>a,y);
 return s.slice(a+x.length,b);
}
const quick=between(install,'debounceLeading:!0,onSuccess:async ', ',onError:e=>{d.error(e.message)');
const local=between(market,'const ea=d.useCallback(e=>c(null,null,','),[s,t,n,u,se,ae])');
const useIt=between(install,'_a=e=>r(null,[e],','),va=c.memo(');
assert(quick.includes('ikPrepare')&&local.includes('ikPrepare')&&useIt.includes('ikPrepare'));
const testModule = [
  'import {prepareDocker as ikPrepare, directDocker} from "/plugins/dockerentry/direct.js";',
  'import {cY as dom,r as react} from "/static/js/vendor-2HUtOU5e.js";',
  'window.showPage=()=>dom.createRoot(document.getElementById("area")).render(react.createElement(directDocker(react,()=>react.createElement("h1",{},"native"))));',
  'function invoke(f,...args){let g=f(...args);return (async()=>{let item=g.next();while(!item.done){try{item=g.next(await item.value)}catch(e){item=g.throw(e)}}return item.value})()}',
  'const query=async()=>({code:0,results:{is_installed:installed,is_running:running,upload_num:quota,upload_path:"/ordinary",partname:[{name:"volume",used:2048}]}});',
  'window.enable=()=>{let ae=query;return invoke('+useIt+',{appInfo:{type:1},modal:{error:q=>errs.push(q.content)}})};',
  'window.quick=async(type=1)=>{let ae=query,a={type,size:5000},U=f=>{let opts=f();window.opt=opts[0].value},u={jsxs(){},jsx(){}},b=()=>opens++,n=()=>cancelled++,d={error:m=>errs.push(m)},M=String;return (async '+quick+')(await ae())};',
  'window.local=()=>{let pe=query,t={error:m=>errs.push(m)},s=k=>k,Sa="app",ke=v=>window.selected=v,ae=()=>cancelled++,ce=()=>{},se=()=>{},e=()=>opens++;return invoke('+local+')};',
  'window.done=true;'
].join('\n');
async function test(name,browser,width){
 const p=await browser.newPage({viewport:{width,height:800},isMobile:width<700,hasTouch:width<700});
 try{
 p.setDefaultTimeout(5500);
 const errors=[];p.on('pageerror',e=>{console.log(e.message.slice(0,170));errors.push(e.message)});
 let fixture,run=0;
 const probes=[],frames=[];
 let expectedSource;
 // Observe cache policy without replacing the browser's fetch implementation.
 await p.addInitScript(()=>{
   const send=window.fetch.bind(window);
   window.checks=[];
   window.fetch=(input,init)=>{
     const req=new Request(input,init);
     window.checks.push([new URL(req.url).pathname,req.method,req.cache]);
     return send(input,init);
   };
 });
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url());let b;
  assert.equal(u.origin,'https://test.invalid');assert.equal(r.request().method(),'GET');
  if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="area"></main><script type="module" src="/test.js"></script>'});
  if(html.has(u.pathname)) {
   // Serve actual plugin HTML to page checks. Frames themselves are inert:
   // the test exercises navigation, never plugin actions or a real session.
   if(expectedSource)assert.equal(u.search,u.pathname===storePage?'':'?from='+expectedSource);
   if(r.request().isNavigationRequest()){
    frames.push(u.pathname);
    if(fixture==='gone')return r.fulfill({contentType:'text/html',status:404,body:'Not found'});
    return r.fulfill({contentType:'text/html',body:frameHTML.get(u.pathname)});
   }
   probes.push(u.pathname);
   const contentType='text/html; charset=utf-8';
   if(fixture==='404')return r.fulfill({status:404,contentType,body:'Not found'});
   if(fixture==='offline')return r.abort();
   if(fixture==='spa')return r.fulfill({contentType,body:'<!doctype html><div id="app"></div><script src="/static/js/site.js"></script>'});
   if(fixture==='incomplete')return r.fulfill({contentType,body:'<h2 id="status">Starting</h2>'});
   return r.fulfill({contentType,body:html.get(u.pathname)});
  }
  if(u.pathname==='/test.js')b=testModule;
  else if(u.pathname.endsWith('index-DlW6M3iE.js'))b='export const a=globalThis; export function g(e){return e?.__esModule&&Object.hasOwn(e,"default")?e.default:e} export function b(url,o){if(o.action!=="show")throw Error("state change");return window.read(o.func_name)}';
  else if(['vendor-2HUtOU5e.js','utils-DDlePC2_.js','dayjs-B-de3t0u.js'].includes(path.basename(u.pathname)))b=fs.readFileSync(path.join(web,path.basename(u.pathname)));
  else if(u.pathname.endsWith('/direct.js'))b=fs.readFileSync(path.join(ep,'html/direct.js'));
  else { console.log("unexpected",u.pathname);return r.abort(); }
  await r.fulfill({contentType:'text/javascript',body:b});
 });
 async function load(kind='manage',response='ok'){
   fixture=response;probes.length=frames.length=0;expectedSource='';
   await p.goto('https://test.invalid/?run='+(++run)+'#/applicationMarket');await p.waitForFunction(()=>window.done);
   await p.evaluate(kind=>{
     Object.assign(window,{headers:{xArch:'x64'},kind,installed:+(kind==='manage'),running:0,quota:1,opens:0,cancelled:0,errs:[],ready:0});
     window.read=async func=>{
       if(func==='plugins'){
         const data=[];
         if(window.kind==='manage')data.push({name:'docker',type:'external'});
         if(window.kind==='install'||window.kind==='internal')data.push({name:'dockerentry',type:window.kind==='internal'?'internal':'external'});
         return {code:0,results:{data}};
       }
       if(func==='docker')return {code:0,results:{docker_status:+(window.kind==='native')}};
       if(func==='docker_server')return {code:0,results:{market_ready:ready,engine_ready:running,storage_ready:1,compose_ready:1,network_ready:ready}};
       throw Error('Unexpected read');
     }
   },kind);
 }
 const retry=p.getByRole('button',{name:'重新检查'});
 const openMarket=p.getByRole('button',{name:'打开插件市场'});
 async function open(mode) {
   expectedSource=mode==='menu'?'docker':'marketsetup';
   if(mode==='menu')await p.evaluate(()=>{location.hash='/docker';showPage()});
   else await p.evaluate(m=>{window.pending=window[m]()},mode);
 }
 async function expectFrame(page,scope=''){
   const f=p.locator('iframe[src^="'+page+'"]');
   await f.waitFor();
   if(scope)assert.equal(await f.getAttribute('src'),page+'?from='+scope);
   const marker=page===helperPage?'#install':'#app';
   await f.contentFrame().locator(marker).waitFor();
   assert.equal(await p.locator('iframe').count(),1);
 }
 async function expectGuidance(missing){
   await p.getByText(missing?'需要 Docker 安装助手':'暂不可用',{exact:false}).first().waitFor();
   await openMarket.waitFor();await retry.waitFor();
   assert.equal(await p.locator('iframe:visible').count(),0);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.deepEqual(await p.evaluate(()=>[opens,errs]),[0,[]]);
 }
 async function expectProbes(){
   const seen=await p.evaluate(()=>window.checks);
   assert.deepEqual(seen,probes.map(url=>[url,'GET','no-store']));
 }
 async function finishMarket(mode){
   await p.evaluate(()=>{kind='manage';installed=running=ready=1});
   const result=await p.evaluate(()=>pending);
   assert.equal(await p.locator('dialog').count(),0);
   assert.deepEqual(await p.evaluate(()=>[opens,cancelled,errs]),[mode==='enable'?0:1,0,[]]);
   if(mode==='enable')assert.equal(result,true);
   if(mode==='quick')assert.equal(await p.evaluate(()=>opt),'volume');
   if(mode==='local')assert.equal(await p.evaluate(()=>selected),'/ordinary');
 }
 // A stale menu module may still be loaded after the helper has been removed.
 // Never request a missing plugin, navigate to its 404, or lose the original action.
 for(const mode of ['quick','enable','local','menu']){
   await load('missing');await open(mode);await expectGuidance(true);
   assert.deepEqual(probes,[]);assert.deepEqual(frames,[]);
   const original=p.url();
   await openMarket.click();
   await expectFrame(storePage);
   assert.equal(p.url(),original);
   await p.evaluate(()=>{kind='install'});
   await retry.click();
   await expectFrame(helperPage,mode==='menu'?'docker':'marketsetup');
   assert(probes.includes(storePage)&&probes.includes(helperPage));
   assert.deepEqual(frames,[storePage,helperPage]);
   await expectProbes();
   if(mode!=='menu')await finishMarket(mode);
 }
 await load('internal');await open('quick');await expectGuidance(true);
 assert.deepEqual(probes,[]);assert.deepEqual(frames,[]);
 await p.getByText('取消',{exact:true}).click();
 await p.evaluate(()=>pending);
 assert.deepEqual(await p.evaluate(()=>[opens,cancelled]),[0,1]);
 await load('missing');await open('enable');await expectGuidance(true);
 await p.evaluate(()=>location.hash='/docker');assert.equal(await p.evaluate(()=>pending),false);
 assert.equal(await p.locator('dialog').count(),0);
 // A missing plugin market must not substitute another 404 or leave an
 // application pending if the user opts to go to Plugin Management.
 await load('missing','spa');await open('quick');await expectGuidance(true);
 await openMarket.click();
 await p.getByText('插件市场页面暂不可用').waitFor();
 assert.deepEqual(probes,[storePage]);assert.deepEqual(frames,[]);
 await expectProbes();
 await p.getByRole('button',{name:'打开插件管理'}).click();
 await p.evaluate(()=>pending);
 assert.equal(await p.evaluate(()=>location.hash),'#/plugins');
 assert.equal(await p.locator('dialog').count(),0);
 assert.deepEqual(await p.evaluate(()=>[opens,cancelled]),[0,1]);
 // Registration alone is not enough. Distinguish HTTP errors, SPA fallbacks,
 // partial HTML, and the page disappearing between the GET and iframe load.
 for(const [kind,response,mode] of [
   ['install','404','menu'],['install','spa','quick'],['install','offline','enable'],
   ['install','incomplete','local'],['install','gone','quick'],
   ['manage','404','quick'],['manage','spa','menu'],['manage','gone','menu']
 ]){
   await load(kind,response);await open(mode);await expectGuidance(false);
   const page=kind==='manage'?dockerPage:helperPage;
   assert(probes.includes(page));
   assert.deepEqual(frames,response==='gone'?[page]:[]);
   fixture='ok';
   await retry.click();await expectFrame(page,mode==='menu'?'docker':'marketsetup');
   await expectProbes();
   if(mode!=='menu')await finishMarket(mode);
 }
 for(const kind of ['manage','install','native']){
    await load(kind);await p.evaluate(()=>showPage());
    if(kind==='native'){await p.getByText('native').waitFor();assert.deepEqual(probes,[]);}
    else {await expectFrame(kind==='install'?helperPage:dockerPage,'docker');await expectProbes();}
 }
 await load();await p.evaluate(()=>quick(0));assert.equal(await p.evaluate(()=>opens),1);
 await p.evaluate(async()=>{running=1;ready=1;await quick();await local()});
 assert.deepEqual(await p.evaluate(()=>[opens,opt,selected,errs]),[3,'volume','/ordinary',[]]);
 assert.equal(await p.evaluate(()=>enable()),true);
 assert.deepEqual(probes,[]);assert.deepEqual(frames,[]);
 await p.evaluate(()=>{ready=0;window.pending=quick()});
 await p.locator('dialog iframe').waitFor();assert.equal(await p.evaluate(()=>opens),3);
 await p.evaluate(()=>{ready=1;});await p.waitForFunction(()=>opens===4);
 assert.equal(await p.locator('dialog').count(),0);
 await load('install');await p.evaluate(()=>{window.pending=local()});await p.locator('dialog iframe').waitFor();
 assert.equal(await p.locator('iframe').getAttribute('src'),'/plugins/dockerentry/index.html?from=marketsetup');
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.evaluate(()=>{installed=running=ready=1;kind='manage'});await p.waitForFunction(()=>opens===1);
 await p.evaluate(()=>{running=ready=0;window.pending=quick()});await p.getByText('取消').click();await p.evaluate(()=>pending);
 assert.deepEqual(await p.evaluate(()=>[opens,cancelled]),[1,1]);
 await p.evaluate(()=>{window.pending=enable()});await p.locator('dialog').waitFor();
 await p.evaluate(()=>location.hash='/docker');assert.equal(await p.evaluate(()=>pending),false);
 await p.evaluate(()=>{quota=0;return local()});assert.deepEqual(await p.evaluate(()=>[opens,errs]),[1,['app.uploadNumExceededTip']]);
 // The online card and app detail use different native callbacks. When
 // setup finishes, only the original request should reach confirmation.
 await load('install');
 await p.evaluate(()=>{window.pending=quick()});
 await p.locator('dialog iframe[src="/plugins/dockerentry/index.html?from=marketsetup"]').waitFor();
 await p.evaluate(()=>quick());
 assert.deepEqual(await p.evaluate(()=>[opens,cancelled,document.querySelectorAll('dialog').length]),[0,1,1]);
 await p.evaluate(()=>{installed=running=ready=1;kind='manage';return pending});
 assert.deepEqual(await p.evaluate(()=>[opens,opt,errs,document.querySelectorAll('dialog').length]),[1,'volume',[],0]);
 await load('install');
 await p.evaluate(()=>{window.pending=enable()});
 await p.locator('dialog iframe[src="/plugins/dockerentry/index.html?from=marketsetup"]').waitFor();
 assert.equal(await p.evaluate(()=>{installed=running=ready=1;kind='manage';return pending}),true);
 assert.equal(await p.locator('dialog').count(),0);
 await load();
 await p.evaluate(async()=>{window.read=async()=>({code:403});await quick()});
 assert.deepEqual(await p.evaluate(()=>[opens,cancelled,errs.length,document.querySelectorAll('iframe').length]),[0,1,1,0]);
 await p.evaluate(()=>showPage());
 await p.getByRole('alert').waitFor();
 await p.evaluate(()=>{window.read=async()=>({code:0,results:{data:[{name:'docker',type:'external'}]}})});
 await p.getByRole('button',{name:'重新检查'}).click();
 await p.locator('iframe[src="/plugins/docker/index.html?from=docker"]').waitFor();
 assert.deepEqual(errors,[]); console.log(name,width,'PASS missing helper, plugin market, recheck, 404/SPA/offline/partial HTML, removed iframe, native, manage, ready, stopped, local, non-docker, network-init, cancel, navigate, quota, quick-resume, duplicate, detail-resume, read-retry');
 }finally{await p.close()}
}
(async()=>{
 const options={args:['--disable-background-networking','--disable-sync','--no-first-run']};
 if(process.env.CHROME_PATH) options.executablePath=process.env.CHROME_PATH;
 const browser=await chromium.launch({headless:true,...options});
 try {
   const results=await Promise.allSettled([1280,320,390].map(w=>test(w<700?'Chrome mobile':'Chrome',browser,w)));
   for(const result of results)if(result.status==='rejected')throw result.reason;
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack || String(e));process.exitCode=1});
