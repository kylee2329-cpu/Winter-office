/* =============================================================
   Winter Studio — tablet frame UI (still picture + living canvas)
   ============================================================= */
(function () {
  'use strict';

  const stageEl = document.getElementById('stage');
  const img = document.getElementById('stageImg');
  const canvas = document.getElementById('scene');
  const startEl = document.getElementById('start');
  const hud = document.getElementById('hud');
  const clockEl = document.getElementById('clock');
  const timeEl = clockEl.querySelector('.t');
  const dateEl = clockEl.querySelector('.d');
  const btnPlay = document.getElementById('btnPlay');
  const btnMusic = document.getElementById('btnMusic');
  const btnClock = document.getElementById('btnClock');
  const btnFit = document.getElementById('btnFit');
  const btnFull = document.getElementById('btnFull');
  const volEl = document.getElementById('vol');
  const toastEl = document.getElementById('toast');

  let scene = null;
  let music = null;
  let musicWanted = false;
  let paused = false;          // the frame itself: animation + music held together
  let wakeLock = null;
  let hideTimer = null;
  let toastTimer = null;
  let started = false;
  let shownAt = 0;

  /* ---------------- preferences ---------------- */
  const store = {
    get(k, d) { try { const v = localStorage.getItem('ws.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('ws.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms || 2200);
  }

  /* ---------------- picture ---------------- */
  function readyStage() {
    stageEl.classList.add('ready');
  }
  if (img.complete && img.naturalWidth) readyStage();
  else img.addEventListener('load', readyStage, { once: true });
  img.addEventListener('error', () => { stageEl.classList.add('ready'); }, { once: true });

  /* ---------------- living scene ---------------- */
  function ensureScene() {
    if (scene) return scene;
    if (!window.SceneEngine) return null;
    scene = window.SceneEngine.create(canvas);
    return scene;
  }

  function playScene() {
    const s = ensureScene();
    if (s) s.play();
    btnPlay.classList.add('playing');
    btnPlay.setAttribute('aria-label', '장면·음악 일시정지');
  }

  function pauseScene() {
    if (scene) scene.pause();
    btnPlay.classList.remove('playing');
    btnPlay.setAttribute('aria-label', '장면·음악 재생');
  }

  /* ---------------- clock ---------------- */
  function paintClock() {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    timeEl.textContent = hh + ':' + mm;
    dateEl.textContent = d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })
      .replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
  }
  paintClock();
  setInterval(paintClock, 1000 * 10);
  // keep the minute hand honest even when timers are throttled
  setInterval(paintClock, 1000 * 20);

  /* ---------------- weather (Open-Meteo, no key, 광교) ---------------- */
  const wxIconEl = clockEl.querySelector('.wx');
  const wxTempEl = clockEl.querySelector('.temp');
  const wxCondEl = clockEl.querySelector('.cond');

  const WX_URL = 'https://api.open-meteo.com/v1/forecast?latitude=37.291&longitude=127.046' +
                 '&current=temperature_2m,weather_code&timezone=Asia%2FSeoul';

  const CLOUD = '<path d="M7.4 17.6h9.2a3.55 3.55 0 0 0 .35-7.08 5.05 5.05 0 0 0-9.6-1.35A3.62 3.62 0 0 0 7.4 17.6z"/>';
  const WX_KINDS = {
    clear: {
      label: '맑음',
      icon: '<circle cx="12" cy="12" r="4.05" fill="currentColor" stroke="none"/>' +
            '<g stroke="currentColor" stroke-width="1.5" stroke-linecap="round">' +
            '<path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5l1.5 1.5M17 17l1.5 1.5M18.5 5.5L17 7M7 17l-1.5 1.5"/></g>'
    },
    mostly: {
      label: '대체로 맑음',
      icon: '<circle cx="9.2" cy="9.2" r="3.3" fill="currentColor" stroke="none"/>' +
            '<g stroke="currentColor" stroke-width="1.45" stroke-linecap="round">' +
            '<path d="M9.2 2.6v1.6M2.6 9.2h1.6M4.5 4.5l1.15 1.15M13.9 4.5l-1.15 1.15M4.5 13.9l1.15-1.15"/></g>' +
            '<path d="M10.2 19.2h7.6a3.05 3.05 0 0 0 .3-6.08 4.35 4.35 0 0 0-8.27-1.16 3.1 3.1 0 0 0 .37 7.24z" fill="rgba(14,17,22,.55)" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>'
    },
    partly: {
      label: '구름 조금',
      icon: '<circle cx="8.8" cy="8.8" r="3.1" fill="currentColor" stroke="none"/>' +
            '<g stroke="currentColor" stroke-width="1.45" stroke-linecap="round"><path d="M8.8 2.5v1.5M2.5 8.8h1.5M4.3 4.3l1.1 1.1M13.3 4.3l-1.1 1.1"/></g>' +
            '<path d="M9.6 19.4h8a3.2 3.2 0 0 0 .32-6.38 4.6 4.6 0 0 0-8.72-1.22 3.28 3.28 0 0 0 .4 7.6z" fill="rgba(14,17,22,.55)" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>'
    },
    cloudy: { label: '흐림', icon: '<g stroke="currentColor" stroke-width="1.55" stroke-linejoin="round">' + CLOUD + '</g>' },
    fog: {
      label: '안개',
      icon: '<g stroke="currentColor" stroke-width="1.6" stroke-linecap="round">' +
            '<path d="M4 8.4h16M6.2 12.1h13.4M3.4 15.8h13.8M7.4 19.4h9.6"/></g>'
    },
    drizzle: {
      label: '이슬비',
      icon: '<g stroke="currentColor" stroke-width="1.55" stroke-linejoin="round">' + CLOUD + '</g>' +
            '<g stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M9.4 19.1v1.3M13.1 19.1v1.3M16.6 19.1v1.3"/></g>'
    },
    rain: {
      label: '비',
      icon: '<g stroke="currentColor" stroke-width="1.55" stroke-linejoin="round">' + CLOUD + '</g>' +
            '<g stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8.8 19l-.9 2.6M12.5 19l-.9 2.6M16.2 19l-.9 2.6"/></g>'
    },
    snow: {
      label: '눈',
      icon: '<g stroke="currentColor" stroke-width="1.55" stroke-linejoin="round">' + CLOUD + '</g>' +
            '<g stroke="currentColor" stroke-width="1.4" stroke-linecap="round">' +
            '<path d="M8.5 19.3v3M7.2 20.1l2.6 1.4M9.8 20.1l-2.6 1.4"/>' +
            '<path d="M15.6 19.3v3M14.3 20.1l2.6 1.4M16.9 20.1l-2.6 1.4"/></g>'
    },
    showers: {
      label: '소나기',
      icon: '<g stroke="currentColor" stroke-width="1.55" stroke-linejoin="round">' + CLOUD + '</g>' +
            '<g stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8.8 19l-.9 2.4M12.5 19l-.9 2.4M16.2 19l-.9 2.4"/></g>'
    },
    thunder: {
      label: '뇌우',
      icon: '<g stroke="currentColor" stroke-width="1.55" stroke-linejoin="round">' + CLOUD + '</g>' +
            '<path d="M12.6 17.6l-2.3 3.5h2.1l-.7 2.4 3.1-3.9h-2.1l.9-2z" fill="currentColor" stroke="none"/>'
    }
  };

  function wxKind(code) {
    if (code === 0) return 'clear';
    if (code === 1) return 'mostly';
    if (code === 2) return 'partly';
    if (code === 3) return 'cloudy';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 51 && code <= 57) return 'drizzle';
    if (code >= 61 && code <= 67) return 'rain';
    if (code >= 71 && code <= 77) return 'snow';
    if (code >= 80 && code <= 82) return 'showers';
    if (code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'thunder';
    return 'cloudy';
  }

  let wxAt = 0;
  let wxBusy = false;

  async function refreshWeather() {
    if (wxBusy) return;
    wxBusy = true;
    try {
      const res = await fetch(WX_URL, { cache: 'no-store' });
      if (!res.ok) throw new Error('http ' + res.status);
      const data = await res.json();
      const cur = data && data.current;
      if (!cur || typeof cur.temperature_2m !== 'number') throw new Error('no data');
      const kind = WX_KINDS[wxKind(Number(cur.weather_code))] || WX_KINDS.cloudy;
      wxTempEl.textContent = Math.round(cur.temperature_2m) + '°';
      wxCondEl.textContent = kind.label;
      wxIconEl.innerHTML = kind.icon;
      clockEl.classList.remove('no-wx');
      wxAt = Date.now();
    } catch (e) {
      // offline or blocked: keep the time and date, quietly drop the weather
      clockEl.classList.add('no-wx');
    } finally {
      wxBusy = false;
    }
  }

  refreshWeather();
  setInterval(refreshWeather, 15 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - wxAt > 15 * 60 * 1000) refreshWeather();
  });

  function setClock(on) {
    clockEl.classList.toggle('on', on);
    btnClock.classList.toggle('off', !on);
    btnClock.setAttribute('aria-label', on ? '시간·날씨 숨기기' : '시간·날씨 표시');
    store.set('clock', on);
  }

  /* ---------------- wake lock ---------------- */
  async function keepAwake() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    if (wakeLock && !wakeLock.released) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch (e) { /* battery saver can refuse; harmless */ }
  }

  /* ---------------- music ---------------- */
  function ensureMusic() {
    if (music) return music;
    if (!window.MusicEngine) return null;
    music = window.MusicEngine.create({
      volume: Number(volEl.value) / 100,
      onTrack: (t) => { if (musicWanted) toast('♪ ' + t.title + ' · ' + t.artist, 3200); }
    });
    return music;
  }

  async function startMusic() {
    const m = ensureMusic();
    if (!m) return;
    musicWanted = true;
    try { await m.start(); } catch (e) {
      musicWanted = false;
      toast('음악을 시작하지 못했어요 — 다시 한 번 눌러 주세요');
      return;
    }
    m.setVolume(Number(volEl.value) / 100);
    btnMusic.classList.remove('off');
    btnMusic.setAttribute('aria-label', '음악 끄기');
  }

  function stopMusic() {
    musicWanted = false;
    if (music) music.pause();
    btnMusic.classList.add('off');
    btnMusic.setAttribute('aria-label', '음악 켜기');
  }

  function dipMusic() {          // hold the music without forgetting it was wanted
    if (music) music.pause();
    btnMusic.classList.add('off');
    btnMusic.setAttribute('aria-label', '음악 켜기');
  }

  /* ---------------- hud ---------------- */
  function showUI() {
    document.body.classList.add('ui-visible');
    shownAt = Date.now();
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => document.body.classList.remove('ui-visible'), 4000);
  }

  function hideUI() {
    document.body.classList.remove('ui-visible');
    clearTimeout(hideTimer);
  }

  document.addEventListener('pointerdown', (e) => {
    if (startEl && !startEl.classList.contains('hidden')) return;
    if (e.target.closest('#hud')) { showUI(); return; }
    const visible = document.body.classList.contains('ui-visible');
    if (visible && Date.now() - shownAt < 900) { showUI(); return; }  // a hover just revealed it — don't eat the tap
    if (visible) hideUI(); else showUI();
  }, true);

  document.addEventListener('mousemove', () => {
    if (startEl && !startEl.classList.contains('hidden')) return;
    if (!window.matchMedia('(hover: hover)').matches) return;
    if (!document.body.classList.contains('ui-visible')) showUI();
  }, { passive: true });

  /* ---------------- fullscreen / fit ---------------- */
  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        const el = document.documentElement;
        if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      } else {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      }
    } catch (e) { /* iOS Safari has no element fullscreen */ }
    showUI();
  }

  function syncFullBtn() {
    const on = !!document.fullscreenElement;
    btnFull.setAttribute('aria-label', on ? '전체화면 해제' : '전체화면');
    btnFull.classList.toggle('is-full', on);
  }
  document.addEventListener('fullscreenchange', () => { syncFullBtn(); showUI(); });

  function setFit(contain) {
    document.body.classList.toggle('fit-contain', contain);
    btnFit.classList.toggle('off', !contain);
    store.set('fit', contain ? 'contain' : 'cover');
  }

  /* ---------------- wiring ---------------- */
  // one button holds the whole frame: picture motion and music together
  btnPlay.addEventListener('click', () => {
    if (paused) {
      paused = false;
      playScene();
      if (musicWanted) startMusic();
    } else {
      paused = true;
      pauseScene();
      if (musicWanted) dipMusic();
    }
    showUI();
  });

  btnMusic.addEventListener('click', () => {
    if (!musicWanted) {
      if (paused) { paused = false; playScene(); }   // asking for music revives the frame
      startMusic();
    } else {
      stopMusic();
    }
    showUI();
  });

  volEl.addEventListener('input', () => {
    const v = Number(volEl.value) / 100;
    store.set('volume', Number(volEl.value));
    if (music) music.setVolume(v);
    if (!musicWanted && v > 0 && !paused) startMusic();
    showUI();
  });

  btnClock.addEventListener('click', () => {
    setClock(!clockEl.classList.contains('on'));
    showUI();
  });

  btnFit.addEventListener('click', () => {
    setFit(!document.body.classList.contains('fit-contain'));
    showUI();
  });

  btnFull.addEventListener('click', toggleFullscreen);
  document.getElementById('btnFull').addEventListener('dblclick', (e) => e.stopPropagation());

  document.getElementById('btnStart').addEventListener('click', async (e) => {
    e.stopPropagation();
    started = true;
    paused = false;
    startEl.classList.add('hidden');
    document.body.classList.remove('intro');
    playScene();
    await startMusic();
    keepAwake();
    toggleFullscreen();
    showUI();
    toast('액자 모드 · 화면을 누르면 버튼이 나타납니다');
  });

  document.getElementById('btnSkip').addEventListener('click', (e) => {
    e.stopPropagation();
    started = true;
    paused = false;
    startEl.classList.add('hidden');
    document.body.classList.remove('intro');
    playScene();
    keepAwake();
    toggleFullscreen();
    showUI();
  });

  startEl.addEventListener('pointerdown', (e) => {
    // tapping the dimmed backdrop shouldn't startle: only the card buttons act
    e.stopPropagation();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      keepAwake();
      if (!paused) {
        playScene();
        if (musicWanted && music && music.audio.paused) music.start().catch(() => {});
      }
    }
  });

  /* ---------------- boot ---------------- */
  const clockPref = store.get('clock', true);
  setClock(clockPref !== false);
  setFit(store.get('fit', 'cover') === 'contain');
  const volPref = store.get('volume', 62);
  volEl.value = String(volPref);
  ensureScene();                 // the picture is alive before the first tap

  if (window.matchMedia('(display-mode: fullscreen)').matches) {
    document.body.classList.remove('intro');
  }

  // service worker (app shell only; the audio playlist always streams through the network)
  const localDev = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || localDev)) {
    const hadController = !!navigator.serviceWorker.controller;
    let pendingReload = false;

    // a pad that is already open picks the new build up without being watched:
    // reload only while the screen is off / the app is in the background
    function applyUpdate() {
      if (document.visibilityState === 'hidden') { location.reload(); return; }
      pendingReload = true;
    }

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;   // first install: nothing stale to replace
      applyUpdate();
    });

    document.addEventListener('visibilitychange', () => {
      if (pendingReload && document.visibilityState === 'hidden') location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  // test / debug hooks
  window.__frame = {
    img: img,
    canvas: canvas,
    engine: () => music,
    scene: () => scene,
    startMusic,
    stopMusic,
    showUI,
    hideUI,
    setClock,
    setFit,
    nextTrack: () => { if (music) music.next(); },
    state: () => ({
      imgReady: !!(img.complete && img.naturalWidth),
      stageW: stageEl.clientWidth,
      stageH: stageEl.clientHeight,
      animating: !!(scene && scene.running),
      scenePaused: !!(scene && scene.paused),
      sceneFrames: scene ? scene.frames : 0,
      sceneSeconds: scene ? scene.seconds : 0,
      musicOn: !!(music && music.isOn),
      audioPaused: music ? music.audio.paused : null,
      audioTime: music ? music.audio.currentTime : 0,
      audioDuration: music ? music.duration : 0,
      audioReadyState: music ? music.audio.readyState : 0,
      audioError: music && music.audio.error ? music.audio.error.code : null,
      audioVolume: music ? music.audio.volume : 0,
      audioSrc: music ? music.audio.currentSrc : null,
      trackIndex: music ? music.current.index : null,
      trackTitle: music ? music.current.title : null,
      trackArtist: music ? music.current.artist : null,
      hudVisible: document.body.classList.contains('ui-visible'),
      clockVisible: clockEl.classList.contains('on'),
      wxVisible: !clockEl.classList.contains('no-wx'),
      wxTemp: wxTempEl.textContent,
      wxCond: wxCondEl.textContent,
      sceneMask: !!(scene && scene.maskReady),
      sceneFlakes: scene ? scene.flakes : 0,
      contain: document.body.classList.contains('fit-contain'),
      started,
      paused
    })
  };
})();
