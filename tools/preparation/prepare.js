// The exhibition owns preparation. The competition build and its CSP stay intact.
(function () {
  'use strict';
  const files=/* FILES */ [];
  const release=/* RELEASE */ "";
  const cacheName='gallery-windbell-riders-assets-v1';
  const buffers=new Map();
  const total=files.reduce((n,item)=>n+item.bytes,0);
  const $=id=>document.getElementById(id);
  const screen=$('pack-screen'), caption=$('pack-caption'), bar=$('pack-bar'), retry=$('pack-retry');
  let state='', last=-1, controller, timeout, cache, stopped=false;
  function takePrepared(name) {
    const bytes=buffers.get(name);
    if (!bytes) throw new Error('请重新打开游戏');
    buffers.delete(name);
    return bytes;
  }
  /* LOCAL LOADER */
  function report(value,percent) {
    if(stopped || (state===value && last===percent)) return;
    state=value;last=percent;
    bar.value=percent;
    caption.textContent=value==='error'?'游戏准备未完成，请检查网络后重试':
      value==='ready'?'游戏已就绪':'正在准备游戏 · '+percent+'%';
    retry.hidden=value!=='error';
    if(parent!==window) parent.postMessage({type:'windbell:prepare',state:value,percent},location.origin);
  }
  function refreshTimeout() {
    clearTimeout(timeout);
    timeout=setTimeout(()=>{ if(controller) controller.abort();fail(); },45000);
  }
  function fail() {
    if(stopped || state==='ready' || state==='error')return;
    clearTimeout(timeout);
    if(controller)controller.abort();
    report('error',last<0?0:last);
  }
  retry.onclick=()=>location.reload();
  const loaded=new Promise(resolve=>window.addEventListener('load',resolve,{once:true}));
  const counts=files.map(()=>0);
  function progress(i,count) {
    if(stopped || state==='error')throw Error('Cancelled');
    counts[i]=count;
    refreshTimeout();
    report('loading',Math.min(99,Math.floor(100*counts.reduce((a,b)=>a+b,0)/total)));
  }
  function url(item) { return new URL('./'+release+'/'+item.file,location.href).href; }
  async function verify(data,item) {
    if(data.byteLength!==item.bytes)return false;
    if(!window.crypto || !crypto.subtle)return true;
    const digest=await crypto.subtle.digest('SHA-256',data);
    return Array.from(new Uint8Array(digest),x=>('0'+x.toString(16)).slice(-2)).join('')===item.hash;
  }
  async function read(item,i) {
    const key=url(item);
    if(cache) {
      try {
        const entry=await cache.match(key);
        if(entry) {
          const data=await entry.arrayBuffer();
          if(await verify(data,item)) {
            buffers.set(item.file,data);progress(i,data.byteLength);return;
          }
          await cache.delete(key);
        }
      }catch(e) { /* An unavailable cache must not prevent this launch. */ }
    }
    const options={mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'no-store'};
    if(controller)options.signal=controller.signal;
    const res=await fetch(key,options);
    if(!res.ok)throw Error('Missing game asset');
    let data;
    if(res.body && res.body.getReader) {
      const reader=res.body.getReader();
      const bytes=new Uint8Array(item.bytes);
      let n=0;
      while(true) {
        const chunk=await reader.read();
        if(chunk.done)break;
        if(n+chunk.value.length>bytes.length)throw Error('Unexpected size');
        bytes.set(chunk.value,n);n+=chunk.value.length;
        progress(i,n);
      }
      if(n!==bytes.length)throw Error('Incomplete asset');
      data=bytes.buffer;
    } else data=await res.arrayBuffer();
    if(!(await verify(data,item)))throw Error('Invalid game asset');
    buffers.set(item.file,data);
    progress(i,item.bytes);
    if(cache) {
      try { await cache.put(key,new Response(data)); } catch(e) { /* Memory is sufficient. */ }
    }
  }
  async function prepare() {
    report('loading',0);refreshTimeout();
    controller=window.AbortController?new AbortController():null;
    try { if(window.caches && window.crypto && crypto.subtle)cache=await caches.open(cacheName); } catch(e) {}
    await Promise.all([loaded,...files.map(read)]);
    if(stopped || state==='error')return;
    if(!window.CourseLayout || !window.KeyLayout || !window.Campaign || !window.Roadbook ||
       !window.BellAudio || !window.WindbellScore || !window.Courier ||
       typeof tuanjieFramework!=='function' || !$('open-road').onclick) throw Error('Incomplete menu');
    clearTimeout(timeout);
    window.CourseLayout.measure();
    document.body.classList.remove('preparing');screen.hidden=true;
    report('ready',100);
    if(cache) {
      const valid=files.map(url);
      cache.keys().then(keys=>keys.forEach(k=>{
        if(valid.indexOf(k.url)<0)cache.delete(k).catch(()=>{});
      })).catch(()=>{});
    }
  }
  window.addEventListener('pagehide',e=>{
    if(e.persisted || state==='ready')return;
    stopped=true;clearTimeout(timeout);if(controller)controller.abort();
  });
  prepare().catch(fail);
})();
