/* =============================================================
   Pochua Winter-office — weather & light layer (effects.js)
   -------------------------------------------------------------
   v15 (winter-office renewal). The v13 engine painted the old greenhouse
   concept art: its snow fell inside a glass-pane mask, its lamp glow sat at
   the pendant light, its city lights showed through the window. The frame
   now shows ten different 4:3 pictures, so nothing in the picture can be
   addressed by coordinate any more. This engine therefore works the way a
   window works: a light, weather and colour grade laid over whatever picture
   is underneath, never inside it.

     sun    warm wash from the upper left, slow dust motes
     cloud  cool veil, two soft drifting shadow bands
     rain   slanted streaks, a faint haze at the bottom, cool veil
     snow   soft flakes with wind drift, a pale veil (and frost at temp <= 0)
     wind   fast dry petals crossing the frame
     night  deep blue veil, a few stars high in the frame

   API (unchanged, app.js needs nothing else)
     GreenhouseFX.set({ mode, wind, isDay, active, intensity, temp, time, fit })
     .get() .init(canvasOrSelector) .pause() .resume() .destroy() .stats() .phase()
   Old-WebKit rule: plain ES5 (Safari 12, iPad mini 2) — no ?., ??, arrow
   functions, classes or post-2018 builtins.
   ============================================================= */
