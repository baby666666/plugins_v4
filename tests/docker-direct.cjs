// Local unit fixtures exercise actual published modules without a management session or any network traffic.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {execFileSync}=require('child_process');
const {chromium}=require('playwright');
assert(process.argv[2], 'Usage: node tests/docker-direct.cjs <vendor-web>');
const ep=path.resolve(__dirname,'../plugins/dockerentry'), web=path.resolve(process.argv[2],'static/js');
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
async function test(name,engine,opts,width){
 const browser=await engine.launch({headless:true,...opts});
 try{
 const p=await browser.newPage({viewport:{width,height:800},isMobile:width<700,hasTouch:width<700});
 p.setDefaultTimeout(5500);
 const errors=[];p.on('pageerror',e=>{console.log(e.message.slice(0,170));errors.push(e.message)});
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url());let b;
  assert.equal(u.origin,'https://test.invalid');assert.equal(r.request().method(),'GET');
  if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="area"></main><script type="module" src="/test.js"></script>'});
  if(u.pathname.endsWith('/index.html'))return r.fulfill({contentType:'text/html',body:'<!doctype html><p>Test boundary</p>'});
  if(u.pathname==='/test.js')b=testModule;
  else if(u.pathname.endsWith('index-DlW6M3iE.js'))b='export const a=globalThis; export function g(e){return e?.__esModule&&Object.hasOwn(e,"default")?e.default:e} export function b(url,o){if(o.action!=="show")throw Error("state change");return window.read(o.func_name)}';
  else if(['vendor-2HUtOU5e.js','utils-DDlePC2_.js','dayjs-B-de3t0u.js'].includes(path.basename(u.pathname)))b=fs.readFileSync(path.join(web,path.basename(u.pathname)));
  else if(u.pathname.endsWith('/direct.js'))b=fs.readFileSync(path.join(ep,'html/direct.js'));
  else { console.log("unexpected",u.pathname);return r.abort(); }
  await r.fulfill({contentType:'text/javascript',body:b});
 });
 async function load(kind='manage'){
   console.log("load",kind);await p.goto('https://test.invalid/#/applicationMarket');await p.waitForFunction(()=>window.done);
   await p.evaluate(kind=>{
     Object.assign(window,{headers:{xArch:'x64'},kind,installed:+(kind==='manage'),running:0,quota:1,opens:0,cancelled:0,errs:[],ready:0});
     window.read=async func=>{
       if(func==='plugins')return {code:0,results:{data:window.kind==='manage'?[{name:'docker',type:'external'}]:[]}};
       if(func==='docker')return {code:0,results:{docker_status:+(window.kind==='native')}};
       if(func==='docker_server')return {code:0,results:{market_ready:ready,engine_ready:running,storage_ready:1,compose_ready:1,network_ready:ready}};
       throw Error('Unexpected read');
     }
   },kind);
 }
 for(const kind of ['manage','install','native']){
    await load(kind);await p.evaluate(()=>showPage());
    if(kind==='native') await p.getByText('native').waitFor();
    else {await p.locator('iframe').waitFor();assert.equal(await p.locator('iframe').getAttribute('src'),'/plugins/'+(kind==='install'?'dockerentry':'docker')+'/index.html?from=docker');}
 }
 await load();await p.evaluate(()=>quick(0));assert.equal(await p.evaluate(()=>opens),1);
 await p.evaluate(async()=>{running=1;ready=1;await quick();await local()});
 assert.deepEqual(await p.evaluate(()=>[opens,opt,selected,errs]),[3,'volume','/ordinary',[]]);
 assert.equal(await p.evaluate(()=>enable()),true);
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
 assert.deepEqual(errors,[]); console.log(name,width,'PASS native, manage, missing, ready, stopped, local, non-docker, network-init, cancel, navigate, quota, quick-resume, duplicate, detail-resume, read-retry');
 }finally{await browser.close()}
}
(async()=>{
 const options={args:['--disable-background-networking','--disable-sync','--no-first-run']};
 if(process.env.CHROME_PATH) options.executablePath=process.env.CHROME_PATH;
 for(const w of [1280,320,390])await test(w<700?'Chrome mobile':'Chrome',chromium,options,w);
})().catch(e=>{console.error(e.stack || String(e));process.exitCode=1});
