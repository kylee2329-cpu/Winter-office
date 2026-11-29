#!/usr/bin/env python3
"""Winter Studio — local playlist check (Chromium, real <audio> playback).

usage: python3 tests/music_check.py [port]
"""
import json, os, sys, time

sys.path.insert(0, '/workspace/tools')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import harness, rangeserver
harness.page_env()
from playwright.sync_api import sync_playwright

APP = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8793
SHOTS = os.path.join(APP, 'shots')
os.makedirs(SHOTS, exist_ok=True)

ARGS = ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=swiftshader",
        "--enable-unsafe-swiftshader", "--font-render-hinting=none",
        "--autoplay-policy=no-user-gesture-required"]
T0 = time.time()
out = {"steps": [], "errors": []}


def log(msg):
    print(f"[{time.time()-T0:6.1f}s] {msg}", flush=True)
    out["steps"].append(msg)


with rangeserver.server(root=APP, port=PORT) as base:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/workspace/tools/chrome/chrome-linux64/chrome",
                              headless=True, args=ARGS)
        ctx = b.new_context(viewport={"width": 1280, "height": 800})
        pg = ctx.new_page()
        pg.set_default_timeout(20000)
        console = []
        pg.on("console", lambda m: (console.append((m.type, m.text)),
                                    out["errors"].append(m.text) if m.type == "error" else None))
        pg.on("pageerror", lambda e: (out["errors"].append("pageerror: " + str(e))))
        pg.on("requestfailed", lambda r: out["errors"].append(f"reqfail {r.url} {r.failure}"))

        pg.goto(base + "/", wait_until="load")
        pg.wait_for_timeout(1500)

        # --- audio files served with Range support (bypass the service worker) ---
        rng = pg.evaluate("""async () => {
            const files = window.MusicEngine.TRACKS.map(t => t.src);
            const out = [];
            for (const f of files) {
                const head = await fetch(f, {method: 'HEAD', cache: 'no-store'});
                const part = await fetch(f, {headers: {Range: 'bytes=0-1023'}, cache: 'no-store'});
                out.push({file: f, status: head.status, length: head.headers.get('content-length'),
                          range: part.status, contentType: head.headers.get('content-type')});
            }
            return out;
        }""")
        for r in rng:
            log(f"HEAD {r['status']} {int(r['length'])/1e6:.2f}MB range -> {r['range']} {r['contentType']} {r['file']}")

        # --- start via the real button ---
        pg.click("#btnStart")
        pg.wait_for_function("window.__frame && window.__frame.state().audioTime > 1.5", timeout=20000)
        pg.wait_for_timeout(2500)
        s1 = pg.evaluate("window.__frame.state()")
        log("after start: " + json.dumps({k: s1[k] for k in
             ('musicOn','audioPaused','audioTime','audioDuration','audioReadyState','audioError',
              'audioVolume','trackIndex','trackTitle','trackArtist')}, ensure_ascii=False))
        assert s1["musicOn"] is True
        assert s1["audioPaused"] is False
        assert s1["audioTime"] > 1.5
        assert s1["audioDuration"] > 100
        assert s1["audioReadyState"] >= 3, s1["audioReadyState"]
        assert s1["audioError"] is None
        assert s1["audioVolume"] > 0.05
        assert s1["trackIndex"] == 0

        # element internals straight from the DOM
        el = pg.evaluate("""() => { const a = window.__frame.engine().audio;
            return {paused: a.paused, currentTime: a.currentTime, readyState: a.readyState,
                    error: a.error && a.error.code || null, src: a.currentSrc,
                    volume: a.volume, duration: a.duration, networkState: a.networkState,
                    played: a.played.length ? a.played.end(0) : 0}; }""")
        log("audio element: " + json.dumps(el))

        # --- seek near the end -> automatic fade to the next track ---
        pg.evaluate("() => { const a = window.__frame.engine().audio; a.currentTime = a.duration - 4.0; }")
        pg.wait_for_function("window.__frame.state().trackIndex === 1", timeout=25000)
        pg.wait_for_timeout(3000)
        s2 = pg.evaluate("window.__frame.state()")
        log("after auto-advance: " + json.dumps({k: s2[k] for k in
             ('audioPaused','audioTime','audioDuration','audioReadyState','audioError',
              'audioVolume','trackIndex','trackTitle')}, ensure_ascii=False))
        assert s2["trackIndex"] == 1, s2
        assert s2["audioPaused"] is False
        assert s2["audioError"] is None
        assert s2["audioTime"] > 0.5
        assert s2["audioVolume"] > 0.05

        # --- pause / resume keeps the position ---
        pg.evaluate("window.__frame.showUI()")
        pg.click("#btnMusic")
        pg.wait_for_timeout(1200)
        paused = pg.evaluate("() => { const s = window.__frame.state(); return [s.audioPaused, s.audioTime, s.musicOn]; }")
        log(f"paused: paused={paused[0]} time={paused[1]:.2f} musicOn={paused[2]}")
        assert paused[0] is True and paused[2] is False
        pg.evaluate("window.__frame.showUI()")
        pg.click("#btnMusic")
        pg.wait_for_timeout(2000)
        resumed = pg.evaluate("() => { const s = window.__frame.state(); return [s.audioPaused, s.audioTime]; }")
        log(f"resumed: paused={resumed[0]} time={resumed[1]:.2f} (was {paused[1]:.2f})")
        assert resumed[0] is False
        assert resumed[1] >= paused[1] - 0.5, (paused[1], resumed[1])
        assert resumed[1] < paused[1] + 6

        # --- volume slider ---
        pg.evaluate("""() => { const v = document.getElementById('vol');
            v.value = '25'; v.dispatchEvent(new Event('input', {bubbles: true})); }""")
        pg.wait_for_timeout(700)
        vol = pg.evaluate("() => { const a = window.__frame.engine().audio; return [a.volume, window.__frame.engine().volume]; }")
        log(f"volume 25%% -> element {vol[0]:.3f} (engine {vol[1]})")
        assert 0.1 < vol[0] < 0.25
        pg.evaluate("""() => { const v = document.getElementById('vol');
            v.value = '62'; v.dispatchEvent(new Event('input', {bubbles: true})); }""")
        pg.wait_for_timeout(500)

        # --- mute toggle leaves the position alone ---
        pg.evaluate("window.__frame.showUI()"); pg.click("#btnMusic"); pg.wait_for_timeout(900)
        muted = pg.evaluate("() => window.__frame.state().audioTime")
        pg.evaluate("window.__frame.showUI()"); pg.click("#btnMusic"); pg.wait_for_timeout(1500)
        s3 = pg.evaluate("window.__frame.state()")
        log(f"mute toggle: {muted:.2f}s -> {s3['audioTime']:.2f}s, paused={s3['audioPaused']}")
        assert s3["audioPaused"] is False and abs(s3["audioTime"] - muted) < 5

        # --- HUD auto hide (4 s) ---
        pg.evaluate("window.__frame.showUI()")
        pg.wait_for_timeout(600)
        vis1 = pg.evaluate("window.__frame.state().hudVisible")
        pg.wait_for_timeout(5200)
        vis2 = pg.evaluate("window.__frame.state().hudVisible")
        log(f"HUD visible after tap={vis1}, after 4 s={vis2}")
        assert vis1 is True and vis2 is False

        # --- still picture + living canvas ---
        pg.evaluate("window.__frame.showUI()")
        pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(SHOTS, "v3-local-frame.png"))
        s4 = pg.evaluate("window.__frame.state()")
        log("stage: img=%s %dx%d | animating=%s frames=%d t=%.1fs | clock=%s | contain=%s" %
            (s4["imgReady"], s4["stageW"], s4["stageH"], s4["animating"],
             s4["sceneFrames"], s4["sceneSeconds"], s4["clockVisible"], s4["contain"]))
        assert s4["imgReady"] is True
        assert s4["stageW"] > 200 and s4["stageH"] > 100
        assert s4["animating"] is True and s4["sceneFrames"] > 30
        # 16:9 stage box
        assert abs(s4["stageW"] / s4["stageH"] - 1672 / 941) < 0.01, (s4["stageW"], s4["stageH"])

        # canvas really paints: snow in the windows, nothing on the desk
        px = pg.evaluate("""() => {
            const c = document.getElementById('scene');
            const g = c.getContext('2d');
            const W = c.width, H = c.height;
            const count = (x0, y0, x1, y1) => {
                const d = g.getImageData(Math.round(x0*W), Math.round(y0*H),
                                         Math.max(1,Math.round((x1-x0)*W)), Math.max(1,Math.round((y1-y0)*H))).data;
                let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 6) n++;
                return n;
            };
            return {window: count(0.86, 0.10, 1.0, 0.45), desk: count(0.62, 0.80, 0.95, 0.97),
                    mug: count(0.455, 0.60, 0.515, 0.755), fire: count(0.012, 0.53, 0.09, 0.67),
                    sofa: count(0.28, 0.58, 0.40, 0.72)};
        }""")
        log("canvas alpha pixels: " + json.dumps(px))
        assert px["window"] > 20, px
        assert px["desk"] == 0, px
        assert px["sofa"] == 0, px
        assert px["mug"] > 0, px
        assert px["fire"] > 0, px

        # pause holds the picture still, resume moves it again
        frames_a = pg.evaluate("window.__frame.state().sceneFrames")
        pg.evaluate("window.__frame.showUI()"); pg.click("#btnPlay")
        pg.wait_for_timeout(1200)
        f1 = pg.evaluate("window.__frame.state().sceneFrames")
        pg.wait_for_timeout(900)
        f2 = pg.evaluate("window.__frame.state().sceneFrames")
        log(f"paused scene: frames {frames_a} -> {f1} -> {f2} (music off: {pg.evaluate('window.__frame.state().audioPaused')})")
        assert f2 == f1, (f1, f2)
        pg.evaluate("window.__frame.showUI()"); pg.click("#btnPlay")
        pg.wait_for_timeout(1200)
        f3 = pg.evaluate("window.__frame.state().sceneFrames")
        log(f"resumed scene: frames {f2} -> {f3}")
        assert f3 > f2 + 5

        # --- service worker: v2 cache, audio left alone ---
        sw = pg.evaluate("""async () => {
            const regs = await navigator.serviceWorker.getRegistrations();
            const keys = await caches.keys();
            let cached = [];
            if (keys.length) { const c = await caches.open(keys[keys.length-1]); cached = (await c.keys()).map(r => new URL(r.url).pathname); }
            return {regs: regs.length, active: regs[0] && regs[0].active && regs[0].active.state, caches: keys, cached};
        }""")
        log("sw: " + json.dumps(sw))

        out["errors"] = [e for e in out["errors"] if 'favicon' not in e]
        log(f"console errors: {len(out['errors'])}")
        b.close()

print(json.dumps(out["errors"], ensure_ascii=False, indent=1))
print("RESULT:", "PASS" if not out["errors"] else "ERRORS")
