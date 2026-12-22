  // Preload only an opted-in, authenticated Windbell release. Never navigate other games through this path.
  var galleryPack = (function () {
    var frame, tile, status, timer, watchdog, pack, wantsLaunch=false, playing=false, state='', percent=0;
    var gameIcon;
    function accepts(g) {
      return !screenHome.dataset.phoneLobby && g && g.id==='windbell-riders' && g.entry==='./games/windbell-riders/index.html';
    }
    function update() {
      if (!tile || !status || !pack || playing) return;
      var done=state==='ready', failed=state==='error';
      var label=done?'已就绪':failed?'准备失败，点此重试':wantsLaunch?'准备好后自动启动':'正在准备游戏';
      status.firstChild.textContent=label+(done || failed?'':'  '+percent+'%');
      status.firstChild.style.color=done?'#89fff0':failed?'#ffd09d':'#fff';
      status.lastChild.style.display=done || failed?'none':'block';
      status.lastChild.firstChild.style.width=percent+'%';
      status.setAttribute('aria-label',status.firstChild.textContent);
      status.style.padding=done?'6px 10px':'8px 12px';
      tile.querySelector('.sw-tile-play-chip').style.display=done?'':'none';
      btnFootLaunchLabel.textContent=failed?'重试下载':wantsLaunch?'取消启动':'启动游戏';
      if(activeModal===modalDetail) {
        btnDetailLaunch.lastElementChild.textContent=done?'启动游戏':failed?'重试下载':'准备中 '+percent+'% · 启动';
      }
    }
    function reset() {
      clearTimeout(timer);clearTimeout(watchdog);
      if(frame)frame.remove();
      if(gameIcon){gameIcon.remove();gameIcon=null;}
      if(status)status.remove();
      if(tile)tile.querySelector('.sw-tile-play-chip').style.display='';
      if(btnDetailLaunch)btnDetailLaunch.lastElementChild.textContent='启动游戏';
      if(pack)btnFootLaunchLabel.textContent='启动游戏';
      frame=tile=status=pack=null;wantsLaunch=playing=false;state='';percent=0;
    }
    function fail() {
      clearTimeout(watchdog);
      if(frame)frame.remove();
      frame=null;state='error';wantsLaunch=false;update();
    }
    function arm() { clearTimeout(watchdog);watchdog=setTimeout(fail,65000); }
    function start() {
      clearTimeout(timer);
      if(!pack || frame)return;
      state='loading';percent=0;update();arm();
      frame=document.createElement('iframe');
      frame.title=pack.name;frame.setAttribute('aria-hidden','true');frame.tabIndex=-1;
      frame.style.cssText='border:0;background:#152c30;visibility:hidden;pointer-events:none';
      frame.src=pack.entry+'?prepare=1';
      frame.addEventListener('error',function(){if(this===frame && !playing)fail();});
      frame.addEventListener('load',function(){
        if(this!==frame || playing)return;
        try {
          if(!frame.contentDocument || !frame.contentDocument.getElementById('pack-screen'))fail();
        } catch(e) { fail(); }
      });
      portraitPlayer.attach(frame);
    }
    function select(g,node) {
      if(playing || portraitPlayer.active())return;
      if(pack && pack===g && tile===node){update();return;}
      reset();
      if(!accepts(g) || !node)return;
      tile=node;pack=g;state='loading';
      status=document.createElement('span');
      status.setAttribute('role','status');
      status.className='pack-status';
      status.style.cssText='position:absolute;bottom:9px;left:9px;max-width:calc(100% - 18px);background:rgba(12,27,34,.93);color:white;border-radius:9px;font:700 12px/1.6 system-ui;box-shadow:0 2px 9px #0003;text-align:left;pointer-events:none';
      status.innerHTML='<span></span><span style="display:block;width:min(182px,48vw);height:4px;background:#486268;border-radius:5px;overflow:hidden;margin-top:5px"><span style="display:block;height:100%;background:#45f5ec"></span></span>';
      tile.querySelector('.sw-tile-inner').appendChild(status);
      update();
      // Ignore covers which only pass through focus during a swipe.
      timer=setTimeout(start,350);
    }
    function request(g) {
      if(!accepts(g))return false;
      if(playing)return true;
      if(pack!==g)select(g,swRail.querySelector('.sw-tile[data-slot="'+games.indexOf(g)+'"]'));
      if(!pack)return false;
      closeModal();
      if(state==='ready')return false;
      wantsLaunch=!wantsLaunch;
      if(wantsLaunch)start();
      update();return true;
    }
    function modalOpened() {
      if(wantsLaunch) { wantsLaunch=false;update(); }
    }
    function show(g) {
      if(g!==pack || !frame || state!=='ready')return false;
      wantsLaunch=false;playing=true;clearTimeout(scrollSyncTimer);
      // Provide the packaged icon before changing the address. Otherwise Chromium probes /favicon.ico.
      var icon=frame.contentDocument.querySelector('link[rel="icon"]');
      if(icon && icon.href.indexOf('data:image/png;base64,')===0) {
        gameIcon=document.createElement('link');gameIcon.rel='icon';gameIcon.href=icon.href;
        document.head.appendChild(gameIcon);
      }
      return portraitPlayer.open(g,frame);
    }
    window.addEventListener('message',function(e){
      if(!frame || playing || e.origin!==location.origin || e.source!==frame.contentWindow ||
        !e.data || e.data.type!=='windbell:prepare')return;
      if(e.data.state==='error'){fail();return;}
      if(e.data.state!=='ready' && e.data.state!=='loading')return;
      state=e.data.state;percent=Math.max(0,Math.min(100,Number(e.data.percent)||0));
      if(state==='ready')clearTimeout(watchdog);else arm();
      update();
      if(wantsLaunch && state==='ready' && !activeModal && !document.hidden)launchGame(games.indexOf(pack));
    });
    document.addEventListener('visibilitychange',function(){
      if(!document.hidden && wantsLaunch && state==='ready' && !activeModal)launchGame(games.indexOf(pack));
    });
    function lock() {
      reset();
      try { if(window.caches)caches.delete('gallery-windbell-riders-assets-v1').catch(function(){}); } catch(e) {}
    }
    return {select:select,request:request,show:show,lock:lock,update:update,reset:reset,modalOpened:modalOpened,
      busy:function(){return wantsLaunch || playing || portraitPlayer.active();},
      playing:function(){return playing || portraitPlayer.active();}};
  })();
