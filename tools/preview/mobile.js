  // Public gallery. Only the outer frame scales, so games always lay out at 360 x 640.
  var portraitPlayer = (function () {
    const phone = window.matchMedia('(max-width: 600px), (pointer: coarse) and (max-height: 600px)');
    const key = 'switch_hub_mobile_ratio_v1';
    const root = document.getElementById('app');
    const title = document.title;
    let standard = lsGet(key) !== 'native';
    let host, viewport, back, frame, current, fixed;
    const active = () => Boolean(current);

    const option = document.createElement('button');
    option.type = 'button';
    option.id = 'btn-sys-ratio';
    option.className = 'sys-setting-row';
    option.innerHTML = '<span>游戏画面</span><strong></strong>';
    document.querySelector('.sys-setting-list').appendChild(option);
    function showOption() {
      option.style.display = phone.matches ? '' : 'none';
      option.lastElementChild.textContent = standard ? '标准 9:16' : '跟随屏幕';
      option.setAttribute('aria-pressed', String(standard));
    }
    option.onclick = function () {
      standard = !standard;
      lsSet(key, standard ? '9:16' : 'native');
      showOption();
      SFX.tick();
    };
    showOption();

    function layout() {
      if (!frame || !fixed) return;
      const {width, height} = viewport.getBoundingClientRect();
      if (!width || !height) return;
      const scale = Math.min(width / 360, height / 640);
      const spare = Math.max(0, height - scale * 640);
      // Use spare space only. Never cover the game or reduce the largest fitting scale.
      back.hidden = spare < 44;
      const y = back.hidden ? spare / 2 : Math.min(spare / 2, Math.max(0, spare - 52));
      frame.style.transform = 'translate(' + ((width - 360 * scale) / 2) + 'px,' + y + 'px) scale(' + scale + ')';
      back.style.bottom = Math.max(0, (spare - y - 44) / 2) + 'px';
    }
    function setup() {
      if (host) return;
      host = document.createElement('section');
      host.id = 'mobile-player';
      host.setAttribute('aria-label', '游戏画面');
      host.style.cssText = 'position:fixed;inset:0;height:100dvh;overflow:hidden;z-index:100;background:var(--sw-bg);visibility:hidden';
      host.inert = true;
      viewport = document.createElement('div');
      viewport.style.cssText = 'position:absolute;overflow:hidden;inset:0';
      back = document.createElement('button');
      back.type = 'button';
      back.hidden = true;
      back.style.cssText = 'position:absolute;left:50%;transform:translateX(-50%);height:44px;padding:0 16px;color:var(--sw-ink-sub);font-size:14px;font-weight:600;white-space:nowrap';
      back.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" style="vertical-align:-3px;margin-right:5px"><path d="M14 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5"/></svg>返回展厅';
      back.onclick = exit;
      viewport.appendChild(back);
      host.appendChild(viewport);
      document.body.appendChild(host);
      if (window.ResizeObserver) new ResizeObserver(layout).observe(viewport);
    }
    // Attach preloaded games once. Reparenting their iframe would reload the game.
    function attach(child) {
      setup();
      Object.assign(child.style, {position:'absolute',top:'0',left:'0',border:'0',transformOrigin:'0 0',
        width:'100%',height:'100%'});
      child.referrerPolicy = 'no-referrer';
      viewport.appendChild(child);
    }
    function open(g, prepared, fromLink) {
      if (current) return true;
      const fit = phone.matches && standard;
      // Keep the original top-level navigation on desktop and in native mode.
      if (!fit && !prepared && !fromLink) return false;
      closeModal();
      clearTimeout(scrollSyncTimer);
      if (!prepared) galleryPack.reset();
      if (!fromLink) {
        try { history.pushState({hubPlay:g.id}, '', '#play=' + encodeURIComponent(g.id)); }
        catch (_) {
          if (!prepared) return false;
        }
      }
      current = g;
      fixed = fit;
      frame = prepared || document.createElement('iframe');
      if (!prepared) {
        frame.title = g.name;
        frame.src = g.entry || './games/' + g.id + '/index.html';
        attach(frame);
      }
      root.inert = true;
      root.style.visibility = 'hidden';
      host.inert = false;
      host.style.visibility = 'visible';
      viewport.style.inset = fixed ? 'var(--safe-top) env(safe-area-inset-right,0px) var(--safe-bottom) env(safe-area-inset-left,0px)' : '0';
      back.hidden = true;
      if (fixed) {
        frame.style.width = '360px';
        frame.style.height = '640px';
        layout();
      }
      frame.removeAttribute('aria-hidden');
      frame.tabIndex = 0;
      frame.style.visibility = 'visible';
      frame.style.pointerEvents = 'auto';
      document.title = g.name;
      frame.focus({preventScroll:true});
      return true;
    }
    function leave() {
      if (!current) return;
      galleryPack.reset();
      frame.remove();
      current = frame = null;
      host.inert = true;
      host.style.visibility = 'hidden';
      root.inert = false;
      root.style.visibility = '';
      document.title = title;
      games = sortGamesByRecent(games);
      renderRail();
      renderAllSoftwareGrid();
      selectTile(0, false, true);
      btnFootLaunch.focus({preventScroll:true});
    }
    function exit() {
      if (history.state && history.state.hubPlay) { history.back(); return; }
      try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
      leave();
    }
    function route() {
      if (screenHome.classList.contains('is-hidden')) return;
      const g = games.find(game => location.hash === '#play=' + encodeURIComponent(game.id));
      if (!g) { leave(); return; }
      if (current === g) return;
      leave();
      recordRecentPlay(g.id);
      lsSet(LAST_IDX_KEY, '0');
      open(g, null, true);
    }
    window.addEventListener('resize', function () { showOption(); layout(); });
    window.addEventListener('hashchange', route);
    window.addEventListener('popstate', route);
    return {open, active, attach, route};
  })();
