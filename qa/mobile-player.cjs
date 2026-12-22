'use strict';
// Run the public shell against loopback games. No credentials or remote writes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {buildMobile}=require('../tools/preparation/install-host.cjs');
const origin='http://127.0.0.1:18765';
const app=buildMobile(fs.readFileSync(path.join(__dirname,'../site/app.js'),'utf8'));
const out=path.resolve(process.argv[2]||path.join(require('node:os').tmpdir(),'hub-mobile-qa'));
fs.mkdirSync(out,{recursive:true});
if(process.argv[3])assert.equal(app,fs.readFileSync(process.argv[3],'utf8'));
// Optionally run against an archived release of this game, leaving site/ intact.
const sample=process.env.HUB_WUGUI_FIXTURE && path.resolve(process.env.HUB_WUGUI_FIXTURE);
const route='#play=wuguiqixiang';
const desktop={width:1280,height:780}, phone={width:384,height:733};
const tick=p=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  const errors=[];
  let p;
  try{
    async function setup(mobile=true,denied=false) {
      const ctx=await browser.newContext({viewport:mobile?phone:desktop,hasTouch:mobile,isMobile:mobile,
        deviceScaleFactor:mobile?2:1,locale:'zh-CN',serviceWorkers:'block'});
      await ctx.route(/^https?:\/\//,r=>{
        const u=new URL(r.request().url());
        if(u.origin!==origin)return r.abort();
        if(u.pathname==='/app.js')return r.fulfill({body:app,contentType:'text/javascript; charset=utf-8'});
        if(denied && u.pathname==='/games.json')return r.fulfill({status:401});
        const prefix='/games/wuguiqixiang/';
        if(sample && u.pathname.startsWith(prefix)){
          const f=path.resolve(sample,u.pathname.slice(prefix.length));
          if(!f.startsWith(sample+path.sep) || !fs.existsSync(f))return r.abort();
          return r.fulfill({path:f});
        }
        return r.continue();
      });
      const page=await ctx.newPage();
      page.setDefaultTimeout(12500);
      page.on('pageerror',e=>errors.push(e.message));
      return page;
    }
    const game=()=>p.frameLocator('#mobile-player iframe');
    const home=async()=>{await p.locator('#btn-foot-launch').waitFor();assert.equal(new URL(p.url()).hash,'')};
    const loaded=async()=>{await game().locator('#btn-play-main').waitFor();assert.equal(new URL(p.url()).hash,route)};
    const shot=name=>p.screenshot({path:path.join(out,name+'.png')});
    async function geometry(top=0,bottom=0) {
      await tick(p);
      const r=await p.locator('#mobile-player iframe').evaluate(el=>{
        const f=el.getBoundingClientRect(), b=el.parentElement.querySelector('button');
        const rect=b.getBoundingClientRect();
        return {logical:[el.contentWindow.innerWidth,el.contentWindow.innerHeight],
          w:f.width,h:f.height,x:f.left,y:f.top,win:[innerWidth,innerHeight],back:b.hidden?null:rect.top,
          count:document.querySelectorAll('#mobile-player iframe').length};
      });
      const [w,h]=r.win, scale=Math.min(w/360,(h-top-bottom)/640);
      assert.deepEqual(r.logical,[360,640]);assert.equal(r.count,1);
      assert(Math.abs(r.w-360*scale)<.1 && Math.abs(r.h-640*scale)<.1 &&
        Math.abs(r.x*2+r.w-w)<.1 && r.y>=top-.1 && r.y+r.h<=h-bottom+.1 &&
        (r.back===null||r.back>=r.y+r.h-.1),JSON.stringify(r));
      console.log('PASS',r.win.join('x'),r.logical.join('x'),Math.round(r.w*10)/10,Math.round(r.h*10)/10,'back',r.back);
    }
    p=await setup();
    await p.goto(origin+'/');
    await home();
    await p.tap('#btn-profile');
    assert.equal(await p.locator('#btn-sys-ratio strong').innerText(),'标准 9:16');
    await shot('settings');
    await p.tap('#modal-lock-confirm .sw-modal-x-inline');
    await p.tap('#btn-foot-all');
    await p.locator('.sw-all-cell').filter({hasText:'物归其箱'}).tap();
    await loaded();
    await geometry();
    await shot('main');
    await game().locator('#btn-play-main').tap();
    await game().locator('#btn-ai-hint').waitFor();
    if(await game().locator('#btn-close-tip').isVisible())await game().locator('#btn-close-tip').tap();
    await tick(p);
    await shot('round');
    for(const [width,height] of [[360,640],[320,568],[360,687],[390,844],[414,896],[384,650],[844,390],[384,733]]){
      await p.setViewportSize({width,height});await geometry();
      assert(await game().locator('#btn-ai-hint').isVisible());
      if(width===360 && height===687)await shot('phone-360x687');
    }
    await p.addStyleTag({content:':root{--safe-top:47px!important;--safe-bottom:34px!important}'});
    await geometry(47,34);
    await p.evaluate(()=>{document.documentElement.style.setProperty('--safe-top','0px','important');
      document.documentElement.style.setProperty('--safe-bottom','0px','important')});
    await geometry();
    await p.tap('#mobile-player button');await home();
    await p.tap('#btn-foot-info');await p.tap('#btn-detail-launch');await loaded();
    await p.goBack();await home();await p.goForward();await loaded();
    await p.reload();await loaded();await geometry();await p.goBack();await home();
    await p.tap('#btn-foot-launch');await loaded();await p.goBack();await home();
    await p.tap('#btn-profile');await p.tap('#btn-sys-ratio');await p.reload();await home();
    await p.tap('#btn-profile');assert.equal(await p.locator('#btn-sys-ratio strong').innerText(),'跟随屏幕');
    await p.tap('#modal-lock-confirm .sw-modal-x-inline');
    await p.tap('#btn-foot-launch');
    await p.locator('#btn-play-main').waitFor();
    assert((new URL(p.url())).pathname.startsWith('/games/wuguiqixiang/'));
    await p.context().close();
    console.log('PASS touch, resize without reset, settings persisted, home, back, forward, detail and native launch');
    p=await setup();
    await p.goto(origin+'/'+route);await loaded();await geometry();
    await p.tap('#mobile-player button');await home();
    await p.tap('#btn-foot-all');
    await p.locator('.sw-all-cell').filter({hasText:'一骑响三铃'}).tap();
    await game().locator('#open-road').waitFor({timeout:35000});await geometry();
    await p.goBack();await home();
    await p.context().close();
    console.log('PASS direct link, preloaded game and return');
    p=await setup(true,true);
    await p.goto(origin+'/'+route);
    await p.locator('#screen-lock').waitFor();
    assert.equal(await p.locator('iframe').count(),0);await p.context().close();
    p=await setup(false);
    await p.goto(origin+'/');await home();
    await p.click('#btn-profile');assert(!await p.locator('#btn-sys-ratio').isVisible());
    await p.click('#modal-lock-confirm .sw-modal-x-inline');await p.click('#btn-foot-all');
    await p.locator('.sw-all-cell').filter({hasText:'物归其箱'}).click();
    await p.locator('#btn-play-main').waitFor();
    assert((new URL(p.url())).pathname.startsWith('/games/wuguiqixiang/'));
    assert.deepEqual(errors,[]);
    console.log('PASS locked deep link and unchanged desktop navigation');
  }catch(e){
    if(p && !p.isClosed()){console.error(p.url(),errors);await p.screenshot({path:path.join(out,'failure.png')});}
    throw e;
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
