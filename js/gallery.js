/* =============================================================
   Pochua Winter-office — art slideshow (js/gallery.js)
   -------------------------------------------------------------
   v15 (winter-office renewal): the single greenhouse picture is replaced by
   ten 4:3 pieces from the Pochüa asset package (2026-12-15) — four cartoons,
   four line drawings, and two 4 s motion clips that follow their cartoon.
   v16: the eleven 츄아 (Chua) clips of the same package are added — five 16:9
   brand clips (1280×720, 6 s) that fill the 4:3 stage, and six 9:16 sample
   clips (720×1280) shown as a portrait card on the cream wall. 21 pieces in
   all; the order mixes pictures, 4:3 motion, 16:9 clips and vertical cards so
   no kind ever plays twice in a row.
   v17 (이성근 대표님 요청, 2026-12-15): the six vertical clips are shown in a
   4:5 card instead of 9:16, so the character reads about 1.4× larger. The
   720×1280 clip fills the card width-wise (object-fit: cover) and cover trims
   the pale band above and below the artwork; each card slide carries a
   `focus` (0–100, applied as object-position '50% focus%') measured on the
   clip's frames so the crop keeps the whole character — ears, cherry stem,
   feet, lettering — in all six clips.

   Order (0-README §3, mood alternation, v16):
     cartoon_01 → chua_01 → lineart_01 → chua_v01 → motion_01 → chua_02
     → cartoon_02 → chua_v02 → lineart_02 → chua_03 → chua_v03 → cartoon_03
     → lineart_03 → chua_04 → chua_v04 → motion_02 → cartoon_04 → chua_v05
     → lineart_04 → chua_05 → chua_v06 (repeat)

   Geometry (v16/v17): a 16:9 clip is drawn whole inside the 4:3 stage on a
   #FAF5E8 wall (its own cream background, so the bands read as part of the
   picture), and a vertical clip sits in a rounded 4:5 card (v17; 9:16 in v16;
   css/style.css sizes it from the 4:3 stage) in the middle of the same wall.
   Nothing is stretched. The pictures and the 16:9 clips are never cropped;
   only a vertical clip's pale headroom/tailroom is trimmed by its `focus`.

   Timing: 45 s per piece, 1.2 s crossfade. Two layers only (old iPads), so
   the incoming piece is built in the hidden layer and revealed once its
   pixels (or its video's first frame) are ready. The next piece starts
   loading 3 s before it is due, the rest of the set on demand — the frame
   must boot fast on an iPad mini 2.

   Video pieces: <video muted autoplay loop playsinline webkit-playsinline> with
   no audio track; if a clip cannot play (old WebKit codec, 404) the layer falls
   back to the GIF of the same clip (v15 4:3 motion) or to its poster JPG
   (v16 chua clips), so a card is never empty.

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
  var CH = 'assets/chua/';
  var CHV = 'assets/chua/vertical/';
  var CHP = 'assets/chua/posters/';

  /* type: image | motion (4:3 clip) | clip (16:9 fills the stage)
           | card (vertical clip in the 4:5 card on the cream wall) */
  var SLIDES = [
    { id: 'cartoon-01', type: 'image', src: IMG + 'cartoon_01.jpg', poster: IMG + 'cartoon_01.jpg',
      label: '데스크 위에서 통통 튀는 포츄아 제품' },
    { id: 'chua-01', type: 'clip', src: CH + 'chua_01_winter_cocoa.mp4', poster: CHP + 'chua_01_winter_cocoa.jpg',
      label: '츄아 겨울 코코아 한 모금 (가로 영상)' },
    { id: 'lineart-01', type: 'image', src: IMG + 'lineart_01.jpg', poster: IMG + 'lineart_01.jpg',
      label: '크림 페이퍼 위 한 줄 드로잉과 수채화' },
    { id: 'chua-v01', type: 'card', focus: 62, src: CHV + 'v01_cold_snow_222783.mp4', poster: CHP + 'v01_cold_snow_222783.jpg',
      label: '눈밭 포켓 속 체리 츄아 (세로 영상)' },
    { id: 'motion-01', type: 'motion', src: MO + 'cartoon_motion_01_43.mp4', gif: MO + 'cartoon_motion_01_43.gif',
      poster: IMG + 'cartoon_01.jpg', label: '통통 튀는 제품 (움직이는 컷)' },
    { id: 'chua-02', type: 'clip', src: CH + 'chua_02_lip_essence_pop.mp4', poster: CHP + 'chua_02_lip_essence_pop.jpg',
      label: '츄아 립에센스 팝, 6종 캡슐 (가로 영상)' },
    { id: 'cartoon-02', type: 'image', src: IMG + 'cartoon_02.jpg', poster: IMG + 'cartoon_02.jpg',
      label: '코트 포켓에서 쏙 나와 손 흔드는 컷' },
    { id: 'chua-v02', type: 'card', focus: 50, src: CHV + 'v02_pocket_blanket_222784.mp4', poster: CHP + 'v02_pocket_blanket_222784.jpg',
      label: '포켓 이불 속 체리 츄아 (세로 영상)' },
    { id: 'lineart-02', type: 'image', src: IMG + 'lineart_02.jpg', poster: IMG + 'lineart_02.jpg',
      label: '책 더미와 머그컵, 유칼립투스 라인 드로잉' },
    { id: 'chua-03', type: 'clip', src: CH + 'chua_03_snowman_play.mp4', poster: CHP + 'chua_03_snowman_play.jpg',
      label: '츄아 눈사람 놀이 (가로 영상)' },
    { id: 'chua-v03', type: 'card', focus: 50, src: CHV + 'v03_cherry_swing_222785.mp4', poster: CHP + 'v03_cherry_swing_222785.jpg',
      label: '체리 꼭지 그네 타는 츄아 (세로 영상)' },
    { id: 'cartoon-03', type: 'image', src: IMG + 'cartoon_03.jpg', poster: IMG + 'cartoon_03.jpg',
      label: '체리와 리본, 레이스 키치 무드의 두 병' },
    { id: 'lineart-03', type: 'image', src: IMG + 'lineart_03.jpg', poster: IMG + 'lineart_03.jpg',
      label: '리본 묶은 병과 체리 접시, 드라이플라워' },
    { id: 'chua-04', type: 'clip', src: CH + 'chua_04_citypop_groove.mp4', poster: CHP + 'chua_04_citypop_groove.jpg',
      label: '츄아 시티팝 그루브 (가로 영상)' },
    { id: 'chua-v04', type: 'card', focus: 49, src: CHV + 'v04_line_walk_222786.mp4', poster: CHP + 'v04_line_walk_222786.jpg',
      label: '7종 츄아 손잡고 걷기 (세로 영상)' },
    { id: 'motion-02', type: 'motion', src: MO + 'cartoon_motion_02_43.mp4', gif: MO + 'cartoon_motion_02_43.gif',
      poster: IMG + 'cartoon_04.jpg', label: '눈 내리는 창가에서 손 흔들기 (움직이는 컷)' },
    { id: 'cartoon-04', type: 'image', src: IMG + 'cartoon_04.jpg', poster: IMG + 'cartoon_04.jpg',
      label: '눈 내리는 창가 서재, 목도리 두른 제품' },
    { id: 'chua-v05', type: 'card', focus: 57, src: CHV + 'v05_pocket_cup_222789.mp4', poster: CHP + 'v05_pocket_cup_222789.jpg',
      label: '포켓 컵에 모여 웃는 7종 츄아 (세로 영상)' },
    { id: 'lineart-04', type: 'image', src: IMG + 'lineart_04.jpg', poster: IMG + 'lineart_04.jpg',
      label: '아치 창가의 겨울 설경 수채화' },
    { id: 'chua-05', type: 'clip', src: CH + 'chua_05_goodnight_pocket.mp4', poster: CHP + 'chua_05_goodnight_pocket.jpg',
      label: '츄아 굿나잇 포켓 (가로 영상)' },
    { id: 'chua-v06', type: 'card', focus: 57, src: CHV + 'v06_pocket_cup_b_222792.mp4', poster: CHP + 'v06_pocket_cup_b_222792.jpg',
      label: '포켓 컵 속 7종 츄아, 다른 테이크 (세로 영상)' }
  ];

  var DWELL = 45000;         // ms per piece (0-README §3)
  var FADE = 1200;           // crossfade
  var EARLY = 3000;          // start loading the next piece this long before it is due
  var EARLY_CLIP = 15000;    // a clip is 1–3 MB: start it well before it is due
  var MIN_DWELL = 1500;      // QA: says how short setDwell() may go

  var host = null, layers = [], front = 0;
  var index = 0, timer = 0, earlyTimer = 0, clearTimer = 0;
  var gen = 0;               // bumped by every show(): a stale paint never reveals
  var paintLayer = null;     // the layer a pending paint is filling (never cleared)
  var active = false, started = false, ready = false;
  var mode = 'img';          // how the current piece is shown: img | video | gif
  var preloaded = {};

  function now() { return new Date().getTime(); }

  /* the visible layer, or a card frame inside it (a 9:16 clip's <video> is
     nested one level deeper than a full-stage clip) */
  function inFront(v) {
    var p = v;
    while (p) {
      if (p === layers[front]) return true;
      p = p.parentNode;
    }
    return false;
  }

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
    v.autoplay = true;
    v.setAttribute('muted', '');
    v.setAttribute('autoplay', '');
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

    if (s.type === 'motion' || s.type === 'clip' || s.type === 'card') {
      // a vertical clip sits in a rounded 4:5 card on the cream wall; the
      // other clips are drawn whole in the stage itself
      var box = layer;
      if (s.type === 'card') {
        var card = document.createElement('div');
        card.className = 'chua-card';
        box = document.createElement('div');
        box.className = 'chua-frame';
        card.appendChild(box);
        layer.appendChild(card);
      }
      var v = buildVideo(s);
      node = v;
      // v17: the 4:5 card trims the clip's pale headroom/tailroom, and each
      // card slide's focus (0 = top, 100 = bottom) keeps the whole character
      // inside the card — see the card slides above
      var focusPos = '50% ' + (typeof s.focus === 'number' ? s.focus : 50) + '%';
      v.style.objectPosition = focusPos;
      box.appendChild(v);
      // the MP4 cannot be decoded/played here: use the GIF of the same clip,
      // then the poster still (the chua clips have a poster JPG only)
      var still = function (src, how) {
        if (settled) return;
        var g = buildImage(src);
        g.className = 'clip-still';
        // the still of a card clip gets the same 4:5 crop as its video
        if (s.type === 'card') {
          g.style.objectFit = 'cover';
          g.style.objectPosition = focusPos;
        }
        box.innerHTML = '';
        box.appendChild(g);
        node = g;
        g.onload = function () { finish(how); };
        g.onerror = function () { finish(how); };
        if (g.complete) finish(how);
      };
      var toFallback = function () {
        if (settled) return;
        if (s.gif) still(s.gif, 'gif');
        else still(s.poster, 'img');
      };
      v.addEventListener('canplay', function () { playVideo(v); finish('video'); });
      v.addEventListener('loadeddata', function () { if (!settled) { playVideo(v); finish('video'); } });
      v.addEventListener('error', toFallback);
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

  /* layer classes: the piece's kind decides how it is drawn (full stage,
     cream wall, portrait card) — see the v16 block in css/style.css */
  function layerClass(i, frontFlag, noFade) {
    var t = slide(i), c = 'slide';
    if (frontFlag) c += ' is-front';
    if (noFade) c += ' no-fade';
    if (t.type === 'clip') c += ' clip';
    else if (t.type === 'card') c += ' card';
    return c;
  }

  /* ---------------- rotation ---------------- */
  function show(i, instant) {
    var back = layers[1 - front], prev = layers[front];
    var target = slide(i);
    index = i;
    // Only the newest show() may flip the layers. next() twice inside one
    // paint (the crossfade plus a slow clip's first frame) would otherwise
    // reveal the same layer twice and leave an empty one on screen.
    var mine = ++gen;
    paintLayer = back;
    var reveal = function () {
      if (mine !== gen) return;
      paintLayer = null;
      back.className = layerClass(i, true, instant);
      prev.className = 'slide';
      ready = true;
      if (host) host.setAttribute('data-slide', target.id);
      // stop the piece that just left (its video keeps playing otherwise)
      var vids = prev.getElementsByTagName('video'), k;
      for (k = 0; k < vids.length; k++) { try { vids[k].pause(); } catch (e) {} }
      clearTimeout(clearTimer);
      clearTimer = setTimeout(function () {
        // only empty a layer that is neither on screen nor being painted right
        // now (a clip whose first frame is still loading must not be wiped)
        if (prev !== layers[front] && prev !== paintLayer) prev.innerHTML = '';
      }, FADE + 400);
      front = 1 - front;
      emit();
      arm();
    };

    var painted = false;
    var onPainted = function () {
      if (painted || mine !== gen) return;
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
    if (s.type === 'motion' || s.type === 'clip' || s.type === 'card') {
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
    var lead = (slide(index + 1).type === 'image') ? EARLY : EARLY_CLIP;
    earlyTimer = setTimeout(function () { preload(index + 1); }, Math.max(0, DWELL - lead));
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
    paintLayer = a;
    paint(a, 0, function () {
      paintLayer = null;
      a.className = layerClass(0, true, true);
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
    for (k = 0; k < vids.length; k++) { if (inFront(vids[k])) playVideo(vids[k]); }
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
      else if (active && inFront(vids[k])) playVideo(vids[k]);
    }
  });

  global.OfficeGallery = {
    __v: 2,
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
