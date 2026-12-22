// Run with Node and Playwright from repo root. All HTTP traffic is intercepted.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const base=path.resolve(__dirname,'../plugins/Ttyd/html');
const site='http://offline.test',prefix='/plugins/Ttyd/';

(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    const p=await browser.newPage({viewport:{width:390,height:710}});
    const unexpected=[],errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.context().route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin===site && u.pathname==='/static/js/plugin.js'){
        return r.fulfill({contentType:'application/javascript',body:
          'var calls=[];function AjaxPost(u,o,ok){calls.push(o.action);ok({Result:10000,Data:{status:0}})}'});
      }
      if(u.origin===site && u.pathname.startsWith(prefix)){
        const f=path.resolve(base,u.pathname.slice(prefix.length));
        assert(f.startsWith(base+path.sep));
        return r.fulfill({path:f,...(f.endsWith('.wasm')?{contentType:'application/octet-stream'}:{})});
      }
      unexpected.push(u.pathname);
      return r.abort();
    });
    const state=name=>p.waitForSelector('#guestStatus[data-state="'+name+'"]');
    const output=()=>p.locator('#guestScreen .xterm-rows').innerText();
    const send=async text=>{await p.keyboard.type(text);await p.keyboard.press('Enter')};
    const expect=async value=>p.waitForFunction(v=>
      document.querySelector('#guestScreen .xterm-rows').innerText.includes(v),value);
    await p.goto(site+prefix+'index.html');
    await p.click('#guestOpen');
    await state('ready');
    await send('id -u; uname -sm; pwd');
    await expect('Linux i686');
    assert((await output()).includes('1000'));
    await send("echo test > f; cat f | tr a-z A-Z");
    await expect('TEST');
    await p.click('#guestSwitch');
    await p.click('#guestOpen');
    await send("echo FILE_$(wc -c < f)");
    await expect('FILE_5');
    for(const width of [320,360,390,450,844,1280]){
      await p.setViewportSize({width,height:width===844?318:640});
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth &&
        Array.from(document.querySelectorAll('#guestArea button')).every(b=>b.scrollWidth<=b.clientWidth+1)));
    }
    await send("echo 'echo result_$((20+22))' > t.sh; sh t.sh");
    await expect('result_42');
    await send('exit');
    await state('ended');
    await p.click('#guestClose');
    await state('ready');
    await send('test ! -e f && echo fresh_$((6*7))');
    await expect('fresh_42');
    await p.click('#guestClose');
    await p.click('#guestEnd');
    assert(await p.isVisible('#readConsole'));
    assert.deepEqual(await p.evaluate(()=>calls),['show']);
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
    console.log('Passed offline guest, scripts, state, layout and isolation checks');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
