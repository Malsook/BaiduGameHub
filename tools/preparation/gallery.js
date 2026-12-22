(function () {
  'use strict';

  var TOKEN_LS_KEY = 'switch_hub_auth_token_v1';
  var THEME_LS_KEY = 'switch_hub_theme_v1';
  var SFX_LS_KEY = 'switch_hub_sfx_v1';
  var LAST_IDX_KEY = 'switch_hub_selected_idx_v1';
  var RECENT_LS_KEY = 'switch_hub_recent_played_v1';
  var COOKIE_NAME = 'hub_auth';
  var MIN_TOTAL_SLOTS = 6; // Switch rail always displays at least 6 slots (real games + recessed empty slots)

  /* ==================== PURE-JS SHA-256 (works on both HTTP & HTTPS) ==================== */
  function sha256Hex(ascii) {
    var utf8 = unescape(encodeURIComponent(ascii));
    var words = [];
    var bitLen = utf8.length * 8;
    for (var i = 0; i < utf8.length; i++) {
      words[i >> 2] |= (utf8.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8);
    }
    words[bitLen >> 5] |= 0x80 << (24 - (bitLen % 32));
    words[(((bitLen + 64) >> 9) << 4) + 15] = bitLen;

    var K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    var H = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    var W = new Array(64);

    function rrot(v, n) {
      return (v >>> n) | (v << (32 - n));
    }

    for (var j = 0; j < words.length; j += 16) {
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (var t = 0; t < 64; t++) {
        if (t < 16) {
          W[t] = words[j + t] | 0;
        } else {
          var s0 = rrot(W[t - 15], 7) ^ rrot(W[t - 15], 18) ^ (W[t - 15] >>> 3);
          var s1 = rrot(W[t - 2], 17) ^ rrot(W[t - 2], 19) ^ (W[t - 2] >>> 10);
          W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
        }
        var S1 = rrot(e, 6) ^ rrot(e, 11) ^ rrot(e, 25);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (h + S1 + ch + K[t] + W[t]) | 0;
        var S0 = rrot(a, 2) ^ rrot(a, 13) ^ rrot(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }

    var out = '';
    for (var m = 0; m < 8; m++) {
      out += ('00000000' + (H[m] >>> 0).toString(16)).slice(-8);
    }
    return out;
  }

  /* ==================== SWITCH PROCEDURAL WEB AUDIO SFX ==================== */
  var audioCtx = null;
  var sfxEnabled = true;

  function ensureAudio() {
    if (!sfxEnabled) return null;
    if (!audioCtx) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      try { audioCtx = new Ctx(); } catch (e) { return null; }
    }
    if (audioCtx.state === 'suspended') {
      try { audioCtx.resume(); } catch (e) {}
    }
    return audioCtx;
  }

  function playTone(freq, endFreq, dur, type, vol, delay) {
    var ctx = ensureAudio();
    if (!ctx) return;
    var now = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol || 0.1, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  // Iconic Switch UI sounds!
  var SFX = {
    tick: function () {
      // Crisp Nintendo Switch wooden-plastic tile "tock!"
      playTone(540, 320, 0.048, 'triangle', 0.12, 0);
      playTone(980, 620, 0.028, 'sine', 0.06, 0.005);
    },
    edge: function () {
      // Soft bump when hitting left/right end of rail
      playTone(260, 190, 0.055, 'sine', 0.09, 0);
    },
    launch: function () {
      // Joy-Con crisp "snap-chime!" on launching game
      playTone(587.33, 880, 0.07, 'triangle', 0.12, 0);
      playTone(1174.66, 1318.5, 0.16, 'sine', 0.11, 0.055);
    },
    unlock: function () {
      // Switch wake-up harmonic double-click
      playTone(523.25, 659.25, 0.07, 'triangle', 0.11, 0);
      playTone(783.99, 1046.5, 0.18, 'sine', 0.12, 0.07);
    },
    error: function () {
      // Crisp low error double-bonk
      playTone(210, 140, 0.08, 'square', 0.06, 0);
      playTone(170, 120, 0.1, 'square', 0.06, 0.09);
    },
    ui: function () {
      playTone(740, 560, 0.045, 'sine', 0.08, 0);
    },
  };

  /* ==================== SAFE STORAGE & COOKIE HELPERS ==================== */
  function lsGet(k) {
    try { return window.localStorage.getItem(k); } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { window.localStorage.setItem(k, v); } catch (e) {}
  }
  function lsDel(k) {
    try { window.localStorage.removeItem(k); } catch (e) {}
  }

  function getCookie(name) {
    var m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  }

  function setAuthCookie(token) {
    var maxAge = 365 * 24 * 60 * 60; // 1 year persistent auto-login
    document.cookie = COOKIE_NAME + '=' + encodeURIComponent(token) + '; Path=/; Max-Age=' + maxAge + '; SameSite=Lax';
  }

  function clearAuthCookie() {
    document.cookie = COOKIE_NAME + '=; Path=/; Max-Age=0; SameSite=Lax';
  }

  /* ==================== DOM REFS ==================== */
  var screenBoot = document.getElementById('screen-boot');
  var screenLock = document.getElementById('screen-lock');
  var screenHome = document.getElementById('screen-home');

  var lockForm = document.getElementById('lock-form');
  var keyInput = document.getElementById('key-input');
  var keyWrap = document.getElementById('key-field-wrap');
  var btnToggleEye = document.getElementById('btn-toggle-eye');
  var lockError = document.getElementById('lock-error');
  var btnUnlock = document.getElementById('btn-unlock');
  var btnUnlockLabel = document.getElementById('btn-unlock-label');

  var swClock = document.getElementById('sw-clock');
  var swActiveTitle = document.getElementById('sw-active-title');
  var swActiveMeta = document.getElementById('sw-active-meta');
  var swRail = document.getElementById('sw-rail');
  var btnRailPrev = document.getElementById('btn-rail-prev');
  var btnRailNext = document.getElementById('btn-rail-next');
  var btnFootLaunch = document.getElementById('btn-foot-launch');
  var btnFootLaunchLabel = document.getElementById('btn-foot-launch-label');

  var sysThemeVal = document.getElementById('sys-theme-val');
  var sysSfxVal = document.getElementById('sys-sfx-val');

  var modalDetail = document.getElementById('modal-detail');
  var detailPoster = document.getElementById('detail-poster');
  var detailTitle = document.getElementById('detail-title');
  var detailVer = document.getElementById('detail-ver');
  var detailDesc = document.getElementById('detail-desc');
  var detailTags = document.getElementById('detail-tags');
  var detailMeta = document.getElementById('detail-meta');
  var btnDetailLaunch = document.getElementById('btn-detail-launch');

  var modalAll = document.getElementById('modal-all');
  var allGrid = document.getElementById('all-grid');
  var modalLockConfirm = document.getElementById('modal-lock-confirm');
  var launchCurtain = document.getElementById('launch-curtain');

  /* ==================== STATE ==================== */
  var games = [];
  var totalSlots = MIN_TOTAL_SLOTS;
  var selectedIdx = 0;
  var lastFocusChangeMs = 0;
  var activeModal = null;
  var scrollSyncTimer = null;

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ==================== THEME & SFX & CLOCK ==================== */
  function applyTheme(theme) {
    var t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    lsSet(THEME_LS_KEY, t);
    if (sysThemeVal) sysThemeVal.textContent = t === 'dark' ? '基本黑' : '基本白';
  }

  function applySfx(enabled) {
    sfxEnabled = Boolean(enabled);
    lsSet(SFX_LS_KEY, sfxEnabled ? '1' : '0');
    if (sysSfxVal) sysSfxVal.textContent = sfxEnabled ? '已开启' : '已静音';
  }

  function updateClock() {
    var d = new Date();
    var hh = ('0' + d.getHours()).slice(-2);
    var mm = ('0' + d.getMinutes()).slice(-2);
    swClock.textContent = hh + ':' + mm;
  }

  /* ==================== AUTH GATE ==================== */
  function showScreen(name) {
    screenBoot.classList.toggle('is-hidden', name !== 'boot');
    screenLock.classList.toggle('is-hidden', name !== 'lock');
    screenHome.classList.toggle('is-hidden', name !== 'home');
    if (name === 'lock') {
      window.setTimeout(function () {
        keyInput.focus();
      }, 60);
    }
  }

  function fetchGamesWithCurrentAuth() {
    return fetch('./games.json?t=' + Date.now(), {
      cache: 'no-store',
      credentials: 'same-origin',
    }).then(function (res) {
      if (res.status === 401 || res.status === 403) {
        return { ok: false, status: res.status };
      }
      if (!res.ok) {
        return { ok: false, status: res.status };
      }
      return res.json().then(function (data) {
        return { ok: true, data: data };
      });
    });
  }

  function bootstrapAuth() {
    // Self-heal cookie from localStorage for persistent auto-login across mobile sessions
    var cookieTok = getCookie(COOKIE_NAME);
    var savedTok = lsGet(TOKEN_LS_KEY);
    if (!cookieTok && savedTok) {
      setAuthCookie(savedTok);
    }

    fetchGamesWithCurrentAuth()
      .then(function (result) {
        if (result.ok) {
          // Ensure token stays persisted in both cookie & localStorage
          var activeTok = getCookie(COOKIE_NAME) || savedTok;
          if (activeTok) {
            setAuthCookie(activeTok);
            lsSet(TOKEN_LS_KEY, activeTok);
          }
          enterSwitchHome(result.data);
        } else {
          clearAuthCookie();
          lsDel(TOKEN_LS_KEY);
          showScreen('lock');
        }
      })
      .catch(function () {
        showScreen('lock');
      });
  }

  lockForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var raw = (keyInput.value || '').trim();
    if (!raw) {
      triggerLockError('请输入访问密钥');
      return;
    }

    btnUnlock.disabled = true;
    btnUnlockLabel.textContent = '验证中...';
    lockError.textContent = '';

    var token = sha256Hex(raw);
    setAuthCookie(token);

    fetchGamesWithCurrentAuth()
      .then(function (result) {
        btnUnlock.disabled = false;
        btnUnlockLabel.textContent = '解锁进入展厅';
        if (result.ok) {
          lsSet(TOKEN_LS_KEY, token);
          keyInput.value = '';
          SFX.unlock();
          enterSwitchHome(result.data);
        } else {
          clearAuthCookie();
          lsDel(TOKEN_LS_KEY);
          triggerLockError('密钥无效，请核对后重新输入');
        }
      })
      .catch(function () {
        btnUnlock.disabled = false;
        btnUnlockLabel.textContent = '解锁进入展厅';
        triggerLockError('网络连接异常，请稍后重试');
      });
  });

  function triggerLockError(msg) {
    lockError.textContent = msg;
    SFX.error();
    keyWrap.classList.remove('is-shake');
    void keyWrap.offsetWidth;
    keyWrap.classList.add('is-shake');
    keyInput.select();
  }

  btnToggleEye.addEventListener('click', function () {
    keyInput.type = keyInput.type === 'password' ? 'text' : 'password';
    SFX.ui();
  });

  function logoutAndLock() {
    if (screenHome.dataset.phoneLobby) {
      fetch('/__logout__', { method: 'POST' }).then(function (res) {
        if (!res.ok) throw Error();
        closeModal();
        lockForm.classList.add('is-hidden');
        document.querySelector('.lock-sub').textContent = '已退出游戏大厅';
        document.querySelector('.lock-footnote').textContent = '请重新扫描电脑上的二维码进入大厅。';
        showScreen('lock');
      }).catch(function () {
        document.querySelector('#modal-lock-confirm .confirm-text').textContent = '退出失败，请检查网络后重试。';
      });
      return;
    }
    closeModal();
    clearAuthCookie();
    lsDel(TOKEN_LS_KEY);
    SFX.ui();
    lockError.textContent = '';
    keyInput.value = '';
    showScreen('lock');
  }

  function loadRecentMap() {
    try {
      var raw = lsGet(RECENT_LS_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function recordRecentPlay(gameId) {
    if (!gameId) return;
    var map = loadRecentMap();
    map[gameId] = Date.now();
    try {
      lsSet(RECENT_LS_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function sortGamesByRecent(list) {
    var recent = loadRecentMap();
    return list
      .map(function (g, origIdx) {
        return { g: g, origIdx: origIdx, ts: Number(recent[g.id]) || 0 };
      })
      .sort(function (a, b) {
        if (b.ts !== a.ts) return b.ts - a.ts;
        return a.origIdx - b.origIdx;
      })
      .map(function (item) {
        return item.g;
      });
  }

  /* ==================== SWITCH HOME RAIL ==================== */
  function enterSwitchHome(manifest) {
    // LAN guests use normal browser navigation and the phone's actual viewport.
    if (manifest && manifest.phoneLobby) {
      screenHome.dataset.phoneLobby = 'true';
      document.querySelector('.sw-profile-name').textContent = '手机试玩';
      document.querySelector('#modal-lock-confirm .confirm-text').textContent = '退出后需重新扫描电脑上的二维码进入大厅。';
      document.getElementById('btn-confirm-lock').textContent = '退出大厅';
    }
    var rawGames = Array.isArray(manifest && manifest.games) ? manifest.games : [];
    games = sortGamesByRecent(rawGames);
    totalSlots = Math.max(MIN_TOTAL_SLOTS, games.length + 2);
    renderRail();
    renderAllSoftwareGrid();
    showScreen('home');

    var savedIdx = Number(lsGet(LAST_IDX_KEY));
    var startIdx = !isNaN(savedIdx) && savedIdx >= 0 && savedIdx < games.length ? savedIdx : 0;
    selectTile(startIdx, false, true);
  }

  function renderRail() {
    var html = [];
    for (var i = 0; i < totalSlots; i++) {
      if (i < games.length) {
        var g = games[i];
        var imgSrc = escapeHtml(g.poster || g.cover || g.icon || './games/' + g.id + '/cover.png');
        var badge = escapeHtml(g.badge || '参赛 H5');
        html.push(
          '<button type="button" class="sw-tile" role="option" data-slot="' + i + '" aria-label="' + escapeHtml(g.name) + '">' +
            '<div class="sw-tile-inner">' +
              '<img class="sw-tile-art" src="' + imgSrc + '" alt="' + escapeHtml(g.name) + '" />' +
              '<span class="sw-tile-badge">' + badge + '</span>' +
              '<span class="sw-tile-play-chip"><span class="prompt-glyph prompt-a" style="width:18px;height:18px;font-size:10px">A</span> 启动</span>' +
            '</div>' +
          '</button>'
        );
      } else {
        html.push(
          '<button type="button" class="sw-tile sw-tile-empty" role="option" data-slot="' + i + '" aria-label="待上架槽位">' +
            '<div class="sw-tile-inner">' +
              '<span class="sw-empty-plus">+</span>' +
              '<span class="sw-empty-txt">待上架作品</span>' +
            '</div>' +
          '</button>'
        );
      }
    }
    swRail.innerHTML = html.join('');

    swRail.querySelectorAll('.sw-tile').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (wasRailDragged) {
          wasRailDragged = false;
          return;
        }
        var idx = Number(btn.getAttribute('data-slot') || '0');
        var justFocused = Date.now() - lastFocusChangeMs < 320;
        if (idx === selectedIdx && !justFocused && idx < games.length) {
          launchGame(idx);
        } else {
          selectTile(idx, true, false);
        }
      });
    });
  }

  function selectTile(idx, smooth, silent) {
    var clamped = Math.max(0, Math.min(totalSlots - 1, idx));
    var changed = clamped !== selectedIdx;
    if (changed) {
      lastFocusChangeMs = Date.now();
    }
    selectedIdx = clamped;

    if (clamped < games.length) {
      lsSet(LAST_IDX_KEY, String(clamped));
    }

    var tiles = swRail.querySelectorAll('.sw-tile');
    for (var i = 0; i < tiles.length; i++) {
      var active = i === selectedIdx;
      tiles[i].classList.toggle('is-selected', active);
      tiles[i].setAttribute('aria-selected', String(active));
    }

    var activeEl = tiles[selectedIdx];
    if (activeEl) {
      var targetLeft = activeEl.offsetLeft - (swRail.clientWidth - activeEl.clientWidth) * 0.5;
      swRail.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: smooth ? 'smooth' : 'auto',
      });
    }

    btnRailPrev.disabled = selectedIdx <= 0;
    btnRailNext.disabled = selectedIdx >= totalSlots - 1;

    if (selectedIdx < games.length) {
      var g = games[selectedIdx];
      swActiveTitle.textContent = g.name;
      var metaParts = [g.badge || '参赛 H5'];
      if (g.zipSize) metaParts.push(g.zipSize);
      if (g.tags && g.tags.length) metaParts.push(g.tags.slice(0, 2).join(' · '));
      swActiveMeta.textContent = metaParts.join(' · ');
      btnFootLaunch.disabled = false;
      btnFootLaunchLabel.textContent = '启动游戏';
    } else {
      swActiveTitle.textContent = '待上架参赛作品';
      swActiveMeta.textContent = '运行 publish-zip.ps1 -Push 即可秒速上架到此处';
      btnFootLaunch.disabled = true;
      btnFootLaunchLabel.textContent = '空槽位';
    }

    if (!silent) {
      if (changed) SFX.tick();
      else SFX.edge();
    }
  }

  function launchGame(idx) {
    var g = games[idx];
    if (!g) return;
    recordRecentPlay(g.id);
    // On return to Switch Home, the just-launched game is moved to slot 0 (frontmost)
    lsSet(LAST_IDX_KEY, '0');
    SFX.launch();

    var tile = swRail.querySelector('.sw-tile[data-slot="' + idx + '"]');
    if (tile) tile.classList.add('is-launching');
    launchCurtain.classList.remove('is-hidden');
    window.requestAnimationFrame(function () {
      launchCurtain.classList.add('is-visible');
    });

    var targetUrl = g.entry || './games/' + g.id + '/index.html';
    window.setTimeout(function () {
      window.location.href = targetUrl;
    }, 220);
  }

  function detectCenteredTile() {
    var tiles = swRail.querySelectorAll('.sw-tile');
    if (!tiles.length) return;
    var center = swRail.scrollLeft + swRail.clientWidth * 0.5;
    var best = 0;
    var bestDist = Infinity;
    for (var i = 0; i < tiles.length; i++) {
      var t = tiles[i];
      var mid = t.offsetLeft + t.clientWidth * 0.5;
      var d = Math.abs(mid - center);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    if (best !== selectedIdx) {
      selectTile(best, false, false);
    }
  }

  /* Mouse drag support on desktop rail */
  var wasRailDragged = false;
  (function bindRailDrag() {
    var isDown = false;
    var startX = 0;
    var startScroll = 0;
    swRail.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      isDown = true;
      wasRailDragged = false;
      startX = e.pageX;
      startScroll = swRail.scrollLeft;
      swRail.classList.add('is-dragging');
    });
    window.addEventListener('mousemove', function (e) {
      if (!isDown) return;
      var dx = e.pageX - startX;
      if (Math.abs(dx) > 6) wasRailDragged = true;
      swRail.scrollLeft = startScroll - dx;
    });
    window.addEventListener('mouseup', function () {
      if (!isDown) return;
      isDown = false;
      swRail.classList.remove('is-dragging');
      if (wasRailDragged) {
        detectCenteredTile();
        selectTile(selectedIdx, true, true);
      }
    });
  })();

  swRail.addEventListener(
    'scroll',
    function () {
      if (scrollSyncTimer) window.clearTimeout(scrollSyncTimer);
      scrollSyncTimer = window.setTimeout(detectCenteredTile, 75);
    },
    { passive: true }
  );

  /* ==================== MODALS ==================== */
  function openModal(el) {
    closeModal();
    activeModal = el;
    el.classList.remove('is-hidden');
    SFX.ui();
  }

  function closeModal() {
    if (!activeModal) return;
    activeModal.classList.add('is-hidden');
    activeModal = null;
  }

  function openDetailForActive() {
    var g = games[selectedIdx] || games[0];
    if (!g) return;
    detailPoster.src = g.cover || g.icon || '';
    detailTitle.textContent = g.name;
    detailVer.textContent = g.version || 'v1.0';
    detailDesc.textContent = g.description || '纯离线参赛 H5 作品，点击即刻全屏试玩。';
    detailTags.innerHTML = (g.tags || [])
      .map(function (t) {
        return '<span class="detail-tag">' + escapeHtml(t) + '</span>';
      })
      .join('');
    detailMeta.textContent =
      (g.zipSize ? '离线包大小：' + g.zipSize + '  ·  ' : '') +
      (g.updatedAt ? '最近更新：' + g.updatedAt : '');
    btnDetailLaunch.onclick = function () {
      var idx = games.indexOf(g);
      launchGame(idx >= 0 ? idx : 0);
    };
    openModal(modalDetail);
  }

  function renderAllSoftwareGrid() {
    allGrid.innerHTML = games
      .map(function (g, i) {
        var imgSrc = escapeHtml(g.icon || g.cover || '');
        return (
          '<button type="button" class="sw-all-cell" data-all-idx="' + i + '">' +
            '<img class="sw-all-thumb" src="' + imgSrc + '" alt="' + escapeHtml(g.name) + '" />' +
            '<span class="sw-all-name">' + escapeHtml(g.name) + '</span>' +
          '</button>'
        );
      })
      .join('');

    allGrid.querySelectorAll('.sw-all-cell').forEach(function (cell) {
      cell.addEventListener('click', function () {
        var i = Number(cell.getAttribute('data-all-idx') || '0');
        closeModal();
        selectTile(i, false, true);
        launchGame(i);
      });
    });
  }

  /* ==================== BUTTON & KEYBOARD WIRING ==================== */
  btnRailPrev.addEventListener('click', function () {
    selectTile(selectedIdx - 1, true, false);
  });
  btnRailNext.addEventListener('click', function () {
    selectTile(selectedIdx + 1, true, false);
  });

  document.getElementById('btn-foot-all').addEventListener('click', function () {
    openModal(modalAll);
  });
  document.getElementById('btn-foot-info').addEventListener('click', openDetailForActive);
  document.getElementById('btn-sys-theme').addEventListener('click', function () {
    var cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'dark' ? 'light' : 'dark');
    SFX.tick();
  });
  document.getElementById('btn-sys-sfx').addEventListener('click', function () {
    applySfx(!sfxEnabled);
    if (sfxEnabled) SFX.tick();
  });
  document.getElementById('btn-profile').addEventListener('click', function () {
    openModal(modalLockConfirm);
  });
  document.getElementById('btn-confirm-lock').addEventListener('click', logoutAndLock);

  btnFootLaunch.addEventListener('click', function () {
    if (selectedIdx < games.length) launchGame(selectedIdx);
  });

  [modalDetail, modalAll, modalLockConfirm].forEach(function (m) {
    m.addEventListener('click', function (e) {
      if (e.target === m) {
        SFX.ui();
        closeModal();
      }
    });
    m.querySelectorAll('[data-close-modal]').forEach(function (b) {
      b.addEventListener('click', function () {
        SFX.ui();
        closeModal();
      });
    });
  });

  window.addEventListener('keydown', function (e) {
    if (screenHome.classList.contains('is-hidden')) return;
    if (activeModal) {
      if (e.code === 'Escape') {
        e.preventDefault();
        SFX.ui();
        closeModal();
      }
      return;
    }
    if (e.code === 'ArrowLeft') {
      e.preventDefault();
      selectTile(selectedIdx - 1, true, false);
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      selectTile(selectedIdx + 1, true, false);
    } else if (e.code === 'Enter' || e.code === 'Space') {
      if (selectedIdx < games.length) {
        e.preventDefault();
        launchGame(selectedIdx);
      }
    } else if (e.code === 'KeyI') {
      e.preventDefault();
      openDetailForActive();
    }
  });

  /* ==================== INIT ==================== */
  // When returning via browser Back (bfcache restore), clear curtain & re-sort most-recently-played to front!
  window.addEventListener('pageshow', function (e) {
    launchCurtain.classList.remove('is-visible');
    launchCurtain.classList.add('is-hidden');
    if (e.persisted && games.length > 0 && !screenHome.classList.contains('is-hidden')) {
      games = sortGamesByRecent(games);
      renderRail();
      renderAllSoftwareGrid();
      selectTile(0, false, true);
    }
  });

  applyTheme(lsGet(THEME_LS_KEY) || 'dark');
  applySfx(lsGet(SFX_LS_KEY) !== '0');
  updateClock();
  window.setInterval(updateClock, 20000);
  bootstrapAuth();
})();
