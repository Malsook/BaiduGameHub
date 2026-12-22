'use strict';
// Real gallery and game on loopback, without the browser's HTTP cache. No remote configuration.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const integrate=require('../tools/preparation/install-host.cjs');
const site=path.resolve(__dirname,'../site');
const source=process.env.GALLERY_BASE||site;
const app=integrate(fs.readFileSync(path.join(source,'app.js'),'utf8'));
const dest=path.resolve(process.argv[2]||path.join(require('node:os').tmpdir(),'windbell-hub-qa'));
fs.mkdirSync(dest,{recursive:true});
const types={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.js':'application/javascript; charset=utf-8','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.data':'application/octet-stream','.wasm':'application/wasm','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
const binary=n=>/\/course\.(wasm|data)$/.test(n);
let slow=false,broken=false,denied=false;
const server=http.createServer((req,res)=>{
  let n=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  if(n.endsWith('/'))n+='index.html';
  if(n==='/favicon.ico'){res.writeHead(204).end();return;}
  if(n==='/app.js'){res.writeHead(200,{'content-type':types['.js'],'cache-control':'no-store'});res.end(app);return;}
  if(denied && n==='/games.json'){res.writeHead(403).end();return;}
  const dir=n.startsWith('/games/') && !n.startsWith('/games/windbell-riders/')?source:site;
  const file=path.resolve(dir,'.'+n),type=types[path.extname(file)];
  if(!file.startsWith(dir+path.sep)||!type||!fs.existsSync(file)){res.writeHead(404).end();return;}
  if(binary(n)&&broken && n.endsWith('.wasm')){res.writeHead(503).end();return;}
  res.writeHead(200,{'content-type':type,'cache-control':'no-store'});
  if(slow && binary(n)){
    let i=0;const data=fs.readFileSync(file),step=135000;
    const timer=setInterval(()=>{
      if(i>=data.length){clearInterval(timer);res.end();return;}
      res.write(data.subarray(i,i+step));i+=step;
    },45);
    res.once('close',()=>clearInterval(timer));
  }else fs.createReadStream(file).pipe(res);
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']});
  try{
    async function windowFor(width=390,height=844) {
      const ctx=await browser.newContext({viewport:{width,height},locale:'zh-CN',hasTouch:width<height,isMobile:width<height,serviceWorkers:'block'});
      const page=await ctx.newPage(),requests=[],errors=[];
      page.setDefaultTimeout(18000);
      page.on('pageerror',e=>{console.log('pageerror',e.message);errors.push(e.message);});
      page.on('request',req=>{const url=new URL(req.url());if(url.protocol.startsWith('http'))requests.push(url.pathname);});
      page.on('console',m=>{
        if(m.type()!=='error')return;
        const url=m.location().url;
        if((broken && url.endsWith('course.wasm')) || (denied && url.includes('games.json')))return;
        errors.push(m.text()+' '+url.slice(0,150));console.log('console',errors.at(-1));
      });
      const shot=async name=>{await page.waitForTimeout(200);await page.screenshot({path:path.join(dest,name+'.png')});};
      return {page,ctx,shot,errors,requests};
    }
    async function visit(page) {
      await page.goto(base);
      const tile=page.locator('.sw-tile[aria-label="一骑响三铃"]');
      await tile.waitFor();
      if(await tile.getAttribute('aria-selected')!=='true') {
        const idx=Number(await tile.getAttribute('data-slot'));
        const active=Number(await page.locator('.sw-tile.is-selected').getAttribute('data-slot'));
        for(let i=0;i<Math.abs(idx-active);i++)await page.keyboard.press(idx>active?'ArrowRight':'ArrowLeft');
        await page.waitForSelector('.sw-tile.is-selected[aria-label="一骑响三铃"]');
      }
    }
    const ready=page=>page.locator('.pack-status').filter({hasText:'已就绪'}).waitFor();
    const match=page=>page.frameLocator('iframe[title="一骑响三铃"]');
    const play=async game=>{
      await game.locator('#open-road').click();await game.locator('#ride-out').click();
      await game.locator('#bow:enabled').waitFor({timeout:50000});
      await game.locator('#shield:enabled').waitFor();
    };
    {
      const {page,ctx,shot,errors,requests}=await windowFor();
      slow=true;await visit(page);
      await page.waitForFunction(()=>/ [1-9]\d%/.test(document.querySelector('.pack-status')?.textContent||''));
      await shot('downloading');await ready(page);
      assert.equal(requests.filter(binary).length,2);
      await shot('prepared');await ctx.setOffline(true);
      const count=requests.length;
      await page.click('#btn-foot-launch');
      const game=match(page);
      await game.locator('#open-road').waitFor();await shot('offline-menu');
      await play(game);await shot('offline-race');
      await game.locator('#menu').click();await game.locator('#homeward').click();
      await game.locator('#book-back').click();await game.locator('#start').click();
      await game.locator('#bow:enabled').waitFor({timeout:20000});
      assert.deepEqual(requests.slice(count),[],'Any HTTP request after readiness is a regression');
      assert.deepEqual(errors,[]);
      console.log('PASS before-click download, offline gallery -> menu -> campaign -> AI, no HTTP requests after ready');
      slow=false;await ctx.setOffline(false);await page.goBack();await ready(page);
      assert.equal(requests.filter(binary).length,2,'must reuse verified binary cache after Back');
      await page.reload();await ready(page);
      assert.equal(requests.filter(binary).length,2,'must reuse verified cache across visits');
      await page.evaluate(async()=>{
        const key='gallery-windbell-riders-assets-v1',c=await caches.open(key);
        const item=(await c.keys()).find(r=>r.url.endsWith('course.data'));
        const data=new Uint8Array(await (await c.match(item)).arrayBuffer());data[5]^=255;
        await c.put(item,new Response(data));await c.put('/old-release/data',new Response('old'));
      });
      await page.reload();await ready(page);
      assert.equal(requests.filter(binary).length,3,'redownload only damaged file');
      assert.ok(requests.filter(binary).at(-1).endsWith('course.data'));
      await page.waitForFunction(async()=> (await (await caches.open('gallery-windbell-riders-assets-v1')).keys()).length===2);
      await page.click('#btn-foot-info');await page.waitForSelector('#detail-ver');await shot('detail');
      await page.click('#btn-detail-launch');await match(page).locator('#open-road').waitFor();await ctx.close();
      console.log('PASS back, cache reuse, reload, detail launch');
    }
    {
      const {page,ctx,shot,requests,errors}=await windowFor(1200,720);
      slow=true;await visit(page);await page.waitForSelector('.pack-status');
      await page.click('#btn-foot-launch');await page.waitForSelector('text=取消启动');await shot('queued');
      await page.click('#btn-foot-launch');await ready(page);
      assert.equal(await page.locator('iframe:visible').count(),0);
      await page.keyboard.press('ArrowRight');await page.waitForSelector('iframe',{state:'detached'});
      await page.waitForTimeout(550);assert.ok(!(await page.locator('.sw-tile.is-selected').getAttribute('aria-label')).includes('一骑响三铃'));
      await page.click('#btn-foot-all');await page.locator('.sw-all-cell',{hasText:'一骑响三铃'}).click();
      await match(page).locator('#open-road').waitFor();assert.deepEqual(errors,[]);
      await ctx.close();console.log('PASS cancel pending start, switch card, grid launch');
    }
    {
      const {page,ctx,shot,errors}=await windowFor();
      slow=false;broken=true;await visit(page);await page.waitForSelector('text=重试下载');
      await shot('retry');broken=false;await page.click('#btn-foot-launch');
      await match(page).locator('#open-road').waitFor();assert.deepEqual(errors,[]);
      await ctx.close();console.log('PASS interrupted file, retry and automatic start');
    }
    {
      const {page,ctx,shot,requests,errors}=await windowFor();
      await page.addInitScript(()=>Object.defineProperty(window,'caches',{get(){throw Error('unavailable')}}));
      await page.goto(base+'/games/windbell-riders/index.html');
      await page.waitForSelector('#open-road:visible');await ctx.setOffline(true);
      const count=requests.length;await play(page);await shot('direct-race');
      assert.deepEqual(requests.slice(count),[]);assert.deepEqual(errors,[]);
      console.log('PASS direct link, unavailable cache, offline race');await ctx.close();
    }
    {
      const {page,ctx,requests,errors}=await windowFor(320,568);
      slow=true;await visit(page);await page.click('#btn-foot-launch');await page.waitForSelector('text=取消启动');
      await page.click('#btn-foot-info');await page.waitForSelector('#detail-ver');
      await ready(page);assert.equal(await page.locator('iframe:visible').count(),0);
      await page.click('#modal-detail [aria-label="关闭详情"]');
      await page.keyboard.press('Enter');await match(page).locator('#open-road').waitFor();
      assert.deepEqual(errors,[]);await ctx.close();slow=false;
      console.log('PASS keyboard launch and no unexpected auto-start behind a dialog');
    }
    {
      const {page,ctx,requests,errors}=await windowFor();
      await visit(page);await ready(page);await page.click('#btn-profile');await page.click('#btn-confirm-lock');
      await page.waitForSelector('iframe',{state:'detached'});
      await page.waitForFunction(async()=>!(await caches.has('gallery-windbell-riders-assets-v1')));
      assert.deepEqual(errors,[]);await ctx.close();console.log('PASS logout removes prepared game and binary cache');
    }
    {
      const {page,ctx,requests}=await windowFor();denied=true;await page.goto(base);
      await page.waitForTimeout(1000);assert.ok(!requests.some(x=>x.startsWith('/games/')));
      await ctx.close();console.log('PASS locked gallery never requests game resources');
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
