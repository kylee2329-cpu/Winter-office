/* Pochua office frame: clock, Seoul office-hours schedule, HUD, weather
   display, manual weather test and wiring for window.GreenhouseFX /
   window.OfficeMusic.

   Load order (index.html, all defer):
     effects.js (site root) -> js/audio.js -> js/weather.js -> js/app.js
   effects.js / audio.js are optional at runtime: every call is feature-detected
   and re-applied when they show up late (window 'load' + 'greenhousefxready' /
   'officemusicready' events if those modules fire them).

   Awake (office open): Asia/Seoul (UTC+9, no DST) Monday-Friday [09:30:00, 18:00:00).
   Sleep mode: every other moment (weekday 18:00-09:30, all Saturday/Sunday).
   Evaluated from the absolute clock, not the device time zone.
   The manual weather test only changes the effect LOOK; it never wakes the
   frame or the music during sleep (it is reset and disabled while asleep).

   QA hooks:
     ?testAt=2026-11-30T09:29:50+09:00   start the app's clock at that instant (it keeps ticking)
     window.__office.setTestTime(iso|ms) / .clearTestTime() / .setWeatherTest('rain'|'auto')
     window.__office.getState(), .isSleepAt(ms), .nextBoundary(ms)
     window.__dash.state()  read-only snapshot
*/
(function () {
  'use strict';

  const H = 3600000, DAY = 86400000, KST = 9 * H;
  const OPEN_FROM = (9 * 60 + 30) * 60000;    // 09:30 wake
  const OPEN_TO = 18 * 60 * 60000;            // 18:00 sleep
  const UI_MS = 4000;
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const FX_LABEL = { sun: '햇살', cloud: '흐림', rain: '비', snow: '눈', wind: '바람', night: '야간' };

  const $ = (id) => document.getElementById(id);
  const body = document.body;

  // ---------- time (with optional test offset) ----------
  let offset = 0;
  const now = () => Date.now() + offset;
  function kst(ms) {
    const d = new Date(ms + KST);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), dow: d.getUTCDay(),
             h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(),
             msOfDay: ((ms + KST) % DAY + DAY) % DAY };
  }
  // awake (office open) = Mon-Fri [09:30, 18:00) Seoul; everything else sleeps
  function isAwakeAt(ms) {
    const k = kst(ms);
    return k.dow >= 1 && k.dow <= 5 && k.msOfDay >= OPEN_FROM && k.msOfDay < OPEN_TO;
  }
  function isSleepAt(ms) { return !isAwakeAt(ms); }
  // first instant > ms where the sleep state flips
  function nextBoundary(ms) {
    const dayStart = Math.floor((ms + KST) / DAY) * DAY - KST;
    const cur = isSleepAt(ms);
    for (let k = 0; k < 9; k++) {
      for (const off of [OPEN_FROM, OPEN_TO]) {
        const c = dayStart + k * DAY + off;
        if (c > ms && isSleepAt(c) !== cur) return c;
      }
    }
    return ms + DAY;
  }
  const pad = (n) => String(n).padStart(2, '0');
  const hhmm = (ms) => { const k = kst(ms); return pad(k.h) + ':' + pad(k.mi); };
  function reasonAt(ms) {
    const k = kst(ms);
    if (k.dow === 0 || k.dow === 6) return 'weekend';
    if (k.msOfDay < OPEN_FROM) return 'before-0930';
    if (k.msOfDay >= OPEN_TO) return 'after-1800';
    return 'weekday-office-hours';
  }

  // ---------- module adapters ----------
  const fx = () => (window.GreenhouseFX && typeof window.GreenhouseFX.set === 'function') ? window.GreenhouseFX : null;
  const music = () => window.OfficeMusic || null;
  function call(obj, fn, ...args) {
    try { if (obj && typeof obj[fn] === 'function') return obj[fn](...args); }
    catch (e) { console.warn('[office]', fn, e); }
    return undefined;
  }

  // ---------- state ----------
  let sleeping = null;              // unknown until first apply
  let boundaryTimer = 0;
  let wxTest = null;                // manual weather test mode or null (= live)
  let wx = (window.OfficeWeather && window.OfficeWeather.getState()) || { status: 'loading' };
  let startDismissed = false;
  try { startDismissed = sessionStorage.getItem('pochua.startDismissed') === '1'; } catch (e) { /* ignore */ }

  // ---------- effects ----------
  function fxParams() {
    const t = new Date(now());
    const W = window.OfficeWeather;
    // day/night follows the (test-aware) app clock, not the fetch time
    const isDay = W ? W._isDayAt(t) : (kst(now()).h >= 7 && kst(now()).h < 18);
    const hasWx = !!(wx && wx.symbol && wx.status !== 'error' && wx.status !== 'loading');
    const wind = hasWx && typeof wx.wind === 'number' ? wx.wind : 0;
    const realMode = hasWx && W ? W._modeFor(wx.symbol, wind, isDay) : (isDay ? 'sun' : 'night');
    // 'active' ALWAYS follows the KST schedule; the weather test cannot change it
    const p = { mode: realMode, wind: wind, isDay: isDay, active: !sleeping && !document.hidden, fit: 'fill' };
    if (hasWx && typeof wx.temp === 'number') p.temp = wx.temp;
    if (hasWx && typeof wx.precip === 'number' && (realMode === 'rain' || realMode === 'snow')) {
      p.intensity = Math.min(1, Math.max(0.35, 0.35 + wx.precip / (wx.precipHours === 6 ? 12 : 3)));
    }
    if (offset) p.time = now();     // QA test time also drives lamp/sky in effects.js
    p.realMode = realMode;
    p.test = false;
    if (wxTest && !sleeping) {
      p.mode = wxTest;
      p.test = true;
      if (wxTest === 'night') p.isDay = false;
      else if (wxTest === 'sun') p.isDay = true;
      if (wxTest === 'wind') p.wind = Math.max(wind, 10);
      if (wxTest === 'rain' || wxTest === 'snow') p.intensity = 0.8;
      if (wxTest === 'snow') p.temp = Math.min(typeof p.temp === 'number' ? p.temp : 0, 0);
    }
    return p;
  }
  function applyFx() {
    const f = fx(); if (!f) return;
    const p = fxParams();
    const out = { mode: p.mode, wind: p.wind, isDay: p.isDay, active: p.active, fit: p.fit };
    if ('temp' in p) out.temp = p.temp;
    if ('intensity' in p) out.intensity = p.intensity;
    if ('time' in p) out.time = p.time;
    call(f, 'set', out);
  }

  // ---------- sleep schedule ----------
  function applySchedule(force) {
    const s = isSleepAt(now());
    if (s !== sleeping || force) {
      sleeping = s;
      body.classList.toggle('sleeping', s);
      $('sleep').setAttribute('aria-hidden', s ? 'false' : 'true');
      for (const id of ['stageWrap', 'hud', 'start', 'info', 'attrib', 'fxPanel']) {
        const el = $(id); if (!el) continue;
        if (s) el.setAttribute('inert', ''); else el.removeAttribute('inert');
      }
      if (s) { body.classList.remove('ui-visible'); closeInfo(); closeFxPanel(true); setWeatherTest(null, true); }
      // audio.js semantics: setOfficeOpen(true) = frame awake, music allowed;
      // false = sleep mode, hard mute.
      call(music(), 'setOfficeOpen', !s);
      applyFx();
      updateStartOverlay();
      updateMusicUi();
      renderWeather();
      const nb = nextBoundary(now());
      const nk = kst(nb), sameDay = Math.floor((nb + KST) / DAY) === Math.floor((now() + KST) / DAY);
      $('sleepNote').textContent = s ? ('수면 모드 · ' + (sameDay ? '' : (nk.mo + '/' + nk.d + ' (' + WD[nk.dow] + ') ')) + hhmm(nb) + '에 다시 켜져요') : '';
    }
    clearTimeout(boundaryTimer);
    const wait = nextBoundary(now()) - now();
    // timers drift / throttle when hidden; the 1 s clock tick re-checks anyway
    boundaryTimer = setTimeout(() => applySchedule(false), Math.min(Math.max(wait + 5, 5), 6 * H));
  }

  // ---------- clock ----------
  function renderClock() {
    const t = now(), k = kst(t);
    const txt = pad(k.h) + ':' + pad(k.mi);
    const el = $('clockTime');
    if (el.textContent !== txt) {
      el.textContent = txt;
      el.setAttribute('datetime', k.y + '-' + pad(k.mo) + '-' + pad(k.d) + 'T' + txt + '+09:00');
      $('sleepTime').textContent = txt;
      // sleep clock drifts a few px every minute (OLED/LCD burn-in care)
      $('sleep').firstElementChild.style.transform = 'translate(' + ((k.mi * 37) % 25 - 12) + 'px,' + ((k.mi * 53) % 21 - 10) + 'px)';
      $('clockDate').textContent = k.mo + '월 ' + k.d + '일 (' + WD[k.dow] + ')';
    }
    if (isSleepAt(t) !== sleeping) applySchedule(false);
  }
  function tickClock() {
    renderClock();
    setTimeout(tickClock, 1000 - (now() % 1000) + 10);
  }

  // ---------- weather display ----------
  const ICONS = {
    sun: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><circle cx="24" cy="24" r="8"/><path d="M24 5v6M24 37v6M5 24h6M37 24h6M10.6 10.6l4.2 4.2M33.2 33.2l4.2 4.2M10.6 37.4l4.2-4.2M33.2 14.8l4.2-4.2"/></svg>',
    night: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><path d="M33 31.5A14 14 0 0 1 19.5 12a14 14 0 1 0 17 17.5 14 14 0 0 1-3.5 2z"/></svg>',
    cloud: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><path d="M14 36h21a8 8 0 0 0 0-16 11 11 0 0 0-21 2.5A7 7 0 0 0 14 36z"/></svg>',
    rain: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M14 30h21a8 8 0 0 0 0-16 11 11 0 0 0-21 2.5A7 7 0 0 0 14 30z"/><path d="M17 36l-2 5M25 36l-2 5M33 36l-2 5"/></svg>',
    snow: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M14 29h21a8 8 0 0 0 0-16 11 11 0 0 0-21 2.5A7 7 0 0 0 14 29z"/><path d="M16 37h0M24 40h0M32 37h0M20 44h0M28 44h0" stroke-width="4.5"/></svg>',
    wind: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 18h24a5 5 0 1 0-5-5M6 26h32a5 5 0 1 1-5 5M6 34h16"/></svg>',
    none: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M14 34h21a8 8 0 0 0 0-16 11 11 0 0 0-21 2.5A7 7 0 0 0 14 34z" stroke-dasharray="4 5"/></svg>'
  };
  // place line: "<지역명> [현재 위치]" or "송파 [기본 위치]"; never a name from another place
  function placeInfo() {
    const pl = (wx && wx.place) || { kind: 'locating', label: '위치 확인 중' };
    const kind = pl.kind === 'current' || pl.kind === 'default' ? pl.kind : 'locating';
    const tag = kind === 'current' ? (pl.name ? '현재 위치' : '') : kind === 'default' ? '기본 위치' : '';
    const why = kind === 'default' && pl.reasonText ? pl.reasonText : '';
    return { kind: kind, label: pl.label || (kind === 'default' ? '송파' : kind === 'current' ? '현재 위치' : '위치 확인 중'), tag: tag, why: why };
  }
  function renderWeather() {
    const box = $('weather');
    const has = wx && wx.status !== 'error' && wx.status !== 'loading' && wx.temp != null;
    const pi = placeInfo();
    box.dataset.state = wx ? wx.status : 'loading';
    box.dataset.place = pi.kind;
    const elPlace = $('wxPlace'), elTag = $('wxPlaceTag');   // absent only if an old index.html is cached
    if (elPlace) elPlace.textContent = pi.label;
    if (elTag) { elTag.textContent = pi.tag; elTag.hidden = !pi.tag; }
    if (!has) {
      $('wxIcon').innerHTML = ICONS.none;
      $('wxSky').textContent = wx && wx.status === 'error' ? '날씨 연결 안 됨' : (pi.kind === 'locating' ? '날씨 준비 중' : '날씨 불러오는 중');
      $('wxTemp').textContent = '';
      $('wxSub').textContent = wx && wx.status === 'error' ? '잠시 후 다시 시도해요' : (pi.why || '');
      $('sleepWeather').textContent = '';
      box.removeAttribute('title');
      return;
    }
    const fp = fxParams();
    $('wxIcon').innerHTML = ICONS[fp.realMode] || ICONS.cloud;     // icon = real weather, never the test
    const temp = Math.round(wx.temp) + '°';
    $('wxSky').textContent = wx.sky;
    $('wxTemp').textContent = temp;
    let sub = '';
    if (wx.precip != null) {
      const a = kst(wx.precipFrom || now()).h, b = (a + (wx.precipHours || 1)) % 24;
      sub += '강수 ' + wx.precip.toFixed(1) + 'mm/' + (wx.precipHours === 6 ? '6시간' : '시간') + '(' + pad(a) + '–' + pad(b) + '시)';
    }
    sub += (sub ? ' · ' : '') + '예보 ' + hhmm(wx.basisTime || now()) + ' 기준';
    if (wx.status === 'stale' && wx.fetchedAt) sub += ' · 마지막 갱신 ' + hhmm(wx.fetchedAt) + ' · 연결 확인 중';
    if (pi.why) sub += ' · ' + pi.why;
    $('wxSub').textContent = sub;
    const where = pi.kind === 'current' ? (pi.tag ? pi.label + ' (현재 위치, 약 1 km 단위)' : '현재 위치 (약 1 km 단위, 지역명 확인 안 됨)') : (pi.label + ' (기본 위치' + (pi.why ? ': ' + pi.why : '') + ')');
    box.setAttribute('title', where + ' · MET Norway 예보값 (실측 아님)' + (wx.fetchedAt ? ' · ' + hhmm(wx.fetchedAt) + ' 받음' : ''));
    $('sleepWeather').textContent = pi.label + (pi.tag ? '(' + pi.tag + ')' : '') + ' ' + wx.sky + ' ' + temp + ' (예보)';
  }

  // ---------- manual weather test ----------
  function setWeatherTest(mode, silent) {
    const m = mode && FX_LABEL[mode] ? mode : null;
    wxTest = sleeping ? null : m;            // never during KST OFF
    const badge = $('fxBadge');
    badge.hidden = !wxTest;
    badge.textContent = wxTest ? ('날씨 테스트 중: ' + FX_LABEL[wxTest] + ' (모의, 실제 날씨 아님)') : '';
    body.classList.toggle('wx-testing', !!wxTest);
    document.querySelectorAll('#fxPanel [role="radio"]').forEach((b) => {
      const on = (b.dataset.fx === 'auto' && !wxTest) || b.dataset.fx === wxTest;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    $('fxPanelState').textContent = wxTest ? ('지금: ' + FX_LABEL[wxTest] + ' 모의 표시 중') : '지금: 실시간 날씨 (자동)';
    $('btnFx').setAttribute('aria-pressed', wxTest ? 'true' : 'false');
    $('btnFx').setAttribute('aria-label', wxTest ? ('날씨 테스트 (' + FX_LABEL[wxTest] + ' 모의 중)') : '날씨 테스트');
    if (!silent) { applyFx(); renderWeather(); }
    return wxTest;
  }
  function openFxPanel() {
    if (sleeping) return;
    closeInfo();
    $('fxPanel').hidden = false;
    $('btnFx').setAttribute('aria-expanded', 'true');
    showUi();
    const c = $('fxPanel').querySelector('[role="radio"][aria-checked="true"]');
    if (c) c.focus();
  }
  function closeFxPanel(quiet) {
    if ($('fxPanel').hidden) return;
    $('fxPanel').hidden = true;
    $('btnFx').setAttribute('aria-expanded', 'false');
    if (!quiet) showUi();
  }

  // ---------- music UI ----------
  function musicState() {
    const m = music(); if (!m) return null;
    const s = call(m, 'getState');
    return s && typeof s === 'object' ? s : null;
  }
  function isMusicOn(s) { return !!(s && (s.playing || s.isPlaying)); }
  function trackLabel(s) {
    if (!s) return '';
    const t = s.track || s.current || s;
    const title = t.title || t.name || '';
    const who = t.artist || t.composer || t.performer || '';
    return title ? (who ? title + ' · ' + who : title) : '';
  }
  function updateMusicUi() {
    const m = music(), s = musicState(), on = isMusicOn(s);
    const btn = $('btnMusic');
    btn.disabled = !m || !!sleeping;
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', on ? '음악 끄기' : '음악 켜기');
    $('btnNext').disabled = !m || !!sleeping || typeof m.nextFromGesture !== 'function';
    $('nowPlaying').textContent = on ? trackLabel(s) : '';
    renderCredits();
  }
  let creditsDone = false;
  function renderCredits() {
    if (creditsDone) return;
    const m = music(); const box = $('musicCredits');
    let c = m && (m.credits || m.tracks || (typeof m.getCredits === 'function' && call(m, 'getCredits')));
    if (!c) return;
    box.innerHTML = '';
    if (typeof c === 'string') { const p = document.createElement('p'); p.textContent = '음악: ' + c; box.appendChild(p); creditsDone = true; return; }
    if (!Array.isArray(c) || !c.length) return;
    const h = document.createElement('p'); h.textContent = '음악'; box.appendChild(h);
    const ul = document.createElement('ul');
    for (const it of c) {
      const li = document.createElement('li');
      if (typeof it === 'string') li.textContent = it;
      else {
        li.textContent = [it.title, it.composer, it.performer || it.artist, it.license].filter(Boolean).join(' · ');
        const href = it.url || it.source || it.link;
        if (href && /^https?:/i.test(href)) {
          const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '출처';
          li.appendChild(document.createTextNode(' ')); li.appendChild(a);
        }
      }
      ul.appendChild(li);
    }
    box.appendChild(ul);
    creditsDone = true;
  }

  // ---------- start overlay ----------
  function updateStartOverlay() {
    const s = musicState();
    const show = !sleeping && !isMusicOn(s) && (!startDismissed || !!(s && s.needsGesture));
    $('start').hidden = !show;
    if (!music()) {
      $('btnStart').textContent = '전체화면으로 보기';
      $('startDesc').textContent = '한 번 눌러 전체화면 액자로 켜 주세요.';
    } else {
      $('btnStart').textContent = '음악 켜기 & 전체화면';
      $('startDesc').textContent = '한 번 눌러 음악과 전체화면을 켜 주세요.';
    }
  }
  function dismissStart() {
    startDismissed = true;
    try { sessionStorage.setItem('pochua.startDismissed', '1'); } catch (e) { /* ignore */ }
    $('start').hidden = true;
  }

  // ---------- fullscreen / wake lock / fit ----------
  function requestFs() {
    const el = document.documentElement;
    const fn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (fn && !document.fullscreenElement && !document.webkitFullscreenElement) {
      try { const p = fn.call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
    }
  }
  function toggleFs() {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      const ex = document.exitFullscreen || document.webkitExitFullscreen;
      if (ex) { const p = ex.call(document); if (p && p.catch) p.catch(() => {}); }
    } else requestFs();
  }
  let wakeLock = null;
  async function keepAwake() {
    if (!('wakeLock' in navigator) || document.hidden || wakeLock) return;
    try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    catch (e) { wakeLock = null; }
  }
  function setFit(contain) {
    body.classList.toggle('fit-contain', contain);
    $('btnFit').setAttribute('aria-pressed', contain ? 'true' : 'false');
    $('btnFit').setAttribute('aria-label', contain ? '화면 꽉 채우기' : '그림 전체 보기');
    try { localStorage.setItem('pochua.fit', contain ? 'contain' : 'cover'); } catch (e) { /* ignore */ }
    window.dispatchEvent(new Event('resize'));   // let the FX canvas re-measure
  }

  // ---------- HUD ----------
  let uiTimer = 0;
  function showUi() {
    if (sleeping) return;
    body.classList.add('ui-visible');
    clearTimeout(uiTimer);
    // keep the controls up while the weather-test panel is open
    uiTimer = setTimeout(() => { if ($('fxPanel').hidden) body.classList.remove('ui-visible'); else showUi(); }, UI_MS);
  }
  function openInfo() { closeFxPanel(true); $('info').hidden = false; $('btnInfo').setAttribute('aria-expanded', 'true'); renderCredits(); $('btnInfoClose').focus(); }
  function closeInfo() { if ($('info').hidden) return; $('info').hidden = true; $('btnInfo').setAttribute('aria-expanded', 'false'); }

  // ---------- wiring ----------
  function bind() {
    $('btnStart').addEventListener('click', () => {
      const m = music();
      if (m) call(m, 'enableFromGesture');     // must stay synchronous inside the gesture
      requestFs(); keepAwake(); dismissStart(); updateMusicUi();
    });
    $('btnStartQuiet').addEventListener('click', () => { dismissStart(); keepAwake(); });
    $('btnMusic').addEventListener('click', (e) => { e.stopPropagation(); if (sleeping) return; call(music(), 'toggleFromGesture'); dismissStart(); updateMusicUi(); showUi(); });
    $('btnNext').addEventListener('click', (e) => { e.stopPropagation(); if (sleeping) return; call(music(), 'nextFromGesture'); updateMusicUi(); showUi(); });
    $('btnFit').addEventListener('click', (e) => { e.stopPropagation(); setFit(!body.classList.contains('fit-contain')); showUi(); });
    $('btnFull').addEventListener('click', (e) => { e.stopPropagation(); toggleFs(); showUi(); });
    $('btnInfo').addEventListener('click', (e) => { e.stopPropagation(); $('info').hidden ? openInfo() : closeInfo(); });
    $('btnInfoClose').addEventListener('click', () => { closeInfo(); $('btnInfo').focus(); });
    $('btnFx').addEventListener('click', (e) => { e.stopPropagation(); $('fxPanel').hidden ? openFxPanel() : closeFxPanel(); });
    $('fxPanel').addEventListener('click', (e) => {
      const b = e.target.closest('[data-fx]'); if (!b || sleeping) return;
      setWeatherTest(b.dataset.fx === 'auto' ? null : b.dataset.fx);
      showUi();
    });
    // radiogroup arrow-key navigation
    $('fxPanel').addEventListener('keydown', (e) => {
      if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
      const radios = [...$('fxPanel').querySelectorAll('[role="radio"]')];
      const i = radios.indexOf(document.activeElement); if (i < 0) return;
      e.preventDefault();
      const n = radios[(i + (/Right|Down/.test(e.key) ? 1 : radios.length - 1)) % radios.length];
      n.focus(); n.click();
    });
    $('fxPanelClose').addEventListener('click', () => { closeFxPanel(); $('btnFx').focus(); });
    // a tap on the dark sleep screen silently pre-unlocks audio (audio.js stays
    // muted while closed) so music can resume by itself at 09:30 after a reload
    $('sleep').addEventListener('pointerdown', () => {
      const s = musicState();
      if (s && s.enabled && !s.unlocked) call(music(), 'enableFromGesture');
    });
    document.addEventListener('pointerdown', (e) => { if (!$('hud').contains(e.target)) showUi(); keepAwake(); }, { passive: true });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeInfo(); closeFxPanel(); } else showUi(); });

    window.addEventListener('officeweatherchange', (e) => { wx = e.detail || wx; renderWeather(); applyFx(); });
    window.addEventListener('officemusicchange', () => { updateMusicUi(); updateStartOverlay(); });
    const late = () => { applySchedule(true); renderWeather(); };
    window.addEventListener('greenhousefxready', late);
    window.addEventListener('officemusicready', late);
    window.addEventListener('load', late);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { applySchedule(false); renderClock(); keepAwake(); }
      applyFx();
    });
    window.addEventListener('pageshow', () => applySchedule(false));
  }

  // ---------- test hooks ----------
  function setTestTime(v) {
    const t = typeof v === 'number' ? v : Date.parse(v);
    if (isNaN(t)) throw new Error('bad time: ' + v);
    offset = t - Date.now();
    applySchedule(false); renderClock(); applyFx(); renderWeather();
    return new Date(now()).toISOString();
  }
  window.__office = {
    setTestTime: setTestTime,
    setWeatherTest: (m) => setWeatherTest(m === 'auto' ? null : m),
    clearTestTime: () => { offset = 0; applySchedule(false); renderClock(); applyFx(); renderWeather(); },
    isSleepAt: isSleepAt,
    nextBoundary: nextBoundary,
    now: now,
    getState: () => window.__dash.state()
  };
  // read-only QA snapshot: officeOpen === frame awake (Mon-Fri 09:30-18:00 KST),
  // same meaning as OfficeMusic.setOfficeOpen
  window.__dash = Object.freeze({
    state: () => {
      const p = fxParams(), t = now(), k = kst(t);
      const b = kst(nextBoundary(t));
      return {
        officeOpen: isAwakeAt(t), sleeping: !!sleeping, reason: reasonAt(t),
        kst: k.y + '-' + pad(k.mo) + '-' + pad(k.d) + ' ' + pad(k.h) + ':' + pad(k.mi) + ':' + pad(k.s) + ' ' + WD[k.dow],
        testOffsetMs: offset,
        nextBoundaryKst: pad(b.mo) + '-' + pad(b.d) + ' ' + pad(b.h) + ':' + pad(b.mi),
        weather: wx ? { status: wx.status, source: wx.source, temp: wx.temp, sky: wx.sky, symbol: wx.symbol, precip: wx.precip,
                        precipHours: wx.precipHours, precipFrom: wx.precipFrom, basisTime: wx.basisTime, wind: wx.wind,
                        fetchedAt: wx.fetchedAt, validTime: wx.validTime, error: wx.error, place: wx.place || null } : null,
        weatherTest: wxTest, fxMode: p.mode, realFxMode: p.realMode, fxActive: p.active, isDay: p.isDay, wind: p.wind,
        fxLoaded: !!fx(), musicLoaded: !!music(), music: musicState()
      };
    }
  });

  // ---------- boot ----------
  function boot() {
    const q = new URLSearchParams(location.search);
    if (q.get('testAt')) { const t = Date.parse(q.get('testAt')); if (!isNaN(t)) offset = t - Date.now(); }
    let fit = null; try { fit = localStorage.getItem('pochua.fit'); } catch (e) { /* ignore */ }
    setFit(fit === 'contain');
    bind();
    const img = $('scene');
    const ready = () => { $('stage').classList.add('ready'); };
    if (img.complete && img.naturalWidth) ready(); else { img.addEventListener('load', ready); img.addEventListener('error', ready); }
    body.classList.remove('booting'); body.classList.add('ready');
    setWeatherTest(null, true);
    applySchedule(true);
    tickClock();
    renderWeather();
    if (window.OfficeWeather) window.OfficeWeather.start();
    else { wx = { status: 'error', error: 'weather.js missing' }; renderWeather(); }
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch((e) => console.warn('[office] sw', e));
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
