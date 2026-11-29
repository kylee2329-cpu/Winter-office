/* =============================================================
   Winter Studio — string playlist engine (HTMLAudioElement)
   -------------------------------------------------------------
   Ten recordings by real players, public-domain / Creative Commons:
     · Vivaldi — Winter, II. Largo ....... The Modena Chamber Orchestra
     · Bach — Air on the G String ........ United States Air Force Strings
     · Saint-Saëns — Le Cygne ............ Matilda Colliard, cello
     · Bach — Cello Suite No. 1 Prelude .. John Michel, cello
     · Massenet — Méditation (Thaïs) ..... Bomsori Kim, violin
     · Grieg — The Death of Åse .......... Musopen Symphony Orchestra
     · Suk — Meditation "St Wenceslas" ... Musopen String Quartet
     · Dvořák — Quartet No. 10, Romanza .. Musopen String Quartet
     · Pachelbel — Canon in D ............ USAF Band, Strolling Strings
     · Haydn — "The Lark", Adagio cantabile  Musopen String Quartet

   No synthesis and no MIDI: plain <audio> playing MP3 files that sit
   next to the page, so the browser streams them with byte Range
   requests — instant start, cheap seeking, nothing decoded in JS.

   Transport kept from the old engine: start / pause / resume at the
   same spot, the six-button HUD, the 0..1 volume slider, mute toggle.
   The list runs 1 → 2 → … → 10 → 1 … forever; every change is eased
   with a short fade-out / fade-in, and the next track is fetched in
   the background while the current one plays.
   ============================================================= */
