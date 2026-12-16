'use strict';
// A separate browser-only PC. Nothing here targets the management API, a
// real PTY or a host directory. Only bytes go between COM1 and xterm.
let vm, timer, pending=[], tail='', online=false, closed=false, paused=false;
let backlog=0, running=true;
function stopWith(message){
    if(closed)return;
    closed=true;
    clearTimeout(timer);
    postMessage({type:message});
    close();
}
self.onunhandledrejection=()=>stopWith('error');
function throttle(){
    const next=!paused && backlog<256*1024;
    if(vm && online && running!==next){
        running=next;
        if(next)vm.run();else vm.stop();
    }
}
function flush(){
    clearTimeout(timer);timer=0;
    if(!pending.length || closed)return;
    const bytes=new Uint8Array(pending);
    pending=[];
    tail=(tail+String.fromCharCode(...bytes)).slice(-256);
    backlog+=bytes.length;
    postMessage({type:'out',bytes},[bytes.buffer]);
    if(!online && tail.includes('linux:/work$ ')){
        online=true;
        postMessage({type:'ready'});
    }
    if(/\n\[OFFLINE_LINUX_EXIT\]\r?\n/.test(tail))return stopWith('ended');
    throttle();
}
function serial(b){
    pending.push(b);
    if(pending.length>=4096)flush();
    else if(!timer)timer=setTimeout(flush,12);
}
async function resource(name){
    const r=await fetch(name+'?v=1113b',{mode:'same-origin',redirect:'error'});
    if(!r.ok)throw Error('asset');
    return r.arrayBuffer();
}
function dimension(n,min,max){return Math.min(max,Math.max(min,Number(n)|0))}
async function boot(cols,rows){
    importScripts('libv86.js?v=1113b');
    const [wasm,bios,vga,kernel,init]=await Promise.all(
        ['v86.wasm','seabios.bin','vgabios.bin','kernel.bin','init.bin'].map(resource));
    postMessage({type:'boot'});
    vm=new V86({
        wasm_fn:async imports=>(await WebAssembly.instantiate(wasm,imports)).instance.exports,
        bios:{buffer:bios},vga_bios:{buffer:vga},bzimage:{buffer:kernel},initrd:{buffer:init},
        cmdline:'console=ttyS0,115200n8 quiet loglevel=3 tsc=reliable rdinit=/init ttycols='+
            dimension(cols,20,300)+' ttyrows='+dimension(rows,5,150),
        memory_size:192*1024*1024,autostart:true,
        disable_keyboard:true,disable_mouse:true,disable_speaker:true,
        net_device:{type:'none'}
    });
    vm.add_listener('serial0-output-byte',serial);
}
self.onmessage=({data:d})=>{
    if(closed)return;
    if(d.type==='boot'&&!vm)boot(d.cols,d.rows).catch(()=>stopWith('error'));
    if(d.type==='input'&&online&&d.bytes instanceof Uint8Array)vm.serial_send_bytes(0,d.bytes);
    if(d.type==='ack'){backlog=Math.max(0,backlog-d.size);throttle()}
    if(d.type==='pause'){paused=d.value;throttle()}
};
