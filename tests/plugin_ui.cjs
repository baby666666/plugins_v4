'use strict';

// Offline regression with Node, Python 3, Playwright Chromium and the matching
// firmware www tree (static/js, static/css, compressed .gz also supported).
// IK_WEB_ROOT=/path/to/www IK_UI_OUT=/tmp/ui node tests/plugin_ui.cjs build
// Set IK_UI_TOUCH=1 to simulate touch, IK_UI_BROWSER=webkit for WebKit.
// Optional preview: IK_UI_PREVIEW=/path/to/pages with <dir>/html/index.html
// IK_UI_TOUCH=1 enables Chromium mobile emulation (not a hardware Safari test).
// To narrow a local run: IK_UI_ONLY=adguard,docker IK_UI_WIDTHS=320,390
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {gunzipSync}=require('node:zlib');
const engine=process.env.IK_UI_BROWSER || 'chromium';
assert(['chromium','webkit'].includes(engine));
const browserType=require('playwright')[engine];
const repo=path.resolve(__dirname,'..');
const build=path.resolve(process.argv[2]||path.join(repo,'build'));
const root=path.join(repo,'plugins');
const origin='http://plugin-ui.invalid';
const {IK_WEB_ROOT, IK_UI_PREVIEW, IK_UI_OUT, IK_UI_WIDTHS, IK_UI_ONLY}=process.env;
assert(IK_WEB_ROOT && fs.existsSync(path.join(IK_WEB_ROOT,'static/js')),'Set IK_WEB_ROOT to the firmware www folder');
const widths=(IK_UI_WIDTHS || '320,390,844,1280').split(',').map(Number);
const selected=IK_UI_ONLY?.split(',');
const readJSON=filename=>JSON.parse(fs.readFileSync(filename,'utf8'));
const plugins=fs.readdirSync(root).filter(dir=>
  fs.existsSync(path.join(root,dir,'metadata.json')) && (!selected || selected.includes(dir))
).sort().map(dir=>({dir,...readJSON(path.join(root,dir,'metadata.json'))}));
assert(plugins.length && (!selected || plugins.length===selected.length));
if(IK_UI_OUT)fs.mkdirSync(IK_UI_OUT,{recursive:true});
const files=new Map();
const types={html:'text/html; charset=utf-8',css:'text/css',js:'application/javascript',
  svg:'image/svg+xml',png:'image/png',json:'application/json',woff:'font/woff',woff2:'font/woff2',
  ttf:'font/ttf',jpg:'image/jpeg',gif:'image/gif',ico:'image/x-icon'};
