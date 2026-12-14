/* =============================================================
   Pochua Office — office music engine (js/audio.js)
   -------------------------------------------------------------
   v15 (winter-office renewal, playlist from the Pochüa asset package of
   2026-12-15): 17 instrumental tracks — bossa nova / jazz / city pop.
   No classical, no carols, no vocals. Every 45-minute cycle plays each
   track exactly once in a fresh shuffle.
     · 01–09: self-produced MP3s (128 kbps stereo 44.1 kHz, −14.3 dB mean),
       shipped same-origin in assets/audio/ (20.9 MB)
     · 10–17: Kevin MacLeod (incompetech.com), streamed from incompetech
       under CC BY 4.0 — the attribution line below must stay visible in
       the frame's ⓘ panel while these play:
         Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0
       incompetech answers with Cache-Control: no-store, so each remote
       track is fetched again when it comes round (~61 MB per full cycle).
       `wo-10` keeps an Internet Archive mirror as `fallback`.
   Rules
     · exactly ONE HTMLAudioElement (no preload element)
     · silent unless the office is open (setOfficeOpen(true)) AND the
       listener enabled music by a gesture; closing hard-mutes at once
     · first play must happen inside a user gesture (iOS); the unlock is
       done muted so nothing is heard while the office is closed
     · a play() that resolves after the office closed / music was turned
       off is paused again (pending-play race guard)
     · broken track: retry the same track once, then skip; after every
       track failed in a row the engine stops ('unavailable') until the
       next gesture or the next closed→open transition
   Public API (window.OfficeMusic)
     setOfficeOpen(bool) · enableFromGesture() · toggleFromGesture()
     nextFromGesture() · getState() · tracks
     window 'officemusicchange' CustomEvent, detail = { state }
   ============================================================= */