(function (global) {
  'use strict';

  const TRACKS = [
    {
      src: 'assets/audio/01-vivaldi-winter-largo.mp3',
      title: 'Winter, RV 297 — II. Largo',
      artist: 'The Modena Chamber Orchestra'
    },
    {
      src: 'assets/audio/02-bach-air-on-the-g-string.mp3',
      title: 'Air on the G String',
      artist: 'United States Air Force Strings'
    },
    {
      src: 'assets/audio/03-saint-saens-le-cygne.mp3',
      title: 'Le Cygne (The Swan)',
      artist: 'Matilda Colliard, cello'
    },
    {
      src: 'assets/audio/04-bach-cello-suite-1-prelude.mp3',
      title: 'Cello Suite No. 1 — Prelude',
      artist: 'John Michel, cello'
    },
    {
      src: 'assets/audio/05-massenet-meditation-thais.mp3',
      title: 'Méditation from Thaïs',
      artist: 'Bomsori Kim (violin) · Pallavi Mahidhara (piano)'
    },
    {
      src: 'assets/audio/06-grieg-aases-death.mp3',
      title: 'Peer Gynt — The Death of Åse',
      artist: 'Musopen Symphony Orchestra'
    },
    {
      src: 'assets/audio/07-suk-meditation-st-wenceslas.mp3',
      title: 'Meditation "Saint Wenceslas" — Op. 35a',
      artist: 'Musopen String Quartet'
    },
    {
      src: 'assets/audio/08-dvorak-romanza-op51.mp3',
      title: 'String Quartet No. 10 — III. Romanza',
      artist: 'Musopen String Quartet'
    },
    {
      src: 'assets/audio/09-pachelbel-canon-in-d.mp3',
      title: 'Canon in D',
      artist: 'United States Air Force Band, Strolling Strings'
    },
    {
      src: 'assets/audio/10-haydn-lark-adagio-cantabile.mp3',
      title: 'String Quartet "The Lark" — II. Adagio cantabile',
      artist: 'Musopen String Quartet'
    }
  ];

  const FADE_OUT = 2.6;      // fade length before a track change
  const FADE_IN = 2.2;       // fade length at the start of a track
  const PAUSE_FADE = 0.5;    // short dip when the listener pauses
  const TICK = 60;           // ms between volume-ramp steps

  const clamp01 = function (v) { return Math.max(0, Math.min(1, v)); };
  const gainOf = function (v) { return Math.pow(clamp01(v), 1.35); };  // perceptual slider

  function create(options) {
    const opt = options || {};
    const tracks = (opt.tracks && opt.tracks.length) ? opt.tracks : TRACKS;

    const el = new Audio();
    el.preload = 'auto';
    el.setAttribute('playsinline', '');

    const pre = new Audio();          // background fetch of the next track
    pre.preload = 'auto';
    pre.muted = true;

    let volume = clamp01(typeof opt.volume === 'number' ? opt.volume : 0.62);
    let enabled = false;
    let fading = false;               // a volume ramp is in flight
    let switching = false;            // a track change is in flight
    let index = 0;                    // track the element currently holds
    let armed = false;                // element has a src we can resume
    let rampTimer = null;
    let watchTimer = null;
    let prefetched = '';

    function notifyTrack() {
      const t = tracks[index];
      if (typeof opt.onTrack === 'function') {
        try { opt.onTrack({ index: index, title: t.title, artist: t.artist }); } catch (e) {}
      }
    }

    function reportError(err) {
      console.warn('[music]', err && err.message ? err.message : err);
      if (typeof opt.onError === 'function') {
        try { opt.onError(tracks[index], err); } catch (e) {}
      }
    }

    /* ---------------- volume ramps ---------------- */
    function rampTo(target, seconds, done) {
      const from = el.volume;
      const to = clamp01(target);
      const steps = Math.max(1, Math.round((Math.max(0.05, seconds) * 1000) / TICK));
      let step = 0;
      stopRamp();
      fading = true;
      rampTimer = setInterval(function () {
        step++;
        const k = step / steps;
        const eased = k * k * (3 - 2 * k);              // smoothstep
        el.volume = clamp01(from + (to - from) * eased);
        if (step >= steps) {
          stopRamp();
          el.volume = to;
          if (typeof done === 'function') done();
        }
      }, TICK);
    }

    function stopRamp() {
      if (rampTimer) { clearInterval(rampTimer); rampTimer = null; }
      fading = false;
    }

    /* ---------------- loading ---------------- */
    function prefetchNext() {
      const next = tracks[(index + 1) % tracks.length];
      if (prefetched === next.src) return;
      prefetched = next.src;
      pre.src = next.src;
      try { pre.load(); } catch (e) {}
    }

    function loadTrack(i, offset, afterStart) {
      index = i;
      armed = true;
      el.src = tracks[i].src;
      el.volume = 0;
      el.load();
      if (offset > 0.05) {
        const seek = function () {
          try { el.currentTime = offset; } catch (e) {}
          el.removeEventListener('loadedmetadata', seek);
        };
        el.addEventListener('loadedmetadata', seek);
      }
      prefetchNext();
      return el.play().then(function () {
        if (typeof afterStart === 'function') afterStart();
      });
    }

    /* ---------------- transport ---------------- */
    function start(offset) {
      enabled = true;
      const pos = typeof offset === 'number' ? offset : null;

      if (pos === null && armed) {                  // resume where we stopped
        el.volume = 0;
        prefetchNext();
        startWatch();
        return el.play().then(function () {
          rampTo(gainOf(volume), FADE_IN * 0.6);
        });
      }
      startWatch();
      return loadTrack(index, pos === null ? 0 : pos, function () {
        rampTo(gainOf(volume), FADE_IN);
        notifyTrack();
      });
    }

    function pause() {
      enabled = false;
      switching = false;
      stopWatch();
      if (el.paused) { stopRamp(); el.volume = 0; return Promise.resolve(); }
      rampTo(0, PAUSE_FADE, function () {
        try { el.pause(); } catch (e) {}
      });
      return Promise.resolve();
    }

    function setEnabled(on) { return on ? start() : pause(); }
    function setVolume(v) {
      volume = clamp01(v);
      if (!fading && enabled) el.volume = gainOf(volume);
    }

    /* ---------------- track boundaries ---------------- */
    function startWatch() {
      stopWatch();
      watchTimer = setInterval(watch, 250);
    }
    function stopWatch() {
      if (watchTimer) { clearInterval(watchTimer); watchTimer = null; }
    }

    function watch() {
      if (!enabled || switching || fading) return;
      const d = el.duration;
      if (!isFinite(d) || d <= 0) return;
      if (d - el.currentTime <= FADE_OUT) changeTrack();
    }

    function changeTrack() {
      if (switching || !enabled) return;
      switching = true;
      const d = el.duration;
      const room = isFinite(d) && d > 0 ? d - el.currentTime : FADE_OUT;
      const fade = Math.max(0.4, Math.min(FADE_OUT, room - 0.05));
      rampTo(0, fade, function () {
        if (enabled) startNext(); else switching = false;
      });
    }

    function startNext() {
      const i = (index + 1) % tracks.length;
      index = i;
      armed = true;
      try { el.pause(); } catch (e) {}
      el.src = tracks[i].src;
      el.volume = 0;
      el.load();
      prefetchNext();
      el.play().then(function () {
        switching = false;
        if (enabled) {
          rampTo(gainOf(volume), FADE_IN);
          notifyTrack();
        }
      }).catch(function (err) {
        switching = false;
        reportError(err);
        if (enabled) setTimeout(startNext, 1500);
      });
    }

    /* ---------------- element events ---------------- */
    el.addEventListener('ended', function () {
      if (!enabled) return;
      stopRamp();
      switching = false;
      startNext();
    }, { passive: true });

    el.addEventListener('timeupdate', function () {
      // belt and braces: some browsers stop firing interval timers while hidden
      if (document.visibilityState === 'hidden') watch();
    }, { passive: true });

    let failures = 0;
    el.addEventListener('error', function () {
      if (!el.error) return;
      reportError(el.error);
      failures++;
      if (failures > tracks.length * 2) {        // every file is broken: stay quiet
        enabled = false;
        stopWatch();
        return;
      }
      if (enabled) {
        switching = false;
        setTimeout(startNext, 1200);
      }
    }, { passive: true });

    /* iOS/Safari lets play() through only after a gesture touched the element */
    function unlock() {
      const p = el.play();
      if (p && p.then) p.then(function () { if (!enabled) { try { el.pause(); } catch (e) {} } }).catch(function () {});
    }

    return {
      audio: el,
      tracks: tracks,
      unlock: unlock,
      start: start,
      pause: pause,
      setEnabled: setEnabled,
      setVolume: setVolume,
      next: function () {
        if (!enabled || switching) return;
        switching = true;
        startNext();
      },
      get isOn() { return enabled; },
      get volume() { return volume; },
      get position() { return el.currentTime || 0; },
      get duration() { return isFinite(el.duration) ? el.duration : 0; },
      get readyState() { return el.readyState; },
      get error() { return el.error; },
      get paused() { return el.paused; },
      get current() { return { index: index, title: tracks[index].title, artist: tracks[index].artist }; }
    };
  }

  global.MusicEngine = { create: create, TRACKS: TRACKS };
})(window);
