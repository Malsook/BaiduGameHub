  // Gallery-only viewport. The competition build always owns its own document and input handling.
  var portraitPlayer = (function () {
    'use strict';
    // Baidu v15 visual_check.py uses both orientations of these CSS viewports.
    // Store the short side first so rotating never changes the selected device.
    const checks = [[320,568], [360,780], [375,812], [414,896]];
    const common = [
      [360,640,'标准'], [375,667,'经典'], [390,844,'长屏'],
      [360,800,'超长屏'], [430,932,'大屏'], [768,1024,'平板']
    ];
    const sizeKey = ([w,h]) => w+'x'+h;
    const byKey = new Map([...checks,...common].map(size=>[sizeKey(size),size]));
    const dimensions = ([w,h]) => wide ? [h,w] : [w,h];
    const orientation = () => wide ? 'landscape' : 'portrait';
    let mode=common[0], wide=false, compare;
    const app = document.getElementById('app');
    const homeTitle = document.title;
    let host, shadow, canvas, frame, current;
    let narrowShot=false, shotReady=false, focused=false, pushed=false;
    const $ = id => shadow.getElementById(id);
    const sizeText = (w,h) => w+' × '+h;
    const active = () => Boolean(current);
    const compact = window.matchMedia('(max-width: 554px)');
    const singlePanel = () => compact.matches || canvas.clientHeight<365;

    function ratioText() {
      const [short,long]=mode;
      const a=short*4===long*3?3:9, b=Math.round(long*a/short*10)/10;
      return (short*b===long*a?'':'约 ')+(wide?b+':'+a:a+':'+b);
    }

    function guides(w,h,scale) {
      const guide=$('guide'), toggle=$('safe');
      toggle.disabled=$('live').hidden;
      guide.hidden=toggle.disabled || toggle.getAttribute('aria-pressed')!=='true';
      $('estimate').hidden=guide.hidden || wide;
      if (guide.hidden) return;
      Object.assign(guide.style,{width:w+'px',height:h+'px',transform:'scale('+scale+')'});
      if(wide){
        // v15 landscape preview. Only the simulated capsule cuts into the view.
        Object.assign(guide.querySelector('.capsule').style,{right:'16px',top:'12px',width:'80px',height:'30px'});
        guide.querySelector('.bounds').style.inset='2px';
        return;
      }
      // v15 visual-check.md portrait defaults. Only the residual home indicator is selectable.
      // Coordinates belong to this overlay, never to the game's layout or hit testing.
      const top=24, home=Number($('estimate').value);
      const cap={right:16,top:52,width:80,height:30};
      const headerBottom=cap.top+cap.height, mainTop=headerBottom+12;
      const bottom=home+27;
      Object.assign(guide.querySelector('.capsule').style,{right:cap.right+'px',top:cap.top+'px',
        width:cap.width+'px',height:cap.height+'px'});
      Object.assign(guide.querySelector('.topzone').style,{top:top+'px',height:(headerBottom-top)+'px',
        left:'17px',right:(cap.right+cap.width+12)+'px'});
      guide.querySelector('.bounds').style.inset=mainTop+'px 17px '+bottom+'px';
      guide.querySelector('.homebar').style.height=home+'px';
      const label=guide.querySelector('.bottomgap');
      label.textContent=home?'底距 61 px · 34 + 27':'底距 27 px';
      label.style.bottom=home+'px';
      $('estimate').title='模拟值，单位为 CSS px。左右各 17，次区距胶囊 12，主区低于两者 12。底距为剩余手势区 + 27。以真机实测为准。';
    }

    function layout(){
      if (!frame || !host || host.inert) return;
      const [w,h]=dimensions(mode);
      host.classList.toggle('compact',compact.matches);
      const narrow=singlePanel();
      const want=shotReady && !focused && (narrow?narrowShot:compare[orientation()]);
      const pair=want && !narrow, onlyShot=want && narrow;
      $('live').hidden=onlyShot;
      $('still').hidden=!want;
      const compareButton=$('compare');
      compareButton.disabled=!shotReady;
      compareButton.setAttribute('aria-pressed',String(want));
      const label=!shotReady?'无首屏图':narrow?(onlyShot?'返回试玩':'看首屏图'):'首屏对照';
      compareButton.querySelector('span').textContent=label;
      compareButton.title=shotReady?label:'当前版本没有可对照的自查首屏图';
      compareButton.setAttribute('aria-label',label);
      const gap=pair?parseFloat(getComputedStyle(canvas).columnGap):0;
      const photoRatio=wide?896/414:414/896;
      const factor=(onlyShot?0:w/h)+(want?photoRatio:0);
      const {width,height}=canvas.getBoundingClientRect();
      // Give the game the entire narrow pane. The footer already identifies its size.
      const widthLimit=(width-gap-(compact.matches?0:22))/factor;
      const H=Math.max(1,Math.min(height-(compact.matches?0:51),widthLimit));
      canvas.classList.toggle('flush',compact.matches && H===widthLimit);
      canvas.classList.toggle('tight',compact.matches && height-H<30);
      const W=H*w/h, P=H*photoRatio;
      $('shell').style.width=W+'px';$('shell').style.height=H+'px';
      $('photo').style.width=P+'px';$('photo').style.height=H+'px';
      frame.style.transform='scale('+(H/h)+')';
      $('dims').textContent=sizeText(w,h);
      $('sizeText').textContent=onlyShot?'自查图 · '+(wide?'1792 × 828':'828 × 1792')+' 像素':ratioText()+'  ·  '+sizeText(w,h)+'  ·  '+Math.round(H/h*100)+'%';
      $('hint').textContent=pair?'右侧为自查工具截图，实际显示以百度 App 真机为准。':
        shotReady?'拖动窗口只会等比缩放游戏画面。':'当前方向暂无首屏图，可选 '+(wide?'896 × 414':'414 × 896')+' 试玩。';
      $('live').querySelector('figcaption span').style.display=W<180?'none':'';
      $('still').querySelector('figcaption span').style.display=P<176?'none':'';
      guides(w,h,H/h);
    }

    function setOrientation(landscape){
      wide=landscape;
      const name=wide?'横屏试玩台':'竖屏试玩台';
      host.setAttribute('aria-label',name);
      shadow.querySelector('footer').lastChild.textContent=name;
      $('rotate').querySelector('span').textContent=wide?'转竖屏':'转横屏';
      $('rotate').title=wide?'切换到竖屏':'切换到横屏';
      $('still').querySelector('figcaption span').textContent=wide?'896 × 414':'414 × 896';
      $('guide').classList.toggle('landscape',wide);
      const select=$('sizeSelect'), shortcuts=$('modes');
      select.replaceChildren();shortcuts.replaceChildren();
      for(const [label,sizes] of [['比赛预检 · 百度 v15',checks],['常用尺寸',common]]){
        const group=document.createElement('optgroup');
        group.label=label;
        for(const size of sizes){
          const text=sizeText(...dimensions(size)), key=sizeKey(size);
          group.append(new Option((size[2] || '预检')+' · '+text,key));
          if(sizes!==checks)continue;
          const b=document.createElement('button');
          b.type='button';b.className='preset';b.dataset.size=key;
          b.textContent=text;b.title='比赛预检 · '+text+' CSS px';
          b.onclick=()=>chooseMode(size);
          shortcuts.append(b);
        }
        select.append(group);
      }
    }

    function chooseMode(next) {
      if(!next)return;
      mode=next;narrowShot=false;
      const [w,h]=dimensions(mode), key=sizeKey(mode);
      frame.style.width=w+'px'; frame.style.height=h+'px';
      $('sizeSelect').value=key;
      for(const b of $('modes').children)b.setAttribute('aria-pressed',String(b.dataset.size===key));
      layout();
    }

    function showShot(g) {
      const image=$('shot');
      shotReady=false;narrowShot=false;
      image.onload=image.onerror=null;
      image.removeAttribute('src');
      if (!navigator.onLine) return;
      // The local launcher attaches this field only to verified, current releases.
      const source=g.previewShot;
      if (typeof source!=='string' || !/^\.\/games\/[a-z0-9_-]+\/(?:release-[0-9a-f]{16}\/)?(?:bjh_meta\/)?first_screen_portrait\.png$/.test(source) ||
          !source.startsWith('./games/'+g.id+'/')) return;
      const rel=wide?source.replace('first_screen_portrait.png','first_screen_landscape.png'):source;
      image.onload=()=>{
        if(current!==g || image.getAttribute('src')!==rel) return;
        shotReady=image.naturalWidth===(wide?1792:828) && image.naturalHeight===(wide?828:1792);
        layout();
      };
      image.onerror=()=>{if (current===g){shotReady=false;layout();}};
      image.src=rel;
    }

    function renderMenu() {
      const list=$('list'), select=$('switchGame');
      list.replaceChildren();select.replaceChildren();
      games.forEach((g,i)=>{
        const b=document.createElement('button');
        b.className='game'; b.title=g.name;
        if(navigator.onLine) {
          const img=document.createElement('img');
          img.src=g.icon || g.cover || g.poster;img.alt='';img.draggable=false;
          b.append(img);
        }
        b.append(document.createTextNode(g.name));
        b.onclick=()=>switchTo(g);
        list.append(b);
        select.add(new Option(g.name,String(i)));
      });
      $('count').textContent=String(games.length);
    }

    // The gallery and the player share one dialog, independent of the selected game.
    const phoneHome=document.getElementById('btn-phone');
    const dialog=document.getElementById('phoneDialog');
    const localPhone=location.hostname==='127.0.0.1' && phoneHome && dialog;
    const image=document.getElementById('phoneQr'), message=document.getElementById('phoneMessage');
    const network=document.getElementById('phoneAddress'), refresh=document.getElementById('phoneRefresh');
    const expiry=document.getElementById('phoneExpiry');
    let phoneRequest,phoneTimer;
    function clearPhone(){
      phoneRequest?.abort();
      clearInterval(phoneTimer);
      image.hidden=true;
      image.removeAttribute('src');
      expiry.textContent='';
    }
    function closePhone(){
      if(!dialog?.open)return;
      clearPhone();
      dialog.close();
    }
    async function showPhone(rotate=false){
      clearPhone();
      if(!dialog.open){
        galleryPack.modalOpened();
        dialog.showModal();
      }
      message.textContent='正在生成二维码…';
      refresh.hidden=true;
      const controller=phoneRequest=new AbortController();
      try{
        const response=await fetch('/__phone__',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({address:network.value||undefined,refresh:rotate}),signal:controller.signal
        });
        const data=await response.json().catch(()=>null);
        if(controller.signal.aborted)return;
        if(!response.ok || !data?.qr || !(data.expiresIn>0)){
          network.replaceChildren();
          network.parentElement.hidden=true;
          message.textContent=data?.error || '无法生成二维码，请重启本地展厅后再试。';
          refresh.textContent='重试';
          return;
        }
        network.replaceChildren(...data.addresses.map(ip=>new Option(ip,ip)));
        network.value=new URL(data.url).hostname;
        network.parentElement.hidden=network.options.length<2;
        image.src=data.qr;
        image.hidden=false;
        message.textContent='';
        refresh.textContent='刷新二维码';
        const expires=Date.now()+data.expiresIn*1000;
        function tick(){
          const left=Math.ceil((expires-Date.now())/1000);
          if(left<=0){
            clearPhone();
            message.textContent='二维码已过期，请刷新后重新扫码。';
            return;
          }
          expiry.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' 后失效';
        }
        phoneTimer=setInterval(tick,1000);
        tick();
      }catch(_){
        if(controller.signal.aborted)return;
        message.textContent='无法连接本地展厅，请确认电脑已联网且展厅正在运行。';
        refresh.textContent='重试';
      }finally{
        if(controller===phoneRequest)refresh.hidden=false;
      }
    }

    if(localPhone){
      phoneHome.hidden=false;
      phoneHome.onclick=()=>showPhone();
      phoneHome.onkeydown=e=>e.stopPropagation();
      dialog.onkeydown=e=>e.stopPropagation();
      refresh.onclick=()=>showPhone(true);
      network.onchange=()=>showPhone();
      document.getElementById('phoneClose').onclick=dialog.oncancel=closePhone;
      dialog.onclick=e=>{if(e.target===dialog)closePhone();};
    }

    function setup() {
      if(host)return;
      host=document.createElement('section');
      host.id='portrait-player';host.inert=true;
      host.setAttribute('aria-label','竖屏试玩台');
      shadow=host.attachShadow({mode:'open'});
      shadow.innerHTML=/* PLAYER_TEMPLATE */ "";
      document.body.appendChild(host);
      canvas=$('canvas');
      $('home').onclick=$('homeSmall').onclick=back;
      $('switchGame').onchange=e=>switchTo(games[Number(e.target.value)]);
      $('sizeSelect').onchange=e=>chooseMode(byKey.get(e.target.value));
      $('rotate').onclick=()=>{
        setOrientation(!wide);
        document.title=current.name+' · '+host.getAttribute('aria-label');
        showShot(current);
        chooseMode(mode);
      };
      $('safe').onclick=()=>{
        const toggle=$('safe');
        toggle.setAttribute('aria-pressed',String(toggle.getAttribute('aria-pressed')!=='true'));
        layout();
      };
      $('estimate').onchange=layout;
      $('compare').onclick=()=>{
        if(singlePanel())narrowShot=!narrowShot;
        else compare[orientation()]=!compare[orientation()];
        layout();
      };
      $('restart').onclick=()=>switchTo(current,true);
      $('focus').onclick=()=>setFocus(!focused);
      if(localPhone){
        $('phone').hidden=false;
        $('phone').onclick=()=>showPhone();
      }
      window.addEventListener('resize',layout);
      if (window.ResizeObserver) new ResizeObserver(layout).observe(canvas);
    }

    function setFocus(on) {
      focused=on;host.classList.toggle('focus',on);narrowShot=false;
      const el=$('focus'),name=on?'退出专注':'专注试玩';
      el.setAttribute('aria-pressed',String(on));el.setAttribute('aria-label',name);
      el.title=name;el.querySelector('span').textContent=name;
      el.querySelector('path').setAttribute('d',on?'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5':'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5');
      layout();
    }

    // The preloader and the visible player share a slot. Moving an iframe would reload the game.
    function attach(child) {
      setup();
      child.slot='screen';child.referrerPolicy='no-referrer';
      const [w,h]=dimensions(mode);
      child.style.width=w+'px';child.style.height=h+'px';
      child.addEventListener('load',()=>{
        try {
          child.contentWindow.addEventListener('keydown',e=>{
            if (frame===child && e.key==='Escape' && !e.defaultPrevented) escapePlayer();
          });
        } catch (_) {}
      });
      host.appendChild(child);
    }

    function startFrame(g,prepared) {
      if(current!==g){
        mode=common[0];
        setOrientation(['zhufengqi','cheese-chase'].includes(g.id) && g.entry==='./games/'+g.id+'/index.html');
      }
      current=g;
      frame=prepared || document.createElement('iframe');
      if(!prepared){
        frame.title=g.name;
        frame.src=g.entry || './games/'+g.id+'/index.html';
        attach(frame);
      }
      frame.removeAttribute('aria-hidden');frame.tabIndex=0;
      frame.style.visibility='visible';frame.style.pointerEvents='auto';
      document.title=g.name+' · '+host.getAttribute('aria-label');
      $('switchGame').value=String(games.indexOf(g));
      Array.from($('list').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(games[i]===g)));
      showShot(g);chooseMode(mode);
      frame.focus({preventScroll:true});
    }

    function open(g,prepared,fromLink) {
      if(screenHome.dataset.phoneLobby)return false;
      closePhone();
      setup();
      if(current)return true;
      closeModal();clearTimeout(scrollSyncTimer);
      if(!prepared)galleryPack.reset();
      pushed=Boolean(fromLink && history.state && history.state.hubPlay);
      if(!fromLink){
        try {history.pushState({hubPlay:g.id},'','#play='+encodeURIComponent(g.id));pushed=true;} catch(_){}
      }
      app.inert=true;app.style.visibility='hidden';
      host.inert=false;
      compare={portrait:true,landscape:false};setFocus(false);
      renderMenu();startFrame(g,prepared);
      return true;
    }
    function switchTo(g,restart) {
      if(!g || (!restart && g===current))return;
      closePhone();
      galleryPack.reset();frame.remove();
      if(!restart){
        recordRecentPlay(g.id);
        try {history.replaceState(pushed?{hubPlay:g.id}:null,'','#play='+encodeURIComponent(g.id));}catch(_){}
      }
      startFrame(g,null);
    }
    function leave() {
      if(!current)return;
      closePhone();
      galleryPack.reset();frame.remove();frame=current=null;
      host.inert=true;mode=common[0];wide=false;
      $('shot').removeAttribute('src');
      document.title=homeTitle;app.inert=false;app.style.visibility='';
      games=sortGamesByRecent(games);renderRail();renderAllSoftwareGrid();selectTile(0,false,true);
      btnFootLaunch.focus({preventScroll:true});
    }
    function escapePlayer() {
      if(dialog?.open)closePhone();
      else if(focused)setFocus(false);
      else back();
    }
    function back() {
      if(!current)return;
      if(pushed && history.state && history.state.hubPlay){history.back();return;}
      try {history.replaceState(null,'',location.pathname+location.search);}catch(_){}
      leave();
    }
    function route() {
      const g=games.find(game=>location.hash==='#play='+encodeURIComponent(game.id));
      if(!g || screenHome.classList.contains('is-hidden')){leave();return;}
      if(current===g)return;
      if(current)leave();
      recordRecentPlay(g.id);lsSet(LAST_IDX_KEY,'0');open(g,null,true);
    }
    window.addEventListener('popstate',route);
    window.addEventListener('hashchange',route);
    window.addEventListener('keydown',e=>{
      if(current && e.key==='Escape' && !e.defaultPrevented){e.preventDefault();escapePlayer();}
    });
    return {open,active,attach,route};
  })();
