/* =============================================================
   Winter Studio — living scene (Canvas 2D)
   -------------------------------------------------------------
   The approved studio illustration is the still, and three small
   animations are drawn on a canvas that sits exactly on top of it,
   in the picture's own coordinate space (1672 × 941), so nothing
   drifts when the stage is scaled to cover / contain.

     ① mug steam   — a slow plume from the coffee surface
     ② snow        — a blowing winter blizzard, glass only
     ③ fireplace   — a breathing amber glow + a few rising embers

   The snow no longer trusts a hand-drawn rectangle: every frame it
   is painted on its own layer and then punched through the alpha
   mask of assets/window-mask.png (destination-in), which was
   extracted from the still's cold blue glass.  A flake can therefore
   never land on the iron frames, the mezzanine rail, the brass lamp,
   the plants, the sofas or the desk — only behind the glass.
   ============================================================= */
(function (global) {
  'use strict';

  const W = 1672;          // design width  = image width
  const H = 941;           // design height = image height

  const MASK_URL = 'assets/window-mask.png';

  /* --- window boxes (normalised): where a flake may drift / wrap ---------
     The fine shape comes from the mask; these boxes only keep the wind
     circulation inside the right part of the house. ---------------------- */
  const ZONES = [
    { x0: 0.596, y0: 0.000, x1: 1.000, y1: 0.745 },   // big window, right
    { x0: 0.372, y0: 0.000, x1: 0.700, y1: 0.150 },   // skylight
    { x0: 0.432, y0: 0.140, x1: 0.606, y1: 0.350 },   // behind the mezzanine
    { x0: 0.271, y0: 0.392, x1: 0.609, y1: 0.590 }    // living-room window
  ];

  /* --- the mug and the fireplace, measured off the picture ------------ */
  const MUG = { x: 0.484, y: 0.789, top: 0.540 };     // coffee surface → plume top
  const FIRE = { x: 0.045, y: 0.610, w: 0.115, h: 0.200 };
  const EMBER = { x0: 0.014, x1: 0.062, y0: 0.545, y1: 0.660 };

  const SNOW_TOTAL = 600;      // visible flakes (3 depth layers)
  const LAYER_MIX = [0.45, 0.37, 0.18];

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  const areaOf = (z) => (z.x1 - z.x0) * (z.y1 - z.y0);

  function zonePath(zone) {
    const p = new Path2D();
    p.rect(zone.x0 * W, zone.y0 * H, (zone.x1 - zone.x0) * W, (zone.y1 - zone.y0) * H);
    return p;
  }

  /* --- a soft round snow sprite, built once per layer ------------------ */
  function makeSprite(px, hard) {
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d');
    const r = px / 2;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    if (hard) {
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.38, 'rgba(246,251,255,0.96)');
      grad.addColorStop(0.72, 'rgba(226,240,255,0.42)');
      grad.addColorStop(1, 'rgba(214,233,255,0)');
    } else {
      grad.addColorStop(0, 'rgba(255,255,255,0.92)');
      grad.addColorStop(0.30, 'rgba(247,252,255,0.58)');
      grad.addColorStop(0.66, 'rgba(226,241,255,0.20)');
      grad.addColorStop(1, 'rgba(214,233,255,0)');
    }
    g.fillStyle = grad;
    g.beginPath();
    g.arc(r, r, r, 0, 6.2832);
    g.fill();
    return c;
  }

  function create(canvas, options) {
    const opt = options || {};
    const ctx = canvas.getContext('2d', { alpha: true });
    canvas.width = W;
    canvas.height = H;

    const reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let running = false;
    let raf = null;
    let last = 0;
    let clock = 0;                 // scene seconds (stops while paused)
    let frames = 0;
    let pausedByUser = false;

    /* ---------------- snow layer (half resolution is plenty) ---------- */
    const SS = 0.5;
    const SW = Math.round(W * SS);
    const SH = Math.round(H * SS);
    const snow = document.createElement('canvas');
    snow.width = SW;
    snow.height = SH;
    const sctx = snow.getContext('2d');

    const sprites = [makeSprite(9, true), makeSprite(17, true), makeSprite(64, false)];
    const flakes = [];

    let maskImg = null;
    let maskSmall = null;                          // mask pre-scaled to the snow layer
    let maskReady = false;
    let zoneWeight = ZONES.map(areaOf);           // fallback: plain box area

    /* per-zone columns of glass, read out of the mask -------------------- */
    function measureMask(img) {
      const mw = 209, mh = 118;                   // coarse read-out is enough
      const c = document.createElement('canvas');
      c.width = mw; c.height = mh;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, mw, mh);
      let data;
      try { data = g.getImageData(0, 0, mw, mh).data; } catch (e) { return null; }
      const out = ZONES.map((z, zi) => ({ cols: [], glass: 0, zi: zi }));
      for (let py = 0; py < mh; py++) {
        for (let px = 0; px < mw; px++) {
          if (data[(py * mw + px) * 4 + 3] < 128) continue;
          const fx = (px + 0.5) / mw, fy = (py + 0.5) / mh;
          for (let zi = 0; zi < ZONES.length; zi++) {
            const z = ZONES[zi];
            if (fx < z.x0 || fx > z.x1 || fy < z.y0 || fy > z.y1) continue;
            out[zi].glass++;
            break;
          }
        }
      }
      // columns: for each coarse column that holds glass, the vertical span
      for (const o of out) {
        const z = ZONES[o.zi];
        const c0 = Math.ceil(z.x0 * mw), c1 = Math.floor(z.x1 * mw);
        for (let px = c0; px < c1; px++) {
          let top = -1, bot = -1;
          for (let py = 0; py < mh; py++) {
            if (data[(py * mw + px) * 4 + 3] >= 128) { if (top < 0) top = py; bot = py; }
          }
          if (top >= 0 && bot - top >= 2) {
            o.cols.push({ x: (px + 0.5) / mw, t: (top + 0.5) / mh, b: (bot + 1) / mh });
          }
        }
      }
      return out;
    }

    function pickZone() {
      const total = zoneWeight.reduce((a, b) => a + b, 0) || 1;
      let r = Math.random() * total;
      for (let i = 0; i < zoneWeight.length; i++) {
        r -= zoneWeight[i];
        if (r <= 0) return i;
      }
      return zoneWeight.length - 1;
    }

    function newFlake(layer, initial) {
      const zi = pickZone();
      const z = ZONES[zi];
      const deep = [0.16, 0.52, 0.94][layer] + rand(-0.12, 0.12);
      const f = {
        layer: layer,
        zone: zi,
        x: rand(z.x0, z.x1) * W,
        y: initial ? rand(z.y0, z.y1) * H : (z.y0 - rand(0, 0.06)) * H,
        r: [rand(0.7, 1.15), rand(1.5, 2.3), rand(4.2, 9.5)][layer],
        vy: [rand(26, 40), rand(46, 72), rand(82, 124)][layer],
        wind: [0.72, 1.0, 1.32][layer],
        sway: [rand(0.6, 1.6), rand(1.2, 3.0), rand(2.0, 5.0)][layer],
        freq: [rand(0.5, 1.1), rand(0.35, 0.9), rand(0.25, 0.7)][layer],
        phase: rand(0, Math.PI * 2),
        alpha: [rand(0.34, 0.56), rand(0.60, 0.86), rand(0.16, 0.30)][layer],
        spin: rand(-0.8, 0.8)
      };
      f.rBase = f.r;
      return f;
    }

    function buildFlakes() {
      flakes.length = 0;
      for (let li = 0; li < 3; li++) {
        const n = Math.round(SNOW_TOTAL * LAYER_MIX[li]);
        for (let i = 0; i < n; i++) flakes.push(newFlake(li, true));
      }
    }

    buildFlakes();

    /* columns from the mask, used for a calm respawn at the top of the glass */
    let zoneCols = null;
    function respawn(f) {
      const z = ZONES[f.zone];
      let x = rand(z.x0, z.x1) * W;
      let y = (z.y0 - rand(0, 0.05)) * H;
      if (zoneCols && zoneCols[f.zone] && zoneCols[f.zone].cols.length) {
        const cols = zoneCols[f.zone].cols;
        const c = cols[(Math.random() * cols.length) | 0];
        x = (c.x + rand(-0.004, 0.004)) * W;
        y = (Math.max(z.y0, c.t - rand(0, 0.08))) * H;
      }
      f.x = x;
      f.y = y;
      f.phase = rand(0, Math.PI * 2);
      f.alpha = [rand(0.34, 0.56), rand(0.60, 0.86), rand(0.16, 0.30)][f.layer];
    }

    /* ---------------- wind ---------------- */
    function windAt(t) {
      const base = 82 + 34 * Math.sin(t * 0.13) + 16 * Math.sin(t * 0.31 + 1.7);
      const g = Math.sin(t * 0.27 + 0.6 * Math.sin(t * 0.07));
      const gust = Math.pow(Math.max(0, g), 5);          // sharp, punchy bursts
      return base + gust * 360;
    }

    function updateSnow(dt) {
      const wind = windAt(clock);
      const gustF = clamp01((wind - 80) / 300);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        const z = ZONES[f.zone];
        const flutter = Math.sin(clock * f.freq * 2.2 + f.phase);
        f.vx = wind * f.wind + f.sway * flutter * (1 + gustF * 1.6);
        f.vyNow = f.vy * (1 + 0.22 * Math.sin(clock * 0.9 + f.phase) + gustF * 0.35);
        f.x += f.vx * dt;
        f.y += f.vyNow * dt;
        f.rot = (f.rot || 0) + f.spin * dt * (1 + gustF);

        const left = z.x0 * W - 24, right = z.x1 * W + 24;
        if (f.x > right) f.x = left + rand(0, 0.04) * W;
        else if (f.x < left) f.x = right - rand(0, 0.04) * W;
        if (f.y > z.y1 * H + 6) respawn(f);
      }
    }

    /* ---------------- snow paint ---------------- */
    function paintFlakes() {
      const smear = 0.05;                 // seconds of travel painted as a streak
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        const s = sprites[f.layer];
        const r = f.r * (f.layer === 2 ? (1 + 0.18 * Math.sin((f.rot || 0) * 2.0)) : 1);
        const x = f.x * SS, y = f.y * SS;
        sctx.globalAlpha = f.alpha;
        sctx.drawImage(s, x - r, y - r, r * 2, r * 2);
        if (f.layer > 0) {
          // a short diagonal smear along the wind sells the blizzard
          const bx = f.vx * smear * SS * 0.5, by = f.vyNow * smear * SS * 0.5;
          sctx.globalAlpha = f.alpha * 0.46;
          sctx.drawImage(s, x - r - bx, y - r - by, r * 2, r * 2);
          sctx.globalAlpha = f.alpha * 0.20;
          sctx.drawImage(s, x - r - bx * 2.1, y - r - by * 2.1, r * 2, r * 2);
        }
      }
      sctx.globalAlpha = 1;
    }

    function drawSnow() {
      sctx.clearRect(0, 0, SW, SH);
      paintFlakes();

      if (maskReady && maskSmall) {
        // punch the glass mask through the snow layer: interior stays dry
        sctx.globalCompositeOperation = 'destination-in';
        sctx.drawImage(maskSmall, 0, 0);
        sctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(snow, 0, 0, W, H);
      } else {
        // the mask is still on its way (or offline): confine to the boxes
        ctx.save();
        for (let zi = 0; zi < ZONES.length; zi++) {
          ctx.save();
          ctx.clip(zonePath(ZONES[zi]));
          ctx.drawImage(snow, 0, 0, W, H);
          ctx.restore();
        }
        ctx.restore();
      }
    }

    /* load the glass mask once */
    if (typeof Image === 'function') {
      const img = new Image();
      img.decoding = 'async';
      img.onload = function () {
        maskImg = img;
        const mc = document.createElement('canvas');
        mc.width = SW; mc.height = SH;
        const mg = mc.getContext('2d');
        mg.imageSmoothingQuality = 'high';
        mg.drawImage(img, 0, 0, SW, SH);
        maskSmall = mc;
        maskReady = true;
        const measured = measureMask(img);
        if (measured) {
          zoneCols = measured;
          zoneWeight = measured.map((m) => Math.max(1, m.glass));
          // re-balance the flurry over the real glass (not over the furniture)
          const re = [];
          for (let li = 0; li < 3; li++) {
            const n = Math.round(SNOW_TOTAL * LAYER_MIX[li]);
            for (let i = 0; i < n; i++) re.push(newFlake(li, true));
          }
          flakes.length = 0;
          for (const f of re) flakes.push(f);
        }
        if (opt.onMask) opt.onMask(zoneWeight);
        if (reduced) draw();        // a still frame should still show the snow
      };
      img.onerror = function () { maskReady = false; };
      img.src = MASK_URL;
    }

    /* ---------------- steam ---------------- */
    const steamW = 120, steamH = 160;
    const steam = document.createElement('canvas');
    steam.width = steamW; steam.height = steamH;
    const stctx = steam.getContext('2d');

    const streams = [];
    for (let i = 0; i < 6; i++) {
      // the plume: unhurried, S-curving, gone in a soft haze
      streams.push({
        off: (i - 2.5) * 0.15 + rand(-0.025, 0.025),
        speed: rand(0.065, 0.125),          // slow enough to read as “모락모락”
        phase: rand(0, 6.28),
        width: rand(0.13, 0.22),
        alpha: rand(0.62, 1.0)
      });
    }

    function drawSteam() {
      stctx.clearRect(0, 0, steamW, steamH);
      stctx.globalCompositeOperation = 'lighter';
      for (let s = 0; s < streams.length; s++) {
        const st = streams[s];
        const puffs = 12;
        for (let k = 0; k < puffs; k++) {
          const t = (clock * st.speed + k / puffs) % 1;
          const ease = 1 - Math.pow(1 - t, 1.7);
          const y = steamH - ease * steamH * 0.94;
          const sway = (Math.sin(clock * 0.52 + t * 2.1 + st.phase) * 0.72 +
                        Math.sin(clock * 0.21 + t * 4.3 + st.phase * 1.7) * 0.28) * (2 + 26 * t);
          const x = steamW * (0.5 + st.off * (0.30 + 0.9 * t)) + sway;
          const r = (7.5 + 15.0 * t) * (0.72 + st.width);
          const fade = Math.pow(1 - t, 0.7);
          const a = clamp01(fade * 0.74 * st.alpha *
                  (0.72 + 0.28 * Math.sin(clock * 0.8 + st.phase + t * 2.2)));
          if (a <= 0.004) continue;
          const g = stctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, 'rgba(226,238,250,' + a.toFixed(3) + ')');
          g.addColorStop(0.55, 'rgba(210,228,245,' + (a * 0.42).toFixed(3) + ')');
          g.addColorStop(1, 'rgba(200,220,240,0)');
          stctx.fillStyle = g;
          stctx.beginPath();
          stctx.arc(x, y, r, 0, 6.2832);
          stctx.fill();
        }
      }
      stctx.globalCompositeOperation = 'source-over';

      const x = (MUG.x - 0.075) * W;
      const y = (MUG.top - 0.012) * H;
      const w = 0.15 * W;
      const h = (MUG.y + 0.012 - MUG.top + 0.012) * H;
      ctx.save();
      ctx.globalAlpha = 0.92;
      if ('filter' in ctx) ctx.filter = 'blur(5px)';
      ctx.drawImage(steam, x, y, w, h);
      ctx.restore();
    }

    /* ---------------- fireplace ---------------- */
    const embers = [];
    for (let i = 0; i < 10; i++) {
      embers.push({
        x: rand(EMBER.x0, EMBER.x1) * W,
        y: rand(EMBER.y0, EMBER.y1) * H,
        vy: rand(5, 12),
        life: rand(0, 1),
        dur: rand(1.3, 2.4),
        size: rand(0.45, 1.15),
        sway: rand(0, 6.28)
      });
    }

    function drawFire(dt) {
      const cx = FIRE.x * W;
      const cy = FIRE.y * H;
      const flick = 0.80 + 0.10 * Math.sin(clock * 3.1) + 0.06 * Math.sin(clock * 7.7)
                  + 0.04 * Math.sin(clock * 13.3);
      const breathe = 0.78 + 0.22 * Math.sin(clock * 0.55);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, 0.16 * W);
      halo.addColorStop(0, 'rgba(255,150,60,' + (0.085 * flick * breathe).toFixed(3) + ')');
      halo.addColorStop(0.45, 'rgba(255,124,40,' + (0.040 * flick * breathe).toFixed(3) + ')');
      halo.addColorStop(1, 'rgba(255,110,30,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.16 * W, 0, 6.2832);
      ctx.fill();

      for (let i = 0; i < embers.length; i++) {
        const e = embers[i];
        e.life += dt;
        if (e.life > e.dur) {
          e.life = 0;
          e.x = rand(EMBER.x0, EMBER.x1) * W;
          e.y = rand(EMBER.y0, EMBER.y1) * H;
          e.dur = rand(1.3, 2.4);
          e.vy = rand(5, 12);
        }
        const t = e.life / e.dur;
        const x = e.x + Math.sin(e.life * 3.4 + e.sway) * 2.4;
        const y = Math.max(EMBER.y0 * H * 0.94, e.y - e.vy * e.life);
        const a = Math.sin(Math.PI * t) * 0.85 * flick;
        if (a <= 0.01) continue;
        const g = ctx.createRadialGradient(x, y, 0, x, y, e.size * 3);
        g.addColorStop(0, 'rgba(255,196,120,' + a.toFixed(3) + ')');
        g.addColorStop(0.4, 'rgba(255,140,55,' + (a * 0.5).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(255,110,30,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, e.size * 3, 0, 6.2832);
        ctx.fill();
      }
      ctx.restore();
    }

    /* ---------------- frame ---------------- */
    function draw(dt) {
      ctx.clearRect(0, 0, W, H);
      drawFire(typeof dt === 'number' ? dt : 0.016);
      drawSnow();
      drawSteam();
      frames++;
    }

    function step(now) {
      raf = requestAnimationFrame(step);
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      clock += dt;
      updateSnow(dt);
      draw(dt);
      if (typeof opt.onFrame === 'function') opt.onFrame(dt);
    }

    function play() {
      pausedByUser = false;
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(step);
    }

    function pause() {
      pausedByUser = true;
      if (raf) cancelAnimationFrame(raf);
      raf = null;
      running = false;
    }

    function toggle() { running ? pause() : play(); }

    /* first paint happens immediately so the still never looks empty */
    draw();
    if (reduced) {
      clock = 6;
      updateSnow(0.016);
      draw();
    } else {
      play();
    }

    return {
      canvas: canvas,
      play: play,
      pause: pause,
      toggle: toggle,
      draw: draw,
      get running() { return running; },
      get paused() { return pausedByUser; },
      get frames() { return frames; },
      get seconds() { return clock; },
      get flakes() { return flakes.length; },
      get maskReady() { return maskReady; },
      get mask() { return maskImg; },
      zones: ZONES,
      W: W,
      H: H
    };
  }

  global.SceneEngine = {
    create: create, W: W, H: H, ZONES: ZONES,
    MASK_URL: MASK_URL, SNOW_TOTAL: SNOW_TOTAL
  };
})(window);