const catalog=!IK_UI_PREVIEW && readJSON(path.join(build,'plugins.json'));
function packaged(plugin){
  const row=catalog.find(p=>p.name===plugin.name);
  assert(row,plugin.name);
  const suffix=row.compatibility.includes('x86_64')?'-x86_64':'';
  const file='plugin-'+row.name+suffix+'-v'+row.version+'-Build'+row.build+'.ipk';
  // Stream only the web assets. No package installation or extraction to disk.
  const stream=execFileSync(process.env.PYTHON||'python3',['-c',String.raw`
import sys,tarfile
out=sys.stdout.buffer
with tarfile.open(sys.argv[1],mode="r|gz") as tf:
 for m in tf:
  if not m.name.startswith("./html/"):
   break
  f=m.name[7:]
  if not m.isfile() or not f or f.startswith("vm/") or m.size>16*1024*1024:
   continue
  out.write(f.encode()+b"\0"+str(m.size).encode()+b"\0"+tf.extractfile(m).read())
`,path.join(build,'ipk',file)],{maxBuffer:64*1024*1024});
  const map=new Map();
  for(let n=0;n<stream.length;){
    const end=stream.indexOf(0,n),start=stream.indexOf(0,end+1)+1;
    const size=Number(stream.toString('utf8',end+1,start-1));
    assert(end>n && start>end && start+size<=stream.length);
    map.set(stream.toString('utf8',n,end),stream.subarray(start,start+size));
    n=start+size;
  }
  assert(map.has('index.html'),file);
  return map;
}
function readAsset(base,name){
  const file=path.join(base,name);
  if(files.has(file))return files.get(file);
  const data=fs.existsSync(file)?fs.readFileSync(file):
    fs.existsSync(file+'.gz')?gunzipSync(fs.readFileSync(file+'.gz')):null;
  files.set(file,data);
  return data;
}
function preview(plugin,name){
  const key=path.join(plugin.dir,'html',name);
  const supplied=readAsset(IK_UI_PREVIEW,key);
  if(name==='index.html')assert(supplied,'Missing preview: '+key);
  if(supplied)return supplied;
  if(name==='logo.png')return readAsset(root,path.join(plugin.dir,name));
  if(name==='metadata.json')return Buffer.from(JSON.stringify(plugin));
  if(plugin.name==='dockerentry' && name==='docker-package.json'){
    const docker=readJSON(path.join(root,'docker','metadata.json'));
    return Buffer.from(JSON.stringify({version:docker.version,bytes:62763036,sha256:'1'.repeat(64),
      file:'plugin-docker-x86_64-v'+docker.version+'-Build'+docker.build+'.ipk'}));
  }
  return readAsset(root,key);
}
// All service calls are fulfilled locally with read-only fixture values.
function fixture(plugin,{func_name:fn},running){
  if(fn==='appmarket')return {is_installed:0,is_running:0};
  if(fn==='docker')return {docker_status:0};
  if(fn==='plugin_dockerentry')return {engine_state:'free',status_code:'none',
    tmp_free_kb:408648,tmp_required_kb:300986,ipk_free_kb:112488,ipk_required_kb:62317};
  if(fn==='docker_server')return {status:running?1:0,data:[{workdisk:running?'disk1':'',mirrors:'',enabled:running?'yes':'no'}],disks:[{f_name:'disk1'}],
    engine_ready:0,compose_ready:1,network_ready:0,market_ready:0,storage_ready:0};
  if(fn==='plugin_ikbind')return {ok:true,on:false,lan:'lan1',rev:1,udp:false,dns:'1.1.1.1:53',
    version:plugin.version,interfaces:['lan1','lan2'],nodeCount:0,ruleCount:0,
    virtio:{cpus:4,active:false,available:true,mode:'off'}};
  if(fn==='plugins')return {data:[]};
  const d={status:0,data:[],version:plugin.version,interface:[['auto'],['wan1'],['lan1']],
    runningTime:0,autostart:0,enabled:'no',port:'514',protocol:'udp',delimiter:'|',server:'',server_addr:'',
    servers:[],clients:[],ipwhitelist:'',domainwhitelist:'',configs:[],config:'',webPort:'8080',
    network:[],image:[],disks:[],arch:'x86_64',sysbit:'x64',memavailable:2097152};
  if(plugin.name==='docker' && running){
    const image={name:'registry.example.invalid/library/example-image',tag:'stable',size:67108864,created:1767225600,id:'image1'};
    const network={name:'bridge1',subnet:'192.0.2.0/24',gateway:'192.0.2.1'};
    if(fn==='docker_container')Object.assign(d,{data:[{id:'container1',name:'demo-app',state:'running',image:image.name+':'+image.tag,
        cpu_used:'0.1%',memused:1048576,memory:67108864,interface:network.name,ipaddr:'192.0.2.52',auto_start:1}],
        image:[image],network:[network]});
    if(fn==='docker_image')d.data=[image];
    if(fn==='docker_network')d.data=[network];
  }
  if(fn==='plugin_socat')d.config1={id:1,externalPort:8080,internalAddress:'192.0.2.10',internalPort:80,protocol:'tcp'};
  if(fn==='plugin_syslog')d.server='192.0.2.10';
  if(fn==='plugin_vnt')Object.assign(d,{token:'',name:'',password:'',serverAddress:'',ipAddress:'',hostname:'iKuai'});
  if(fn==='plugin_vremote')Object.assign(d,{lastSyncTime:'',apiToken:''});
  if(fn==='plugin_socks5')Object.assign(d,{adv_settings:{},trafficInfo:[]});
  if(fn==='plugin_smartdns')Object.assign(d,{localPort:53,localPort2:6053,cacheSize:512});
  return d;
}
async function bind(context,plugin,issues){
  const map=!IK_UI_PREVIEW && packaged(plugin);
  const prefix='/plugins/'+plugin.name+'/';
  await context.routeWebSocket('**/*',s=>s.close());
  await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    const name=decodeURIComponent(u.pathname);
    if(u.origin!==origin || name.includes('..') || name.includes('\\'))return route.abort();
    if(req.method()==='POST' && name==='/Action/call'){
      const data=fixture(plugin,req.postDataJSON(),req.frame().url().endsWith('?view=running'));
      return route.fulfill({json:{Result:10000,code:0,Data:data,results:data}});
    }
    if(req.method()!=='GET')return route.abort();
    if(name===prefix+'entry-state.json')return route.fulfill({json:{linked:true,store:true}});
    let body;
    if(name.startsWith(prefix)){
      const asset=name.slice(prefix.length);
      body=map ? map.get(asset) : preview(plugin,asset);
    }else if(name.startsWith('/static/'))body=readAsset(IK_WEB_ROOT,name);
    if(!body){
      if(['script','stylesheet','document'].includes(req.resourceType()))issues.add('missing '+name);
      return route.fulfill({status:404,body:''});
    }
    return route.fulfill({body,contentType:types[name.split('.').pop()] || 'application/octet-stream'});
  });
  return origin+prefix+'index.html';
}

