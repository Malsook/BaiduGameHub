'use strict';
// Isolated local integration checks: render the site's files inside a fresh test context.
// Do not log in, persist a profile, expose game files over HTTP or touch the live service.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const out=path.resolve(process.argv[2]||path.join(require('node:os').tmpdir(),'local-hub-qa'));
fs.mkdirSync(out,{recursive:true});
const origin='http://127.0.0.1:18765', desktop={width:1440,height:940};
const site=path.resolve(__dirname,'../site');
const {execFileSync}=require('node:child_process');
const sleepLayout=page=>page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
const competition=[[320,568],[360,780],[375,812],[414,896]];
const common=[[375,667],[390,844],[360,800],[430,932],[768,1024],[360,640]];
const startsWide=g=>['zhufengqi','cheese-chase'].includes(g.id);
(async()=>{
  const manifest=JSON.parse(execFileSync('python',['-B','-X','utf8','-c',
    'import runpy,sys;sys.stdout.buffer.write(runpy.run_path(sys.argv[1])["local_manifest"]())',
    path.resolve(__dirname,'../tools/local-hub.py')],{encoding:'utf8'}));
  const expected=manifest.games, first=expected.find(g=>!startsWide(g) && g.previewShot);
  assert(first,'The viewport checks need a portrait game with a checker image');
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--disable-background-networking','--enable-unsafe-swiftshader'],headless:true});
  try{
    const ctx=await browser.newContext({viewport:desktop,locale:'zh-CN',serviceWorkers:'block'});
    const p=await ctx.newPage(), errors=[];
    await ctx.route(/^https?:\/\//,r=>{
      const dest=new URL(r.request().url());
      if(dest.origin!==origin)return r.abort();
      const file=decodeURIComponent(dest.pathname);
      if(file==='/games.json')return r.fulfill({json:manifest});
      if(file==='/favicon.ico')return r.fulfill({status:204});
      if(!['/','/app.js','/app.css','/index.html'].includes(file) && !file.startsWith('/games/'))return r.abort();
      const src=path.resolve(site,'.'+file+(file.endsWith('/')?'index.html':''));
      if(!src.startsWith(site+path.sep) || !fs.existsSync(src) ||
         !fs.realpathSync(src).startsWith(site+path.sep))return r.fulfill({status:404});
      return r.fulfill({path:src});
    });
    p.setDefaultTimeout(11000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
    const live=p.frameLocator('#portrait-player iframe');
    const shot=async n=>p.screenshot({path:path.join(out,n+'.png')});
    async function checkFrame(w=360,h=640,fullWidth=false) {
      await sleepLayout(p);
      const rect=await p.evaluate(()=>{
        const host=document.getElementById('portrait-player'), view=host.shadowRoot;
        const el=host.querySelector('iframe'), f=el.getBoundingClientRect();
        const b=view.getElementById('shell').getBoundingClientRect();
        const toolbar=view.querySelector('.toolbar'),status=view.querySelector('.status');
        const controls=[...toolbar.querySelectorAll('select,button')].map(el=>el.getBoundingClientRect()).filter(r=>r.width);
        const bar=toolbar.getBoundingClientRect();
        return {size:[el.contentWindow.innerWidth,el.contentWindow.innerHeight],
          selected:view.getElementById('sizeSelect').value,
          controlsFit:controls.every((r,i)=>r.left>=bar.left-1 && r.right<=bar.right+1 && r.top>=bar.top-1 && r.bottom<=bar.bottom+1 &&
            controls.slice(i+1).every(q=>r.right<=q.left || r.left>=q.right || r.bottom<=q.top || r.top>=q.bottom)),
          edges:[f.left,innerWidth-f.right],radius:getComputedStyle(view.getElementById('shell')).borderRadius,
          ratio:f.width/f.height,inside:f.left>=-.05 && f.right<=innerWidth+.05 && f.top>=bar.bottom-.05 &&
          f.bottom<=status.getBoundingClientRect().top+1,
          delta:Math.max(Math.abs(f.width-b.width),Math.abs(f.height-b.height)),
          overflow:Math.max(toolbar.scrollWidth-toolbar.clientWidth,status.scrollWidth-status.clientWidth),window:[innerWidth,innerHeight]};
      });
      assert.deepEqual(rect.size,[w,h]);
      assert.equal(rect.selected,Math.min(w,h)+'x'+Math.max(w,h));
      assert(rect.controlsFit && rect.inside && Math.abs(rect.ratio-w/h)<.00015 && rect.delta<.11 && rect.overflow<=1,JSON.stringify(rect));
      if(fullWidth){
        assert(rect.edges.every(n=>Math.abs(n)<.05) && rect.radius==='0px',JSON.stringify(rect));
        console.log('PASS edge-to-edge',rect.window,'gaps',rect.edges);
      }
    }
    async function checkGuide(home=0,wide=false) {
      await p.locator('#guide').waitFor();
      assert.equal(await p.locator('#guide .topzone').isVisible(),!wide);
      assert.equal(await p.locator('#estimate').isVisible(),!wide);
      const result=await p.evaluate(()=>{
        const player=document.querySelector('#portrait-player'),root=player.shadowRoot;
        const get=id=>root.querySelector(id),box=id=>get(id).getBoundingClientRect();
        const screen=player.querySelector('iframe').getBoundingClientRect(),guide=box('#guide');
        const factor=guide.width/get('#guide').offsetWidth;
        const cap=box('.capsule'),head=box('.topzone'),main=box('.bounds');
        const portrait=head.width?[main.left-guide.left,guide.right-main.right,cap.left-head.right,
          main.top-Math.max(head.bottom,cap.bottom),guide.bottom-main.bottom,head.top-guide.top]:[];
        return [guide.left-screen.left,guide.top-screen.top,guide.right-screen.right,guide.bottom-screen.bottom,
          ...portrait,guide.right-cap.right,cap.top-guide.top,cap.width,cap.height]
          .map(value=>Math.round(value/factor));
      });
      assert.deepEqual(result.map(v=>v||0),wide?[0,0,0,0,16,12,80,30]:[0,0,0,0,17,17,12,12,home+27,24,16,52,80,30]);
    }
    async function checkShot(wide) {
      await p.locator('#compare:enabled').waitFor({state:'attached'});
      const dims=await p.locator('#shot').evaluate(el=>[el.naturalWidth,el.naturalHeight]);
      assert.deepEqual(dims,wide?[1792,828]:[828,1792]);
    }
    async function loaded(g,w=startsWide(g)?640:360,h=startsWide(g)?360:640) {
      await p.locator('#portrait-player:not([inert]) iframe[title="'+g.name+'"]').waitFor();
      await p.waitForFunction(id=>{
        const frame=document.querySelector('#portrait-player iframe'),doc=frame?.contentDocument;
        return doc?.body && doc.location.pathname.startsWith('/games/'+id+'/') && doc.readyState==='complete' &&
          (doc.body.innerText.trim() || doc.querySelector('canvas,svg,img'));
      },g.id);
      if(g.id==='windbell-riders')await live.locator('#open-road').waitFor();
      if(g.id==='zhufengqi')await live.locator('#start').waitFor();
      if(g.previewShot)await checkShot(w>h);
      else assert(await p.locator('#compare').isDisabled());
      assert.equal(new URL(p.url()).hash,'#play='+g.id);
      assert.equal(await p.locator('#portrait-player iframe').count(),1);
      await checkFrame(w,h);await checkGuide(0,w>h);
    }
    const home=async()=>{await p.locator('#btn-foot-launch:visible').waitFor();assert.equal(new URL(p.url()).hash,'')};
    try{
      await p.goto(origin+'/');
      const tile=p.locator('.sw-tile[aria-label="'+first.name+'"]');await tile.waitFor();
      if(await tile.getAttribute('aria-selected')!=='true')await tile.click();
      await p.click('#btn-foot-launch');await loaded(first);
      await p.waitForTimeout(500);await shot('gallery');
      assert.equal(await p.locator('#list .game').count(),expected.length);
      assert(await p.locator('#still').isVisible());
      // Keep the original game document across every resize, including rotations.
      const iframe=p.locator('#portrait-player iframe');
      const original=await iframe.evaluateHandle(el=>el.contentDocument);
      const sameDocument=()=>iframe.evaluate((el,doc)=>el.contentDocument===doc,original);
      for(const [width,height] of [[1360,850],[1121,700],[1051,750],[1000,760],[900,650],[800,600],[661,380],[620,710],
        [510,785],[410,914],[407,902],[414,896],[390,844],[375,812],[360,800],[360,640],[320,568],[810,390],[1440,940]]){
        await p.setViewportSize({width,height});await checkFrame(360,640,width<=414 && height>=800);await checkGuide();
        if(width===407){
          await shot('edge-to-edge');
          await p.click('#focus');await checkFrame(360,640,true);
          await p.click('#focus');await checkFrame(360,640,true);
          for(const [w,h] of [...competition,...common]){
            await p.selectOption('#sizeSelect',w+'x'+h);await checkFrame(w,h,h===640);
          }
        }
        if(width===390){
          await shot('mobile');
          await p.click('#compare');await p.locator('#still').waitFor();
          await p.click('#compare');await checkFrame();
        }
        if(width===320){
          await p.click('#rotate');await checkFrame(640,360,true);await checkGuide(0,true);
          await p.selectOption('#sizeSelect','375x812');await checkFrame(812,375,true);
          await shot('small-landscape');
          await p.click('#rotate');await checkFrame(375,812);await checkGuide();
          await p.selectOption('#sizeSelect','360x640');
        }
      }
      assert.equal(await p.locator('.preset').count(),competition.length);
      for(const wide of [false,true]){
        if(wide)await p.click('#rotate');
        await checkShot(wide);
        assert.equal(await p.locator('#still').isVisible(),!wide);
        for(const [w,h] of competition){
          const button=p.locator('.preset[data-size="'+w+'x'+h+'"]');
          await button.click();
          await checkFrame(wide?h:w,wide?w:h);await checkGuide(0,wide);
          assert.equal(await button.getAttribute('aria-pressed'),'true');
          assert.equal(await p.locator('.preset[aria-pressed=true]').count(),1);
        }
        await shot(wide?'landscape':'portrait');
      }
      assert(await sameDocument(),'Changing size or direction reloaded the game');
      await p.click('#compare');await p.locator('#still').waitFor();
      await checkFrame(896,414);await shot('landscape-paired');
      await p.click('#compare');
      await p.click('#restart');await loaded(first,896,414);
      assert(!await sameDocument(),'Restart kept the old game document');
      await original.dispose();
      await p.click('#rotate');await checkFrame(414,896);await checkShot(false);
      assert(await p.locator('#still').isVisible());
      await p.selectOption('#sizeSelect','360x640');
      assert.equal(await p.locator('.preset[aria-pressed=true]').count(),0);
      console.log('PASS eight competition viewports, common sizes, live rotation, paired screenshots and restart');
      await p.click('#safe');assert(!await p.locator('#guide').isVisible());await checkFrame();
      await p.click('#safe');await checkGuide();
      await p.selectOption('#estimate','34');await checkGuide(34);await checkFrame();
      await shot('guides');
      await p.selectOption('#estimate','0');await checkGuide();
      await p.click('#focus');await checkFrame();
      assert(!await p.locator('#still').isVisible());
      await p.selectOption('#sizeSelect','320x568');await p.click('#rotate');await checkFrame(568,320);
      await p.click('#homeSmall');await home();
      await p.click('#btn-foot-info');await p.click('#btn-detail-launch');await loaded(first);
      await p.goBack();await home();await p.goForward();await loaded(first);
      await p.click('#home');await home();
      await p.keyboard.press('Enter');await loaded(first);await p.click('#home');await home();
      await p.waitForTimeout(450);await p.locator('.sw-tile.is-selected').click();await loaded(first);
      await p.click('#home');await home();
      await p.click('#btn-foot-all');await p.locator('.sw-all-cell').filter({hasText:first.name}).click();
      await loaded(first);
      console.log('PASS launcher, tile, details, grid, keyboard, Back/Forward, resizing, presets, safe areas, reload and focus');
      for(const g of expected){
        if(g!==first)await p.selectOption('#sizeSelect','360x780');
        await p.locator('#list .game').filter({hasText:g.name}).click();await loaded(g);
        await p.waitForTimeout(380);
        const summary=await live.locator('body').evaluate(el=>[el.ownerDocument.title,el.innerText.trim().slice(0,26).replace(/\s+/g,' '),el.querySelectorAll('canvas').length]);
        console.log(g.id,g.previewShot?'paired':'live',JSON.stringify(summary));
        await p.locator('#shell').screenshot({path:path.join(out,g.id+'.png')});
        if(g.id==='zhufengqi'){
          await p.click('#focus');
          await live.locator('#start').click();
          await live.locator('#start').waitFor({state:'hidden'});
          await p.setViewportSize({width:1110,height:720});await checkFrame(640,360);
          await p.selectOption('#sizeSelect','360x780');await checkFrame(780,360);
          assert(!(await live.locator('#start').isVisible()));
          await p.setViewportSize(desktop);await p.click('#restart');await loaded(g,780,360);
          await p.click('#focus');
        }
      }
      await p.click('#home');await home();
      const direct=expected.at(-1);
      await p.goto(origin+'/#play='+direct.id);await loaded(direct);
      await p.reload();await loaded(direct);await p.click('#home');await home();
      assert.deepEqual(errors,[]);
      console.log('PASS',expected.length,'games,',expected.filter(g=>g.previewShot).length,'checker images, deep link and reload');
    }catch(e){console.error('URL',p.url(),'errors',errors);await shot('failure');throw e;}
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
