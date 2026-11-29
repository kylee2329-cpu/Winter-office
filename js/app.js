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
    dateEl.textContent = d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });
  }
  paintClock();
  setInterval(paintClock, 1000 * 10);
  // keep the minute hand honest even when timers are throttled
  setInterval(paintClock, 1000 * 20);

  function setClock(on) {
    clockEl.classList.toggle('on', on);
    btnClock.classList.toggle('off', !on);
    btnClock.setAttribute('aria-label', on ? '시계 숨기기' : '시계 표시');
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
      contain: document.body.classList.contains('fit-contain'),
      started,
      paused
    })
  };
})();
