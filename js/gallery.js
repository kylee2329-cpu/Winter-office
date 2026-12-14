/* =============================================================
   Pochua Winter-office — art slideshow (js/gallery.js)
   -------------------------------------------------------------
   v15 (winter-office renewal): the single greenhouse picture is replaced by
   ten 4:3 pieces from the Pochüa asset package (2026-12-15) — four cartoons,
   four line drawings, and two 4 s motion clips that follow their cartoon.

   Order (0-README §3, mood alternation):
     cartoon_01 → motion_01 → lineart_01 → cartoon_02 → lineart_02
     → cartoon_03 → motion_02 → lineart_03 → cartoon_04 → lineart_04 (repeat)

   Timing: 45 s per piece, 1.2 s crossfade. Two layers only (old iPads), so
   the incoming piece is built in the hidden layer and revealed once its
   pixels (or its video's first frame) are ready. The next piece starts
   loading 3 s before it is due, the rest of the set on demand — the frame
   must boot fast on an iPad mini 2.

   Motion clips: <video muted playsinline webkit-playsinline loop> with no
   audio track; if the clip cannot play (old WebKit codec, 404) the layer
   falls back to the GIF of the same clip, then to its poster JPG.

   Sleeping (office closed) pauses the rotation and any playing video: the
   frame keeps the last picture under the sleep curtain.

   Public API (window.OfficeGallery)
     start() · stop() · setActive(bool) · next() · setDwell(ms) · getState()
     window 'officegallerychange' CustomEvent, detail = { state, poster }
   Old-WebKit rule: no ?., no ??, no arrow functions, no CSS aspect-ratio —
   this file is plain ES5 like js/audio.js (Safari 12 on an iPad mini 2).
   ============================================================= */
