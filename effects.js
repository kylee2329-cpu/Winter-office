/*!
 * Pochua Greenhouse FX (effects.js) - Canvas 2D weather & light layer
 * Scene: pochua-02-lake-greenhouse.png (design space 1920x1080, 16:9)
 *
 * Usage
 *   <canvas id="weatherfx"></canvas>   (absolutely positioned over the 16:9 scene)
 *   <script src="effects.js"></script>
 *   GreenhouseFX.set({ mode:'rain', wind:4, isDay:true, active:true, intensity:0.8 });
 *
 * Options (all optional, merged):
 *   mode       'sun'|'cloud'|'rain'|'snow'|'wind'|'night'  (aliases: clear, clouds, fog, drizzle, storm, thunder, sleet, windy ...)
 *   wind       wind speed m/s (negative = blowing to the left). default 2
 *   isDay      true|false|null  (null = follow KST sunrise/sunset)
 *   active     false = stop + clear canvas
 *   intensity  0..1 precipitation / effect strength (default 0.7)
 *   temp       deg C (<=0 adds frost on the glass)
 *   thunder    'auto'|true|false (auto: storm/thunder mode or intensity>=0.85)
 *   season     'auto'|'spring'|'summer'|'autumn'|'winter' (wind particle palette)
 *   quality    'auto'|'high'|'medium'|'low'
 *   fit        'cover'|'contain'|'fill'  (how the 1920x1080 scene is fitted into the canvas; match your CSS)
 *   background null | url | HTMLImageElement : if given, the canvas paints the scene itself and grades it
 *              with true multiply/screen blending. Otherwise it is a transparent overlay (alpha grading).
 *   time       null(live KST) | Date | ms | 'HH:MM' (preview a KST time of day)
 *   timeScale  preview speed multiplier for time (e.g. 600 = 10 min per second)
 *   lamp       'auto'|0..1   pendant lamp level
 *   petals     true|false     ambient petals in calm weather
 *   fps        0(auto) or a cap
 *   debug      true = draw glass mask / product protect areas
 * Other API: GreenhouseFX.get(), .stats(), .phase(), .init(canvasOrSelector), .pause(), .resume(), .destroy()
 */
