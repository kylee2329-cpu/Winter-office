/* =============================================================
   Winter Studio — living scene (Canvas 2D)
   -------------------------------------------------------------
   The approved studio illustration is the still, and three small
   animations are drawn on a canvas that sits exactly on top of it,
   in the picture's own coordinate space (1672 × 941), so nothing
   drifts when the stage is scaled to cover / contain.

     ① mug steam   — a slow plume from the coffee surface
     ② snow        — only inside the window glass (clipped zones)
     ③ fireplace   — a breathing amber glow + a few rising embers

   The picture was painted with snow already in the windows, so the
   falling flakes are kept quiet: small, semi-transparent, and they
   never cross the lamp, the skincare tray, the sofas or the desk.
   ============================================================= */
(function (global) {
  'use strict';

  const W = 1672;          // design width  = image width
  const H = 941;           // design height = image height

  /* --- where snow may fall: window glass only (normalised) ------------ */
  const ZONES = [
    {   // the big window on the right, in front of the pines
      x0: 0.600, y0: 0.000, x1: 1.000, y1: 0.735,
      holes: [
        { x0: 0.665, y0: 0.330, x1: 0.830, y1: 0.610 },   // brass lamp
        { x0: 0.600, y0: 0.575, x1: 0.960, y1: 0.735 },   // desk, tray, bottles
        { x0: 0.940, y0: 0.560, x1: 1.000, y1: 0.735 }    // near edge of the table
      ]
    },
    {   // skylight above the mezzanine
      x0: 0.380, y0: 0.000, x1: 0.680, y1: 0.140,
      holes: [
        { x0: 0.380, y0: 0.000, x1: 0.400, y1: 0.140 },
        { x0: 0.660, y0: 0.000, x1: 0.680, y1: 0.140 }
      ]
    },
    {   // window behind the mezzanine (behind the sofa)
      x0: 0.440, y0: 0.150, x1: 0.600, y1: 0.340,
      holes: [
        { x0: 0.575, y0: 0.150, x1: 0.600, y1: 0.340 },   // golf bag
        { x0: 0.440, y0: 0.300, x1: 0.575, y1: 0.340 }    // plants / sofa backs
      ]
    },
    {   // the living-room window at the front
      x0: 0.280, y0: 0.400, x1: 0.600, y1: 0.575,
      holes: []
    }
  ];

  /* --- the mug and the fireplace, measured off the picture ------------ */
  const MUG = { x: 0.484, y: 0.789, top: 0.540 };     // coffee surface → plume top
  const FIRE = { x: 0.045, y: 0.610, w: 0.115, h: 0.200 };
  const EMBER = { x0: 0.014, x1: 0.062, y0: 0.545, y1: 0.660 };

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  /* even-odd path: zone rectangle minus the things standing in front of it */
  function zonePath(zone) {
    const p = new Path2D();
    p.rect(zone.x0 * W, zone.y0 * H, (zone.x1 - zone.x0) * W, (zone.y1 - zone.y0) * H);
    (zone.holes || []).forEach((h) => {
      p.rect(h.x0 * W, h.y0 * H, (h.x1 - h.x0) * W, (h.y1 - h.y0) * H);
    });
    return p;
  }

  function inZone(zone, x, y) {
    if (x < zone.x0 || x > zone.x1 || y < zone.y0 || y > zone.y1) return false;
    return !(zone.holes || []).some((h) => x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1);
  }

  const areaOf = (z) =>
    (z.x1 - z.x0) * (z.y1 - z.y0) -
    (z.holes || []).reduce((a, h) => a + (h.x1 - h.x0) * (h.y1 - h.y0), 0);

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

    /* ---------------- snow ---------------- */
    const totalArea = ZONES.reduce((a, z) => a + areaOf(z), 0);
    const flakes = [];
    ZONES.forEach((zone, zi) => {
      const n = Math.round((opt.snow || 150) * areaOf(zone) / totalArea);
      for (let i = 0; i < n; i++) flakes.push(spawnFlake(zone, zi, true));
    });

    function spawnFlake(zone, zi, initial) {
      let x = 0, y = 0, tries = 0;
      do {
        x = rand(zone.x0, zone.x1) * W;
        y = initial ? rand(zone.y0, zone.y1) * H : (zone.y0 - rand(0, 0.02)) * H;
        tries++;
      } while (!inZone(zone, x / W, y / H) && tries < 24);
      const deep = Math.random();                       // 0 = far, 1 = near
      return {
        zone: zi,
        x: x,
        y: y,
        r: (0.55 + deep * 1.9) * (W / 1672) * 1.55,
        vy: (10 + deep * 30) * (H / 941) * 1.1,
        amp: (2 + deep * 6),
        phase: rand(0, Math.PI * 2),
        freq: rand(0.25, 0.75),
        alpha: 0.22 + deep * 0.45
      };
    }

    function updateSnow(dt) {
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        const zone = ZONES[f.zone];
        f.y += f.vy * dt * (0.85 + 0.3 * Math.sin(clock * 0.4 + f.phase));
        f.x += Math.sin(clock * f.freq + f.phase) * f.amp * dt + 2.2 * dt;
        const bottom = zone.y1 * H;
        if (f.y > bottom || f.x > zone.x1 * W + 6) {
          flakes[i] = spawnFlake(zone, f.zone, false);
        }
      }
    }

    function drawSnow() {
      ctx.save();
      for (let zi = 0; zi < ZONES.length; zi++) {
        const zone = ZONES[zi];
        ctx.save();
        ctx.clip(zonePath(zone), 'evenodd');
        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          if (f.zone !== zi) continue;
          ctx.globalAlpha = f.alpha;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, 6.2832);
          ctx.fillStyle = '#eaf3ff';
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    /* ---------------- steam ---------------- */
    // small offscreen canvas: cheap to paint, and upscaled it is already soft
    const steamW = 120, steamH = 160;
    const steam = document.createElement('canvas');
    steam.width = steamW; steam.height = steamH;
    const sctx = steam.getContext('2d');

    const streams = [];
    for (let i = 0; i < 6; i++) {
      streams.push({
        off: (i - 2.5) * 0.15 + rand(-0.025, 0.025),
        speed: rand(0.10, 0.19),
        phase: rand(0, 6.28),
        width: rand(0.13, 0.22),
        alpha: rand(0.62, 1.0)
      });
    }

    function drawSteam() {
      sctx.clearRect(0, 0, steamW, steamH);
      sctx.globalCompositeOperation = 'lighter';
      for (let s = 0; s < streams.length; s++) {
        const st = streams[s];
        const puffs = 12;
        for (let k = 0; k < puffs; k++) {
          // t: 0 at the cup, 1 at the top of the plume
          const t = (clock * st.speed + k / puffs) % 1;
          const ease = 1 - Math.pow(1 - t, 1.7);         // quick off the surface, slowing as it opens
          const y = steamH - ease * steamH * 0.94;
          const sway = Math.sin(clock * 0.9 + t * 3.6 + st.phase) * (1.5 + 20 * t);
          const x = steamW * (0.5 + st.off * (0.30 + 0.9 * t)) + sway;
          const r = (7.5 + 15.0 * t) * (0.72 + st.width);
          const fade = Math.pow(1 - t, 0.7);
          const a = clamp01(fade * 0.74 * st.alpha *
                  (0.72 + 0.28 * Math.sin(clock * 0.8 + st.phase + t * 2.2)));
          if (a <= 0.004) continue;
          const g = sctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, 'rgba(226,238,250,' + a.toFixed(3) + ')');
          g.addColorStop(0.55, 'rgba(210,228,245,' + (a * 0.42).toFixed(3) + ')');
          g.addColorStop(1, 'rgba(200,220,240,0)');
          sctx.fillStyle = g;
          sctx.beginPath();
          sctx.arc(x, y, r, 0, 6.2832);
          sctx.fill();
        }
      }
      sctx.globalCompositeOperation = 'source-over';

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
      // warm halo that spills a little onto the stone around the firebox
      const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, 0.16 * W);
      halo.addColorStop(0, 'rgba(255,150,60,' + (0.085 * flick * breathe).toFixed(3) + ')');
      halo.addColorStop(0.45, 'rgba(255,124,40,' + (0.040 * flick * breathe).toFixed(3) + ')');
      halo.addColorStop(1, 'rgba(255,110,30,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.16 * W, 0, 6.2832);
      ctx.fill();

      // embers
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
      // a calm frame is enough when motion is not wanted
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
      zones: ZONES,
      W: W,
      H: H
    };
  }

  global.SceneEngine = { create: create, W: W, H: H, ZONES: ZONES };
})(window);