(function (global) {
  'use strict';
  if (global.OfficeGallery && global.OfficeGallery.__v) return;

  var IMG = 'assets/images/wo/';
  var MO = 'assets/motion/wo/';

  var SLIDES = [
    { id: 'cartoon-01', type: 'image', src: IMG + 'cartoon_01.jpg', poster: IMG + 'cartoon_01.jpg',
      label: '데스크 위에서 통통 튀는 포츄아 제품' },
    { id: 'motion-01', type: 'motion', src: MO + 'cartoon_motion_01_43.mp4', gif: MO + 'cartoon_motion_01_43.gif',
      poster: IMG + 'cartoon_01.jpg', label: '통통 튀는 제품 (움직이는 컷)' },
    { id: 'lineart-01', type: 'image', src: IMG + 'lineart_01.jpg', poster: IMG + 'lineart_01.jpg',
      label: '크림 페이퍼 위 한 줄 드로잉과 수채화' },
    { id: 'cartoon-02', type: 'image', src: IMG + 'cartoon_02.jpg', poster: IMG + 'cartoon_02.jpg',
      label: '코트 포켓에서 쏙 나와 손 흔드는 컷' },
    { id: 'lineart-02', type: 'image', src: IMG + 'lineart_02.jpg', poster: IMG + 'lineart_02.jpg',
      label: '책 더미와 머그컵, 유칼립투스 라인 드로잉' },
    { id: 'cartoon-03', type: 'image', src: IMG + 'cartoon_03.jpg', poster: IMG + 'cartoon_03.jpg',
      label: '체리와 리본, 레이스 키치 무드의 두 병' },
    { id: 'motion-02', type: 'motion', src: MO + 'cartoon_motion_02_43.mp4', gif: MO + 'cartoon_motion_02_43.gif',
      poster: IMG + 'cartoon_04.jpg', label: '눈 내리는 창가에서 손 흔들기 (움직이는 컷)' },
    { id: 'lineart-03', type: 'image', src: IMG + 'lineart_03.jpg', poster: IMG + 'lineart_03.jpg',
      label: '리본 묶은 병과 체리 접시, 드라이플라워' },
    { id: 'cartoon-04', type: 'image', src: IMG + 'cartoon_04.jpg', poster: IMG + 'cartoon_04.jpg',
      label: '눈 내리는 창가 서재, 목도리 두른 제품' },
    { id: 'lineart-04', type: 'image', src: IMG + 'lineart_04.jpg', poster: IMG + 'lineart_04.jpg',
      label: '아치 창가의 겨울 설경 수채화' }
  ];

  var DWELL = 45000;         // ms per piece (0-README §3)
  var FADE = 1200;           // crossfade
  var EARLY = 3000;          // start loading the next piece this long before it is due
  var MIN_DWELL = 1500;      // QA: says how short setDwell() may go

  var host = null, layers = [], front = 0;
  var index = 0, timer = 0, earlyTimer = 0, clearTimer = 0;
  var active = false, started = false, ready = false;
  var mode = 'img';          // how the current piece is shown: img | video | gif
  var preloaded = {};

  function now() { return new Date().getTime(); }

  function slide(i) { return SLIDES[((i % SLIDES.length) + SLIDES.length) % SLIDES.length]; }

  function emit() {
    var st = getState();
    try {
      global.dispatchEvent(new CustomEvent('officegallerychange', { detail: { state: st, poster: slide(index).poster } }));
    } catch (e) {}
  }

  function getState() {
    var s = slide(index);
    return {
      index: index, id: s.id, type: s.type, label: s.label, mode: mode,
      active: active, started: started, ready: ready,
      count: SLIDES.length, dwell: DWELL, fade: FADE,
      poster: s.poster,
      ids: (function () { var a = [], i; for (i = 0; i < SLIDES.length; i++) a.push(SLIDES[i].id); return a; })()
    };
  }

  /* ---------------- element builders ---------------- */
  function buildImage(src, cls) {
    var img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.setAttribute('draggable', 'false');
    if (cls) img.className = cls;
    img.src = src;
    return img;
  }

  function buildVideo(s) {
    var v = document.createElement('video');
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.setAttribute('loop', '');
    v.setAttribute('preload', 'auto');
    v.setAttribute('poster', s.poster);
    v.setAttribute('aria-hidden', 'true');
    v.src = s.src;
    return v;
  }

  /* iOS 12 has no video.play() promise; treat it as fire-and-forget */
  function playVideo(v) {
    try {
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  /* ---------------- painting one layer ---------------- */
  function paint(layer, i, done) {
    var s = slide(i), settled = false, node = null;
    var finish = function (how) {
      if (settled) return;
      settled = true;
      mode = how;
      done(how, node);
    };
    layer.innerHTML = '';

    if (s.type === 'motion') {
      var v = buildVideo(s);
      node = v;
      layer.appendChild(v);
      var toGif = function () {
        if (settled) return;
        // the MP4 cannot be decoded/played here: use the GIF of the same clip
        var g = buildImage(s.gif);
        layer.innerHTML = '';
        layer.appendChild(g);
        node = g;
        g.onload = function () { finish('gif'); };
        g.onerror = function () { fallbackStill(); };
        if (g.complete) finish('gif');
      };
      var fallbackStill = function () {
        if (settled) return;
        var p = buildImage(s.poster);
        layer.innerHTML = '';
        layer.appendChild(p);
        node = p;
        p.onload = function () { finish('img'); };
        if (p.complete) finish('img');
      };
      v.addEventListener('canplay', function () { playVideo(v); finish('video'); });
      v.addEventListener('loadeddata', function () { if (!settled) { playVideo(v); finish('video'); } });
      v.addEventListener('error', toGif);
      playVideo(v);                       // muted + playsinline: allowed without a gesture
      return;
    }

    var img = buildImage(s.src);
    node = img;
    layer.appendChild(img);
    img.onload = function () { finish('img'); };
    img.onerror = function () { finish('img'); };
    if (img.complete && img.naturalWidth) finish('img');
  }

  /* ---------------- rotation ---------------- */
  function show(i, instant) {
    var back = layers[1 - front], prev = layers[front];
    var target = slide(i);
    index = i;
    var reveal = function () {
      if (instant) {
        back.className = 'slide is-front no-fade';
        prev.className = 'slide';
      } else {
        back.className = 'slide is-front';
        prev.className = 'slide';
      }
      ready = true;
      if (host) host.setAttribute('data-slide', target.id);
      // stop the piece that just left (its video keeps playing otherwise)
      var vids = prev.getElementsByTagName('video'), k;
      for (k = 0; k < vids.length; k++) { try { vids[k].pause(); } catch (e) {} }
      clearTimeout(clearTimer);
      clearTimer = setTimeout(function () {
        // only empty the layer that is no longer on screen
        if (prev !== layers[front]) prev.innerHTML = '';
      }, FADE + 400);
      front = 1 - front;
      emit();
      arm();
    };

    var painted = false;
    var onPainted = function () {
      if (painted) return;
      painted = true;
      // one paint after the element exists, so the fade has a start value
      setTimeout(reveal, instant ? 0 : 60);
    };
    paint(back, i, onPainted);
    // never wait forever on a slow 1.9 MB GIF or a dead video
    setTimeout(onPainted, 6000);
  }

  function preload(i) {
    var s = slide(i);
    if (preloaded[s.id]) return;
    preloaded[s.id] = true;
    if (s.type === 'motion') {
      var v = buildVideo(s);            // detached: warms the HTTP cache only
      v.preload = 'auto';
      try { v.load(); } catch (e) {}
      return;
    }
    var img = new Image();
    img.src = s.src;
  }

  function arm() {
    clearTimeout(timer); clearTimeout(earlyTimer);
    if (!active) return;
    earlyTimer = setTimeout(function () { preload(index + 1); }, Math.max(0, DWELL - EARLY));
    timer = setTimeout(function () {
      if (!active) return;
      show(index + 1, false);
    }, DWELL);
  }

  function start() {
    if (started) return getState();
    host = document.getElementById('gallery');
    if (!host) return getState();
    started = true;
    host.innerHTML = '';               // drop the first-paint placeholder picture
    var a = document.createElement('div'), b = document.createElement('div');
    a.className = 'slide';
    b.className = 'slide';
    host.appendChild(a);
    host.appendChild(b);
    layers = [a, b];
    front = 0;
    // the first picture must be on screen immediately (no fade from blank)
    index = 0;
    paint(a, 0, function () {
      a.className = 'slide is-front no-fade';
      ready = true;
      front = 0;
      host.setAttribute('data-slide', SLIDES[0].id);
      emit();
      if (active) { preload(1); arm(); }
    });
    return getState();
  }

  function stop() {
    clearTimeout(timer); clearTimeout(earlyTimer); clearTimeout(clearTimer);
    var vids = host ? host.getElementsByTagName('video') : [], k;
    for (k = 0; k < vids.length; k++) { try { vids[k].pause(); } catch (e) {} }
    active = false;
  }

  function setActive(on) {
    on = !!on;
    if (!started && on) start();
    if (on === active) { if (on) preload(index + 1); return getState(); }
    active = on;
    if (!on) { stop(); active = false; emit(); return getState(); }
    // waking up: resume a paused motion piece, then keep rotating
    var vids = host ? host.getElementsByTagName('video') : [], k;
    for (k = 0; k < vids.length; k++) { if (vids[k].parentNode === layers[front]) playVideo(vids[k]); }
    arm();
    emit();
    return getState();
  }

  function next() {
    show(index + 1, false);
    return getState();
  }

  function setDwell(ms) {
    DWELL = Math.max(MIN_DWELL, Number(ms) || DWELL);
    if (active) arm();
    emit();
    return getState();
  }

  /* moving the frame to the background must not keep decoding video */
  document.addEventListener('visibilitychange', function () {
    var vids = host ? host.getElementsByTagName('video') : [], k;
    for (k = 0; k < vids.length; k++) {
      if (document.hidden) { try { vids[k].pause(); } catch (e) {} }
      else if (active && vids[k].parentNode === layers[front]) playVideo(vids[k]);
    }
  });

  global.OfficeGallery = {
    __v: 1,
    start: start,
    stop: stop,
    setActive: setActive,
    next: next,
    setDwell: setDwell,
    getState: getState,
    slides: function () {
      var a = [], i;
      for (i = 0; i < SLIDES.length; i++) {
        a.push({ index: i, id: SLIDES[i].id, type: SLIDES[i].type, src: SLIDES[i].src,
                 gif: SLIDES[i].gif || null, poster: SLIDES[i].poster, label: SLIDES[i].label });
      }
      return a;
    }
  };
})(window);