(function (global) {
  'use strict';
  if (global.GreenhouseFX && global.GreenhouseFX.__v) return;

  /* ------------------------------------------------------------------ constants */
  var DW = 1920, DH = 1080, MW = 960, MH = 540;
  // Glass mask (half resolution, run-length varint, base64): window glass panes of the design image,
  // with mullions, roof bars, the arched niche, hanging vine leaves and the cherry-blossom branch removed.
  var MASK_RLE = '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Cgf9BPEBCwMVCgEKBAUJB/4E8gELAw0BBhYCBgkG/wTsAQEFDAMMAQYYAQYIBYAF6wEDAw4DCwEGFgcDCAMJAfcE6wEDAw8CCwEHFAkDBgSBBesBAwMPAwkCCBQIBAUFgAXrAQMEEAEJAggTAQEDAQIFBgOBBesBAw8GAQgCCQICDQMBAQEEAwgBggXrAQQLAgIOAg4LAQEDAQYBCQGCBesBBAgVAg8IDQGNBesBBAYXAg8HDQGOBewBAwUYAg8BAwOcBe0BAQIBARoCFgEDAZcF7AEgAhoBlwXrARcBCgEZAZgF6wEUBgEBLgGKBesBEQQCAjACigXsAQ0BAQQEATACCAGBBe0BCwYIATcBgQXvAQEBBwY/A4AF8QEHBkEBgAXyAQUHwgX/AcEF/gEBAjsCggX9AQMBLwEBAQgECQH3BP0BMwQJAQgD9wT6ATYDEgT3BPkBNwONBfkBBwEMAbIF+QEGAcAF+gEEAcEF/AEBA8AF/wHBBf4BwgX9AQEBwQX8AcQF+wEDAcEF+gEEAsAF+wECA8AFgQIEAkUB8wSDAgEDPQP5BIYCPgP5BIYCLQIPAvoEhgIuAQ8D+QSHAhQDAQISAQ8E+QSIAhAKDgQQA/kEiQIOCwsBAQSNBYoCDAUSBo0FjgIHBRQFjQWOArIFhwK5BfwBxAXxAc8F5gHaBd0B4wXXAekF0QHvBcsB9QXGAfoFwQH/BbwBhAa4AYgGswGNBq8BkQaqAZYGpgGaBqEBnwadAaMGmAGoBpQBrAaPAbEGigG2BoYBugaBAb8GfcMGeMgGdMwGb9EGa9UGZtoGYt4GXuIGWuYGVuoGU+0GT/EGS/UGR/kGQ/0GP4EHPIQHOIgHNIwHMJAHLJQHKZcHJZsHIZ8HHaMHGqYHFqoHEq4HDrIHC7UHCLgHBbsHAv7UCg==';
  var SILL = [[0,718],[25,710],[100,690],[200,664],[300,642],[400,620],[450,612],[550,603],[600,603],[668,600]];
  var LAMP = { x: 1057, y: 180 };
  var RAY_P0 = [40, 150], RAY_P1 = [730, 330];
  var BUILDINGS = [[42,383,90,445],[98,383,135,445],[142,387,178,445],[200,405,250,447],[275,428,395,452],[418,410,505,455],[515,420,540,455],[560,425,600,456]];
  var MODES = ['sun','cloud','rain','snow','wind','night'];
  var ALIAS = { clear:'sun', sunny:'sun', fair:'sun', sun:'sun', clouds:'cloud', cloudy:'cloud', overcast:'cloud', fog:'cloud', mist:'cloud', haze:'cloud', dust:'cloud',
    drizzle:'rain', shower:'rain', showers:'rain', storm:'rain', thunder:'rain', thunderstorm:'rain', sleet:'snow', windy:'wind', breeze:'wind', gust:'wind', moon:'night', dark:'night' };
  var TIER_F = [0.4, 0.7, 1], TIER_DPR = [1, 1.5, 2], TIER_FPS = [30, 45, 60], TIER_LAYER = [0.6, 0.8, 1];
  var PAL = {
    petal: [[255,211,220],[255,194,207],[255,228,234],[249,179,196],[255,203,214]],
    green: [[168,201,74],[199,217,90],[143,180,60],[186,210,88]],
    autumn:[[232,137,58],[212,86,46],[242,179,61],[184,116,47],[201,72,44],[226,160,70]],
    dry:   [[176,136,92],[150,112,74],[196,160,110]]
  };

  /* ------------------------------------------------------------------ helpers */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function bump(x, c, w) { var d = (x - c) / w; return Math.exp(-d * d); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[(Math.random() * a.length) | 0]; }
  function mixc(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function rgba(c, a) { return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + clamp(a, 0, 1).toFixed(3) + ')'; }
  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  var seed = 20261130;
  function srand() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  function rr(c, x, y, w, h, r) { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  // dt < 0 : snap to target, dt == 0 : hold, dt > 0 : exponential approach
  function ease(cur, target, dt, tau) { return dt < 0 ? target : dt === 0 ? cur : cur + (target - cur) * (1 - Math.exp(-dt / tau)); }
  var firstStep = true;

  /* ------------------------------------------------------------------ state */
  var opts = { mode: 'sun', wind: 2, isDay: null, active: true, intensity: 0.7, temp: null, thunder: 'auto', season: 'auto',
    quality: 'auto', fit: 'cover', background: null, time: null, timeScale: 1, lamp: 'auto', petals: true, fps: 0, debug: false };
  var stormHint = false;
  var canvas = null, ctx = null, glass = null, gctx = null, light = null, lctx = null, shade = null, sctx = null;
  var maskBits = null, maskCanvas = null, protectCanvas = null, frostCanvas = null, debugCanvas = null;
  var spr = {};
  var bgImg = null, bgReady = false;
  var view = { cw: 0, ch: 0, dpr: 1, bw: 0, bh: 0, sx: 1, sy: 1, ox: 0, oy: 0, L: 1 };
  var raf = 0, timer = 0, last = 0, simT = 0, shadeT = 1, inView = true, started = false;
  var reduced = false, battLow = false, onBattery = false, tier = 2, maxTier = 2;
  var perf = { ema: 16, slowFor: 0, fastFor: 0, fps: 0, cost: 0 };
  var timeBase = null, timeSetAt = 0;
  var W = { sun: 1, cloud: 0, rain: 0, snow: 0, wind: 0, night: 0 };
  var Lt = { day: 1, golden: 0, twilight: 0, p: 0.5, lamp: 0, rays: 0, dark: 0, wet: 0, acc: 0, frost: 0, flash: 0, windAmt: 0 };
  var phaseInfo = null;
  var flashT = 9, nextBolt = 12, bolt = null;

  var rain = [], snow = [], beads = [], sliders = [], ripples = [], leavesOut = [], leavesFg = [], motes = [], city = [], stars = [], puffs = [], spots = [], rays = [];
  var RAIN_MAX = [190, 120, 46], SNOW_MAX = [260, 140, 34];

  /* ------------------------------------------------------------------ KST time */
  function nowMs() {
    if (timeBase == null) return Date.now();
    return timeBase + (performance.now() - timeSetAt) * (opts.timeScale || 1);
  }
  function setTime(v) {
    if (v == null || v === '') { timeBase = null; return; }
    var ms = null;
    if (v instanceof Date) ms = v.getTime();
    else if (typeof v === 'number') ms = v;
    else if (typeof v === 'string') {
      var m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
      if (m) {
        var k = new Date(Date.now() + 9 * 3600e3);
        ms = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate(), +m[1], +m[2]) - 9 * 3600e3;
      } else { var d = Date.parse(v); if (!isNaN(d)) ms = d; }
    }
    if (ms != null) { timeBase = ms; timeSetAt = performance.now(); }
  }
  function kst(ms) {
    var d = new Date(ms + 9 * 3600e3);
    var h = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
    var doy = Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5) + 1;
    var daylen = 12.15 + 2.45 * Math.sin(2 * Math.PI * (doy - 80) / 365.25);   // Seoul approx
    var eot = 0.16 * Math.sin(4 * Math.PI * (doy - 81) / 365) - 0.13 * Math.sin(2 * Math.PI * (doy - 1) / 365);
    var noon = 12.53 - eot;
    var rise = noon - daylen / 2, set = noon + daylen / 2;
    var day = sstep(rise - 0.45, rise + 0.8, h) * (1 - sstep(set - 0.8, set + 0.45, h));
    var golden = Math.max(bump(h, rise + 0.5, 0.75), bump(h, set - 0.5, 0.8));
    var twilight = Math.max(bump(h, rise - 0.2, 0.55), bump(h, set + 0.3, 0.6));
    return { h: h, doy: doy, month: d.getUTCMonth() + 1, rise: rise, set: set, day: day, golden: golden, twilight: twilight, p: clamp((h - rise) / (set - rise), 0, 1) };
  }
  function fmtH(h) { h = (h + 24) % 24; var m = Math.round(h * 60); return ('0' + Math.floor(m / 60) % 24).slice(-2) + ':' + ('0' + m % 60).slice(-2); }

  /* ------------------------------------------------------------------ assets */
  function buildMask() {
    var bin = atob(MASK_RLE), bits = new Uint8Array(MW * MH), i = 0, p = 0, cur = 0;
    while (i < bin.length && p < bits.length) {
      var n = 0, sh = 0, b;
      do { b = bin.charCodeAt(i++); n += (b & 127) * Math.pow(2, sh); sh += 7; } while (b & 128);
      if (cur) bits.fill(1, p, Math.min(bits.length, p + n));
      p += n; cur ^= 1;
    }
    maskBits = bits;
    maskCanvas = mk(MW, MH);
    var x = maskCanvas.getContext('2d'), id = x.createImageData(MW, MH), dd = id.data;
    for (var k = 0; k < bits.length; k++) if (bits[k]) { var o = k * 4; dd[o] = dd[o + 1] = dd[o + 2] = dd[o + 3] = 255; }
    x.putImageData(id, 0, 0);
  }
  function onGlass(x, y) { x = x >> 1; y = y >> 1; return x >= 0 && y >= 0 && x < MW && y < MH && maskBits[y * MW + x] === 1; }
  function sampleGlass(cond) {
    for (var k = 0; k < 500; k++) { var x = rnd(0, 905), y = rnd(0, 722); if (onGlass(x, y) && (!cond || cond(x, y))) return [x, y]; }
    return [rnd(20, 500), rnd(220, 500)];
  }
  function glow(col, size, hard) {
    var c = mk(size, size), x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, rgba(col, 1)); g.addColorStop(hard || 0.25, rgba(col, 0.55)); g.addColorStop(0.6, rgba(col, 0.16)); g.addColorStop(1, rgba(col, 0));
    x.fillStyle = g; x.fillRect(0, 0, size, size); return c;
  }
  function buildSprites() {
    spr.white = glow([255,255,255], 128);
    spr.warm = glow([255,220,170], 128);
    spr.lamp = glow([255,186,104], 128, 0.12);
    spr.cool = glow([200,215,255], 64);
    spr.puff = glow([236,240,246], 128, 0.4);
    spr.grey = glow([120,130,145], 128, 0.4);
    // snow bokeh
    var f = mk(48, 48), fx = f.getContext('2d'), fg = fx.createRadialGradient(24, 24, 0, 24, 24, 24);
    fg.addColorStop(0, 'rgba(255,255,255,0.95)'); fg.addColorStop(0.45, 'rgba(255,255,255,0.55)'); fg.addColorStop(1, 'rgba(255,255,255,0)');
    fx.fillStyle = fg; fx.fillRect(0, 0, 48, 48); spr.flake = f;
    // water bead (refracting droplet)
    var S = 64, d = mk(S, S), dx = d.getContext('2d'), r = S / 2 - 3;
    dx.translate(S / 2, S / 2);
    dx.beginPath(); dx.arc(0, 1.5, r, 0, Math.PI * 2); dx.fillStyle = 'rgba(10,20,30,0.16)'; dx.fill();
    var bg = dx.createRadialGradient(-r * 0.25, -r * 0.35, r * 0.1, 0, 0, r);
    bg.addColorStop(0, 'rgba(255,255,255,0.10)'); bg.addColorStop(0.7, 'rgba(160,180,195,0.10)'); bg.addColorStop(1, 'rgba(30,45,60,0.42)');
    dx.beginPath(); dx.arc(0, 0, r, 0, Math.PI * 2); dx.fillStyle = bg; dx.fill();
    dx.beginPath(); dx.arc(0, 0, r * 0.82, Math.PI * 0.15, Math.PI * 0.85); dx.strokeStyle = 'rgba(255,255,255,0.45)'; dx.lineWidth = r * 0.16; dx.stroke();
    dx.beginPath(); dx.ellipse(-r * 0.36, -r * 0.4, r * 0.22, r * 0.15, -0.6, 0, Math.PI * 2); dx.fillStyle = 'rgba(255,255,255,0.92)'; dx.fill();
    spr.drop = d;
    // leaf / petal shapes
    spr.petal = new Path2D('M0 1 C-0.9 0.5 -0.85 -0.55 -0.38 -1 L0 -0.72 L0.38 -1 C0.85 -0.55 0.9 0.5 0 1Z');
    spr.leaf = new Path2D('M0 -1 Q0.62 -0.15 0 1 Q-0.62 -0.15 0 -1Z');
    spr.rib = new Path2D('M0 -0.9 L0 0.95');
  }
  function buildProtect() {
    protectCanvas = mk(480, 270);
    var x = protectCanvas.getContext('2d');
    if (typeof x.filter === 'string') x.filter = 'blur(5px)';
    x.setTransform(480 / DW, 0, 0, 270 / DH, 0, 0);
    x.fillStyle = '#fff'; x.beginPath();
    rr(x, 808, 238, 285, 292, 80);           // pochua cap
    rr(x, 785, 512, 335, 415, 60);           // pochua body / holder
    x.moveTo(1112, 545); x.lineTo(1170, 540); x.lineTo(1290, 700); x.lineTo(1298, 860); x.lineTo(1120, 890); x.lineTo(1105, 700); x.closePath(); // charm
    rr(x, 1424, 396, 84, 207, 14); rr(x, 1544, 392, 102, 212, 16); rr(x, 1686, 422, 66, 184, 10);           // shelf products
    x.moveTo(718, 690); x.ellipse(630, 695, 88, 72, 0, 0, Math.PI * 2); rr(x, 593, 598, 74, 50, 8);           // vase
    x.moveTo(580, 768); x.ellipse(458, 768, 122, 46, 0, 0, Math.PI * 2);                                     // bowl
    x.moveTo(760, 890); x.ellipse(670, 885, 90, 48, 0, 0, Math.PI * 2);                                      // flower on table
    x.fill();
  }
  function buildFrost() {
    frostCanvas = mk(453, 361);
    var x = frostCanvas.getContext('2d');
    x.setTransform(0.5, 0, 0, 0.5, 0, 0);
    var g = x.createLinearGradient(0, 722, 0, 540); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 500, 905, 222);
    var g2 = x.createLinearGradient(0, 0, 140, 0); g2.addColorStop(0, 'rgba(255,255,255,0.4)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g2; x.fillRect(0, 0, 140, 722);
    x.strokeStyle = 'rgba(255,255,255,0.42)'; x.lineWidth = 1.1; x.lineCap = 'round';
    seed = 77;
    for (var i = 0; i < 1500; i++) {
      var px = srand() * 905, py = srand() * 722;
      var w = Math.max(sstep(470, 722, py), sstep(170, 0, px) * 0.85, sstep(130, 0, py) * 0.5, sstep(520, 668, px) * sstep(380, 600, py) * 0.7);
      if (srand() > Math.pow(w, 1.4)) continue;
      var arms = 3 + (srand() * 4 | 0), a0 = srand() * 6.28, len = 4 + srand() * 13 * (0.5 + w);
      x.beginPath();
      for (var k = 0; k < arms; k++) {
        var a = a0 + k * 6.283 / arms, ex = px + Math.cos(a) * len, ey = py + Math.sin(a) * len;
        x.moveTo(px, py); x.lineTo(ex, ey);
        for (var b = 1; b <= 2; b++) {
          var bx = px + Math.cos(a) * len * b / 3, by = py + Math.sin(a) * len * b / 3, bl = len * 0.35;
          x.moveTo(bx, by); x.lineTo(bx + Math.cos(a + 1.05) * bl, by + Math.sin(a + 1.05) * bl);
          x.moveTo(bx, by); x.lineTo(bx + Math.cos(a - 1.05) * bl, by + Math.sin(a - 1.05) * bl);
        }
      }
      x.stroke();
    }
  }
  function buildDebug() {
    debugCanvas = mk(MW, MH);
    var x = debugCanvas.getContext('2d');
    x.drawImage(maskCanvas, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = 'rgba(255,40,60,0.45)'; x.fillRect(0, 0, MW, MH);
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 0.4; x.drawImage(protectCanvas, 0, 0, MW, MH);
  }

  /* ------------------------------------------------------------------ particles */
  function initParticles() {
    var l, i;
    for (l = 0; l < 3; l++) for (i = 0; i < RAIN_MAX[l]; i++) rain.push({ l: l, x: rnd(-150, 960), y: rnd(-120, 760), len: [22, 38, 70][l] * rnd(0.75, 1.25), sp: rnd(0.85, 1.15) });
    for (l = 0; l < 3; l++) for (i = 0; i < SNOW_MAX[l]; i++) snow.push({ l: l, x: rnd(-60, 980), y: rnd(-60, 780), r: [rnd(1, 2), rnd(2.2, 3.8), rnd(6, 12)][l], sp: [rnd(28, 46), rnd(55, 85), rnd(105, 150)][l], ph: rnd(0, 6.28), f: rnd(0.4, 1.3) });
    for (i = 0; i < 340; i++) { var p = sampleGlass(); beads.push({ x: p[0], y: p[1], r: Math.pow(Math.random(), 2.2) * 4.2 + 0.9, th: Math.random(), off: 0 }); }
    for (i = 0; i < 16; i++) sliders.push(newSlider({}, true));
    for (i = 0; i < 80; i++) leavesOut.push({ alive: false, idx: i });
    for (i = 0; i < 26; i++) leavesFg.push({ alive: false, idx: i });
    for (i = 0; i < 60; i++) motes.push({ x: rnd(150, 1500), y: rnd(120, 950), vx: rnd(-6, 6), vy: rnd(-4, 4), r: rnd(0.8, 2.2), ph: rnd(0, 6.28) });
    seed = 4242;
    BUILDINGS.forEach(function (b) {
      var n = Math.round((b[2] - b[0]) * (b[3] - b[1]) / 160);
      for (var k = 0; k < n; k++) city.push({ x: lerp(b[0] + 2, b[2] - 2, srand()), y: lerp(b[1] + 3, b[3] - 2, srand()), w: srand() < 0.75, ph: srand() * 6.28, f: 0.3 + srand() * 1.5, on: srand() < 0.78 });
    });
    for (i = 0; i < 46; i++) city.push({ x: rnd(0, 660), y: rnd(455, 500), w: Math.random() < 0.4, ph: rnd(0, 6.28), f: rnd(0.3, 1.2), on: true, low: true });
    for (i = 0; i < 90; i++) { var s = sampleGlass(function (x, y) { return y < 360; }); stars.push({ x: s[0], y: s[1], r: Math.pow(Math.random(), 3) * 1.6 + 0.4, ph: rnd(0, 6.28), f: rnd(0.5, 2) }); }
    for (i = 0; i < 10; i++) puffs.push({ x: rnd(-200, 950), y: rnd(10, 360), w: rnd(220, 420), h: rnd(90, 170), sp: rnd(0.6, 1.4), a: rnd(0.5, 1) });
    seed = 99;
    for (i = 0; i < 22; i++) spots.push({ x: lerp(1140, 1900, srand()), y: lerp(40, 760, srand()), r: lerp(26, 80, srand()), ph: srand() * 6.28, f: 0.4 + srand() * 0.9 });
    for (i = 0; i < 8; i++) rays.push({ u: (i + 0.5) / 8 + rnd(-0.04, 0.04), w: rnd(45, 150), a: rnd(0.5, 1), ph: rnd(0, 6.28), f: rnd(0.15, 0.45) });
  }
  function newSlider(s, init) {
    var p = sampleGlass(function (x, y) { return y < (init ? 600 : 260); });
    s.x = p[0]; s.y = init ? p[1] : p[1] - rnd(0, 60); s.r = rnd(2.6, 5.2); s.v = 0; s.hold = rnd(0.3, 3); s.trail = []; s.ph = rnd(0, 6.28); s.lastTy = s.y;
    return s;
  }
  function seasonOf() {
    var s = opts.season;
    if (s && s !== 'auto') return s;
    var m = phaseInfo ? phaseInfo.month : 11;
    return m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter';
  }
  function leafStyle(p) {
    var s = seasonOf(), r = Math.random();
    var petalShare = s === 'spring' ? 0.75 : s === 'summer' ? 0.2 : s === 'autumn' ? 0.25 : 0.3;
    if (r < petalShare) { p.type = 0; p.col = pick(PAL.petal); }
    else { p.type = 1; p.col = pick(s === 'autumn' ? PAL.autumn : s === 'winter' ? PAL.dry : PAL.green); }
  }
  function spawnLeaf(p, fg, init, dir) {
    p.alive = true; p.z = Math.random(); leafStyle(p);
    p.s = fg ? lerp(9, 20, p.z) : lerp(3.2, 8, p.z);
    if (p.type === 0) p.s *= 0.85;
    var X0 = fg ? -60 : -40, X1 = fg ? DW + 60 : 960, Y1 = fg ? 980 : 720;
    if (init) { p.x = rnd(X0, X1); p.y = rnd(-40, Y1); }
    else if (Math.random() < 0.7) { p.x = dir >= 0 ? X0 + rnd(-40, 0) : X1 + rnd(0, 40); p.y = rnd(-40, Y1 * 0.8); }
    else { p.x = rnd(X0, X1); p.y = -30; }
    p.rot = rnd(0, 6.28); p.rv = rnd(-2.5, 2.5); p.fl = rnd(0, 6.28); p.fv = rnd(2, 6); p.ph = rnd(0, 6.28);
  }

  /* ------------------------------------------------------------------ setup */
  function attach(c) {
    if (typeof c === 'string') c = document.querySelector(c);
    if (!c || !c.getContext) return false;
    if (canvas === c) return true;
    canvas = c; ctx = c.getContext('2d');
    if (!c.style.pointerEvents) c.style.pointerEvents = 'none';
    if (!started) {
      started = true;
      buildMask(); buildSprites(); buildProtect(); initParticles();
      glass = mk(4, 4); gctx = glass.getContext('2d');
      light = mk(640, 360); lctx = light.getContext('2d');
      shade = mk(480, 270); sctx = shade.getContext('2d');
      watchEnv();
    }
    if (global.ResizeObserver) { (attach.ro || (attach.ro = new ResizeObserver(function () { resize(); paintOnce(); }))).observe(c); }
    else global.addEventListener('resize', function () { resize(); paintOnce(); });
    if (global.IntersectionObserver) {
      (attach.io || (attach.io = new IntersectionObserver(function (en) { inView = en[en.length - 1].isIntersecting; kick(); }))).observe(c);
    }
    resize(); kick();
    return true;
  }
  function resize() {
    if (!canvas) return;
    var r = canvas.getBoundingClientRect();
    var cw = r.width || canvas.clientWidth || global.innerWidth, ch = r.height || canvas.clientHeight || cw * 9 / 16;
    var dpr = Math.min(global.devicePixelRatio || 1, TIER_DPR[tier]);
    var bw = Math.max(1, Math.round(cw * dpr)), bh = Math.max(1, Math.round(ch * dpr));
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    var sx, sy;
    if (opts.fit === 'fill') { sx = cw / DW; sy = ch / DH; }
    else { sx = sy = (opts.fit === 'contain' ? Math.min : Math.max)(cw / DW, ch / DH); }
    view = { cw: cw, ch: ch, dpr: dpr, bw: bw, bh: bh, sx: sx, sy: sy, ox: (cw - DW * sx) / 2, oy: (ch - DH * sy) / 2, L: TIER_LAYER[tier] };
    var gw = Math.round(bw * view.L), gh = Math.round(bh * view.L);
    if (glass.width !== gw || glass.height !== gh) { glass.width = gw; glass.height = gh; }
  }
  function watchEnv() {
    var mq = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;
    if (mq) { reduced = mq.matches; var h = function () { reduced = mq.matches; reschedule(); }; mq.addEventListener ? mq.addEventListener('change', h) : mq.addListener(h); }
    document.addEventListener('visibilitychange', kick);
    var nc = navigator.connection; if (nc && nc.saveData) maxTier = Math.min(maxTier, 1);
    if ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4) tier = 1;
    if (navigator.getBattery) navigator.getBattery().then(function (b) {
      var u = function () { onBattery = !b.charging; battLow = !b.charging && b.level <= 0.25; applyQuality(); };
      b.addEventListener('levelchange', u); b.addEventListener('chargingchange', u); u();
    }).catch(function () {});
    applyQuality();
  }
  function applyQuality() {
    var q = opts.quality, cap = 2;
    if (q === 'low') cap = 0; else if (q === 'medium') cap = 1;
    if (battLow) cap = 0; else if (onBattery) cap = Math.min(cap, 1);
    var nc = navigator.connection; if (nc && nc.saveData) cap = Math.min(cap, 1);
    maxTier = cap;
    if (q === 'high' && !battLow) tier = 2; else if (q !== 'auto') tier = cap; else tier = Math.min(tier, cap);
    resize();
  }
  function fpsCap() {
    if (reduced) return 1;
    var f = TIER_FPS[tier];
    if (battLow) f = 24; else if (onBattery) f = Math.min(f, 30);
    if (opts.fps > 0) f = Math.min(f, opts.fps);
    return f;
  }
  function wantRun() { return !!(opts.active && canvas && !document.hidden && inView); }
  function kick() {
    if (wantRun()) { if (!raf && !timer) { last = performance.now(); schedule(); } }
    else { stopLoop(); if (canvas && !opts.active) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); } }
  }
  function stopLoop() { if (raf) cancelAnimationFrame(raf); if (timer) clearTimeout(timer); raf = timer = 0; }
  function reschedule() { stopLoop(); kick(); }
  function schedule() {
    var f = fpsCap();
    if (f <= 5) timer = setTimeout(function () { timer = 0; raf = requestAnimationFrame(loop); }, 1000 / f);
    else raf = requestAnimationFrame(loop);
  }
  function loop(now) {
    raf = 0;
    if (!wantRun()) return;
    var cap = fpsCap(), minDt = 1000 / cap;
    if (cap > 5 && now - last < minDt - 2) { schedule(); return; }
    var dtMs = now - last; last = now;
    var dt = Math.min(0.05, dtMs / 1000);
    var t0 = performance.now();
    step(reduced ? 0 : dt, dt);
    render();
    adapt(dtMs, performance.now() - t0, cap);
    schedule();
  }
  function paintOnce() { if (canvas && opts.active) { step(0, 0); render(); } }
  function adapt(dtMs, cost, cap) {
    if (reduced || opts.quality !== 'auto') return;
    perf.ema = lerp(perf.ema, dtMs, 0.05); perf.cost = lerp(perf.cost, cost, 0.05); perf.fps = 1000 / perf.ema;
    var budget = 1000 / cap;
    // background/throttled tabs stretch frame intervals without real load, so require real JS cost as well
    if (perf.cost > budget * 0.6 || (perf.ema > budget * 1.45 && perf.cost > budget * 0.3)) { perf.slowFor += dtMs; perf.fastFor = 0; }
    else if (perf.cost < budget * 0.25) { perf.fastFor += dtMs; perf.slowFor = 0; }
    if (perf.slowFor > 2500 && tier > 0) { tier--; perf.slowFor = 0; resize(); }
    if (perf.fastFor > 15000 && tier < maxTier) { tier++; perf.fastFor = 0; resize(); }
  }

  /* ------------------------------------------------------------------ simulation */
  function windX() {
    var w = clamp((+opts.wind || 0) / 8, -2.2, 2.2);
    if (W.wind > 0.3 && Math.abs(w) < 0.6) w = (w < 0 ? -1 : 1) * lerp(Math.abs(w), 0.9, W.wind);
    return w;
  }
  function gustAt(t) { return clamp(0.75 + 0.3 * Math.sin(t * 0.37) + 0.22 * Math.sin(t * 1.13 + 1.7) + 0.12 * Math.sin(t * 2.9), 0.25, 1.5); }

  function step(dt, rdt) {
    simT += dt;
    var t = simT;
    phaseInfo = kst(nowMs());
    var k = (reduced || firstStep) ? -1 : rdt;
    firstStep = false;
    for (var i = 0; i < MODES.length; i++) { var m = MODES[i]; W[m] = ease(W[m], opts.mode === m ? 1 : 0, k, 1.1); }
    var day = phaseInfo.day;
    if (opts.isDay === true) day = Math.max(day, 0.6); else if (opts.isDay === false) day = Math.min(day, 0.1);
    day *= 1 - 0.92 * W.night;
    Lt.day = ease(Lt.day, day, k, 2);
    Lt.golden = ease(Lt.golden, phaseInfo.golden * (opts.isDay === false ? 0.3 : 1) * (1 - W.night), k, 2);
    Lt.twilight = ease(Lt.twilight, phaseInfo.twilight * (1 - W.night * 0.6), k, 2);
    Lt.p = phaseInfo.p;
    var clear = W.sun + W.wind * 0.9 + W.cloud * 0.2 + W.snow * 0.12 + W.rain * 0.03;
    Lt.clear = clear;
    Lt.rays = Lt.day * clear * (0.75 + 0.55 * Lt.golden);
    var lampT = opts.lamp === 'auto' ? clamp((1 - Lt.day) * 1.05 + W.rain * 0.55 + W.cloud * 0.3 + W.snow * 0.35, 0, 1) : clamp(+opts.lamp || 0, 0, 1);
    Lt.lamp = ease(Lt.lamp, lampT, k, 1.5);
    var inten = clamp(opts.intensity, 0, 1);
    Lt.wet = ease(Lt.wet, W.rain * (0.35 + 0.65 * inten), k, W.rain > Lt.wet ? 6 : 25);
    Lt.acc = ease(Lt.acc, W.snow * (0.3 + 0.7 * inten), k, W.snow > Lt.acc ? 40 : 60);
    var cold = opts.temp != null && opts.temp <= 0 ? clamp((1 - opts.temp / -8) * 0 + 0.35 + (-opts.temp) * 0.05, 0, 0.8) : 0;
    Lt.frost = ease(Lt.frost, clamp(W.snow * (0.45 + 0.4 * inten) + cold * (0.6 + 0.4 * (1 - Lt.day)), 0, 1), k, 8);
    Lt.windAmt = W.wind + (opts.petals ? (W.sun + W.cloud * 0.6) * 0.1 : 0);
    if (dt <= 0) return;

    var wx = windX(), g = gustAt(t), q = TIER_F[tier];
    // rain
    var vxR = wx * 380 * g;
    for (i = 0; i < rain.length; i++) {
      var d = rain[i], z = [0.25, 0.6, 1][d.l];
      var vy = (950 + 800 * z) * d.sp;
      d.x += vxR * (0.45 + z) * dt; d.y += vy * dt;
      var ground = d.l === 0 ? 520 : d.l === 1 ? 650 : 770;
      if (d.y > ground) {
        if (d.l < 2 && W.rain > 0.2 && ripples.length < 60 && Math.random() < 0.55 * q && d.x > 0 && d.x < 660) {
          var ry = d.l === 0 ? rnd(512, 560) : rnd(555, 640);
          if (onGlass(d.x, ry)) ripples.push({ x: d.x, y: ry, t: 0, life: rnd(0.5, 0.9), m: d.l === 0 ? rnd(3, 6) : rnd(6, 13) });
        }
        d.y = rnd(-140, -10); d.x = rnd(-150 - Math.max(0, vxR) * 0.6, 960 - Math.min(0, vxR) * 0.6);
      }
    }
    for (i = ripples.length - 1; i >= 0; i--) { ripples[i].t += dt; if (ripples[i].t > ripples[i].life) ripples.splice(i, 1); }
    // snow
    for (i = 0; i < snow.length; i++) {
      var s = snow[i], zz = [0.2, 0.55, 1][s.l];
      s.x += (wx * 75 * g * (0.3 + zz) + Math.sin(t * s.f + s.ph) * (12 + 26 * zz)) * dt;
      s.y += s.sp * (1 + 0.15 * Math.sin(t * 0.7 + s.ph)) * dt;
      var bot = s.l === 0 ? 525 : s.l === 1 ? 710 : 790;
      if (s.y > bot) { s.y = rnd(-40, -5); s.x = rnd(-80, 990); }
      if (s.x < -90) s.x += 1080; else if (s.x > 1000) s.x -= 1080;
    }
    // sliding drops
    var wetOn = Lt.wet > 0.05;
    for (i = 0; i < sliders.length; i++) {
      var sl = sliders[i];
      if (!wetOn) continue;
      if (sl.hold > 0) { sl.hold -= dt * (0.4 + W.rain); sl.v = 0; }
      else {
        sl.v = Math.min(sl.v + 420 * dt, 120 + sl.r * 35);
        sl.y += sl.v * dt;
        sl.x += (Math.sin(sl.y * 0.045 + sl.ph) * 9 + wx * 18) * dt;
        if (Math.random() < 0.6 * dt) sl.hold = rnd(0.15, 1.2);
        if (sl.y - sl.lastTy > 5) { sl.trail.push(sl.x, sl.y); sl.lastTy = sl.y; if (sl.trail.length > 70) sl.trail.splice(0, 2); }
        for (var b = 0; b < beads.length; b++) { var bd = beads[b]; if (Math.abs(bd.y - sl.y) < sl.r + bd.r && Math.abs(bd.x - sl.x) < sl.r + bd.r) bd.off = rnd(2, 6); }
      }
      if (sl.y > 725 || !onGlass(sl.x, Math.min(sl.y, 720)) && sl.y > 300 && Math.random() < 0.08) newSlider(sl, false);
    }
    for (i = 0; i < beads.length; i++) if (beads[i].off > 0) beads[i].off -= dt * (0.3 + W.rain);
    // lightning
    var thunderOn = W.rain > 0.5 && !reduced && (opts.thunder === true || (opts.thunder === 'auto' && (stormHint || inten >= 0.85)));
    flashT += dt;
    if (thunderOn) { nextBolt -= dt; if (nextBolt <= 0) { flashT = 0; nextBolt = rnd(9, 26) / (0.6 + inten * 0.6); makeBolt(); } }
    Lt.flash = flashT < 1.2 ? Math.exp(-flashT * 9) + (flashT > 0.16 ? 0.7 * Math.exp(-(flashT - 0.16) * 6) : 0) : 0;
    // wind particles
    var dir = wx >= 0 ? 1 : -1;
    var nOut = Math.round(leavesOut.length * clamp(Lt.windAmt, 0, 1) * q * (0.5 + 0.5 * inten) * (1 - W.rain) * (1 - W.snow * 0.7));
    var nFg = Math.round(leavesFg.length * clamp(Lt.windAmt, 0, 1) * q * (0.5 + 0.5 * inten) * (1 - W.rain) * (1 - W.snow * 0.8));
    if (W.wind < 0.2 && Lt.windAmt > 0.02) nFg = Math.min(nFg + (seasonOf() === 'spring' ? 3 : 2), 4);
    updLeaves(leavesOut, nOut, false, dt, t, wx, g, dir);
    updLeaves(leavesFg, nFg, true, dt, t, wx, g, dir);
    // dust motes
    for (i = 0; i < motes.length; i++) {
      var mo = motes[i];
      mo.vx += rnd(-8, 8) * dt + wx * 0.5 * dt; mo.vy += rnd(-8, 8) * dt - 0.4 * dt;
      mo.vx *= 0.99; mo.vy *= 0.99;
      mo.x += mo.vx * dt; mo.y += mo.vy * dt;
      if (mo.x < 120 || mo.x > 1550 || mo.y < 90 || mo.y > 980) { mo.x = rnd(200, 1450); mo.y = rnd(150, 900); }
    }
    for (i = 0; i < puffs.length; i++) { var pf = puffs[i]; pf.x += (6 + Math.abs(wx) * 14) * pf.sp * (wx < 0 ? -1 : 1) * dt; if (pf.x > 1000) pf.x = -pf.w - 50; if (pf.x < -pf.w - 60) pf.x = 990; }
  }
  function updLeaves(arr, n, fg, dt, t, wx, g, dir) {
    var X0 = fg ? -90 : -60, X1 = fg ? DW + 90 : 990, Y1 = fg ? 1110 : 760;
    var calm = W.wind < 0.3;
    for (var i = 0; i < arr.length; i++) {
      var p = arr[i];
      if (!p.alive) { if (i < n) spawnLeaf(p, fg, false, dir); else continue; }
      var sp = (fg ? 150 + 140 * p.z : 70 + 70 * p.z) * (calm ? 0.35 : 1);
      var flut = Math.abs(Math.cos(p.fl));
      p.x += (wx * sp * g + Math.sin(t * 1.7 + p.ph) * (fg ? 26 : 12) + (calm ? 8 : 0)) * dt;
      p.y += ((p.type === 0 ? 28 : 42) * (fg ? 1.3 : 0.7) + Math.sin(t * 2.3 + p.ph) * 30 * (0.4 + 0.6 * flut) - (g - 0.75) * 30) * dt;
      p.rot += p.rv * dt * (0.6 + g); p.fl += p.fv * dt * (0.6 + g * 0.6);
      if (p.x < X0 - 60 || p.x > X1 + 60 || p.y > Y1 || p.y < -150) { if (i < n) spawnLeaf(p, fg, false, dir); else p.alive = false; }
    }
  }
  function makeBolt() {
    var x = rnd(120, 520), y = rnd(-10, 40), pts = [x, y];
    while (y < rnd(330, 420)) { x += rnd(-28, 28); y += rnd(18, 42); pts.push(x, y); }
    bolt = pts;
  }

  /* ------------------------------------------------------------------ render */
  function render() {
    if (!ctx) return;
    var v = view, comp = !!(bgImg && bgReady);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, v.bw, v.bh);
    if (!opts.active) return;
    var T = [v.dpr * v.sx, 0, 0, v.dpr * v.sy, v.dpr * v.ox, v.dpr * v.oy];
    ctx.setTransform(T[0], T[1], T[2], T[3], T[4], T[5]);
    ctx.imageSmoothingEnabled = true;
    if (comp) ctx.drawImage(bgImg, 0, 0, DW, DH);

    // 1. ambient grade (shade layer, refreshed ~6x/s)
    shadeT += reduced ? 1 : 0.17;
    if (shadeT >= 1) { renderShade(comp); shadeT = 0; }
    var night = 1 - Lt.day;
    ctx.globalCompositeOperation = comp ? 'multiply' : 'source-over';
    ctx.drawImage(shade, 0, 0, DW, DH);
    // warm / twilight / cold casts
    var gw = Lt.golden * Lt.day * (1 - W.rain * 0.7) * (1 - W.cloud * 0.5);
    if (gw > 0.01) { ctx.globalCompositeOperation = comp ? 'soft-light' : 'source-over'; ctx.fillStyle = rgba([255, 158, 72], gw * (comp ? 0.45 : 0.11)); ctx.fillRect(0, 0, DW, DH); }
    if (Lt.twilight > 0.02) { ctx.globalCompositeOperation = comp ? 'soft-light' : 'source-over'; ctx.fillStyle = rgba([130, 92, 170], Lt.twilight * (comp ? 0.4 : 0.09)); ctx.fillRect(0, 0, DW, DH); }
    if (W.snow > 0.02) { ctx.globalCompositeOperation = comp ? 'screen' : 'source-over'; ctx.fillStyle = rgba([205, 220, 245], W.snow * Lt.day * (comp ? 0.14 : 0.07)); ctx.fillRect(0, 0, DW, DH); }

    // 2. glass layer (outside world + glass surface), masked by window panes
    ctx.globalCompositeOperation = 'source-over';
    renderGlass(night);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(glass, 0, 0, v.bw, v.bh);
    ctx.setTransform(T[0], T[1], T[2], T[3], T[4], T[5]);

    // 3. light layer (rays, pools, dapples, lamp, flash)
    if (renderLight(night)) { ctx.globalCompositeOperation = comp ? 'screen' : 'source-over'; ctx.drawImage(light, 0, 0, DW, DH); }

    // 4. dust motes in sunbeams
    ctx.globalCompositeOperation = 'source-over';
    if (Lt.rays > 0.05) drawMotes();
    // 5. foreground petals / leaves
    drawLeaves(ctx, leavesFg, 1, night);

    if (opts.debug) { ctx.globalAlpha = 1; ctx.drawImage(debugCanvas || (buildDebug(), debugCanvas), 0, 0, DW, DH); }
    ctx.globalAlpha = 1;
  }

  function renderShade(comp) {
    var x = sctx;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    x.clearRect(0, 0, 480, 270);
    x.setTransform(480 / DW, 0, 0, 270 / DH, 0, 0);
    var night = 1 - Lt.day;
    var dayDim = Lt.day * (W.rain * 0.38 + W.cloud * 0.2 + W.snow * 0.1);
    var dark = clamp(night * 0.86 + dayDim, 0, 0.92);
    if (Lt.flash > 0) dark *= 1 - clamp(Lt.flash, 0, 1) * 0.5;
    if (dark < 0.004) return;
    var nightCol = comp ? [62, 78, 138] : [9, 16, 42], dimCol = comp ? [128, 138, 155] : [52, 60, 76];
    var col = mixc(dimCol, nightCol, clamp(night / Math.max(0.001, night + dayDim), 0, 1));
    var a = comp ? dark : dark * 0.7;
    x.fillStyle = rgba(col, a); x.fillRect(0, 0, DW, DH);
    // vignette deepens corners at night
    if (night > 0.2) {
      var vg = x.createRadialGradient(1000, 520, 300, 1000, 520, 1250);
      vg.addColorStop(0, rgba(col, 0)); vg.addColorStop(1, rgba(col, night * (comp ? 0.5 : 0.25)));
      x.fillStyle = vg; x.fillRect(0, 0, DW, DH);
    }
    // light holes: lamp pool and product protection
    x.globalCompositeOperation = 'destination-out';
    if (Lt.lamp > 0.02) {
      x.globalAlpha = clamp(Lt.lamp * 0.85, 0, 1); x.drawImage(spr.white, LAMP.x - 620, LAMP.y - 260, 1240, 1180);
      x.globalAlpha = clamp(Lt.lamp * 0.6, 0, 1); x.drawImage(spr.white, LAMP.x - 280, LAMP.y - 120, 560, 520);
    }
    x.globalAlpha = 0.16; x.drawImage(protectCanvas, 0, 0, DW, DH);
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  }

  function renderGlass(night) {
    var v = view, g = gctx, L = v.L;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.clearRect(0, 0, glass.width, glass.height);
    g.setTransform(L * v.dpr * v.sx, 0, 0, L * v.dpr * v.sy, L * v.dpr * v.ox, L * v.dpr * v.oy);
    var t = simT, inten = clamp(opts.intensity, 0, 1), q = TIER_F[tier], i;
    var nightSky = night * (1 - 0.25 * Lt.twilight);

    // --- sky / view grading
    if (nightSky > 0.01) {
      var ng = g.createLinearGradient(0, 0, 0, 722);
      ng.addColorStop(0, rgba([6, 12, 34], 0.86 * nightSky)); ng.addColorStop(0.55, rgba([22, 34, 74], 0.74 * nightSky));
      ng.addColorStop(0.7, rgba([16, 24, 56], 0.7 * nightSky)); ng.addColorStop(1, rgba([8, 14, 36], 0.8 * nightSky));
      g.fillStyle = ng; g.fillRect(0, 0, 905, 722);
    }
    var tw = Math.max(Lt.twilight, Lt.golden * 0.55 * Lt.day) * (1 - W.rain * 0.75) * (1 - W.cloud * 0.4);
    if (tw > 0.01) {
      var tg = g.createLinearGradient(0, 0, 0, 520);
      tg.addColorStop(0, rgba([88, 92, 170], 0.34 * tw)); tg.addColorStop(0.55, rgba([255, 150, 120], 0.36 * tw)); tg.addColorStop(0.92, rgba([255, 196, 120], 0.46 * tw)); tg.addColorStop(1, rgba([255, 196, 120], 0));
      g.fillStyle = tg; g.fillRect(0, 0, 905, 520);
      var lg = g.createLinearGradient(0, 505, 0, 722); lg.addColorStop(0, rgba([255, 170, 120], 0.28 * tw)); lg.addColorStop(1, rgba([255, 170, 120], 0));
      g.fillStyle = lg; g.fillRect(0, 505, 905, 217);
    }
    var overcast = W.cloud + W.rain * 0.9 + W.snow * 0.5;
    if (overcast > 0.01) {
      g.globalAlpha = 1;
      var ov = g.createLinearGradient(0, 0, 0, 722);
      var oc = W.rain > W.snow ? [120, 130, 145] : [214, 220, 230];
      var bright = 0.35 + 0.65 * Lt.day;
      ov.addColorStop(0, rgba(mixc([40, 46, 60], oc, bright), 0.42 * overcast)); ov.addColorStop(0.65, rgba(mixc([40, 46, 60], oc, bright), 0.32 * overcast)); ov.addColorStop(1, rgba(mixc([40, 46, 60], oc, bright), 0.2 * overcast));
      g.fillStyle = ov; g.fillRect(0, 0, 905, 722);
      // drifting clouds
      var pc = W.rain > 0.4 ? spr.grey : spr.puff;
      for (i = 0; i < puffs.length; i++) { var pf = puffs[i]; g.globalAlpha = clamp((W.cloud * 0.55 + W.rain * 0.45 + W.snow * 0.3) * pf.a * (0.4 + 0.6 * Lt.day), 0, 1); g.drawImage(pc, pf.x, pf.y, pf.w, pf.h); }
      // horizon mist band
      g.globalAlpha = clamp(0.35 * (W.rain + W.cloud * 0.6 + W.snow * 0.8), 0, 1);
      var mb = g.createLinearGradient(0, 400, 0, 560); mb.addColorStop(0, 'rgba(225,230,238,0)'); mb.addColorStop(0.5, 'rgba(225,230,238,0.6)'); mb.addColorStop(1, 'rgba(225,230,238,0)');
      g.fillStyle = mb; g.fillRect(0, 400, 905, 160);
      g.globalAlpha = 1;
    }
    // stars, moon, city lights (clear night)
    var clearNight = nightSky * clamp(1 - overcast * 0.9, 0, 1);
    if (clearNight > 0.03) {
      g.fillStyle = '#fff';
      for (i = 0; i < stars.length; i++) { var st = stars[i]; g.globalAlpha = clamp(clearNight * (0.45 + 0.55 * Math.sin(t * st.f + st.ph)), 0, 1); g.fillRect(st.x, st.y, st.r, st.r); }
      g.globalAlpha = clearNight * 0.55; g.drawImage(spr.cool, 300, 70, 120, 120);
      g.globalAlpha = clearNight * 0.95; g.beginPath(); g.arc(360, 130, 13, 0, 6.283); g.fillStyle = '#f4f1e6'; g.fill();
      g.globalAlpha = clearNight; g.beginPath(); g.arc(366, 126, 12, 0, 6.283); g.fillStyle = 'rgba(14,22,54,0.92)'; g.fill();
    }
    var lightsOn = clamp(nightSky * 1.1 + (W.rain + W.cloud) * 0.25 * (1 - Lt.day), 0, 1);
    if (lightsOn > 0.03) {
      for (i = 0; i < city.length; i++) {
        var c = city[i]; if (!c.on) continue;
        var tw2 = 0.75 + 0.25 * Math.sin(t * c.f + c.ph);
        g.globalAlpha = clamp(lightsOn * tw2 * (c.low ? 0.8 : 0.9), 0, 1);
        g.fillStyle = c.w ? '#ffe2a8' : '#dbe8ff';
        g.fillRect(c.x, c.y, c.low ? 2.4 : 1.8, c.low ? 2.4 : 2.2);
        if (c.low || i % 3 === 0) {
          var ry0 = 1004 - c.y;   // lake reflection
          g.globalAlpha = clamp(lightsOn * tw2 * 0.32, 0, 1);
          g.fillRect(c.x + Math.sin(t * 2.2 + c.ph) * 1.4, ry0, 1.6, 6 + (c.low ? 14 : 8) * (0.6 + 0.4 * Math.sin(t * 3 + c.ph)));
        }
      }
      g.globalAlpha = lightsOn * 0.35; g.drawImage(spr.warm, 0, 400, 680, 110);
      g.globalAlpha = 1;
    }
    // lightning
    if (Lt.flash > 0.01) {
      g.globalAlpha = clamp(Lt.flash * 0.55, 0, 1); g.fillStyle = '#eef2ff'; g.fillRect(0, 0, 905, 722);
      if (bolt && Lt.flash > 0.25) {
        g.globalAlpha = clamp(Lt.flash, 0, 1); g.strokeStyle = '#ffffff'; g.lineWidth = 2.2; g.shadowColor = 'rgba(190,210,255,0.9)'; g.shadowBlur = 14;
        g.beginPath(); g.moveTo(bolt[0], bolt[1]); for (i = 2; i < bolt.length; i += 2) g.lineTo(bolt[i], bolt[i + 1]); g.stroke();
        g.shadowBlur = 0;
      }
      g.globalAlpha = 1;
    }

    // --- precipitation outside
    if (W.rain > 0.01) drawRain(g, q, inten);
    if (ripples.length && W.rain > 0.01) {
      g.strokeStyle = 'rgba(232,240,248,1)'; g.lineWidth = 0.9;
      for (i = 0; i < ripples.length; i++) { var rp = ripples[i], k = rp.t / rp.life; g.globalAlpha = (1 - k) * 0.55 * W.rain; g.beginPath(); g.ellipse(rp.x, rp.y, rp.m * k + 0.5, (rp.m * k + 0.5) * 0.28, 0, 0, 6.283); g.stroke(); }
      g.globalAlpha = 1;
    }
    if (W.snow > 0.01) drawSnow(g, q, inten, night);
    if (Lt.acc > 0.01) {
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.beginPath(); g.moveTo(SILL[0][0], SILL[0][1]); for (i = 1; i < SILL.length; i++) g.lineTo(SILL[i][0], SILL[i][1]);
      g.strokeStyle = rgba([240, 245, 252], 0.35 * Lt.acc); g.lineWidth = 46 * Lt.acc; g.stroke();
      g.strokeStyle = rgba([250, 252, 255], 0.9 * Lt.acc); g.lineWidth = 20 * Lt.acc; g.stroke();
    }
    drawLeaves(g, leavesOut, 0.9, night);

    // --- glass surface
    if (Lt.frost > 0.02) { g.globalAlpha = clamp(Lt.frost, 0, 1) * (0.6 + 0.4 * Lt.day); g.drawImage(frostCanvas || (buildFrost(), frostCanvas), 0, 0, 906, 722); g.globalAlpha = 1; }
    if (Lt.wet > 0.02) {
      g.fillStyle = rgba([226, 232, 240], 0.07 * Lt.wet); g.fillRect(0, 0, 905, 722);   // condensation haze
      var lb = 0.75 + 0.25 * Lt.day;
      for (i = 0; i < beads.length; i++) {
        var bd = beads[i]; if (bd.th > Lt.wet || bd.off > 0) continue;
        g.globalAlpha = clamp((Lt.wet - bd.th) * 4, 0, 1) * lb;
        g.drawImage(spr.drop, bd.x - bd.r, bd.y - bd.r, bd.r * 2, bd.r * 2);
      }
      g.globalAlpha = 1;
      for (i = 0; i < sliders.length; i++) {
        var sl = sliders[i], tr = sl.trail;
        if (tr.length >= 4) {
          g.beginPath(); g.moveTo(tr[0], tr[1]); for (var j = 2; j < tr.length; j += 2) g.lineTo(tr[j], tr[j + 1]); g.lineTo(sl.x, sl.y);
          g.lineCap = 'round'; g.strokeStyle = rgba([25, 38, 50], 0.13 * Lt.wet); g.lineWidth = sl.r * 0.95; g.stroke();
          g.strokeStyle = rgba([255, 255, 255], 0.2 * Lt.wet); g.lineWidth = sl.r * 0.35; g.stroke();
        }
        g.globalAlpha = clamp(Lt.wet * 1.4, 0, 1);
        g.drawImage(spr.drop, sl.x - sl.r, sl.y - sl.r * 1.15, sl.r * 2, sl.r * 2.3);
        g.globalAlpha = 1;
      }
    }
    // reflections on the glass
    var sheenA = 0.07 * Lt.day * Lt.clear;
    if (sheenA > 0.005) {
      var ph = ((t * 0.04) % 1.6) - 0.3, cx = lerp(-200, 1100, ph);
      var sg = g.createLinearGradient(cx - 160, 0, cx + 160, 260);
      sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, rgba([255, 255, 255], sheenA)); sg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = sg; g.fillRect(0, 0, 905, 722);
    }
    var refl = Lt.lamp * night;
    if (refl > 0.02) {
      g.fillStyle = rgba([255, 205, 150], 0.05 * refl); g.fillRect(0, 0, 905, 722);
      g.globalAlpha = clamp(0.45 * refl, 0, 1); g.drawImage(spr.lamp, 430, 170, 150, 150);
      g.globalAlpha = clamp(0.8 * refl, 0, 1); g.drawImage(spr.lamp, 488, 228, 34, 34);
      g.globalAlpha = 1;
    }

    // --- mask to the panes
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(maskCanvas, 0, 0, DW, DH);
    g.globalCompositeOperation = 'source-over';
  }

  function drawRain(g, q, inten) {
    var wx = windX(), gs = gustAt(simT), vxR = wx * 380 * gs;
    var widths = [1, 1.5, 2.3], alphas = [0.28, 0.42, 0.52];
    for (var l = 0; l < 3; l++) {
      var n = Math.round(RAIN_MAX[l] * q * (0.35 + 0.65 * inten)), cnt = 0, z = [0.25, 0.6, 1][l];
      g.beginPath();
      for (var i = 0; i < rain.length && cnt < n; i++) {
        var d = rain[i]; if (d.l !== l) continue; cnt++;
        var vy = (950 + 800 * z) * d.sp, vx = vxR * (0.45 + z), k = d.len / vy;
        g.moveTo(d.x, d.y); g.lineTo(d.x - vx * k, d.y - d.len);
      }
      g.strokeStyle = rgba(Lt.day > 0.3 ? [235, 242, 250] : [170, 185, 210], alphas[l] * W.rain * (0.6 + 0.4 * Lt.day));
      g.lineWidth = widths[l]; g.lineCap = 'round'; g.stroke();
    }
  }
  function drawSnow(g, q, inten, night) {
    var col = night > 0.5 ? '#dfe7f5' : '#ffffff', i, s, n, cnt;
    for (var l = 0; l < 2; l++) {
      n = Math.round(SNOW_MAX[l] * q * (0.35 + 0.65 * inten)); cnt = 0;
      g.fillStyle = col; g.globalAlpha = W.snow * (l === 0 ? 0.75 : 0.95);
      g.beginPath();
      for (i = 0; i < snow.length && cnt < n; i++) {
        s = snow[i]; if (s.l !== l) continue; cnt++;
        if (l === 0) { g.rect(s.x, s.y, s.r * 1.4, s.r * 1.4); }
        else { g.moveTo(s.x + s.r, s.y); g.arc(s.x, s.y, s.r, 0, 6.283); }
      }
      g.fill();
    }
    n = Math.round(SNOW_MAX[2] * q * (0.35 + 0.65 * inten)); cnt = 0;
    for (i = 0; i < snow.length && cnt < n; i++) {
      s = snow[i]; if (s.l !== 2) continue; cnt++;
      g.globalAlpha = W.snow * 0.85; g.drawImage(spr.flake, s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
    }
    g.globalAlpha = 1;
  }
  function drawLeaves(g, arr, alpha, night) {
    var shadeK = 1 - night * 0.55;
    for (var i = 0; i < arr.length; i++) {
      var p = arr[i]; if (!p.alive) continue;
      var cf = Math.cos(p.fl), side = cf >= 0 ? 1 : 0.72, k = (0.68 + 0.32 * Math.abs(cf)) * side * shadeK;
      g.save();
      g.translate(p.x, p.y); g.rotate(p.rot); g.scale(p.s, p.s * Math.max(0.12, Math.abs(cf)));
      g.globalAlpha = alpha * (0.75 + 0.25 * p.z);
      g.fillStyle = 'rgb(' + (p.col[0] * k | 0) + ',' + (p.col[1] * k | 0) + ',' + (p.col[2] * k | 0) + ')';
      if (p.type === 0) g.fill(spr.petal);
      else { g.fill(spr.leaf); if (tier > 0 && p.s > 6) { g.lineWidth = 0.08; g.strokeStyle = 'rgba(80,60,30,0.35)'; g.stroke(spr.rib); } }
      g.restore();
    }
    g.globalAlpha = 1;
  }
  function drawMotes() {
    var th = rayAngle(), dx = Math.cos(th), dy = Math.sin(th), nx = -dy, ny = dx;
    ctx.fillStyle = '#fff6e0';
    for (var i = 0; i < motes.length; i++) {
      var m = motes[i], best = 0;
      for (var r = 0; r < rays.length; r++) {
        var ry = rays[r], sx = lerp(RAY_P0[0], RAY_P1[0], ry.u), sy = lerp(RAY_P0[1], RAY_P1[1], ry.u);
        var px = m.x - sx, py = m.y - sy, along = px * dx + py * dy; if (along < 0) continue;
        var perp = Math.abs(px * nx + py * ny), half = ry.w * (0.5 + along / 1500 * 0.4);
        var v = 1 - perp / half; if (v > best) best = v;
      }
      if (best <= 0) continue;
      ctx.globalAlpha = clamp(best * Lt.rays * (0.35 + 0.35 * Math.sin(simT * 1.3 + m.ph)), 0, 0.8);
      ctx.fillRect(m.x, m.y, m.r, m.r);
    }
    ctx.globalAlpha = 1;
  }
  function rayAngle() { return lerp(0.36, 0.86, Math.sin(Math.PI * Lt.p)) + Math.sin(simT * 0.11) * 0.015; }

  function renderLight(night) {
    var x = lctx, any = false, t = simT, i;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    x.clearRect(0, 0, 640, 360);
    x.setTransform(640 / DW, 0, 0, 360 / DH, 0, 0);
    var comp = !!(bgImg && bgReady), kk = comp ? 1.6 : 1;
    var R = Lt.rays;
    if (R > 0.01) {
      any = true;
      var col = mixc([255, 247, 226], [255, 188, 118], Lt.golden), th = rayAngle(), dx = Math.cos(th), dy = Math.sin(th), nx = -dy, ny = dx, Ln = 1600;
      x.globalCompositeOperation = 'lighter';
      for (i = 0; i < rays.length; i++) {
        var ry = rays[i], sx = lerp(RAY_P0[0], RAY_P1[0], ry.u), sy = lerp(RAY_P0[1], RAY_P1[1], ry.u);
        var a = R * ry.a * (0.55 + 0.45 * Math.sin(t * ry.f + ry.ph)) * 0.23 * kk;
        var w0 = ry.w * (0.85 + 0.15 * Math.sin(t * 0.2 + ry.ph)), w1 = w0 * 1.9;
        var ex = sx + dx * Ln, ey = sy + dy * Ln;
        var gr = x.createLinearGradient(sx, sy, ex, ey);
        gr.addColorStop(0, rgba(col, 0)); gr.addColorStop(0.07, rgba(col, a)); gr.addColorStop(0.45, rgba(col, a * 0.45)); gr.addColorStop(1, rgba(col, 0));
        x.fillStyle = gr; x.beginPath();
        x.moveTo(sx + nx * w0 / 2, sy + ny * w0 / 2); x.lineTo(ex + nx * w1 / 2, ey + ny * w1 / 2);
        x.lineTo(ex - nx * w1 / 2, ey - ny * w1 / 2); x.lineTo(sx - nx * w0 / 2, sy - ny * w0 / 2); x.closePath(); x.fill();
      }
      x.globalCompositeOperation = 'source-over';
      var warm = Lt.golden > 0.4 ? spr.lamp : spr.warm;
      // window glare + bloom
      x.globalAlpha = clamp(R * 0.42 * kk, 0, 1); x.drawImage(warm, -260, -300, 900, 760);
      // light pools on table/floor follow the sun angle
      var shift = (Lt.p - 0.5) * 160;
      x.globalAlpha = clamp(R * 0.3 * kk, 0, 1); x.drawImage(spr.warm, 300 + shift, 700, 1000, 230);
      x.globalAlpha = clamp(R * 0.22 * kk, 0, 1); x.drawImage(spr.warm, -120 + shift, 800, 820, 300);
      // dappled light breathing on the wall
      var gs = gustAt(t);
      for (i = 0; i < spots.length; i++) {
        var sp = spots[i], o = Math.sin(t * sp.f + sp.ph);
        x.globalAlpha = clamp(R * (0.09 + 0.07 * o) * kk, 0, 1);
        var ox = Math.sin(t * sp.f * 0.7 + sp.ph) * 10 * gs, r = sp.r * (0.9 + 0.1 * o);
        x.drawImage(spr.warm, sp.x - r + ox, sp.y - r, r * 2, r * 2);
      }
      // lens ghosts
      if (Lt.clear > 0.5 && tier > 0) {
        for (i = 1; i <= 3; i++) { x.globalAlpha = R * 0.05 * kk; x.drawImage(spr.cool, 120 + i * 170, 90 + i * 70, 40 + i * 18, 40 + i * 18); }
      }
      x.globalAlpha = 1;
    }
    if (Lt.lamp > 0.02) {
      any = true;
      var L = Lt.lamp;
      x.globalAlpha = clamp(L * 0.55 * kk, 0, 1); x.drawImage(spr.lamp, LAMP.x - 330, LAMP.y - 210, 660, 520);
      var cone = x.createLinearGradient(0, LAMP.y + 10, 0, 1000);
      cone.addColorStop(0, rgba([255, 196, 120], 0.3 * L * kk)); cone.addColorStop(0.5, rgba([255, 196, 120], 0.12 * L * kk)); cone.addColorStop(1, rgba([255, 196, 120], 0));
      x.globalAlpha = 1; x.fillStyle = cone; x.beginPath();
      x.moveTo(LAMP.x - 72, LAMP.y + 8); x.lineTo(LAMP.x + 72, LAMP.y + 8); x.lineTo(LAMP.x + 420, 1000); x.lineTo(LAMP.x - 420, 1000); x.closePath(); x.fill();
      x.globalAlpha = clamp(L * 0.42 * kk, 0, 1); x.drawImage(spr.lamp, 640, 760, 860, 260);    // pool on table
      x.globalAlpha = clamp(L * 0.95, 0, 1); x.drawImage(spr.lamp, LAMP.x - 46, LAMP.y - 22, 92, 60); // bulb
      x.globalAlpha = 1;
    }
    if (night > 0.4 && Lt.clear > 0.3 && W.rain < 0.3) {   // faint moonlight spill from the window
      any = true; x.globalAlpha = clamp((night - 0.4) * 0.25 * Lt.clear, 0, 1); x.drawImage(spr.cool, -100, 640, 900, 360); x.globalAlpha = 1;
    }
    if (Lt.flash > 0.01) { any = true; x.fillStyle = rgba([222, 230, 255], clamp(Lt.flash, 0, 1) * 0.2); x.fillRect(0, 0, DW, DH); }
    return any;
  }

  /* ------------------------------------------------------------------ public API */
  function setBackground(b) {
    bgImg = null; bgReady = false;
    if (!b) return;
    var img = typeof b === 'string' ? new Image() : b;
    if (typeof b === 'string') { img.decoding = 'async'; img.src = b; }
    bgImg = img;
    var done = function () { if (bgImg === img) { bgReady = true; paintOnce(); } };
    if (img.complete && img.naturalWidth) done(); else img.addEventListener('load', done, { once: true });
  }
  function ensure() {
    if (!canvas) { var c = document.getElementById('weatherfx'); if (c) attach(c); }
    return !!canvas;
  }
  function set(o) {
    o = o || {};
    if (o.canvas) attach(o.canvas);
    if (o.mode != null) {
      var raw = String(o.mode).toLowerCase().trim(), m = ALIAS[raw] || raw;
      if (MODES.indexOf(m) >= 0) { opts.mode = m; stormHint = /storm|thunder/.test(raw); }
    }
    ['wind', 'intensity', 'fps', 'timeScale'].forEach(function (k) { if (o[k] != null && isFinite(+o[k])) opts[k] = +o[k]; });
    if ('temp' in o) opts.temp = o.temp == null || !isFinite(+o.temp) ? null : +o.temp;
    if ('isDay' in o) opts.isDay = o.isDay == null ? null : !!o.isDay;
    if ('thunder' in o) opts.thunder = o.thunder === 'auto' ? 'auto' : !!o.thunder;
    if (o.season) opts.season = String(o.season);
    if ('lamp' in o) opts.lamp = o.lamp === 'auto' || o.lamp == null ? 'auto' : +o.lamp;
    if ('petals' in o) opts.petals = !!o.petals;
    if ('debug' in o) opts.debug = !!o.debug;
    if (o.fit && /^(cover|contain|fill)$/.test(o.fit)) { opts.fit = o.fit; if (canvas) resize(); }
    if (o.quality && /^(auto|high|medium|low)$/.test(o.quality)) { opts.quality = o.quality; if (started) applyQuality(); }
    if ('time' in o) setTime(o.time);
    if ('background' in o) setBackground(o.background);
    if ('active' in o) opts.active = !!o.active;
    if (ensure()) { reschedule(); if (reduced || !wantRun()) paintOnce(); }
    return get();
  }
  function get() { var c = {}; for (var k in opts) c[k] = opts[k]; return c; }
  function phase() {
    var p = kst(nowMs());
    return { kstHour: +p.h.toFixed(3), kst: fmtH(p.h), sunrise: fmtH(p.rise), sunset: fmtH(p.set), daylight: +Lt.day.toFixed(3), golden: +Lt.golden.toFixed(3), twilight: +Lt.twilight.toFixed(3), sunProgress: +p.p.toFixed(3), season: seasonOf() };
  }
  function stats() {
    return { running: !!(raf || timer), tier: tier, maxTier: maxTier, fpsCap: fpsCap(), fps: +perf.fps.toFixed(1), frameCostMs: +perf.cost.toFixed(2), reducedMotion: reduced, onBattery: onBattery, batteryLow: battLow,
      canvas: view.bw + 'x' + view.bh, dpr: view.dpr, layerScale: view.L, composite: !!(bgImg && bgReady),
      weights: { sun: +W.sun.toFixed(2), cloud: +W.cloud.toFixed(2), rain: +W.rain.toFixed(2), snow: +W.snow.toFixed(2), wind: +W.wind.toFixed(2), night: +W.night.toFixed(2) },
      light: { rays: +Lt.rays.toFixed(2), lamp: +Lt.lamp.toFixed(2), wet: +Lt.wet.toFixed(2), snowAcc: +Lt.acc.toFixed(2), frost: +Lt.frost.toFixed(2) } };
  }
  var API = {
    __v: '1.0.0',
    set: set, get: get, phase: phase, stats: stats,
    init: function (c) { attach(c || '#weatherfx'); return API; },
    /** deterministic stepping for previews/tests: advance the simulation by `sec` seconds and paint */
    advance: function (sec) { if (!ensure()) return; var n = Math.max(1, Math.round((sec || 0) * 30)); for (var i = 0; i < n; i++) step(reduced ? 0 : 1 / 30, 1 / 30); shadeT = 1; render(); },
    pause: function () { opts.active = false; kick(); }, resume: function () { opts.active = true; kick(); },
    destroy: function () {
      stopLoop(); if (attach.ro) attach.ro.disconnect(); if (attach.io) attach.io.disconnect();
      document.removeEventListener('visibilitychange', kick);
      if (ctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); }
      canvas = ctx = null;
    },
    /** convenience: map an OpenWeather-style condition id/main + is_day to set() options */
    fromWeather: function (main, extra) {
      var s = String(main || '').toLowerCase(), m = 'sun';
      if (/thunder|storm/.test(s)) m = 'thunder'; else if (/rain|drizzle|shower/.test(s)) m = 'rain'; else if (/snow|sleet/.test(s)) m = 'snow';
      else if (/cloud|overcast|fog|mist|haze|dust/.test(s)) m = 'cloud'; else if (/wind|gust|breeze/.test(s)) m = 'wind';
      var o = { mode: m }; if (extra) for (var k in extra) o[k] = extra[k];
      return set(o);
    }
  };
  global.GreenhouseFX = API;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensure, { once: true }); else ensure();
  try { global.dispatchEvent(new CustomEvent('greenhousefxready', { detail: { version: API.__v } })); } catch (e) { /* old browsers */ }
})(window);
