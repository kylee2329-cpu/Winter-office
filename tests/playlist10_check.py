#!/usr/bin/env python3
"""Winter Studio — ten-track playlist walk (local, real <audio> playback).

Starts the frame, then lets every track end naturally: seek 4 s before the
end, wait for the engine's fade to hand over to the next piece, and read back
the track the engine reports and the toast the frame shows. After the tenth
track it must wrap to the first again.

usage: python3 tests/playlist10_check.py [port]
"""
import json, os, sys, time

sys.path.insert(0, '/workspace/tools')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import harness, rangeserver
harness.page_env()
from playwright.sync_api import sync_playwright

APP = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8801
SHOTS = os.path.join(APP, 'shots')
os.makedirs(SHOTS, exist_ok=True)

ARGS = ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=swiftshader",
        "--enable-unsafe-swiftshader", "--font-render-hinting=none",
        "--autoplay-policy=no-user-gesture-required"]
T0 = time.time()
errors, walked = [], []


def log(msg):
    print(f"[{time.time()-T0:6.1f}s] {msg}", flush=True)


with rangeserver.server(root=APP, port=PORT) as base:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/workspace/tools/chrome/chrome-linux64/chrome",
                              headless=True, args=ARGS)
        ctx = b.new_context(viewport={"width": 1280, "height": 800})
        pg = ctx.new_page()
        pg.set_default_timeout(30000)
        pg.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append("pageerror:" + str(e)))
        pg.on("requestfailed", lambda r: errors.append(f"reqfail:{r.url}:{r.failure}"))

        pg.goto(base + "/?testHour=23&testMin=0", wait_until="load")   # bright evening frame
        pg.wait_for_timeout(1200)

        tracks = pg.evaluate("() => window.MusicEngine.TRACKS")
        log(f"playlist holds {len(tracks)} tracks")
        assert len(tracks) == 10, len(tracks)
        for i, t in enumerate(tracks, 1):
            log(f"  {i:2d}. {t['title']} — {t['artist']}  ({t['src'].split('/')[-1]})")

        pg.click("#btnStart")
        pg.wait_for_function("window.__frame.state().audioTime > 1.0", timeout=30000)

        for step in range(10):
            want = (step + 1) % 10
            st = pg.evaluate("window.__frame.state()")
            assert st["trackIndex"] == step, (step, st["trackIndex"])
            log(f"playing {step+1:2d}/10  {st['trackTitle']}  "
                f"dur={st['audioDuration']:.1f}s  vol={st['audioVolume']:.2f}")
            assert st["audioError"] is None, st
            assert st["audioPaused"] is False, st
            pg.evaluate("() => { const a = window.__frame.engine().audio; a.currentTime = a.duration - 4.0; }")
            pg.wait_for_function(f"window.__frame.state().trackIndex === {want}", timeout=30000)
            pg.wait_for_timeout(2600)          # let the fade-in finish
            after = pg.evaluate("window.__frame.state()")
            toast = pg.evaluate("() => document.getElementById('toast').textContent")
            walked.append(dict(index=after["trackIndex"], title=after["trackTitle"],
                               artist=after["trackArtist"], toast=toast,
                               time=round(after["audioTime"], 2), vol=round(after["audioVolume"], 3)))
            log(f"  -> {want+1:2d}/10  {after['trackTitle']} · {after['trackArtist']} "
                f"| t={after['audioTime']:.1f}s vol={after['audioVolume']:.2f} | toast: {toast[:70]}")
            assert after["audioError"] is None, after
            assert after["audioPaused"] is False, after
            assert after["audioVolume"] > 0.05, after
            assert after["audioReadyState"] >= 3, after
            assert after["trackIndex"] == want, (want, after["trackIndex"])
            # the toast carries the piece that started
            assert after["trackTitle"] in toast, (after["trackTitle"], toast)

        assert walked[0]["index"] == 1 and walked[-1]["index"] == 0, walked
        log("wrapped 10 -> 1 after the last piece")
        pg.screenshot(path=os.path.join(SHOTS, "playlist10-local.png"))

        # A media request the engine abandons (src swapped while the previous
        # file was still streaming, background prefetch superseded) surfaces as
        # ERR_ABORTED. Keep them apart from real errors and report the count.
        aborts = [e for e in errors if '/assets/audio/' in e and 'ERR_ABORTED' in e]
        errors[:] = [e for e in errors if e not in aborts and 'favicon' not in e]
        log(f"aborted media requests (superseded prefetch/src swap): {len(aborts)}")
        log(f"console / request errors: {len(errors)}")
        b.close()

print(json.dumps({"walked": walked, "errors": errors, "aborts": len(aborts)}, ensure_ascii=False, indent=1))
print("RESULT:", "PASS" if not errors else "ERRORS")