(function (global) {
  'use strict';

  var CREDIT_KM = 'Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0';
  var KM = 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/';
  var KM_MIRROR = 'https://archive.org/download/modern-jazz-samba-by-kevin-macleod/modern-jazz-samba-by-kevin-macleod.mp3';
  var GENRES = ['city-pop', 'bossa-nova', 'jazz-lounge', 'jazz-swing'];

  /* 17 tracks, canonical order (the shuffle in buildOrder() decides the play order) */
  var TRACKS = [
    /* ---- local: self-produced (bossa nova / jazz / city pop, instrumental) ---- */
    { id: 'wo-01', remote: false, genre: 'city-pop', dur: 139.7,
      src: 'assets/audio/01_citypop_night_drive.mp3',
      title: '밤의 드라이브 (Night Drive)', artist: 'Pochüa Winter-office',
      license: '자체 생성 트랙 — 외부 출처 표기 불필요' },
    { id: 'wo-02', remote: false, genre: 'city-pop', dur: 150.4,
      src: 'assets/audio/02_citypop_harbor_lights.mp3',
      title: '항구의 불빛 (Harbor Lights)', artist: 'Pochüa Winter-office',
      license: '자체 생성 트랙 — 외부 출처 표기 불필요' },
    { id: 'wo-03', remote: false, genre: 'city-pop', dur: 132.6,
      src: 'assets/audio/03_citypop_sunny_window.mp3',
      title: '햇살 드는 창가 (Sunny Window)', artist: 'Pochüa Winter-office',
      license: '자체 생성 트랙 — 외부 출처 표기 불필요' },
    { id: 'wo-04', remote: false, genre: 'bossa-nova', dur: 150.0,
      src: 'assets/audio/04_bossa_cafe_waterfront.mp3',
      title: '물가의 카페 (Café by the Water)', artist: 'Pochüa Winter-office',
      license: '자체 생성 트랙 — 외부 출처 표기 불필요' },
    { id: 'wo-05', remote: false, genre: 'bossa-nova', dur: 139.1,
      src: 'assets/audio/05_bossa_vibraphone_haze.mp3',
      title: '비브라폰 안개 (Vibraphone Haze)', artist: 'Pochüa Winter-office',
      license: '자체 생성 트랙 — 외부 출처 표기 불필요' },
    { id: 'wo-06', remote: false, genre: 'bossa-nova', dur: 149.3,
      src: 'assets/audio/06_bossa_sunset_strings.mp3',
      title: '노을의 스트링 (Sunset Strings)', artist: 'Pochüa Winter-office',
      license: '자체 생성 트랙 — 외부 출처 표기 불필요' },
    { id: 'wo-07', remote: false, genre: 'jazz-lounge', dur: 150.4,
      src: 'assets/audio/07_jazz_lounge_rhodes.mp3',
      title: '로즈 라운지 (Rhodes Lounge)', artist: 'Pochüa Winter-office',
      license: '자체 생성 트랙 — 외부 출처 표기 불필요' },
    { id: 'wo-08', remote: false, genre: 'jazz-swing', dur: 135.6,
      src: 'assets/audio/08_swing_brunch_clarinet.mp3',
      title: '브런치 스윙 (Brunch Swing)', artist: 'Pochüa Winter-office',
      license: '자체 생성 트랙 — 외부 출처 표기 불필요' },
    { id: 'wo-09', remote: false, genre: 'jazz-lounge', dur: 157.9,
      src: 'assets/audio/09_jazz_evening_chill.mp3',
      title: '저녁의 재즈 (Evening Jazz)', artist: 'Pochüa Winter-office',
      license: '자체 생성 트랙 — 외부 출처 표기 불필요' },
    /* ---- remote: Kevin MacLeod (incompetech.com), CC BY 4.0 ----
       verified 2026-12-15: HTTP 200, ID3 (artist=Kevin MacLeod), <audio>
       metadata loads in Chromium. Hot Swing is a short 50 s piece. */
    { id: 'wo-10', remote: true, genre: 'jazz-lounge', dur: 248.5,
      src: KM + 'Modern%20Jazz%20Samba.mp3',
      fallback: KM_MIRROR,                                   // Internet Archive mirror (302 -> audio/mpeg, CORS *)
      title: 'Modern Jazz Samba', artist: 'Kevin MacLeod',
      license: 'CC BY 4.0', credit: CREDIT_KM },
    { id: 'wo-11', remote: true, genre: 'jazz-lounge', dur: 266.6,
      src: KM + 'Backbay%20Lounge.mp3',
      title: 'Backbay Lounge', artist: 'Kevin MacLeod',
      license: 'CC BY 4.0', credit: CREDIT_KM },
    { id: 'wo-12', remote: true, genre: 'jazz-swing', dur: 323.1,
      src: KM + 'Jazz%20Brunch.mp3',
      title: 'Jazz Brunch', artist: 'Kevin MacLeod',
      license: 'CC BY 4.0', credit: CREDIT_KM },
    { id: 'wo-13', remote: true, genre: 'bossa-nova', dur: 283.4,
      src: KM + 'Bossa%20Antigua.mp3',
      title: 'Bossa Antigua', artist: 'Kevin MacLeod',
      license: 'CC BY 4.0', credit: CREDIT_KM },
    { id: 'wo-14', remote: true, genre: 'bossa-nova', dur: 242.1,
      src: KM + 'Casa%20Bossa%20Nova.mp3',
      title: 'Casa Bossa Nova', artist: 'Kevin MacLeod',
      license: 'CC BY 4.0', credit: CREDIT_KM },
    { id: 'wo-15', remote: true, genre: 'jazz-swing', dur: 50.1,
      src: KM + 'Hot%20Swing.mp3',
      title: 'Hot Swing', artist: 'Kevin MacLeod',
      license: 'CC BY 4.0', credit: CREDIT_KM },
    { id: 'wo-16', remote: true, genre: 'jazz-lounge', dur: 307.7,
      src: KM + 'Airport%20Lounge.mp3',
      title: 'Airport Lounge', artist: 'Kevin MacLeod',
      license: 'CC BY 4.0', credit: CREDIT_KM },
    { id: 'wo-17', remote: true, genre: 'bossa-nova', dur: 250.2,
      src: KM + 'Samba%20Isobel.mp3',
      title: 'Samba Isobel', artist: 'Kevin MacLeod',
      license: 'CC BY 4.0', credit: CREDIT_KM }
  ];

  /* Shuffle policy (asset package music_playlist.json):
       · every track once per cycle, then a fresh shuffle (no repeat inside a cycle)
       · at most two tracks of the same genre in a row (three is rejected)
       · a new cycle does not start with the genre pair the old one ended on
     Rejection sampling is enough here: the largest genre is 6 of 17. */
  function shuffleList(arr) {
    var a = arr.slice(), i, j, tmp;
    for (i = a.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }
  function genreRunOk(list) {
    var i, run = 1;
    for (i = 1; i < list.length; i++) {
      if (list[i].genre === list[i - 1].genre) run++;
      else run = 1;
      if (run >= 3) return false;
    }
    return true;
  }
  function tailGenres(order, n) {
    // genres of the last n entries of a played order (array of TRACKS indices)
    var out = [], i = order.length - 1;
    while (i >= 0 && out.length < n) { out.unshift(TRACKS[order[i]].genre); i--; }
    return out;
  }
  function headFits(list, tail) {
    // the new cycle must not continue a same-genre run into its head
    if (!tail.length) return true;
    var head = [list[0].genre];
    if (list.length > 1) head.push(list[1].genre);
    var merged = tail.concat(head), i, run = 1;
    for (i = 1; i < merged.length; i++) {
      if (merged[i] === merged[i - 1]) run++;
      else run = 1;
      if (run >= 3) return false;
    }
    return true;
  }
  /* returns an array of TRACKS indices: all 17 once, genre runs <= 2 */
  function buildOrder(tail) {
    var all = [], i, tries, list;
    for (i = 0; i < TRACKS.length; i++) all.push(i);
    for (tries = 0; tries < 200; tries++) {
      list = shuffleList(all);
      var byGenre = [];                                     // quick genre view for the checks
      for (i = 0; i < list.length; i++) byGenre.push(TRACKS[list[i]]);
      if (genreRunOk(byGenre) && headFits(byGenre, tail || [])) return list;
    }
    // deterministic fallback: round-robin over genres, then shuffle inside each round
    var buckets = {}, names = [], k;
    for (i = 0; i < TRACKS.length; i++) {
      k = TRACKS[i].genre;
      if (!buckets[k]) { buckets[k] = []; names.push(k); }
      buckets[k].push(i);
    }
    for (i = 0; i < names.length; i++) buckets[names[i]] = shuffleList(buckets[names[i]]);
    var out = [];
    var guard = 0;
    while (out.length < TRACKS.length && guard++ < 500) {
      for (i = 0; i < names.length; i++) {
        var b = buckets[names[i]];
        if (!b.length) continue;
        var last = out.length ? TRACKS[out[out.length - 1]].genre : null;
        var last2 = out.length > 1 ? TRACKS[out[out.length - 2]].genre : null;
        if (b[0] !== undefined && TRACKS[b[0]].genre === last && last === last2) continue;   // would make three
        out.push(b.shift());
      }
      for (i = 0; i < names.length; i++) if (buckets[names[i]].length) break;
    }
    for (i = 0; i < all.length; i++) if (out.indexOf(all[i]) < 0) out.push(all[i]);         // safety net
    return out;
  }
  var ORDER = buildOrder([]);       // indices into TRACKS, current cycle
  var CURSOR = 0;                   // position inside ORDER
  var CREDITS = [{ title: '자체 생성 트랙 9곡 (시티팝 · 보사노바 · 재즈, 가사 없음)', artist: 'Pochüa Winter-office', license: '외부 출처 표기 불필요' }];
  (function () {
    for (var i = 0; i < TRACKS.length; i++) {
      if (!TRACKS[i].remote) continue;
      CREDITS.push({ title: TRACKS[i].title, artist: TRACKS[i].artist, license: TRACKS[i].license, url: TRACKS[i].src });
    }
  })();

  var VOLUME = 0.55;          // target gain (desktop; iOS ignores volume)
  var FADE_IN = 1.8, FADE_OUT = 2.4, TICK = 60;
  var RETRY_DELAY = 1500;     // ms before retrying a failed track
  var STALL_MS = 20000;       // no progress for this long while playing = failure
  var STORE = 'pochua.officeMusic.enabled';

  var el = new Audio();
  el.preload = 'none';
  el.setAttribute('playsinline', '');
  el.setAttribute('webkit-playsinline', '');

  var S = {
    officeOpen: false,
    enabled: readPref(),       // listener wants music (restored, still needs a gesture)
    unlocked: false,
    status: 'closed',
    index: ORDER[0],
    fallback: false,           // the current track is playing from its mirror URL
    error: null,
    failures: 0                // consecutive failures (reset on a good start)
  };
  var gen = 0;                 // bumped by every load / stop; stale promises are ignored
  var retried = -1;            // track index already retried once
  var rampTimer = null, watchTimer = null, retryTimer = null;
  var lastPos = 0, lastProgressAt = 0, unavailable = false;

  function readPref() { try { return global.localStorage.getItem(STORE) === '1'; } catch (e) { return false; } }
  function writePref() { try { global.localStorage.setItem(STORE, S.enabled ? '1' : '0'); } catch (e) {} }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function shouldPlay() { return S.officeOpen && S.enabled && !unavailable; }

  /* ---------------- state & events ---------------- */
  function getState() {
    var t = TRACKS[S.index];
    var playing = !el.paused && !el.muted && S.status === 'playing';
    return {
      schema: 1,
      officeOpen: S.officeOpen,
      enabled: S.enabled,
      unlocked: S.unlocked,
      needsGesture: S.enabled && S.officeOpen && !S.unlocked,
      status: S.status,          // closed|off|locked|loading|playing|retrying|unavailable
      playing: playing,
      index: S.index,
      cycle: { position: CURSOR, length: ORDER.length },   // 17 tracks per cycle
      total: TRACKS.length,
      track: { id: t.id, title: t.title, artist: t.artist, composer: t.artist, performer: t.artist,
               genre: t.genre, license: t.license, source: t.remote ? t.src : null, remote: t.remote,
               mirror: S.fallback, durationHint: t.dur },
      position: el.currentTime || 0,
      duration: isFinite(el.duration) ? el.duration : t.dur,
      failures: S.failures,
      error: S.error
    };
  }
  var lastSig = '';
  function emit(force) {
    var st = getState();
    var sig = [st.officeOpen, st.enabled, st.unlocked, st.status, st.playing, st.index, st.failures, st.error && st.error.at].join('|');
    if (!force && sig === lastSig) return;
    lastSig = sig;
    try { global.dispatchEvent(new CustomEvent('officemusicchange', { detail: { state: st } })); } catch (e) {}
  }
  function setStatus(s) { S.status = s; emit(); }
  function deriveIdle() {
    if (!S.officeOpen) return 'closed';
    if (unavailable) return 'unavailable';
    if (!S.enabled) return 'off';
    if (!S.unlocked) return 'locked';
    return S.status;
  }

  /* ---------------- volume ---------------- */
  function stopRamp() { if (rampTimer) { clearInterval(rampTimer); rampTimer = null; } }
  function rampTo(to, sec, done) {
    stopRamp();
    var from = el.volume, steps = Math.max(1, Math.round(sec * 1000 / TICK)), i = 0;
    rampTimer = setInterval(function () {
      i++; var k = i / steps; k = k * k * (3 - 2 * k);
      try { el.volume = clamp01(from + (to - from) * k); } catch (e) {}
      if (i >= steps) { stopRamp(); if (done) done(); }
    }, TICK);
  }

  /* hard silence: used for office close / off / stale play. muted works on iOS
     where volume is read-only */
  function silence() {
    gen++;
    stopRamp(); stopWatch();
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    el.muted = true;
    try { el.pause(); } catch (e) {}
    try { el.volume = 0; } catch (e) {}
  }

  /* ---------------- playback ---------------- */
  function srcOf(t) { return (S.fallback && t.fallback) ? t.fallback : t.src; }
  function idOf(t) { return t.id + (S.fallback && t.fallback ? '|mirror' : ''); }
  function setSrc(i) {
    var t = TRACKS[i];
    if (el.getAttribute('data-id') !== idOf(t)) {
      el.setAttribute('data-id', idOf(t));
      el.src = srcOf(t);
      el.preload = 'auto';
      try { el.load(); } catch (e) {}
      lastPos = 0;
    }
    updateMediaSession();
  }

  /* must be callable synchronously inside a gesture handler */
  function playCurrent(fresh) {
    if (!shouldPlay()) return;
    var my = ++gen;
    if (fresh) setSrc(S.index);
    el.muted = false;
    try { el.volume = 0; } catch (e) {}
    setStatus('loading');
    var p;
    try { p = el.play(); } catch (e) { p = Promise.reject(e); }
    if (!p || !p.then) p = Promise.resolve();
    p.then(function () {
      if (my !== gen) return;                       // superseded
      if (!shouldPlay()) { silence(); setStatus(deriveIdle()); return; }   // pending-play race
      S.unlocked = true; S.failures = 0; S.error = null; unavailable = false;
      lastProgressAt = Date.now(); lastPos = el.currentTime;
      rampTo(VOLUME, FADE_IN);
      startWatch();
      setStatus('playing');
    }, function (err) {
      if (my !== gen) return;
      if (err && err.name === 'AbortError') return;  // pause()/new src cancelled it
      if (err && err.name === 'NotAllowedError') {   // no gesture yet
        S.unlocked = false; silence(); setStatus('locked'); return;
      }
      fail(err);
    });
  }

  /* next track of the cycle; a finished cycle is reshuffled (no repeats) */
  function advance() {
    CURSOR++;
    if (CURSOR >= ORDER.length) {
      CURSOR = 0;
      ORDER = buildOrder(tailGenres(ORDER, 2));   // fresh shuffle, no same genre run of 3 across the seam
    }
    S.index = ORDER[CURSOR];
    S.fallback = false;
    retried = -1;
  }

  function fail(err) {
    var t = TRACKS[S.index];
    S.error = { code: (err && (err.code || err.name)) || 'error', message: String((err && err.message) || err || 'media error'),
                trackIndex: S.index, trackId: t.id, at: Date.now() };
    S.failures++;
    try { console.warn('[OfficeMusic]', t.id, S.error.message); } catch (e) {}
    silence();
    if (S.failures >= TRACKS.length + 1) {          // every track failed in a row: give up
      unavailable = true; setStatus('unavailable'); return;
    }
    if (t.fallback && !S.fallback) {                 // remote track: try its mirror once
      S.fallback = true;
      S.error.message += ' (mirror: ' + t.fallback + ')';
    } else if (retried !== S.index) retried = S.index; // same track once more
    else advance();                                  // then skip it
    setStatus('retrying');
    var my = gen;
    retryTimer = setTimeout(function () {
      retryTimer = null;
      if (my !== gen || !shouldPlay()) return;
      el.removeAttribute('data-id');                 // force a fresh request
      playCurrent(true);
    }, RETRY_DELAY);
  }

  /* ---------------- track boundary & stall watch ---------------- */
  var switching = false;
  function startWatch() { stopWatch(); watchTimer = setInterval(watch, 250); }
  function stopWatch() { if (watchTimer) { clearInterval(watchTimer); watchTimer = null; } switching = false; }
  function watch() {
    if (!shouldPlay() || S.status !== 'playing') return;
    var now = Date.now(), ct = el.currentTime || 0;
    if (ct > lastPos + 0.05) { lastPos = ct; lastProgressAt = now; }
    else if (!el.paused && now - lastProgressAt > STALL_MS) { fail(new Error('stalled')); return; }
    var d = el.duration;
    if (!switching && isFinite(d) && d > 0 && d - ct <= FADE_OUT) {
      switching = true;
      var my = gen;
      rampTo(0, Math.max(0.3, d - ct - 0.05), function () {
        if (my !== gen || !shouldPlay()) return;
        nextTrack();
      });
    }
  }
  function nextTrack() {
    stopWatch(); advance(); playCurrent(true);
  }

  el.addEventListener('ended', function () { if (shouldPlay() && S.status === 'playing') nextTrack(); });
  el.addEventListener('error', function () {
    if (!el.error || !el.getAttribute('src')) return;
    if (shouldPlay() && (S.status === 'playing' || S.status === 'loading')) fail(el.error);
  });
  el.addEventListener('timeupdate', function () { if (document.visibilityState === 'hidden') watch(); });
  /* the OS (call, other app, headset) paused us while we should play */
  el.addEventListener('pause', function () {
    if (S.status === 'playing' && shouldPlay() && !el.ended && !switching) { stopWatch(); setStatus('paused'); }
  });
  el.addEventListener('playing', function () {
    if (!shouldPlay()) { silence(); setStatus(deriveIdle()); return; }   // late start after close
    if (S.status === 'paused') { startWatch(); setStatus('playing'); }
  });

  /* ---------------- gesture unlock (silent) ---------------- */
  function unlockSilently() {
    if (S.unlocked) return;
    var my = ++gen;
    setSrc(S.index);
    el.muted = true;                                  // nothing audible during unlock
    var p; try { p = el.play(); } catch (e) { p = null; }
    var done = function (ok) {
      if (ok) S.unlocked = true;
      /* the office opened while the unlock was still loading: start for real */
      if (S.unlocked && shouldPlay() && S.status !== 'playing' && S.status !== 'loading') { playCurrent(false); return; }
      if (my !== gen) { setStatus(deriveIdle()); return; }
      try { el.pause(); } catch (e) {}
      el.muted = true;
      try { el.currentTime = 0; } catch (e) {}
      setStatus(deriveIdle());
    };
    if (p && p.then) p.then(function () { done(true); }, function (e) { done(!(e && e.name === 'NotAllowedError')); });
    else done(true);
  }

  /* ---------------- media session ---------------- */
  function updateMediaSession() {
    var ms = global.navigator && global.navigator.mediaSession;
    if (!ms || typeof global.MediaMetadata !== 'function') return;
    var t = TRACKS[S.index];
    try { ms.metadata = new global.MediaMetadata({ title: t.title, artist: t.artist, album: 'Pochüa Winter-office' }); } catch (e) {}
  }

  /* ---------------- public API ---------------- */
  function setOfficeOpen(open) {
    open = !!open;
    if (open === S.officeOpen) { emit(); return getState(); }
    S.officeOpen = open;
    if (!open) { silence(); setStatus('closed'); return getState(); }
    unavailable = false; S.failures = 0;            // a new day gets a fresh retry budget
    if (el.error) el.removeAttribute('data-id');
    if (S.enabled && S.unlocked) playCurrent(!el.getAttribute('data-id'));
    else setStatus(deriveIdle());
    return getState();
  }

  function enableFromGesture() {
    S.enabled = true; writePref();
    var reload = unavailable || S.status === 'retrying' || !!el.error;
    if (unavailable) { unavailable = false; S.failures = 0; }
    if (reload) el.removeAttribute('data-id');
    if (!S.officeOpen) { unlockSilently(); setStatus(deriveIdle()); return getState(); }
    if (S.status !== 'playing') playCurrent(!el.getAttribute('data-id'));
    return getState();
  }

  function disable() {
    S.enabled = false; writePref();
    var my = ++gen;                                  // invalidate any pending play() now
    if (!el.paused && !el.muted) {
      stopWatch();
      rampTo(0, 0.4, function () { if (my === gen) { silence(); setStatus(deriveIdle()); } });
      S.status = 'off'; emit();
    } else { silence(); setStatus(deriveIdle()); }
  }

  function toggleFromGesture() {
    if (!S.enabled) return enableFromGesture();
    if (S.officeOpen && (S.status === 'paused' || S.status === 'locked' || S.status === 'unavailable')) return enableFromGesture();
    disable();
    return getState();
  }

  function nextFromGesture() {
    advance();
    el.removeAttribute('data-id');
    if (shouldPlay()) { stopWatch(); playCurrent(true); }
    else { silence(); if (!S.unlocked) unlockSilently(); setStatus(deriveIdle()); }
    return getState();
  }

  global.OfficeMusic = {
    setOfficeOpen: setOfficeOpen,
    enableFromGesture: enableFromGesture,
    toggleFromGesture: toggleFromGesture,
    nextFromGesture: nextFromGesture,
    getState: getState,
    creditText: CREDIT_KM,          // shown as-is in the ⓘ panel (CC BY 4.0 requirement)
    credits: CREDITS,
    genres: GENRES,
    tracks: TRACKS.map(function (t, i) {
      return { index: i, id: t.id, title: t.title, artist: t.artist, composer: t.artist, performer: t.artist,
               genre: t.genre, license: t.license, source: t.src, remote: t.remote, src: t.src,
               fallback: t.fallback || null, durationHint: t.dur };
    }),
    /* read-only view of the shuffle: what the current cycle plays and where we are */
    order: function () {
      return { cursor: CURSOR, ids: ORDER.map(function (i) { return TRACKS[i].id; }) };
    }
  };
  S.status = deriveIdle();
  emit(true);
})(window);