(function (global) {
  'use strict';
  if (global.GreenhouseFX && global.GreenhouseFX.__v) return;

  var MODES = ['sun', 'cloud', 'rain', 'snow', 'wind', 'night'];
  var ALIAS = {
    clear: 'sun', sunny: 'sun', fair: 'sun', sun: 'sun',
    clouds: 'cloud', cloudy: 'cloud', overcast: 'cloud', fog: 'cloud', mist: 'cloud', haze: 'cloud', dust: 'cloud',
    drizzle: 'rain', shower: 'rain', showers: 'rain', storm: 'rain', thunder: 'rain', thunderstorm: 'rain',
    sleet: 'snow', windy: 'wind', breeze: 'wind', gust: 'wind',
    moon: 'night', dark: 'night'
  };
  var PALE = [[255, 255, 255], [255, 246, 250], [244, 248, 255]];
  var WARM = [[255, 219, 204], [255, 236, 214], [255, 228, 236]];

  var opts = {
    mode: 'sun', wind: 2, isDay: true, active: true, intensity: 0.7,
    temp: null, season: 'auto', quality: 'auto', fit: 'cover', time: null
  };
  var canvas = null, ctx = null, dpr = 1, cw = 0, ch = 0;
  var raf = 0, last = 0, running = false, started = false;
  var dots = null;                        // soft round sprite (pre-rendered)
  var rain = [], snow = [], motes = [], petals = [], stars = [], bands = [];
  var veil = { r: 0, g: 0, b: 0, a: 0 }, veilTarget = { r: 255, g: 255, b: 255, a: 0 };
  var phase = { mode: 'sun', isDay: true, intensity: 0.7, wind: 2 };
  var frames = 0, fpsAt = 0, fps = 0;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[(Math.random() * a.length) | 0]; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rgba(c, a) { return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + clamp(a, 0, 1).toFixed(3) + ')'; }

  /* ---------------- canvas ---------------- */
  function resolve(el) {
    if (!el) return null;
    if (typeof el === 'string') return document.querySelector(el);
    return el;
  }

  function sprite() {
    var s = 64, c = document.createElement('canvas');
    c.width = s; c.height = s;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, s, s);
    dots = c;
  }

  function measure() {
    if (!canvas) return;
    var w = canvas.clientWidth || canvas.offsetWidth || 0;
    var h = canvas.clientHeight || canvas.offsetHeight || 0;
    if (!w || !h) return;
    var max = 2;
    dpr = Math.min(global.devicePixelRatio || 1, max);
    var pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (pw === cw && ph === ch) return;
    var resized = cw && ch;
    cw = pw; ch = ph;
    canvas.width = pw; canvas.height = ph;
    if (resized || !started) seed();
  }

  function seed() {
    var i, area = (cw * ch) / (1024 * 768);
    area = clamp(area, 0.45, 1.6);
    rain = []; snow = []; motes = []; petals = []; stars = []; bands = [];
    for (i = 0; i < Math.round(90 * area); i++) {
      rain.push({ x: rnd(0, cw), y: rnd(0, ch), l: rnd(0.035, 0.11) * ch, v: rnd(1.5, 2.6), a: rnd(0.18, 0.5) });
    }
    for (i = 0; i < Math.round(70 * area); i++) {
      snow.push({ x: rnd(0, cw), y: rnd(0, ch), r: rnd(0.004, 0.013) * ch, v: rnd(0.18, 0.55), sw: rnd(0.4, 1.6), ph: rnd(0, 6.28), a: rnd(0.35, 0.9) });
    }
    for (i = 0; i < Math.round(22 * area); i++) {
      motes.push({ x: rnd(0, cw), y: rnd(0, ch), r: rnd(0.002, 0.006) * ch, v: rnd(0.06, 0.22), ph: rnd(0, 6.28), a: rnd(0.12, 0.38) });
    }
    for (i = 0; i < Math.round(16 * area); i++) {
      petals.push({ x: rnd(0, cw), y: rnd(0, ch), r: rnd(0.004, 0.01) * ch, v: rnd(0.9, 2.1), ph: rnd(0, 6.28), a: rnd(0.25, 0.6), c: pick(WARM) });
    }
    for (i = 0; i < Math.round(28 * area); i++) {
      stars.push({ x: rnd(0, cw), y: rnd(0, ch * 0.55), r: rnd(0.0012, 0.0032) * ch, ph: rnd(0, 6.28), sp: rnd(0.0006, 0.0018) });
    }
    for (i = 0; i < 2; i++) {
      bands.push({ x: rnd(-0.3, 0.9) * cw, y: rnd(0.05, 0.8) * ch, r: rnd(0.45, 0.85) * ch, v: rnd(0.02, 0.06) });
    }
  }

  /* ---------------- per-mode grade ---------------- */
  function grade(mode, isDay) {
    var t = { sun: [255, 246, 232, 0.05], cloud: [206, 214, 222, 0.13], rain: [188, 200, 214, 0.19],
              snow: [244, 248, 255, 0.08], wind: [255, 238, 224, 0.04], night: [24, 38, 74, 0.42] };
    var g = t[mode] || t.sun;
    veilTarget.r = g[0]; veilTarget.g = g[1]; veilTarget.b = g[2];
    veilTarget.a = g[3] * (isDay === false && mode !== 'night' ? 1.35 : 1);
    if (mode === 'night') veilTarget.a = 0.42;
  }

  /* ---------------- frame ---------------- */
  function draw(ts) {
    if (!running || !ctx) return;
    if (!last) last = ts;
    var dt = Math.min(80, ts - last); last = ts;
    var k = dt / 1000;

    veil.r = lerp(veil.r, veilTarget.r, 0.08);
    veil.g = lerp(veil.g, veilTarget.g, 0.08);
    veil.b = lerp(veil.b, veilTarget.b, 0.08);
    veil.a = lerp(veil.a, veilTarget.a, 0.08);

    ctx.clearRect(0, 0, cw, ch);

    var mode = phase.mode, wind = clamp(phase.wind, -14, 14), inten = clamp(phase.intensity, 0, 1);
    var day = phase.isDay !== false;
    var drift = wind * 0.06;

    // light wash / colour grade
    if (veil.a > 0.004) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(' + (veil.r | 0) + ',' + (veil.g | 0) + ',' + (veil.b | 0) + ',' + veil.a.toFixed(3) + ')';
      ctx.fillRect(0, 0, cw, ch);
    }

    if (mode === 'sun' || mode === 'cloud' || mode === 'wind') {
      // warm light from the upper left (day) or a cool sheen (night)
      var lw = cw * 0.85, lh = ch * 0.85;
      var g = ctx.createRadialGradient(-cw * 0.05, -ch * 0.1, 0, -cw * 0.05, -ch * 0.1, lw);
      var warm = day ? 'rgba(255,238,205,0.34)' : 'rgba(190,208,255,0.20)';
      g.addColorStop(0, warm);
      g.addColorStop(0.55, day ? 'rgba(255,238,205,0.10)' : 'rgba(190,208,255,0.07)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, lw, lh * 1.1);
    }

    if (mode === 'cloud') {
      for (var b = 0; b < bands.length; b++) {
        var bd = bands[b];
        bd.x += bd.v * k * cw * 0.06;
        if (bd.x - bd.r > cw) bd.x = -bd.r;
        var bg = ctx.createRadialGradient(bd.x, bd.y, 0, bd.x, bd.y, bd.r);
        bg.addColorStop(0, 'rgba(120,134,148,0.16)');
        bg.addColorStop(1, 'rgba(120,134,148,0)');
        ctx.fillStyle = bg;
        ctx.fillRect(bd.x - bd.r, bd.y - bd.r, bd.r * 2, bd.r * 2);
      }
    }

    if (mode === 'rain') {
      ctx.strokeStyle = 'rgba(214,226,238,0.55)';
      ctx.lineWidth = Math.max(1, ch * 0.0012);
      var n = Math.round(rain.length * (0.45 + inten * 0.55));
      for (var i = 0; i < n; i++) {
        var r = rain[i];
        r.y += r.v * (0.5 + inten) * ch * 0.012 * (k * 60 / 16);
        r.x += drift * ch * 0.02 * (k * 60 / 16) * 0.35;
        if (r.y > ch + r.l) { r.y = -r.l; r.x = rnd(0, cw); }
        if (r.x > cw + 40) r.x = -40; else if (r.x < -40) r.x = cw + 40;
        ctx.globalAlpha = r.a * (0.5 + inten * 0.5);
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x + drift * r.l * 0.5, r.y + r.l);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // haze at the bottom
      var hz = ctx.createLinearGradient(0, ch * 0.72, 0, ch);
      hz.addColorStop(0, 'rgba(232,240,248,0)');
      hz.addColorStop(1, 'rgba(232,240,248,' + (0.16 * inten).toFixed(3) + ')');
      ctx.fillStyle = hz;
      ctx.fillRect(0, ch * 0.72, cw, ch * 0.28);
    }

    if (mode === 'snow') {
      var m = Math.round(snow.length * (0.45 + inten * 0.55));
      for (var s = 0; s < m; s++) {
        var f = snow[s];
        f.ph += 0.012;
        f.y += f.v * (0.6 + inten * 0.6) * ch * 0.012 * (k * 60 / 16);
        f.x += (drift * 0.5 + Math.sin(f.ph) * f.sw * 0.12) * ch * 0.004;
        if (f.y - f.r > ch) { f.y = -f.r; f.x = rnd(0, cw); }
        if (f.x > cw + 20) f.x = -20; else if (f.x < -20) f.x = cw + 20;
        var sz = f.r * 2.6;
        ctx.globalAlpha = f.a * (0.55 + inten * 0.45);
        ctx.drawImage(dots, f.x - sz / 2, f.y - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;
      // frost in the corners when it freezes
      if (typeof phase.temp === 'number' && phase.temp <= 0) {
        var fr = ctx.createRadialGradient(cw * 0.5, ch * 0.5, ch * 0.35, cw * 0.5, ch * 0.5, ch * 0.95);
        fr.addColorStop(0, 'rgba(255,255,255,0)');
        fr.addColorStop(1, 'rgba(226,240,255,0.30)');
        ctx.fillStyle = fr;
        ctx.fillRect(0, 0, cw, ch);
      }
    }

    if (mode === 'wind') {
      var c = Math.round(petals.length * (0.5 + inten * 0.5));
      for (var p = 0; p < c; p++) {
        var pt = petals[p];
        pt.ph += 0.05;
        pt.x += pt.v * (0.6 + Math.abs(wind) * 0.12) * cw * 0.004 + 0.6;
        pt.y += Math.sin(pt.ph) * pt.r * 0.35;
        if (pt.x - pt.r > cw) { pt.x = -pt.r; pt.y = rnd(0, ch); }
        var ps = pt.r * 3;
        ctx.globalAlpha = pt.a;
        ctx.fillStyle = rgba(pt.c, 1);
        ctx.beginPath();
        ctx.ellipse ? ctx.ellipse(pt.x, pt.y, ps * 0.55, ps, pt.ph, 0, 6.2832) : ctx.arc(pt.x, pt.y, ps * 0.7, 0, 6.2832);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    if (mode === 'sun' || mode === 'night') {
      var mn = mode === 'night' ? stars.length : Math.round(motes.length);
      for (var q = 0; q < mn; q++) {
        var o = mode === 'night' ? stars[q] : motes[q];
        var tw = mode === 'night'
          ? 0.35 + 0.65 * Math.abs(Math.sin(ts * o.sp + o.ph))
          : 0.5 + 0.5 * Math.sin(ts * 0.0005 + o.ph);
        if (mode !== 'night') {
          o.y -= o.v * k * ch * 0.08;
          o.x += (drift * 0.4 + Math.sin(o.ph + ts * 0.0003) * 0.2) * ch * 0.004;
          if (o.y + o.r < 0) { o.y = ch + o.r; o.x = rnd(0, cw); }
        }
        var ds = o.r * (mode === 'night' ? 2.4 : 6);
        ctx.globalAlpha = (mode === 'night' ? 0.85 : o.a) * tw;
        ctx.drawImage(dots, o.x - ds / 2, o.y - ds / 2, ds, ds);
      }
      ctx.globalAlpha = 1;
      if (mode === 'night') {
        var nb = ctx.createRadialGradient(cw * 0.8, 0, 0, cw * 0.8, 0, ch * 0.7);
        nb.addColorStop(0, 'rgba(180,205,255,0.16)');
        nb.addColorStop(1, 'rgba(180,205,255,0)');
        ctx.fillStyle = nb;
        ctx.fillRect(0, 0, cw, ch);
      }
    }

    // slow-scrolling film grain keeps the flat illustrations alive
    frames++;
    var t2 = new Date().getTime();
    if (t2 - fpsAt > 1000) { fps = frames; frames = 0; fpsAt = t2; }

    raf = global.requestAnimationFrame(draw);
  }

  function start() {
    if (running) return;
    measure();
    if (!canvas || !ctx) return;
    running = true; started = true; last = 0;
    raf = global.requestAnimationFrame(draw);
  }

  function stop() {
    running = false;
    if (raf && global.cancelAnimationFrame) global.cancelAnimationFrame(raf);
    raf = 0;
    if (ctx && cw) ctx.clearRect(0, 0, cw, ch);
  }

  /* ---------------- public API ---------------- */
  function set(o) {
    o = o || {};
    var mode = o.mode;
    if (typeof mode === 'string') {
      mode = mode.toLowerCase();
      mode = ALIAS[mode] || mode;
      if (MODES.indexOf(mode) < 0) mode = 'sun';
      opts.mode = mode;
    }
    if (typeof o.wind === 'number' && isFinite(o.wind)) opts.wind = o.wind;
    if (typeof o.isDay === 'boolean') opts.isDay = o.isDay;
    if (typeof o.intensity === 'number' && isFinite(o.intensity)) opts.intensity = clamp(o.intensity, 0, 1);
    if ('temp' in o) opts.temp = (typeof o.temp === 'number' && isFinite(o.temp)) ? o.temp : null;
    if ('active' in o) opts.active = !!o.active;

    phase.mode = opts.mode; phase.wind = opts.wind; phase.isDay = opts.isDay;
    phase.intensity = opts.intensity; phase.temp = opts.temp;
    grade(opts.mode, opts.isDay);

    if (!opts.active) { stop(); return get(); }
    if (!canvas) init();
    if (!running) { measure(); start(); } else measure();
    return get();
  }

  function get() {
    return {
      mode: opts.mode, wind: opts.wind, isDay: opts.isDay, active: opts.active,
      intensity: opts.intensity, temp: opts.temp, w: cw, h: ch, running: running, fps: fps
    };
  }

  function init(el) {
    canvas = resolve(el) || document.getElementById('weatherfx');
    if (!canvas) return get();
    ctx = canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx && canvas.getContext) ctx = canvas.getContext('2d');
    if (!dots) sprite();
    measure();
    if (!started) seed();
    grade(opts.mode, opts.isDay);
    if (opts.active) start();
    return get();
  }

  function pause() { stop(); return get(); }
  function resume() { if (opts.active) start(); return get(); }
  function destroy() {
    stop();
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    canvas = null; ctx = null; started = false;
  }

  global.addEventListener('resize', function () {
    if (!canvas) return;
    var oldW = cw, oldH = ch;
    cw = 0; ch = 0;                      // force a re-measure
    measure();
    if (running) { seed(); }
    return oldW && oldH ? true : true;
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop();
    else if (opts.active) { measure(); start(); }
  });

  global.GreenhouseFX = {
    __v: 15,
    set: set,
    get: get,
    init: init,
    pause: pause,
    resume: resume,
    destroy: destroy,
    stats: function () { return { fps: fps, w: cw, h: ch, running: running }; },
    phase: function () { return { mode: phase.mode, isDay: phase.isDay }; }
  };
})(window);