async function measure(){
  const issues=new Set(),w=document.documentElement.clientWidth;
  const root=document.querySelector('dialog[open],.el-dialog__wrapper:not([style*="display: none"])')||document.body;
  if(document.documentElement.scrollWidth>w+1)issues.add('page overflow '+(document.documentElement.scrollWidth-w));
  if(!root.innerText.trim()||root.innerText.includes('{{'))issues.add('empty or unrendered body');
  const controls=[...root.querySelectorAll('input,select,textarea,button,a.btn,[role=button],.el-switch,.el-radio,.el-checkbox,.tab,.radio_hidden,.checkbox_power')].filter(e=>{
    const r=e.getBoundingClientRect(),s=getComputedStyle(e);
    return r.width>3&&r.height>3&&s.visibility==='visible'&&s.opacity!=='0'&&
      !e.matches('.radio_hidden input[type=radio],.checkbox_power input[type=checkbox],.checkbox_tab input[type=checkbox],.repeat_tab input[type=checkbox],.el-switch input,.el-radio input,.el-checkbox input,input[type=file],input[type=hidden],.xterm-helper-textarea');
  });
  const label=e=>e.localName+(e.id?'#'+e.id:e.classList.length?'.'+e.classList[0]:'')+
    (e.matches('input,textarea,select')?'':' '+e.innerText?.trim().slice(0,12));
  // A scrolled form can continue behind its pinned footer. Compare only
  // the portion of each control visible inside its scrolling ancestors.
  const editable=[],boxes=controls.map(e=>{
    const {left,right,top,bottom}=e.getBoundingClientRect();
    const rect={left,right,top,bottom};
    for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){
      const b=p.getBoundingClientRect(),s=getComputedStyle(p);
      if(['auto','scroll'].includes(s.overflowY)){
        rect.top=Math.max(rect.top,b.top);rect.bottom=Math.min(rect.bottom,b.bottom);
      }
    }
    return rect;
  });
  controls.forEach((e,i)=>{
    const r=boxes[i],id=label(e);
    let canScroll=false;
    for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){
      const b=p.getBoundingClientRect(),s=getComputedStyle(p);
      if(['auto','scroll'].includes(s.overflowX)&&p.scrollWidth>p.clientWidth+1)canScroll=true;
      if(!canScroll&&['hidden','clip'].includes(s.overflowX)&&(r.right>b.right+2||r.left<b.left-2))issues.add('clipped '+id);
    }
    if(!canScroll&&(r.left< -1||r.right>w+1))issues.add('offscreen '+id);
    if(e.matches('button,.btn,.tab')&&e.clientWidth&&
       (e.scrollWidth>e.clientWidth+2||e.scrollHeight>e.clientHeight+2))issues.add('text overflow '+id);
    for(let j=0;j<i;j++){
      const f=controls[j],b=boxes[j];
      if(!e.contains(f)&&!f.contains(e)&&Math.min(r.right,b.right)-Math.max(r.left,b.left)>4&&
        Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>4)issues.add('overlap '+id+' / '+label(f));
    }
    if(e.matches('textarea,select,input:not([type=radio],[type=checkbox],[type=button],[type=submit],[type=range],[type=color])')&&!e.disabled&&!e.readOnly)editable.push(e);
  });
  const fonts=[];
  for(const e of editable){
    const before=e.getBoundingClientRect(),z=visualViewport.scale;
    const font=()=>Number.parseFloat(getComputedStyle(e).fontSize);
    const size=font();
    e.focus({preventScroll:true});
    // Exercise text layout without submitting or notifying a form handler.
    const previous=e.value;
    const change=e.matches('textarea')||['text','search','url','email','tel'].includes(e.type);
    if(change)e.value='示例内容 0123456789';
    const after=e.getBoundingClientRect();
    const min=Math.min(font(),size);
    fonts.push(min);
    if(w<=844&&min<16)issues.add('small input '+label(e)+' '+min);
    if(Math.abs(z-visualViewport.scale)>.01 || Math.abs(before.width-after.width)>2 ||
       Math.abs(before.height-after.height)>2 || Math.abs(before.x-after.x)>2 ||
       Math.abs(before.y-after.y)>2)issues.add('focus shift '+label(e));
    if(change)e.value=previous;
    e.blur();
  }
  return {controls:controls.length,editable:editable.length,minFont:fonts.length?Math.min(...fonts):null,
      width:w,height:document.documentElement.scrollHeight,issues:[...issues]};
}
async function check(browser,plugin){
  const touch=process.env.IK_UI_TOUCH==='1';
  const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false,reducedMotion:'reduce',
    isMobile:touch,hasTouch:touch});
  try {
    const issues=new Set(),url=await bind(context,plugin,issues);
    const page=await context.newPage();
    page.setDefaultTimeout(4500);
    page.on('pageerror',e=>issues.add(e.message.slice(0,140)));
    const samples=[];
    async function sample(state,width){
      if(IK_UI_OUT)await page.screenshot({path:path.join(IK_UI_OUT,plugin.dir+'-'+width+'-'+state+'.png'),
          fullPage:true,animations:'disabled'});
      const m=await page.evaluate(measure);
      if(m.width!==width)m.issues.push('unexpected viewport');
      samples.push({state,...m});
    }
    for(const width of widths){
      await page.setViewportSize({width,height:width===844?390:width===320?640:844});
      await page.goto(url,{waitUntil:'load'});
      await page.waitForTimeout(240);
      await sample('main',width);
      const variants={
        docker:[['settings','.service-actions button:first-child']],
        ikbind:[['nodes','[data-tab=nodes]'],['import','[data-do=import]'],
          ['settings','#close','[data-tab=settings]'],['check','[data-tab=check]']],
        clash:[['file','.el-radio:last-child']],
        socks5:[['nodes','.menu .radio_hidden:nth-child(2)'],['domains','.menu .radio_hidden:nth-child(3)'],['addresses','.menu .radio_hidden:nth-child(4)']],
        vnt:[['expert','.el-radio:last-child']],
        smartdns:[['secondary','.tabs .tab:nth-child(2),.ik-tabs button:nth-child(2)'],['custom','.tabs .tab:nth-child(3),.ik-tabs button:nth-child(3)']]
      };
      for(const [key,...selectors] of variants[plugin.dir]||[]){
        for(const selector of selectors)await page.locator(selector).first().click();
        await page.waitForTimeout(220);
        await sample(key,width);
      }
      if(plugin.name==='openp2p'){
        await page.goto(url.replace('index.html','openp2p.html'),{waitUntil:'load'});
        await page.waitForTimeout(150);
        await sample('legacy',width);
      }
      if(plugin.name==='docker'){
        await page.goto(url+'?view=running',{waitUntil:'load'});
        await page.locator('.menu .radio_hidden').first().waitFor();
        await page.waitForTimeout(130);
        await sample('containers',width);
        for(const [key,i] of [['images',1],['networks',2]]){
          await page.locator('.menu .radio_hidden').nth(i).click();
          await page.waitForTimeout(140);
          await sample(key,width);
        }
        await page.locator('.menu .radio_hidden').first().click();
        await page.locator('.table_refresh .btn_green').first().click();
        await page.waitForTimeout(180);
        await sample('new-container',width);
        await page.locator('div:has(> .box_switch)').first().click();
        await page.waitForTimeout(180);
        await sample('advanced',width);
      }
    }
    return {plugin:plugin.dir,issues:[...issues],samples};
  }finally{await context.close()}
}
(async()=>{
  const browser=await browserType.launch({headless:true});
  const queue=[...plugins],results=[];
  try{
    async function worker(){
      while(queue.length){
        const plugin=queue.shift();
        const row=await check(browser,plugin).catch(e=>({plugin:plugin.dir,issues:[e.message.slice(0,180)],samples:[]}));
        results.push(row);
        const faults=[...new Set([...row.issues,...row.samples.flatMap(r=>r.issues)])];
        console.log(plugin.dir,faults.length?faults.join(', '):'ok');
      }
    }
    await Promise.all(Array.from({length:4},worker));
  }finally{await browser.close()}
  results.sort((a,b)=>a.plugin.localeCompare(b.plugin));
  if(IK_UI_OUT)fs.writeFileSync(path.join(IK_UI_OUT,'report.json'),JSON.stringify(results,null,2)+'\n');
  const failed=results.filter(r=>r.issues.length||r.samples.some(s=>s.issues.length));
  console.log('Checked',results.length,'plugins,',results.flatMap(r=>r.samples).length,'views,',failed.length,'plugins with issues');
  if(failed.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
