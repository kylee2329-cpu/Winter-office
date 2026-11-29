/* =============================================================
   Winter Studio — crystal jazz piano engine (Web Audio API)
   -------------------------------------------------------------
   · clear, clean e-piano / acoustic piano hybrid
     (bright hammer attack partials + tine FM, no low-pass mud,
      no noise, no vinyl)
   · 4+ section form (A · A' · B · C · A'' · D) = 52 bars @ 82 BPM
     ≈ 2 min 32 s per cycle, seamless turnaround back to Cmaj9
   · soft stereo plate reverb for air, gentle bus compression
   ============================================================= */
(function (global) {
  'use strict';

  const BPM = 82;
  const BEAT = 60 / BPM;
  const SWING = 0.60;               // off-beat landing point inside the beat
  const SECTIONS = [
    { id: 'intro', prog: 'I', style: 'arp',   seed:  7, melody: false },
    { id: 'A',     prog: 'A', style: 'comp',  seed: 11, melody: true  },
    { id: 'A2',    prog: 'A', style: 'comp',  seed: 23, melody: true  },
    { id: 'B',     prog: 'B', style: 'pad',   seed: 31, melody: true  },
    { id: 'C',     prog: 'C', style: 'arp16', seed: 41, melody: true  },
    { id: 'A3',    prog: 'A', style: 'comp',  seed: 53, melody: true  },
    { id: 'D',     prog: 'D', style: 'outro', seed: 61, melody: true  }
  ];

  /* ---------- harmony ---------- */
  const CHORDS = {
    // root = bass register, voicing = LH comping spread (MIDI)
    Cmaj9:   { root: 36, voicing: [60, 64, 67, 71, 74], key: 60 }, // C  E  G  B  D
    Fmaj9:   { root: 41, voicing: [57, 60, 64, 67, 72], key: 60 }, // A  C  E  G  C
    Dm9:     { root: 38, voicing: [62, 65, 69, 72, 76], key: 60 }, // D  F  A  C  E
    G13sus4: { root: 43, voicing: [60, 62, 65, 69, 76], key: 60 }, // C  D  F  A  E
    Am9:     { root: 45, voicing: [57, 60, 64, 67, 71], key: 60 }, // A  C  E  G  B
    Em7:     { root: 40, voicing: [64, 67, 71, 74],     key: 60 }, // E  G  B  D
    Bbmaj7:  { root: 46, voicing: [58, 62, 65, 69],     key: 58 }, // Bb D  F  A
    Ebmaj7:  { root: 39, voicing: [63, 67, 70, 74],     key: 63 }  // Eb G  Bb D
  };

  const PROG = {
    I: ['Cmaj9', 'Am9', 'Fmaj9', 'G13sus4'],
    A: ['Cmaj9', 'Am9', 'Dm9', 'G13sus4', 'Cmaj9', 'Fmaj9', 'Em7', 'Am9'],
    B: ['Fmaj9', 'Bbmaj7', 'Em7', 'Am9', 'Dm9', 'G13sus4', 'Cmaj9', 'Cmaj9'],
    C: ['Ebmaj7', 'Bbmaj7', 'Am9', 'Dm9', 'G13sus4', 'Cmaj9', 'Fmaj9', 'G13sus4'],
    D: ['Am9', 'Dm9', 'Bbmaj7', 'Ebmaj7', 'Fmaj9', 'Em7', 'Dm9', 'G13sus4']
  };

  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const SCALE = { 60: MAJOR, 58: MAJOR, 63: MAJOR };

  /* ---------- small helpers ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const pc = (m) => ((m % 12) + 12) % 12;

  function beatTime(beatInBar) {           // swung position inside the bar → seconds
    const b = Math.floor(beatInBar + 1e-9);
    const f = beatInBar - b;
    let ff = f;
    if (Math.abs(f - 0.5) < 0.03) ff = SWING;
    else if (Math.abs(f - 0.25) < 0.03) ff = SWING * 0.5;
    else if (Math.abs(f - 0.75) < 0.03) ff = (1 + SWING) / 2;
    return (b + ff) * BEAT;
  }

  function rotateVoicing(v, n) {
    const out = v.slice();
    for (let k = 0; k < n; k++) {
      out.sort((a, b) => a - b);
      const low = out.shift();
      if (low + 12 <= 81) out.push(low + 12);
      else out.unshift(low);
    }
    return out.sort((a, b) => a - b);
  }

  function scalePool(tonic) {
    const deg = SCALE[tonic] || MAJOR;
    const pool = [];
    for (let oct = -1; oct <= 2; oct++) {
      deg.forEach((d) => pool.push(tonic + oct * 12 + d));
    }
    return pool.filter((p) => p >= 66 && p <= 91).sort((a, b) => a - b);
  }

  /* ---------- melody ---------- */
  const RHY = {
    comp: [
      [[1, 1, 1, 1], [1.5, 0.5, 1, 1], [1, 1, 2], [2, 1, 1]],
      [[0.5, 0.5, 1, 1, 1], [1, 0.5, 0.5, 2], [1, 1, 0.5, 0.5, 1], [0.5, 1, 0.5, 1, 1]],
      [[1, 1, 2], [1, 0.5, 0.5, 2], [1.5, 0.5, 1, 1], [2, 2]],
      [[1, 1, 1, 1], [2, 1, 1], [1, 0.5, 0.5, 1, 1], [3, 1]]
    ],
    pad: [
      [[2, 2], [1, 1, 2], [4], [2, 1, 1]],
      [[1, 1, 2], [2, 2], [1, 0.5, 0.5, 2], [3, 1]],
      [[2, 2], [1, 1, 2], [1, 1, 1, 1], [4]],
      [[1.5, 0.5, 2], [2, 1, 1], [1, 1, 2], [4]]
    ],
    arp: [
      [[1, 1, 2], [2, 2], [1, 1, 2], [2, 1, 1]],
      [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [3, 1]],
      [[2, 2], [1, 1, 2], [1, 0.5, 0.5, 2], [4]],
      [[1, 1, 2], [1, 1, 2], [2, 2], [4]]
    ],
    outro: [
      [[2, 2], [2, 1, 1], [1.5, 0.5, 2], [4]],
      [[1, 1, 2], [2, 2], [1, 1, 2], [3, 1]],
      [[2, 2], [1, 1, 2], [2, 1, 1], [4]],
      [[1.5, 0.5, 2], [2, 2], [1, 0.5, 0.5, 2], [4]]
    ]
  };

  const ARC = [75, 78, 81, 79, 75, 78, 82, 77];   // phrase register arc

  function pickPitch(prev, chord, pool, rnd, strong, lo, hi, aim) {
    let best = null, bestScore = -1e9;
    const chordPcs = new Set(chord.voicing.map(pc));
    chordPcs.add(pc(chord.root));
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (p < lo || p > hi) continue;
      const d = p - prev;
      const ad = Math.abs(d);
      if (ad > 11) continue;
      let s = -ad * 0.55;
      if (ad <= 2) s += 2.4;                       // stepwise motion sings
      if (ad === 0 || ad === 12) s -= 3.2;         // avoid repeats
      if (chordPcs.has(pc(p))) s += strong ? 3.6 : 1.5;
      const rel = pc(p - chord.root);
      if (rel === 10 || rel === 11 || rel === 2 || rel === 5 || rel === 9) s += 0.5;
      if (ad >= 5 && ad <= 8) s += 0.35;
      s += rnd() * 1.7;
      if (typeof aim === 'number') s -= Math.abs(p - aim) * 0.32;  // follow the phrase arc
      if (Math.abs(p - 78) > 10) s -= 0.7;         // stay in the sweet spot
      if (s > bestScore) { bestScore = s; best = p; }
    }
    return best == null ? prev : best;
  }

  function buildMelody(section, chords, t0, out) {
    const style = section.style;
    const rnd = mulberry32((section.seed * 2654435761) % 4294967296);
    const table = RHY[style] || RHY.comp;
    const pool = scalePool(CHORDS[chords[0]].key);
    let prev = pool[Math.floor(pool.length * 0.5)];
    const level = style === 'pad' ? 0.68 : style === 'outro' ? 0.68 : style === 'arp16' ? 0.7 : 0.76;
    const lo = style === 'arp16' ? 71 : 69;
    const hi = 90;

    chords.forEach((name, bar) => {
      const chord = CHORDS[name];
      const phrase = bar % 4;
      const set = table[phrase];
      const rhythm = set[Math.floor(rnd() * set.length)];
      let beat = 0;
      const barT = t0 + bar * 4 * BEAT;
      rhythm.forEach((d, i) => {
        const strong = (beat % 1 === 0) && (Math.round(beat) % 2 === 0);
        const rest = beat > 0 && rnd() < 0.10;
        if (!rest) {
          const p = pickPitch(prev, chord, pool, rnd, strong, lo, hi, ARC[bar % 8]);
          const isCadence = phrase === 3 && i === rhythm.length - 1;
          out.push({
            t: barT + beatTime(beat),
            midi: p,
            dur: (isCadence ? Math.max(d, 2.4) : d) * BEAT * 0.96,
            vel: Math.min(0.86, level + (strong ? 0.075 : 0) + rnd() * 0.05),
            kind: 'lead',
            pan: 0.10 + (rnd() - 0.5) * 0.08
          });
          prev = p;
        }
        beat += d;
      });
    });
  }

  /* ---------- accompaniment ---------- */
  const COMP = {
    comp:  [[0, 1.15, 1.0], [1.5, 0.8, 0.72], [2.5, 1.0, 0.62]],
    pad:   [[0, 3.7, 1.0], [2.5, 1.2, 0.45]],
    outro: [[0, 2.6, 0.95], [2.5, 0.9, 0.5]],
    arp:   [[0, 3.6, 0.9]],
    arp16: [[0, 1.0, 0.8], [2.5, 1.0, 0.55]]
  };

  function buildComp(section, chords, t0, out) {
    const style = section.style;
    chords.forEach((name, bar) => {
      const ch = CHORDS[name];
      const barT = t0 + bar * 4 * BEAT;
      if (style === 'arp' || style === 'arp16') {
        const grid = style === 'arp16' ? 0.25 : 0.5;
        const steps = style === 'arp16' ? 16 : 8;
        const shape = style === 'arp16'
          ? [0, 1, 2, 3, 4, 3, 2, 1, 0, 2, 3, 4, 3, 2, 1, 2]
          : [0, 1, 2, 3, 4, 3, 2, 1];
        const v = rotateVoicing(ch.voicing, style === 'arp16' ? 1 : 0);
        const level = style === 'arp16' ? 0.27 : 0.3;
        for (let s = 0; s < steps; s++) {
          const idx = Math.min(shape[s % shape.length], v.length - 1);
          out.push({
            t: barT + beatTime(s * grid),
            midi: v[idx],
            dur: grid * BEAT * 1.6,
            vel: level * (s % 4 === 0 ? 1.12 : 0.86),
            kind: 'piano',
            pan: -0.22 + idx * 0.09
          });
        }
        // a soft chord cushion under the arpeggio
        if (style === 'arp16') {
          v.forEach((p, i) => out.push({
            t: barT, midi: p, dur: 3.4 * BEAT, vel: 0.2 - i * 0.012,
            kind: 'piano', pan: -0.15 + i * 0.05
          }));
        }
      } else {
        const pat = COMP[style] || COMP.comp;
        const v = rotateVoicing(ch.voicing, bar % 2);
        pat.forEach(([beat, dur, vel]) => {
          v.forEach((p, i) => out.push({
            t: barT + beatTime(beat),
            midi: p,
            dur: dur * BEAT * 0.98,
            vel: vel * (0.27 - i * 0.01),
            kind: 'piano',
            pan: -0.18 + i * 0.04
          }));
        });
      }
    });
  }

  function buildBass(section, chords, t0, out) {
    const style = section.style;
    chords.forEach((name, bar) => {
      const ch = CHORDS[name];
      const next = CHORDS[chords[(bar + 1) % chords.length]];
      const barT = t0 + bar * 4 * BEAT;
      const push = (beat, midi, dur, vel) => out.push({
        t: barT + beatTime(beat), midi, dur: dur * BEAT, vel, kind: 'bass', pan: 0
      });
      if (style === 'arp16') {
        push(0, ch.root, 0.95, 0.62);
        push(1, ch.root + 7, 0.95, 0.5);
        push(2, ch.root + 12, 0.95, 0.46);
        push(3, next.root - 1, 0.9, 0.42);
      } else if (style === 'pad' || style === 'arp') {
        push(0, ch.root, 3.8, 0.55);
      } else if (style === 'outro') {
        push(0, ch.root, 3.6, 0.5);
        push(3, next.root - 2, 1.0, 0.34);
      } else {
        push(0, ch.root, 1.9, 0.6);
        push(2, ch.root + 7, 1.9, 0.48);
      }
    });
  }

  function buildCycle() {
    const out = [];
    let bar = 0;
    SECTIONS.forEach((sec) => {
      const chords = PROG[sec.prog];
      const t0 = bar * 4 * BEAT;
      buildComp(sec, chords, t0, out);
      buildBass(sec, chords, t0, out);
      if (sec.melody) buildMelody(sec, chords, t0, out);
      bar += chords.length;
    });
    out.sort((a, b) => a.t - b.t);
    return { notes: out, bars: bar, duration: bar * 4 * BEAT };
  }

  /* ---------- audio graph ---------- */
  function makeIR(ctx, seconds) {
    const sr = ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * seconds));
    const pre = Math.floor(sr * 0.018);
    const buf = ctx.createBuffer(2, len + pre, sr);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0, hpPrev = 0, hpOut = 0;
      for (let i = 0; i < len; i++) {
        const x = i / len;
        const env = Math.pow(1 - x, 2.4) * (1 - Math.exp(-i / (sr * 0.010)));
        const n = (Math.random() * 2 - 1) * env;
        lp += 0.52 * (n - lp);                         // tame the top of the tail
        hpOut = 0.972 * (hpOut + lp - hpPrev);         // keep low end out of the verb
        hpPrev = lp;
        d[pre + i] = hpOut * 0.55;
      }
    }
    return buf;
  }

  function buildGraph(ctx) {
    const master = ctx.createGain();      master.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2.5; limiter.knee.value = 0; limiter.ratio.value = 20;
    limiter.attack.value = 0.003; limiter.release.value = 0.16;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -17; comp.knee.value = 10; comp.ratio.value = 2.1;
    comp.attack.value = 0.012; comp.release.value = 0.24;

    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass'; hpf.frequency.value = 72; hpf.Q.value = 0.5;

    const air = ctx.createBiquadFilter();      // 청량: open top end
    air.type = 'highshelf'; air.frequency.value = 6200; air.gain.value = 4.5;

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking'; presence.frequency.value = 2900; presence.Q.value = 0.85; presence.gain.value = 2.0;

    const boxy = ctx.createBiquadFilter();     // clear out boxiness around 250 Hz
    boxy.type = 'peaking'; boxy.frequency.value = 250; boxy.Q.value = 0.9; boxy.gain.value = -1.8;

    const dry = ctx.createGain(); dry.gain.value = 0.92;
    const wet = ctx.createGain(); wet.gain.value = 0.26;
    const send = ctx.createGain(); send.gain.value = 0.9;

    const conv = ctx.createConvolver();
    conv.buffer = makeIR(ctx, 2.6);

    const bus = ctx.createGain(); bus.gain.value = 1;

    bus.connect(hpf); hpf.connect(boxy); boxy.connect(presence); presence.connect(air); air.connect(dry);
    dry.connect(comp);
    bus.connect(send); send.connect(conv); conv.connect(wet); wet.connect(comp);
    comp.connect(limiter); limiter.connect(master); master.connect(ctx.destination);

    return { bus, master, ctx };
  }

  /* ---------- voices ---------- */
  function pianoVoice(ctx, dest, midi, when, dur, vel, pan) {
    const f = mtof(midi);
    const out = ctx.createGain();
    out.gain.value = 1;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan || 0));
    out.connect(p); p.connect(dest);

    const rel = 0.26;
    const body = Math.min(5.2, 4.1 - (midi - 60) * 0.02);
    const peak = 0.135 * vel;
    const stopAt = when + Math.max(dur, 0.4) + rel + 0.05;
    const bright = 0.55 + 0.45 * vel;          // harder strike → more upper partials

    // additive piano body: 10 partials, highs bloom then fall away fast
    for (let r = 1; r <= 8; r++) {
      const a = r === 1 ? 1 : Math.pow(r, -1.28) * bright;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * r * (1 + 0.00042 * r * r);   // string inharmonicity
      const g = ctx.createGain();
      const amp = peak * a;
      const decay = Math.max(0.28, body / (1 + 0.5 * (r - 1)) + 0.25);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(Math.max(amp, 0.0002), when + 0.005);
      g.gain.exponentialRampToValueAtTime(Math.max(amp * 0.0016, 0.00002), when + decay);
      o.connect(g); g.connect(out);
      o.start(when); o.stop(Math.min(stopAt, when + decay + 0.05));
    }

    // FM tine chime — the crisp hammer "tick" that reads as clear, not harsh
    const carrier = ctx.createOscillator(); carrier.type = 'sine'; carrier.frequency.value = f;
    const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = f * 4.02;
    const modGain = ctx.createGain();
    const idx = f * (1.6 + 1.4 * vel);
    modGain.gain.setValueAtTime(idx, when);
    modGain.gain.exponentialRampToValueAtTime(f * 0.015, when + 0.32);
    mod.connect(modGain); modGain.connect(carrier.frequency);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, when);
    cg.gain.exponentialRampToValueAtTime(Math.max(0.09 * vel, 0.0002), when + 0.004);
    cg.gain.exponentialRampToValueAtTime(0.00002, when + 0.5);
    carrier.connect(cg); cg.connect(out);
    carrier.start(when); mod.start(when);
    carrier.stop(when + 0.6); mod.stop(when + 0.6);

    // clean release at the end of the written duration
    out.gain.setValueAtTime(1, when);
    out.gain.setValueAtTime(1, when + Math.max(0.25, dur));
    out.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.25, dur) + rel);
  }

  function bassVoice(ctx, dest, midi, when, dur, vel) {
    const f = mtof(midi);
    const out = ctx.createGain(); out.gain.value = 1;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.4;
    out.connect(lp); lp.connect(dest);
    const stopAt = when + Math.max(0.4, dur) + 0.35;
    [[1, 1.0, 1.0], [2, 0.22, 0.6], [3, 0.08, 0.4]].forEach(([r, a, ds]) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
      const g = ctx.createGain();
      const amp = 0.14 * vel * a;
      const dec = Math.max(0.5, (2.6 * ds));
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(Math.max(amp, 0.0002), when + 0.014);
      g.gain.exponentialRampToValueAtTime(Math.max(amp * 0.0015, 0.00002), when + dec);
      o.connect(g); g.connect(out);
      o.start(when); o.stop(Math.min(stopAt, when + dec + 0.05));
    });
    out.gain.setValueAtTime(1, when);
    out.gain.setValueAtTime(1, when + Math.max(0.3, dur));
    out.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.3, dur) + 0.3);
  }

  /* ---------- engine ---------- */
  function create(options) {
    const opt = options || {};
    const ctx = opt.context || new (global.AudioContext || global.webkitAudioContext)({ latencyHint: 'playback' });
    const graph = buildGraph(ctx);
    const cycle = buildCycle();
    const NOTES = cycle.notes;
    const CYCLE = cycle.duration;

    let base = null;            // audio time of cycle position 0
    let cursor = 0;             // index into NOTES
    let lastPos = 0;            // where a pause left the music
    let enabled = false;
    let volume = typeof opt.volume === 'number' ? opt.volume : 0.62;
    let timer = null;

    function setVolume(v) {
      volume = Math.max(0, Math.min(1, v));
      const target = enabled ? Math.pow(volume, 1.6) * 1.7 : 0;
      const now = ctx.currentTime;
      graph.master.gain.cancelScheduledValues(now);
      graph.master.gain.setTargetAtTime(target, now, 0.06);
    }

    function play(ev, when) {
      if (ev.kind === 'bass') bassVoice(ctx, graph.bus, ev.midi, when, ev.dur, ev.vel);
      else pianoVoice(ctx, graph.bus, ev.midi, when, ev.dur, ev.vel, ev.pan || 0);
    }

    function scheduleUpTo(horizon) {
      if (base === null) return;
      let guard = 0;
      while (guard++ < 2000) {
        if (cursor >= NOTES.length) { cursor = 0; base += CYCLE; }
        const ev = NOTES[cursor];
        const when = base + ev.t;
        if (when > horizon) break;
        if (when >= ctx.currentTime - 0.08) play(ev, Math.max(when, ctx.currentTime + 0.005));
        cursor++;
      }
    }

    // single pass, absolute — used for offline rendering / QA
    function scheduleCycle(until) {
      if (base === null) return;
      for (let i = 0; i < NOTES.length; i++) {
        const ev = NOTES[i];
        if (ev.t > until) break;
        play(ev, base + ev.t);
      }
    }

    function tick() {
      if (!enabled) return;
      scheduleUpTo(ctx.currentTime + 1.1);
    }

    function position() {
      if (base === null) return 0;
      let pos = (ctx.currentTime - base) % CYCLE;
      if (pos < 0) pos += CYCLE;
      return pos;
    }

    async function start(offset) {
      const offline = typeof ctx.startRendering === 'function';
      const pos = typeof offset === 'number' ? offset : (base === null ? lastPos : position());
      enabled = true;
      base = ctx.currentTime + 0.12 - pos;
      cursor = 0;
      while (cursor < NOTES.length && NOTES[cursor].t < pos - 0.02) cursor++;
      if (cursor >= NOTES.length) { cursor = 0; base += CYCLE; }
      setVolume(volume);
      if (timer) clearInterval(timer);
      timer = setInterval(tick, 120);
      tick();
      if (!offline && ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) {} }
    }

    function pause() {
      if (base !== null) {
        const pos = position();
        lastPos = pos;
        enabled = false;
        base = null;
        if (timer) { clearInterval(timer); timer = null; }
        const now = ctx.currentTime;
        graph.master.gain.cancelScheduledValues(now);
        graph.master.gain.setTargetAtTime(0, now, 0.05);
        return pos;
      }
      return 0;
    }

    function setEnabled(on) {
      if (on) return start();
      pause();
      return Promise.resolve();
    }

    return {
      ctx,
      graph,
      notes: NOTES,
      cycleDuration: CYCLE,
      start,
      pause,
      setEnabled,
      setVolume,
      scheduleUpTo,
      scheduleCycle,
      note: (midi, when, dur, vel, pan) => pianoVoice(ctx, graph.bus, midi, when, dur, vel, pan || 0),
      get position() { return position(); },
      get isOn() { return enabled; },
      get volume() { return volume; }
    };
  }

  global.MusicEngine = { create, buildCycle, CYCLE_BARS: 52, BPM };
})(window);
